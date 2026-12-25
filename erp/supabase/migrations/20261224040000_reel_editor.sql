-- 릴스를 화면에서 직접 고치기 (2026-12-23 대표 '켄바와 같은 기능의 컨텐츠 제작소를 만들어' · '릴스를 포함하고')
--  고친 것은 지시서(plan)에 적어 두고, 맥이 그대로 다시 만든다. 완성본은 고치지 않고 새 요청(parent_id)으로 만든다
alter table public.video_edit_jobs
  add column if not exists rev int not null default 0,
  add column if not exists look jsonb;
alter table public.video_edit_jobs drop constraint if exists video_edit_jobs_look_check;
alter table public.video_edit_jobs add constraint video_edit_jobs_look_check
  check (look is null or (jsonb_typeof(look) = 'object' and octet_length(look::text) <= 2000));

-- 요청 받기: 20261223230000 그대로에 고치는 중인 지시서(draft)와 고른 템플릿의 글자 자리(look)를 더함
create or replace function public.agent_video_job_claim(p_token text, p_worker text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_job public.video_edit_jobs; v_parent jsonb;
begin
  perform private.video_worker_check(p_token);
  insert into private.video_worker_state (worker, seen_at) values (left(coalesce(p_worker, 'mac'), 80), now())
    on conflict (worker) do update set seen_at = now();
  update public.video_edit_jobs set status = '대기', worker = null, claimed_at = null
   where status = '편집 중' and claimed_at < now() - interval '40 minutes';
  select * into v_job from public.video_edit_jobs where status = '대기' and removed_at is null order by created_at limit 1 for update skip locked;
  if not found then return null; end if;
  update public.video_edit_jobs set status = '편집 중', worker = left(coalesce(p_worker, 'mac'), 80), claimed_at = now(), error = null where id = v_job.id;
  if v_job.parent_id is not null then
    select jsonb_build_object('plan', p.plan, 'instructions', p.instructions) into v_parent from public.video_edit_jobs p where p.id = v_job.parent_id;
  end if;
  return jsonb_build_object('id', v_job.id, 'title', v_job.title, 'source_folder', v_job.source_folder, 'template', v_job.template,
    'instructions', v_job.instructions, 'target_seconds', v_job.target_seconds, 'parent', v_parent, 'look', v_job.look,
    'review', v_job.review_script and v_job.script_ok_at is null,
    'script', case when v_job.script_ok_at is not null then v_job.plan end,
    'draft', case when v_job.script_ok_at is null and jsonb_typeof(v_job.plan -> 'blocks') = 'array' then v_job.plan end);
end $$;

-- 고친 지시서의 모양만 본다. 숫자가 넘치지 않게 다듬는 것은 맥(reel-plan.mjs tidy)이 한다
--  p_full: 만들기 직전이라 빈칸이 없어야 할 때. 고치는 중에는 빈칸을 두고 저장할 수 있다
create or replace function private.reel_plan_problem(p jsonb, p_full boolean)
returns text language plpgsql immutable set search_path = '' as $$
declare b jsonb; s jsonb; v_role text; v_rank int; v_last int := 0; v_open int := 0; v_brand int := 0; v_space int := 0; v_close int := 0;
begin
  if coalesce(jsonb_typeof(p), '') <> 'object' or length(p::text) > 60000 or coalesce(jsonb_typeof(p -> 'blocks'), '') <> 'array' or jsonb_array_length(p -> 'blocks') not between 4 and 14
    or coalesce(jsonb_typeof(p -> 'cover'), '') <> 'object' or coalesce(jsonb_typeof(p -> 'cover' -> 'tags'), '') <> 'array' or coalesce(jsonb_typeof(p -> 'cover' -> 'lines'), '') <> 'array'
    or jsonb_array_length(p -> 'cover' -> 'tags') > 6 or jsonb_array_length(p -> 'cover' -> 'lines') > 3 or octet_length(coalesce(p -> 'look', '{}'::jsonb)::text) > 2000 then return '릴스 형식이 맞지 않습니다.'; end if;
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

-- 고친 것 저장. p_make 면 이대로 만들기 시작. 둘이 함께 고치면 나중 사람에게 알린다(rev)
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
      'cover', jsonb_build_object('name', p_plan -> 'cover' -> 'name', 'tags', p_plan -> 'cover' -> 'tags', 'lines', p_plan -> 'cover' -> 'lines', 'photo', p_plan -> 'cover' -> 'photo')),
    status = case when p_make then '대기' else status end,
    script_ok_at = case when p_make then now() end, script_ok_by = case when p_make then auth.uid() end
   where id = p_id;
  return v_job.rev + 1;
end $$;
revoke all on function public.video_plan_save(uuid, int, jsonb, boolean) from public, anon;
grant execute on function public.video_plan_save(uuid, int, jsonb, boolean) to authenticated;

-- 완성본을 화면에서 고치기: 완성본은 그대로 두고 지시서를 복사한 새 요청을 만든다. 만들기는 시작하지 않는다
--  편집용 영상이 없거나 오래됐으면(보관 두 주) 맥이 먼저 준비하고 '멘트 확인'으로 돌려준다
create or replace function public.video_edit_again(p_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_job public.video_edit_jobs; v_plan jsonb; v_new uuid; v_ready boolean;
begin
  if not public.is_active_member() then raise exception '팀원만 할 수 있습니다.' using errcode = '42501'; end if;
  select * into v_job from public.video_edit_jobs where id = p_id and status = '완료' and removed_at is null for update;
  if not found then raise exception '완성된 영상만 고칠 수 있습니다.' using errcode = '22023'; end if;
  select id into v_new from public.video_edit_jobs where parent_id = p_id and created_by = auth.uid() and removed_at is null and script_ok_at is null and status in ('대기', '편집 중', '멘트 확인') and plan is not null order by created_at desc limit 1;
  if found then return v_new; end if;
  v_plan := (v_job.plan - 'segments' - 'clips_used' - 'voice_note') || jsonb_build_object('cover', coalesce(v_job.plan -> 'cover', '{}'::jsonb) - 'path');
  if private.reel_plan_problem(v_plan, true) is not null or coalesce(jsonb_typeof(v_plan -> 'clips'), '') <> 'array' then
    raise exception '예전 방식으로 만든 영상이라 화면에서 고칠 수 없습니다. ''다시 요청''으로 새로 만들어 주세요.' using errcode = '22023';
  end if;
  v_ready := coalesce((v_plan -> 'proxy' ->> 'made')::timestamptz > now() - interval '12 days', false);
  insert into public.video_edit_jobs (title, source_folder, template, instructions, target_seconds, created_by, parent_id, review_script, look, plan, status)
  values (v_job.title, v_job.source_folder, v_job.template, v_job.instructions, v_job.target_seconds, auth.uid(), p_id, true, v_job.look, v_plan, case when v_ready then '멘트 확인' else '대기' end)
  returning id into v_new;
  return v_new;
end $$;
revoke all on function public.video_edit_again(uuid) from public, anon;
grant execute on function public.video_edit_again(uuid) to authenticated;

-- 편집 화면에서 듣는 멘트 소리(m4a)도 같은 보관함에
update storage.buckets set allowed_mime_types = array['video/mp4', 'image/jpeg', 'audio/mp4'] where id = 'video-edits';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-reel-edit', '마케팅', 'PC', '모두', '릴스를 화면에서 고쳐 다시 만들 수 있는지',
   E'콘텐츠 제작실 › 제작 › 촬영 영상 편집에서 완성된 릴스를 열고 ''화면에서 고치기''를 누릅니다.\n장면 하나의 멘트를 바꾸고, 화면의 이름 글자를 끌어 옮깁니다.\n''이대로 만들기''를 누르고 끝났다는 알림을 기다립니다.',
   '새 완성본에 바꾼 멘트와 옮긴 글자 자리가 그대로 나오고, 앞 완성본도 남아 있습니다.', '/review?m=video', '2026-12-23', 1273)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
