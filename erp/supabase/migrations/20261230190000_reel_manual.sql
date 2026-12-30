-- 릴스를 AI 없이 직접 쓰기 (2026-12-30 대표 '릴스제작을 ai 사용안하고 할 수 없어?')
-- 요청의 look.manual 은 이미 있는 칸(json)이라 표는 바꾸지 않는다. 서버 함수 video-worker 가 이 표시를 보고 AI 없이 장면과 컷만 채운 지시서를 돌려준다.
-- 여기서는 '이대로 만들기'를 막는 두 곳만 고친다: 안내 글 '(안내)'가 남은 장면이 있으면 만들지 않는다 (그대로 녹음되거나 화면에 나오지 않게).

create or replace function private.reel_plan_problem(p jsonb, p_full boolean)
returns text language plpgsql immutable set search_path = '' as $$
declare b jsonb; s jsonb; v_role text; v_rank int; v_last int := 0; v_open int := 0; v_brand int := 0; v_space int := 0; v_close int := 0;
begin
  if coalesce(jsonb_typeof(p), '') <> 'object' or length(p::text) > 60000 or coalesce(jsonb_typeof(p -> 'blocks'), '') <> 'array' or jsonb_array_length(p -> 'blocks') not between 4 and 14
    or coalesce(jsonb_typeof(p -> 'cover'), '') <> 'object' or coalesce(jsonb_typeof(p -> 'cover' -> 'tags'), '') <> 'array' or coalesce(jsonb_typeof(p -> 'cover' -> 'lines'), '') <> 'array'
    or jsonb_array_length(p -> 'cover' -> 'tags') > 6 or jsonb_array_length(p -> 'cover' -> 'lines') > 3 or octet_length(coalesce(p -> 'look', '{}'::jsonb)::text) > 2000 then return '릴스 형식이 맞지 않습니다.'; end if;
  -- 질문으로 여는 릴스: 고를 수 있는 커버와 네 칸 사진
  if (p ? 'covers' and (jsonb_typeof(p -> 'covers') <> 'array' or jsonb_array_length(p -> 'covers') > 8)) or (p -> 'cover' ? 'more' and (jsonb_typeof(p -> 'cover' -> 'more') <> 'array' or jsonb_array_length(p -> 'cover' -> 'more') > 3))
    or coalesce(p -> 'cover' ->> 'style', 'item') not in ('ask', 'number', 'grid', 'lens', 'band', 'item', 'curation', 'route', 'tips', 'spot') then return '커버 형식이 맞지 않습니다.'; end if;
  if char_length(btrim(coalesce(p ->> 'title', ''))) not between p_full::int and 18 then return '제목은 18자까지 적어 주세요.'; end if;
  if char_length(btrim(coalesce(p -> 'cover' ->> 'name', ''))) not between p_full::int and 14 then return '표지 이름은 14자까지 적어 주세요.'; end if;
  for b in select x from jsonb_array_elements(p -> 'blocks') x loop
    v_role := b ->> 'role';
    v_rank := case v_role when 'open' then 1 when 'brand' then 2 when 'space' then 3 when 'close' then 4 end;
    if v_rank is null or v_rank < v_last then return '장면 순서가 맞지 않습니다.'; end if;
    v_last := v_rank;
    if v_rank = 1 then v_open := v_open + 1; elsif v_rank = 2 then v_brand := v_brand + 1; elsif v_rank = 3 then v_space := v_space + 1; else v_close := v_close + 1; end if;
    if char_length(btrim(coalesce(b ->> 'say', ''))) not between p_full::int and 90 then return '멘트는 한 칸에 1자부터 90자까지입니다.'; end if;
    -- 직접 쓰는 릴스의 안내 글(manual.ts GUIDE)이 남은 장면은 만들지 못한다. 멘트, 읽는 소리, 단계 이름을 함께 본다
    if p_full and position('(안내)' in b::text) > 0 then return (v_open + v_brand + v_space + v_close) || '번 장면을 아직 적지 않았습니다. 멘트와 단계 이름을 적어 주세요.'; end if;
    if coalesce(jsonb_typeof(b -> 'shots'), '') <> 'array' or jsonb_array_length(b -> 'shots') not between 1 and 8 then return '장면마다 컷이 1개부터 8개까지 있어야 합니다.'; end if;
    for s in select x from jsonb_array_elements(b -> 'shots') x loop
      if coalesce(jsonb_typeof(s -> 'clip'), '') <> 'number' or coalesce(jsonb_typeof(s -> 'start'), '') <> 'number' or coalesce(jsonb_typeof(s -> 'seconds'), '') <> 'number' then return '컷 형식이 맞지 않습니다.'; end if;
    end loop;
  end loop;
  if v_open <> 1 or v_brand <> 1 or v_space = 0 or v_close <> 1 then return '시작 멘트, 브랜드 소개, 공간 소개, 마지막 멘트가 모두 있어야 합니다.'; end if;
  return null;
end $$;
revoke all on function private.reel_plan_problem(jsonb, boolean) from public, anon, authenticated;

create or replace function public.video_script_confirm(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_job public.video_edit_jobs; v_blocks jsonb := '[]'::jsonb; v_block jsonb; v_say text; v_i int := 0; v_space int := 0; v_cover jsonb;
begin
  if not public.is_active_member() then raise exception '팀원만 할 수 있습니다.'; end if;
  select * into v_job from public.video_edit_jobs where id = p_id and status = '멘트 확인' and removed_at is null for update;
  if not found then raise exception '멘트를 확인할 수 있는 요청이 아닙니다 (이미 만들기 시작했거나 취소됨).'; end if;
  if coalesce(jsonb_typeof(p->'says'), '') <> 'array' or jsonb_array_length(p->'says') <> jsonb_array_length(v_job.plan->'blocks')
    or coalesce(jsonb_typeof(p->'facts'), '') <> 'array' or jsonb_array_length(p->'facts') > 3
    or coalesce(jsonb_typeof(p->'cover'->'tags'), '') <> 'array' or jsonb_array_length(p->'cover'->'tags') > 6
    or coalesce(jsonb_typeof(p->'cover'->'lines'), '') <> 'array' or jsonb_array_length(p->'cover'->'lines') > 3 or length(p::text) > 6000 then
    raise exception '멘트 형식이 맞지 않습니다.';
  end if;
  if char_length(btrim(coalesce(p->'cover'->>'name', ''))) not between 1 and 14 then raise exception '표지 이름은 14자까지 적어 주세요.'; end if;
  for v_block in select b from jsonb_array_elements(v_job.plan->'blocks') with ordinality t(b, n) order by n loop
    v_say := btrim(regexp_replace(coalesce(p->'says'->>v_i, ''), '\s+', ' ', 'g'));
    v_i := v_i + 1;
    if char_length(v_say) > 90 then raise exception '멘트는 한 칸에 90자까지입니다.'; end if;
    if v_say = '' then
      if v_block->>'role' = 'space' then continue; end if;
      raise exception '시작 멘트 · 브랜드 소개 · 마지막 멘트는 비울 수 없습니다.';
    end if;
    if v_block->>'role' = 'space' then v_space := v_space + 1; end if;
    if v_say <> v_block->>'say' then v_block := v_block || jsonb_build_object('say', v_say, 'read', ''); end if;
    if position('(안내)' in v_block::text) > 0 then raise exception '%번 장면을 아직 적지 않았습니다. 멘트와 단계 이름을 적어 주세요.', v_i; end if;
    if v_block->>'role' = 'close' then v_block := v_block || jsonb_build_object('facts', p->'facts'); end if;
    v_blocks := v_blocks || jsonb_build_array(v_block);
  end loop;
  if v_space = 0 then raise exception '공간 소개 멘트가 하나는 있어야 합니다.'; end if;
  -- 고른 커버: 모양 이름만 받고 사진은 지시서에 있던 그 모양의 것을 쓴다
  if p->'cover' ? 'style' and v_job.plan ? 'covers' then
    select c into v_cover from jsonb_array_elements(v_job.plan->'covers') c where c->>'style' = p->'cover'->>'style' limit 1;
    if v_cover is null then raise exception '고른 커버를 찾지 못했습니다.'; end if;
  end if;
  v_cover := coalesce(v_cover, v_job.plan->'cover', '{}'::jsonb) || jsonb_build_object('name', btrim(p->'cover'->>'name'), 'tags', p->'cover'->'tags', 'lines', p->'cover'->'lines');
  update public.video_edit_jobs set status = '대기', script_ok_at = now(), script_ok_by = auth.uid(),
    plan = v_job.plan || jsonb_build_object('blocks', v_blocks, 'cover', v_cover)
   where id = p_id;
end $$;
revoke all on function public.video_script_confirm(uuid, jsonb) from public, anon;
grant execute on function public.video_script_confirm(uuid, jsonb) to authenticated, service_role;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('reel-manual', '마케팅', 'PC', '누구나', '릴스를 AI 없이 직접 써서 만들기',
   E'콘텐츠 제작실 › 릴스에서 촬영 폴더를 고르고 ''멘트 쓰기''의 ''직접 쓰기''를 누른 뒤 ''편집 요청''을 누릅니다.\n''멘트 확인'' 알림이 오면 ''멘트 쓰기''를 눌러 장면마다 멘트를 적고 컷을 바꿉니다.\n한 장면을 비워 둔 채 ''이대로 만들기''를 눌러 보고, 다 적은 뒤 다시 누릅니다.\n완성본에서 지나가는 방문객 얼굴이 가려졌는지 봅니다.',
   '비운 장면이 있으면 몇 번 장면인지 알려 주고 만들지 않습니다. 다 적으면 AI 한도와 상관없이 적은 말 그대로 완성됩니다.', '/review?m=video', '2026-12-30', 1350)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';
