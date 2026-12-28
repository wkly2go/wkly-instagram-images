-- 현장 사진 탭을 빠르게 (2026-12-28 대표 '사진 탭 빠르게 고치기')
--  - 사진이 18,771장 · 폴더가 3,437개인 프로젝트는 사진 정보를 1,000장씩 20번 넘게 나눠 받아 늦게 열렸음
--  - 폴더마다 몇 장인지만 서버가 세어 한 번에 주고, 사진 목록은 그 폴더를 열 때만 받음(drive_index_parent_idx)
--  - 줄로 돌려주면 서버가 1,000줄에서 말없이 자르므로 한 덩어리(jsonb)로 줌
--  - 폴더를 고르는 낱말과 '숨김 · 참고 자료'는 화면 규칙(lib/fieldPhotos.ts · lib/gdrive.ts)과 같아야 함 — 시험 site-photo-folders-db 가 견줌
--  - 휴대폰 촬영 기록(최근 30묶음 · 화면이 받는 것과 같은 묶음)에 있는 파일은 폴더 쪽에서 뺌(두 번 보이지 않게)
--  - '<YYMMDD>_현장사진' 폴더는 그날 묶음에 합쳐야 해서 파일도 함께 줌
-- 읽기만 · 부른 사람의 권한 그대로(security invoker)
create or replace function public.site_photo_folders(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with recorded as materialized (
    select f->>'id' as id
    from (select files from public.field_uploads where project_id = p_project order by created_at desc limit 30) u
    cross join lateral jsonb_array_elements(case when jsonb_typeof(u.files) = 'array' then u.files else '[]'::jsonb end) f
    where f->>'id' is not null
  ), counted as materialized (
    -- 폴더 하나는 한 줄: 드라이브에서 폴더 이름을 바꾸면 예전 파일의 경로는 하루 한 번 훑을 때까지 옛 이름이라, 가장 나중에 맞춘 경로를 씀
    select parent_id, (array_agg(path order by synced_at desc, id))[1] as path,
      count(*) filter (where mime_type like 'image/%') as images,
      count(*) filter (where mime_type like 'video/%') as videos,
      max(modified_at) as latest
    from public.drive_index
    where project_id = p_project and parent_id is not null
      and (mime_type like 'image/%' or mime_type like 'video/%')
      and name not like '.%' and name !~* '(참고|레퍼런스|reference)'
      and id not in (select id from recorded)
    group by parent_id
  ), named as materialized (
    select parent_id, normalize(path, NFC) as path, images, videos, latest from counted
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.parent_id, 'path', n.path, 'images', n.images, 'videos', n.videos, 'latest', n.latest,
    'files', case when n.path ~ '(^|/)[0-9]{6}_현장사진$' then (
      select jsonb_agg(jsonb_build_object('id', d.id, 'name', normalize(d.name, NFC), 'mime', d.mime_type, 'size', coalesce(d.size, 0)) order by d.name, d.id)
      from public.drive_index d
      where d.parent_id = n.parent_id and d.project_id = p_project
        and (d.mime_type like 'image/%' or d.mime_type like 'video/%')
        and d.name not like '.%' and d.name !~* '(참고|레퍼런스|reference)'
    ) end
  )), '[]'::jsonb)
  from named n
  where n.path ~ '(현장|준공|실측|시공)' and n.path !~* '(참고|레퍼런스|reference)'
$$;
revoke all on function public.site_photo_folders(uuid) from public, anon;
grant execute on function public.site_photo_folders(uuid) to authenticated;
