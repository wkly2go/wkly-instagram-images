-- 릴스를 AI 없이 (2026-12-30 대표 '인트라넷의 ai 사용을 최소한으로 만들어')
-- 1) AI 로 방문객 얼굴을 다시 확인하지 못한 릴스는 사람이 영상을 보고 확인해야 배포된다 (화면의 네모 칸 하나 · 서버가 다시 확인)
-- 2) 저절로 만든 릴스가 멘트를 기다리면 검수자에게 알린다 (만든 사람이 없어 아무에게도 알림이 가지 않던 것)
-- 3) 만들다 실패한 요청도 확인한 멘트가 남아 있으면 '지난 글로 다시 만들기'
-- 멘트 채우기 · AI 를 못 쓸 때 직접 쓰기로 바꾸기는 서버 함수 video-worker 에 있다. 저절로 승인하거나 올리는 길은 없다.

set local lock_timeout = '3s';
alter table public.video_edit_jobs add column if not exists faces_ok_at timestamptz;
alter table public.video_edit_jobs add column if not exists faces_ok_by uuid references public.profiles(id) on delete set null;
-- 팀원이 요청을 넣을 때 얼굴 확인을 미리 적어 두지 못하게 (앞의 조건은 그대로)
alter policy video_edit_jobs_insert on public.video_edit_jobs with check ((select public.is_active_member()) and created_by = (select auth.uid()) and status = '대기' and worker is null and plan is null
  and result_path is null and preview_path is null and script_ok_at is null and script_ok_by is null and faces_ok_at is null and faces_ok_by is null);

-- 이 규칙이 생기기 전에 승인한 것(이미 시각을 정해 둔 편)은 막지 않는다. 다시 적용해도 처음 적은 때 그대로
insert into public.app_settings (key, value) values ('reel_faces_rule', jsonb_build_object('since', now())) on conflict (key) do nothing;

/* 배포 전에 사람이 얼굴을 확인해야 하는 릴스인가: 직접 쓴 것이거나, 맥이 '얼굴을 다시 확인하지 못했다'고 적은 것 (화면 reelPublish.ts facesOpen 과 같은 규칙).
   확인은 그 완성본이 만들어진 뒤의 것만 친다 */
create or replace function private.reel_faces_open(p_review uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.content_reviews r join public.video_edit_jobs j on j.id = r.reel_job_id
    where r.id = p_review
      and (j.look ->> 'manual' = 'true' or position('방문객 얼굴이 남았는지 다시 확인하지 못했습니다' in concat(j.plan ->> 'voice_note', ' ', j.plan ->> 'research_note')) > 0)
      and not coalesce(j.faces_ok_at >= coalesce(j.finished_at, j.created_at), false)
      and coalesce(r.decided_at >= (select (s.value ->> 'since')::timestamptz from public.app_settings s where s.key = 'reel_faces_rule'), true))
$$;
revoke all on function private.reel_faces_open(uuid) from public, anon, authenticated;

create or replace function public.video_faces_ok(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '검수자만 확인할 수 있습니다.' using errcode = '42501'; end if;
  update public.video_edit_jobs set faces_ok_at = now(), faces_ok_by = (select auth.uid()) where id = p_id and status = '완료' and removed_at is null;
  if not found then raise exception '완성된 릴스가 아닙니다.' using errcode = '22023'; end if;
end $$;
revoke all on function public.video_faces_ok(uuid) from public, anon;
grant execute on function public.video_faces_ok(uuid) to authenticated, service_role;

create or replace function public.reel_publish_begin(p_review uuid, p_version integer, p_user uuid, p_posts jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.content_reviews; f public.content_review_files; v_files jsonb; v_drives text[]; v_n integer; v_posts jsonb;
begin
  if not private.review_is_reviewer(p_user) then raise exception '검수자만 올릴 수 있습니다.' using errcode = '42501'; end if;
  select * into r from public.content_reviews where id = p_review and removed_at is null for update;
  if not found or r.kind not in ('릴스', '피드') or r.status not in ('승인', '게시함') then raise exception '승인된 릴스와 피드만 올릴 수 있습니다.' using errcode = '22023'; end if;
  if r.version <> p_version then raise exception '그사이 고친 버전이 올라왔습니다. 화면을 새로 고쳐 주세요.' using errcode = '40001'; end if;
  -- 이 단추 없이 사람이 이미 올린 것은 다시 올리지 않는다
  if r.status = '게시함' and not exists (select 1 from public.reel_posts p where p.review_id = r.id) then raise exception '이미 게시한 콘텐츠입니다.' using errcode = '22023'; end if;
  select count(*), array_agg(x.drive_file_id), jsonb_agg(jsonb_build_object('drive', x.drive_file_id, 'name', x.name, 'mime', x.mime) order by x.sort, x.name) into v_n, v_drives, v_files
    from public.content_review_files x where x.review_id = r.id and x.version = r.version;
  if private.reel_faces_open(r.id) then raise exception '방문객 얼굴이 모두 가려졌는지 영상을 보고 확인해 주세요. 확인 칸을 누르면 올릴 수 있습니다.' using errcode = '22023'; end if;
  if r.kind = '릴스' then
    if v_n <> 1 then raise exception '영상 하나짜리 릴스만 올릴 수 있습니다.' using errcode = '22023'; end if;
    select * into f from public.content_review_files x where x.review_id = r.id and x.version = r.version;
    if f.mime <> 'video/mp4' or f.drive_file_id is null then raise exception '드라이브에 원본 영상이 아직 없습니다. 10분쯤 뒤에 다시 눌러 주세요.' using errcode = '22023'; end if;
  else
    -- 피드: 1~20장을 순서대로, 인스타그램에만. 영상은 한 장까지, 사진이 한 장은 있어야 함 (화면 publishTo 와 같은 규칙)
    if v_n not between 1 and 20 or exists (select 1 from public.content_review_files x where x.review_id = r.id and x.version = r.version and x.mime not in ('image/jpeg', 'image/png', 'video/mp4'))
      or (select count(*) from public.content_review_files x where x.review_id = r.id and x.version = r.version and x.mime = 'video/mp4') > least(1, v_n - 1) then
      raise exception '사진(JPG · PNG) 1장부터 20장까지, 영상은 그 가운데 한 장까지만 올릴 수 있습니다.' using errcode = '22023'; end if;
    if array_position(v_drives, null) is not null then raise exception '드라이브에 원본 사진이 아직 없습니다. 10분쯤 뒤에 다시 눌러 주세요.' using errcode = '22023'; end if;
  end if;
  if coalesce(jsonb_typeof(p_posts), '') <> 'array' or jsonb_array_length(p_posts) not between 1 and 3 then raise exception '올릴 채널을 골라 주세요.' using errcode = '22023'; end if;
  if r.kind = '피드' and exists (select 1 from jsonb_array_elements(p_posts) x where x ->> 'service' is distinct from 'instagram') then raise exception '피드는 인스타그램에만 올릴 수 있습니다.' using errcode = '22023'; end if;
  -- 파일을 옮기다 멈춘 것은 올라간 것이 없으니 실패로 돌린다
  update public.reel_posts set status = '실패', error = '파일을 옮기다 멈췄습니다.', updated_at = now() where review_id = r.id and status = '준비' and updated_at < now() - interval '15 minutes';
  -- 같은 원본 파일을 다른 항목으로 이미 올린 채널도 막는다
  if exists (select 1 from jsonb_array_elements(p_posts) x join public.reel_posts p on p.service = x ->> 'service' and p.status <> '실패'
      where p.review_id = r.id or exists (select 1 from public.content_review_files o where o.review_id = p.review_id and o.version = p.version and o.drive_file_id = any(v_drives))) then
    raise exception '이미 올렸거나 올리는 중인 채널이 있습니다.' using errcode = '23505'; end if;
  with made as (
    insert into public.reel_posts (review_id, version, service, via, account, body, title, due_at, created_by)
    select r.id, r.version, x ->> 'service', coalesce(x ->> 'via', 'buffer'), left(coalesce(x ->> 'account', ''), 100), coalesce(x ->> 'body', ''), coalesce(x ->> 'title', ''), nullif(x ->> 'at', '')::timestamptz, p_user from jsonb_array_elements(p_posts) x
    returning id, service)
  select jsonb_object_agg(service, id) into v_posts from made;
  return jsonb_build_object('posts', v_posts, 'kind', r.kind, 'files', v_files, 'drive', f.drive_file_id, 'name', f.name, 'title', r.title);
end $$;

create or replace function public.auto_slot_approve(p_id uuid, p_review uuid, p_caption text, p_title text, p_services text[])
returns void language plpgsql security definer set search_path = '' as $$
declare s public.auto_slots; r public.content_reviews; v_now timestamp := now() at time zone 'Asia/Seoul';
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '검수자만 배포할 수 있습니다.' using errcode = '42501'; end if;
  select * into s from public.auto_slots where id = p_id for update;
  if s.id is null or s.status not in ('확인 대기', '실패') then raise exception '이미 정했거나 아직 준비되지 않은 자리입니다. 새로고침해 주세요.' using errcode = '55000'; end if;
  if s.day < v_now::date then raise exception '날짜가 지난 자리입니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_review and removed_at is null;
  if r.id is null or r.status <> '승인' or not (r.reel_job_id is not distinct from s.job_id and s.job_id is not null
      or exists (select 1 from public.studio_items i where i.id = s.studio_id and i.review_id = r.id)) then raise exception '검수에서 승인된 이 콘텐츠만 배포할 수 있습니다.' using errcode = '22023'; end if;
  if private.reel_faces_open(r.id) then raise exception '방문객 얼굴이 모두 가려졌는지 영상을 보고 확인해 주세요. 확인 칸을 누르면 올릴 수 있습니다.' using errcode = '22023'; end if;
  if exists (select 1 from public.reel_posts p where p.review_id = r.id and p.status <> '실패') then raise exception '이미 올렸거나 올리는 중인 콘텐츠입니다.' using errcode = '23505'; end if;
  if coalesce(cardinality(p_services), 0) = 0 or not p_services <@ array['instagram', 'youtube', 'tiktok'] or (r.kind = '피드' and p_services <> array['instagram']) then raise exception '올릴 채널을 확인해 주세요.' using errcode = '22023'; end if;
  update public.auto_slots set status = '승인', review_id = r.id, caption = left(coalesce(p_caption, ''), 5000), yt_title = left(coalesce(p_title, ''), 100), services = p_services, tries = 0, wait = '{}',
    approved_by = (select auth.uid()), approved_at = now(), updated_at = now() where id = p_id;
end $$;

revoke all on function public.reel_publish_begin(uuid, integer, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.reel_publish_begin(uuid, integer, uuid, jsonb) to service_role;
revoke all on function public.auto_slot_approve(uuid, uuid, text, text, text[]) from public, anon;
grant execute on function public.auto_slot_approve(uuid, uuid, text, text, text[]) to authenticated, service_role;

create or replace function public.agent_video_script_save(p_token text, p_id uuid, p_plan jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_job public.video_edit_jobs;
begin
  perform private.video_worker_check(p_token);
  if coalesce(jsonb_typeof(p_plan->'blocks'), '') <> 'array' or length(p_plan::text) > 60000 then raise exception '지시서 형식이 맞지 않습니다.'; end if;
  update public.video_edit_jobs set status = '멘트 확인', plan = p_plan, worker = null, claimed_at = null
   where id = p_id and status = '편집 중' and review_script and script_ok_at is null returning * into v_job;
  if not found then raise exception '멘트를 기다리는 요청이 아닙니다.'; end if;
  if v_job.created_by is not null then
    perform public.notify(v_job.created_by, '시스템', '릴스 멘트 확인', v_job.title, '/ads?tab=video');
  else
    -- 저절로 만든 릴스: 검수자에게. 급한 알림이 아니라 '아침 알림' 한 통에 모인다 (제목을 '릴스 멘트 확인'으로 바꾸면 편마다 바로 울림)
    perform public.notify(p.id, '시스템', '멘트를 기다리는 릴스', v_job.title || E'\n빈 장면만 적고 ''이대로 만들기''를 누르면 완성됩니다.', '/review?m=video&reel=' || v_job.id)
      from public.profiles p, public.content_review_roles r
     where p.active and not p.is_agent
       and case when exists (select 1 from public.profiles x where x.active and x.id = any (r.reviewers)) then p.id = any (r.reviewers) else p.role = 'admin' end;
  end if;
end $$;

create or replace function public.video_edit_again(p_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_job public.video_edit_jobs; v_plan jsonb; v_new uuid; v_ready boolean;
begin
  if not public.is_active_member() then raise exception '팀원만 할 수 있습니다.' using errcode = '42501'; end if;
  -- 만들다 실패했어도 사람이 확인한 멘트가 있으면 그 글로 다시 만든다 (AI 를 부르지 않음)
  select * into v_job from public.video_edit_jobs where id = p_id and (status = '완료' or (status = '실패' and script_ok_at is not null and plan is not null)) and removed_at is null for update;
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

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('reel-manual', '마케팅', 'PC', '누구나', '릴스를 AI 없이 직접 써서 만들기',
   E'콘텐츠 제작실 › 릴스에서 촬영 폴더를 고르고 ''직접 쓰기 (AI 안 씀)''가 골라진 채로 ''편집 요청''을 누릅니다.\n''멘트 확인'' 알림이 오면 ''멘트 쓰기''를 눌러 채워진 이름과 날짜가 맞는지 보고, 빈 장면을 적고 컷을 바꿉니다.\n한 장면을 비워 둔 채 ''이대로 만들기''를 눌러 보고, 다 적은 뒤 다시 누릅니다.\n완성본의 ''배포하기''를 눌러 방문객 얼굴을 확인하는 칸이 나오는지 봅니다(올리지 않고 닫습니다).',
   '비운 장면이 있으면 몇 번 장면인지 알려 주고 만들지 않습니다. 얼굴 확인 칸을 누르기 전에는 올리기 단추가 눌리지 않습니다.', '/review?m=video', '2026-12-30', 1350)
on conflict (key) do update set title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path;
