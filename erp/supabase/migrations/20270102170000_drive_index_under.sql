-- 드라이브에서 하위 폴더를 통째로 옮기거나 이름을 바꾸거나 빼면 그 안의 색인도 함께 (2027-01-02 검토에서 나온 것)
--  - 구글은 옮긴 폴더 하나만 알려 주고 그 안의 파일은 알려 주지 않음. 보통은 하루 한 번 전체 훑기가 고치지만
--    파일이 5만 개가 넘는 프로젝트는 훑지 않아(gdrive/scan.ts tooBig) 예전 자리가 계속 남았음
--  - 색인 표만 고침. 드라이브는 건드리지 않음 · 서버 함수만 부름
-- p_project 가 없으면(프로젝트 밖으로 나감 · 지움) 그 안의 줄을 뺌. 있으면 그 프로젝트와 새 경로로 고침
create or replace function public.drive_index_under(p_folder text, p_project uuid default null, p_path text default null) returns integer
language plpgsql volatile security invoker set search_path = '' as $$
declare n integer;
begin
  if p_project is null then
    with recursive under as (
      select d.id, d.mime_type from public.drive_index d where d.parent_id = p_folder and d.id <> p_folder
      union
      select d.id, d.mime_type from public.drive_index d join under u on d.parent_id = u.id where u.mime_type = 'application/vnd.google-apps.folder'
    )
    delete from public.drive_index d using under u where d.id = u.id;
  else
    with recursive under as (
      select d.id, d.name, d.mime_type, p_path as path, 1 as depth from public.drive_index d where d.parent_id = p_folder and d.id <> p_folder
      union all
      select d.id, d.name, d.mime_type, u.path || '/' || u.name, u.depth + 1
      from public.drive_index d join under u on d.parent_id = u.id where u.mime_type = 'application/vnd.google-apps.folder' and u.depth < 20
    )
    update public.drive_index d set project_id = p_project, path = u.path from under u
    where d.id = u.id and (d.project_id is distinct from p_project or d.path is distinct from u.path);
  end if;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.drive_index_under(text, uuid, text) from public, anon, authenticated;
grant execute on function public.drive_index_under(text, uuid, text) to service_role;
