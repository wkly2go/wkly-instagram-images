-- 릴스 멘트 먼저 확인하기 (2026-12-23 대표 지시 '시작멘트와 브랜드 소개 맨트, 공간소개 멘트, 마지막멘트를 넣어서 제작해')
--  맥이 촬영 영상을 살펴 멘트를 쓰면 '멘트 확인'에서 멈춤 → 팀원이 고치고 '이대로 만들기' → 그 멘트 그대로 녹음 · 편집
--  요청할 때 끌 수 있다(review_script false = 묻지 않고 끝까지)
alter table public.video_edit_jobs
  add column if not exists review_script boolean not null default false,
  add column if not exists script_ok_at timestamptz,
  add column if not exists script_ok_by uuid references public.profiles(id) on delete set null;
alter table public.video_edit_jobs drop constraint if exists video_edit_jobs_status_check;
alter table public.video_edit_jobs add constraint video_edit_jobs_status_check
  check (status in ('대기', '편집 중', '멘트 확인', '완료', '실패', '취소'));

drop policy if exists video_edit_jobs_insert on public.video_edit_jobs;
create policy video_edit_jobs_insert on public.video_edit_jobs for insert to authenticated
  with check ((select public.is_active_member()) and created_by = (select auth.uid()) and status = '대기'
    and worker is null and plan is null and result_path is null and preview_path is null and script_ok_at is null and script_ok_by is null);

-- 요청 받기: 멘트 확인이 필요한지(review), 확인을 마친 지시서(script)를 함께 준다. 나머지는 20261127160000 그대로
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
    'instructions', v_job.instructions, 'target_seconds', v_job.target_seconds, 'parent', v_parent,
    'review', v_job.review_script and v_job.script_ok_at is null,
    'script', case when v_job.script_ok_at is not null then v_job.plan end);
end $$;

-- 맥이 쓴 멘트를 놓고 사람을 기다린다
create or replace function public.agent_video_script_save(p_token text, p_id uuid, p_plan jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_job public.video_edit_jobs;
begin
  perform private.video_worker_check(p_token);
  if coalesce(jsonb_typeof(p_plan->'blocks'), '') <> 'array' or length(p_plan::text) > 60000 then raise exception '지시서 형식이 맞지 않습니다.'; end if;
  update public.video_edit_jobs set status = '멘트 확인', plan = p_plan, worker = null, claimed_at = null
   where id = p_id and status = '편집 중' and review_script and script_ok_at is null returning * into v_job;
  if not found then raise exception '멘트를 기다리는 요청이 아닙니다.'; end if;
  if v_job.created_by is not null then
    perform public.notify(v_job.created_by, '시스템', '릴스 멘트 확인', v_job.title, '/ads?tab=video');
  end if;
end $$;
revoke all on function public.agent_video_script_save(text, uuid, jsonb) from public;
grant execute on function public.agent_video_script_save(text, uuid, jsonb) to anon, authenticated, service_role;

-- 팀원이 멘트를 고치고 만들기: p = { says: [멘트, …(블록 순서 그대로)], facts: [[이름, 값]], cover: { name, tags: [..6], lines: [..3] } }
--  고칠 수 있는 것은 글뿐(컷 · 목소리 설정은 그대로). 공간 소개 멘트를 비우면 그 장면은 빠진다. 고친 멘트의 읽는 말은 맥이 다시 만든다
create or replace function public.video_script_confirm(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_job public.video_edit_jobs; v_blocks jsonb := '[]'::jsonb; v_block jsonb; v_say text; v_i int := 0; v_space int := 0;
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
  update public.video_edit_jobs set status = '대기', script_ok_at = now(), script_ok_by = auth.uid(),
    plan = v_job.plan || jsonb_build_object('blocks', v_blocks, 'cover', coalesce(v_job.plan->'cover', '{}'::jsonb)
      || jsonb_build_object('name', btrim(p->'cover'->>'name'), 'tags', p->'cover'->'tags', 'lines', p->'cover'->'lines'))
   where id = p_id;
end $$;
revoke all on function public.video_script_confirm(uuid, jsonb) from public, anon;
grant execute on function public.video_script_confirm(uuid, jsonb) to authenticated;

-- 멘트를 보고 그만두기도 할 수 있게
create or replace function public.video_edit_cancel(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.video_edit_jobs set status = '취소', finished_at = now()
   where id = p_id and status in ('대기', '멘트 확인')
     and (created_by = auth.uid() or public.is_admin());
  if not found then raise exception '취소할 수 있는 요청이 아닙니다 (이미 편집을 시작했거나 내 요청이 아님).'; end if;
end $$;

-- 표지 미리보기(JPEG)도 같은 보관함에 (previews/<요청>.jpg)
update storage.buckets set allowed_mime_types = array['video/mp4', 'image/jpeg'] where id = 'video-edits';
