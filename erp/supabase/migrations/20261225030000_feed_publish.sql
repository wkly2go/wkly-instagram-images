-- 캐러셀 · 카드도 '배포하기' (2026-12-24 대표 '이제부터는 제작실에서 제작하고 배포할거야')
--  승인한 '피드' 항목의 사진을 순서대로 인스타그램 게시물 하나로 올린다(서버 함수 reel-publish · Buffer). 릴스 규칙은 20261224080000 그대로
--  검수자가 누를 때만, 한 번만. 저절로 올리는 예약은 없다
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
  select count(*), array_agg(x.drive_file_id), jsonb_agg(jsonb_build_object('drive', x.drive_file_id, 'name', x.name) order by x.sort, x.name) into v_n, v_drives, v_files
    from public.content_review_files x where x.review_id = r.id and x.version = r.version;
  if r.kind = '릴스' then
    if v_n <> 1 then raise exception '영상 하나짜리 릴스만 올릴 수 있습니다.' using errcode = '22023'; end if;
    select * into f from public.content_review_files x where x.review_id = r.id and x.version = r.version;
    if f.mime <> 'video/mp4' or f.drive_file_id is null then raise exception '드라이브에 원본 영상이 아직 없습니다. 10분쯤 뒤에 다시 눌러 주세요.' using errcode = '22023'; end if;
  else
    -- 피드: 사진 1~20장을 순서대로, 인스타그램에만
    if v_n not between 1 and 20 or exists (select 1 from public.content_review_files x where x.review_id = r.id and x.version = r.version and x.mime not in ('image/jpeg', 'image/png')) then
      raise exception '사진(JPG · PNG) 1장부터 20장까지만 올릴 수 있습니다.' using errcode = '22023'; end if;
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

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-feed-publish', '마케팅', 'PC', '검수자', '캐러셀이 인스타그램에 한 번에 올라가는지',
   E'콘텐츠 제작실 › 검수에서 실제로 올릴 캐러셀을 열고 승인합니다.\n''배포하기''를 누르고 사진 수와 글을 확인합니다.\n''인스타그램에 올리기''를 누르고 몇 분 뒤 게시물 주소를 엽니다.',
   '사진이 만든 순서대로 한 게시물에 들어 있고, 목록에 ''배포완료''와 링크가 보입니다.', '/review', '2026-12-25', 1277)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
