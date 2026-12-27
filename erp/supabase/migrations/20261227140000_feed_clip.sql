-- 캐러셀의 한 장을 영상으로 (2026-12-27 · TREND NOW 2번째 장의 밈 영상)
-- ① 제작실 보관함이 MP4 를 받음 ② '배포하기'가 영상 한 장이 섞인 피드를 받음 ③ 드랍한 콘텐츠를 비울 때 그 영상도 함께
update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4'] where id = 'studio-photos';
drop policy if exists studio_photos_obj_insert on storage.objects;
create policy studio_photos_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'studio-photos' and (select public.is_active_member())
    and name ~ '^[0-9a-f-]{36}/([0-9a-f-]{36}(-orig)?\.(jpg|png|webp)|[0-9a-f-]{36}\.mp4)$');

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
revoke all on function public.reel_publish_begin(uuid, integer, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.reel_publish_begin(uuid, integer, uuid, jsonb) to service_role;

-- 서버 함수 review-sync 만: 일주일이 지난 것과 함께 지울 파일 (20261225020000 에 캐러셀 영상만 더함)
create or replace function public.content_drop_due()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.o), '[]'::jsonb) from (
    select jsonb_build_object('kind', d.kind, 'id', d.id, 'title', d.title, 'bucket', case d.kind when 'video' then 'video-edits' when 'studio' then 'studio-photos' when 'review' then 'review-files' end,
      'paths', coalesce(case d.kind
        when 'video' then (select jsonb_agg(distinct f.p) from public.video_edit_jobs j, unnest(array[j.preview_path, j.plan -> 'cover' ->> 'path', 'previews/' || j.id || '.jpg', 'previews/' || j.id || '-clips.mp4', 'previews/' || j.id || '-voice.m4a', 'previews/' || j.id || '-photos.jpg']) f (p)
          where j.id = d.id and f.p like 'previews/%' and not exists (select 1 from public.video_edit_jobs o where o.id <> j.id and (o.preview_path = f.p or strpos(o.plan::text, f.p) > 0)))
        when 'studio' then (select jsonb_agg(f.p) from (select h.path from public.studio_photos h where h.item_id = d.id union select i.doc -> 'film' ->> 'path' from public.studio_items i where i.id = d.id and i.doc -> 'film' ->> 'path' like d.id::text || '/%') f (p))
        when 'review' then (select jsonb_agg(h.path) from public.content_review_files h where h.review_id = d.id and h.path is not null) end, '[]'::jsonb),
      'result', case when d.kind = 'video' then (select j.result_path from public.video_edit_jobs j where j.id = d.id) end,
      'folder', case when d.kind = 'review' then (select r.drive_folder_id from public.content_reviews r where r.id = d.id and r.created_by is not null) end) as o
    from private.content_drops() d
    where d.drop_at <= now()
      and not (d.kind = 'video' and (exists (select 1 from public.content_reviews c where c.reel_job_id = d.id and c.status <> '내림')
        or exists (select 1 from public.video_edit_jobs k where k.parent_id = d.id and k.removed_at is null and k.status in ('대기', '편집 중', '멘트 확인'))))
      -- 원본 사진이 아직 드라이브로 옮겨지지 않은 콘텐츠는 옮겨진 뒤에
      and not (d.kind = 'studio' and exists (select 1 from public.studio_photos h where h.item_id = d.id and h.orig_path is not null))
      and not (d.kind = 'text' and exists (select 1 from private.growth_ig_publish p where p.item_id = d.id and p.state in ('started', 'published')))
    order by d.drop_at limit 10) x
$$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-feed-clip', '마케팅', 'PC', '검수자', '영상이 섞인 캐러셀이 인스타그램에 그대로 올라가는지',
   E'제작 첫 화면에서 밈 영상이 있는 TREND NOW 편을 엽니다.\n2번째 장이 영상으로 재생되는지 보고 ''확인하고 배포''를 누릅니다.\n올라간 뒤 인스타그램에서 옆으로 넘겨 봅니다.',
   '2번째 장에서 영상이 재생되고, 나머지 장은 순서대로 그림입니다.', '/review?s=make', '2026-12-27', 1292)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
