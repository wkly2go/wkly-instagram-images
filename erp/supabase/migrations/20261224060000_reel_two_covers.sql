-- 질문으로 여는 릴스(form 'two')와 고르는 커버 (2026-12-24 대표 '2안만 사용해' · '커버는 다양하게 만들어서 선택할 수 있게해')
--  함수 셋을 20261223230000 · 20261224040000 그대로에 커버 칸(style · more · covers)만 더해 다시 만든다. 표는 바뀌지 않고, 예전 지시서도 그대로 받는다
--  되돌리려면: 두 마이그레이션의 같은 함수를 다시 만들면 된다
create or replace function private.reel_plan_problem(p jsonb, p_full boolean)
returns text language plpgsql immutable set search_path = '' as $$
declare b jsonb; s jsonb; v_role text; v_rank int; v_last int := 0; v_open int := 0; v_brand int := 0; v_space int := 0; v_close int := 0;
begin
  if coalesce(jsonb_typeof(p), '') <> 'object' or length(p::text) > 60000 or coalesce(jsonb_typeof(p -> 'blocks'), '') <> 'array' or jsonb_array_length(p -> 'blocks') not between 4 and 14
    or coalesce(jsonb_typeof(p -> 'cover'), '') <> 'object' or coalesce(jsonb_typeof(p -> 'cover' -> 'tags'), '') <> 'array' or coalesce(jsonb_typeof(p -> 'cover' -> 'lines'), '') <> 'array'
    or jsonb_array_length(p -> 'cover' -> 'tags') > 6 or jsonb_array_length(p -> 'cover' -> 'lines') > 3 or octet_length(coalesce(p -> 'look', '{}'::jsonb)::text) > 2000 then return '릴스 형식이 맞지 않습니다.'; end if;
  -- 질문으로 여는 릴스: 고를 수 있는 커버와 네 칸 사진
  if (p ? 'covers' and (jsonb_typeof(p -> 'covers') <> 'array' or jsonb_array_length(p -> 'covers') > 8)) or (p -> 'cover' ? 'more' and (jsonb_typeof(p -> 'cover' -> 'more') <> 'array' or jsonb_array_length(p -> 'cover' -> 'more') > 3))
    or coalesce(p -> 'cover' ->> 'style', 'item') not in ('ask', 'number', 'grid', 'lens', 'band', 'item') then return '커버 형식이 맞지 않습니다.'; end if;
  if char_length(btrim(coalesce(p ->> 'title', ''))) not between p_full::int and 18 then return '제목은 18자까지 적어 주세요.'; end if;
  if char_length(btrim(coalesce(p -> 'cover' ->> 'name', ''))) not between p_full::int and 14 then return '표지 이름은 14자까지 적어 주세요.'; end if;
  for b in select x from jsonb_array_elements(p -> 'blocks') x loop
    v_role := b ->> 'role';
    v_rank := case v_role when 'open' then 1 when 'brand' then 2 when 'space' then 3 when 'close' then 4 end;
    if v_rank is null or v_rank < v_last then return '장면 순서가 맞지 않습니다.'; end if;
    v_last := v_rank;
    if v_rank = 1 then v_open := v_open + 1; elsif v_rank = 2 then v_brand := v_brand + 1; elsif v_rank = 3 then v_space := v_space + 1; else v_close := v_close + 1; end if;
    if char_length(btrim(coalesce(b ->> 'say', ''))) not between p_full::int and 90 then return '멘트는 한 칸에 1자부터 90자까지입니다.'; end if;
    if coalesce(jsonb_typeof(b -> 'shots'), '') <> 'array' or jsonb_array_length(b -> 'shots') not between 1 and 8 then return '장면마다 컷이 1개부터 8개까지 있어야 합니다.'; end if;
    for s in select x from jsonb_array_elements(b -> 'shots') x loop
      if coalesce(jsonb_typeof(s -> 'clip'), '') <> 'number' or coalesce(jsonb_typeof(s -> 'start'), '') <> 'number' or coalesce(jsonb_typeof(s -> 'seconds'), '') <> 'number' then return '컷 형식이 맞지 않습니다.'; end if;
    end loop;
  end loop;
  if v_open <> 1 or v_brand <> 1 or v_space = 0 or v_close <> 1 then return '시작 멘트, 브랜드 소개, 공간 소개, 마지막 멘트가 모두 있어야 합니다.'; end if;
  return null;
end $$;
revoke all on function private.reel_plan_problem(jsonb, boolean) from public, anon, authenticated;

create or replace function public.video_plan_save(p_id uuid, p_rev int, p_plan jsonb, p_make boolean default false)
returns int language plpgsql security definer set search_path = '' as $$
declare v_job public.video_edit_jobs; v_why text;
begin
  if not public.is_active_member() then raise exception '팀원만 할 수 있습니다.' using errcode = '42501'; end if;
  select * into v_job from public.video_edit_jobs where id = p_id and status = '멘트 확인' and removed_at is null for update;
  if not found then raise exception '고칠 수 있는 요청이 아닙니다. 이미 만들기 시작했거나 취소됐습니다.' using errcode = '22023'; end if;
  if v_job.rev <> p_rev then raise exception '다른 사람이 먼저 고쳤습니다. 다시 열어 주세요.' using errcode = '40001'; end if;
  v_why := private.reel_plan_problem(p_plan, p_make);
  if v_why is not null then raise exception '%', v_why using errcode = '22023'; end if;
  -- 사람이 고치는 칸만 받는다. 클립 이름 · 편집용 영상 자리는 맥이 적은 그대로
  update public.video_edit_jobs set rev = rev + 1,
    plan = v_job.plan || jsonb_build_object('title', p_plan -> 'title', 'place', coalesce(p_plan -> 'place', '""'::jsonb), 'blocks', p_plan -> 'blocks', 'look', coalesce(p_plan -> 'look', '{}'::jsonb),
      'cover', jsonb_strip_nulls(jsonb_build_object('style', p_plan -> 'cover' -> 'style', 'name', p_plan -> 'cover' -> 'name', 'tags', p_plan -> 'cover' -> 'tags', 'lines', p_plan -> 'cover' -> 'lines', 'photo', p_plan -> 'cover' -> 'photo', 'more', p_plan -> 'cover' -> 'more')))
      -- hand: 사람이 장면까지 고친 것이라 맥이 59초에 맞추려고 장면을 빼지 않는다
      || case when p_plan ? 'covers' then jsonb_build_object('covers', p_plan -> 'covers') else '{}'::jsonb end || case when v_job.plan ->> 'form' = 'two' then '{"hand":true}'::jsonb else '{}'::jsonb end,
    status = case when p_make then '대기' else status end,
    script_ok_at = case when p_make then now() end, script_ok_by = case when p_make then auth.uid() end
   where id = p_id;
  return v_job.rev + 1;
end $$;
revoke all on function public.video_plan_save(uuid, int, jsonb, boolean) from public, anon;
grant execute on function public.video_plan_save(uuid, int, jsonb, boolean) to authenticated;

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
grant execute on function public.video_script_confirm(uuid, jsonb) to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-reel-covers', '마케팅', '휴대폰', '모두', '릴스 커버를 골라 만들 수 있는지',
   E'콘텐츠 제작실 › 제작 › 촬영 영상 편집에서 ''멘트 확인''인 릴스를 엽니다.\n''커버 고르기''에서 다른 커버를 누르고 첫 줄을 고칩니다.\n''이대로 만들기''를 누르고 끝났다는 알림을 기다립니다.',
   '완성본의 표지가 고른 모양이고, 고친 첫 줄이 그대로 나옵니다. 영상은 59초를 넘지 않습니다.', '/review?m=video', '2026-12-24', 1274)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
