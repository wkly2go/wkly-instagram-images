-- 프로젝트 드라이브 폴더 구조를 화면에 (2027-01-02 대표 '폴더 내부 구조도 인트라넷과 연동되게 만들어')
--  - 파일이 4만 개인 프로젝트가 있어 목록을 받아 세지 않고 서버가 폴더 둘(첫째 · 둘째)마다 센 것만 줌
--  - 어느 폴더가 어느 자리인지는 여기서 정하지 않음 → drive-upload/projectFolders.ts 한 곳
--  - 숨김 · 참고 자료는 화면 규칙(lib/gdrive.ts isHiddenName · isReferencePath)과 같게 뺌 · 폴더를 접는 법(NFC · 빈칸)은 두 함수가 같아야 함
-- 읽기만 · 부른 사람의 권한 그대로(security invoker)
create or replace function public.project_folder_counts(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with mail as materialized (
    select drive_file_id as id from public.mail_files where project_ids @> array[p_project]
  ), item as materialized (
    select d.id, d.name, d.mime_type, d.modified_at, d.mime_type is not distinct from 'application/vnd.google-apps.folder' as is_dir,
      replace(normalize(split_part(coalesce(d.path, ''), '/', 1), NFC), ' ', '') as a,
      replace(normalize(split_part(coalesce(d.path, ''), '/', 2), NFC), ' ', '') as b,
      coalesce(d.path, '') as path
    from public.drive_index d
    where d.project_id = p_project
      and d.name !~* '^(\.|(thumbs\.db|desktop\.ini|icon\r?)\s*$)'
      and normalize(coalesce(d.path, '') || '/' || d.name, NFC) !~* '(참고|레퍼런스|reference)'
  ), counted as (
    select a, b, count(*) as files,
      count(*) filter (where mime_type is distinct from 'application/vnd.google-apps.shortcut' and id not in (select m.id from mail m where m.id is not null)) as own,
      count(*) filter (where coalesce(mime_type, '') !~ '^(image|video)/') as docs,
      max(modified_at) as latest
    from item where not is_dir group by a, b
  ), dirs as (
    -- 첫째 폴더는 (이름, ''), 둘째 폴더는 (첫째, 이름)
    select case when path = '' then replace(normalize(name, NFC), ' ', '') else a end as a,
      case when path = '' then '' else replace(normalize(name, NFC), ' ', '') end as b, min(id) as folder
    from item where is_dir and position('/' in path) = 0 group by 1, 2
  )
  select jsonb_build_object(
    'mail', (select count(*) from mail),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('a', coalesce(c.a, d.a), 'b', coalesce(c.b, d.b), 'files', coalesce(c.files, 0), 'own', coalesce(c.own, 0),
      'docs', coalesce(c.docs, 0), 'latest', c.latest, 'folder', d.folder) order by coalesce(c.a, d.a), coalesce(c.b, d.b))
      from counted c full join dirs d on d.a = c.a and d.b = c.b), '[]'::jsonb))
$$;
revoke all on function public.project_folder_counts(uuid) from public, anon;
grant execute on function public.project_folder_counts(uuid) to authenticated;

-- 한 자리의 파일(최근 고친 순 200개) — p_keys 는 위 함수가 준 'a/b' · p_only: all | own(수신방에 있는 것 빼고) | docs(사진 · 영상 빼고)
create or replace function public.project_folder_files(p_project uuid, p_keys text[], p_only text default 'all') returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x.modified_at desc nulls last, x.id), '[]'::jsonb) from (
    select d.id, d.project_id, d.name, d.mime_type, d.parent_id, d.path, d.url, d.icon_url, d.size, d.modified_at, d.modified_by
    from public.drive_index d
    where d.project_id = p_project
      and d.mime_type is distinct from 'application/vnd.google-apps.folder'
      and replace(normalize(split_part(coalesce(d.path, ''), '/', 1), NFC), ' ', '') || '/' || replace(normalize(split_part(coalesce(d.path, ''), '/', 2), NFC), ' ', '') = any (p_keys)
      and d.name !~* '^(\.|(thumbs\.db|desktop\.ini|icon\r?)\s*$)'
      and normalize(coalesce(d.path, '') || '/' || d.name, NFC) !~* '(참고|레퍼런스|reference)'
      and (p_only <> 'docs' or coalesce(d.mime_type, '') !~ '^(image|video)/')
      and (p_only <> 'own' or (d.mime_type is distinct from 'application/vnd.google-apps.shortcut'
        and not exists (select 1 from public.mail_files m where m.drive_file_id = d.id and m.project_ids @> array[p_project])))
    order by d.modified_at desc nulls last, d.id limit 200) x
$$;
revoke all on function public.project_folder_files(uuid, text[], text) from public, anon;
grant execute on function public.project_folder_files(uuid, text[], text) to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('project-folders', '드라이브 · 문서', 'PC', '누구나', '프로젝트 화면의 폴더 칸에서 드라이브로 올라가는지',
   E'프로젝트를 하나 열고 ''드라이브''로 갑니다.\n''도면'' 줄의 ''올리기''를 눌러 파일 하나를 고릅니다.\n''도면'' 줄을 눌러 펼칩니다.\n오른쪽 끝의 드라이브 열기 단추를 눌러 봅니다.',
   '올린 파일이 도면 줄에 바로 보이고, 드라이브의 02.성과물 › 01.도면 폴더에도 같은 파일이 있습니다.', '/projects', '2027-01-02', 1120)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
