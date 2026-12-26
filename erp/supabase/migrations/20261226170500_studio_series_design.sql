-- 확정한 콘텐츠 시리즈 디자인을 제작실에 (2026-12-26 대표 카드 답 '전체 확정')
--  ① 캐러셀에 큐레이션('curation')과 하우투('howto')를 더함. 이미 있는 콘텐츠와 템플릿은 바뀌지 않는다
--  ② 릴스 시리즈 ROUTE · TIPS · SPOT: 고른 시리즈는 video_edit_jobs.look 에 들어가 새 칸이 없다. 커버 모양 셋과 SPOT 커버의 서는 자리(here)를 받게
--     함수 둘을 20261224060000 그대로에 그 칸만 더해 다시 만든다. 템플릿의 길이에 20초를 더함
--  되돌리려면: 20261224030000 의 제약과 20261224060000 의 같은 함수를 다시 만들면 된다 (새 시리즈로 만든 것이 없을 때)
alter table public.studio_items drop constraint studio_items_series_check;
alter table public.studio_items add constraint studio_items_series_check check (series in ('interview', 'tour', 'brand', 'items', 'venue', 'trend', 'curation', 'howto', 'free'));
alter table public.studio_templates drop constraint studio_templates_series_check;
alter table public.studio_templates add constraint studio_templates_series_check check (series in ('interview', 'venue', 'tour', 'trend', 'curation', 'howto', 'free'));
alter table public.studio_templates drop constraint studio_templates_shape;
alter table public.studio_templates add constraint studio_templates_shape check (case kind
  when 'carousel' then series is not null and body -> 'classic' is not distinct from 'true'::jsonb
    and jsonb_typeof(body -> 'pages') is not distinct from 'array' and jsonb_array_length(body -> 'pages') between case when series = 'free' then 1 else 2 end and 20
    and body -> 'photos' is not distinct from '{}'::jsonb
  else series is null and coalesce(body ->> 'template' in ('cuts', 'walkthrough', 'detail'), false) and coalesce(body -> 'target_seconds' in ('20', '30', '45', '60'), false)
    and jsonb_typeof(body -> 'review_script') is not distinct from 'boolean' and jsonb_typeof(body -> 'instructions') is not distinct from 'string'
    and char_length(body ->> 'instructions') <= 2000 end);

create or replace function private.reel_plan_problem(p jsonb, p_full boolean)
returns text language plpgsql immutable set search_path = '' as $$
declare b jsonb; s jsonb; v_role text; v_rank int; v_last int := 0; v_open int := 0; v_brand int := 0; v_space int := 0; v_close int := 0;
begin
  if coalesce(jsonb_typeof(p), '') <> 'object' or length(p::text) > 60000 or coalesce(jsonb_typeof(p -> 'blocks'), '') <> 'array' or jsonb_array_length(p -> 'blocks') not between 4 and 14
    or coalesce(jsonb_typeof(p -> 'cover'), '') <> 'object' or coalesce(jsonb_typeof(p -> 'cover' -> 'tags'), '') <> 'array' or coalesce(jsonb_typeof(p -> 'cover' -> 'lines'), '') <> 'array'
    or jsonb_array_length(p -> 'cover' -> 'tags') > 6 or jsonb_array_length(p -> 'cover' -> 'lines') > 3 or octet_length(coalesce(p -> 'look', '{}'::jsonb)::text) > 2000 then return '릴스 형식이 맞지 않습니다.'; end if;
  -- 질문으로 여는 릴스: 고를 수 있는 커버와 네 칸 사진
  if (p ? 'covers' and (jsonb_typeof(p -> 'covers') <> 'array' or jsonb_array_length(p -> 'covers') > 8)) or (p -> 'cover' ? 'more' and (jsonb_typeof(p -> 'cover' -> 'more') <> 'array' or jsonb_array_length(p -> 'cover' -> 'more') > 3))
    or coalesce(p -> 'cover' ->> 'style', 'item') not in ('ask', 'number', 'grid', 'lens', 'band', 'item', 'route', 'tips', 'spot') then return '커버 형식이 맞지 않습니다.'; end if;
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
      'cover', jsonb_strip_nulls(jsonb_build_object('style', p_plan -> 'cover' -> 'style', 'name', p_plan -> 'cover' -> 'name', 'tags', p_plan -> 'cover' -> 'tags', 'lines', p_plan -> 'cover' -> 'lines', 'photo', p_plan -> 'cover' -> 'photo', 'more', p_plan -> 'cover' -> 'more', 'here', p_plan -> 'cover' -> 'here')))
      -- hand: 사람이 장면까지 고친 것이라 맥이 59초에 맞추려고 장면을 빼지 않는다
      || case when p_plan ? 'covers' then jsonb_build_object('covers', p_plan -> 'covers') else '{}'::jsonb end || case when v_job.plan ->> 'form' = 'two' then '{"hand":true}'::jsonb else '{}'::jsonb end,
    status = case when p_make then '대기' else status end,
    script_ok_at = case when p_make then now() end, script_ok_by = case when p_make then auth.uid() end
   where id = p_id;
  return v_job.rev + 1;
end $$;
revoke all on function public.video_plan_save(uuid, int, jsonb, boolean) from public, anon;
grant execute on function public.video_plan_save(uuid, int, jsonb, boolean) to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-reel-series', '마케팅', '컴퓨터', '모두', '릴스를 ROUTE, TIPS, SPOT 모양으로 만들 수 있는지',
   E'콘텐츠 제작실 › 제작 › 릴스에서 시리즈 ''SPOT''을 고르고 촬영 폴더를 골라 ''편집 요청''을 누릅니다.\n멘트가 준비되면 편집 화면을 열어 ''자리 표시''를 바닥의 맞는 자리로 끌어 옮깁니다.\n''이대로 만들기''를 누르고 끝났다는 알림을 기다립니다.',
   '완성본에 두 줄 제목, 자막, 여기 서세요 표시가 편집 화면과 같은 자리에 나오고, 끝 화면에 THE WEEKLY 로고와 주소가 가운데로 나옵니다.', '/review?m=video', '2026-12-26', 1290)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
