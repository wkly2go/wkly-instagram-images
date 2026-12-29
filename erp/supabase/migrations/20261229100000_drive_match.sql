-- 인트라넷 ↔ 구글 드라이브 맞추기 (2026-12-29 대표 지시 '인트라넷과 구글 드라이브 맞춰')
--  ① 회사 자료실 자료 가운데 드라이브 사본이 없는 것을 서버가 저절로 올림 (함수 drive-auto-save · '관리자만 보기'는 올리지 않음)
--  ② 이미 프로젝트 현장사진 폴더 안에 있는 묶음의 표시(in_project)를 바로잡음
alter table public.company_docs
  add column if not exists drive_tries integer not null default 0,
  add column if not exists drive_error text,
  add column if not exists drive_at timestamptz;

create or replace function public.company_docs_drive_queue(p_limit integer default 2)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(q), '[]'::jsonb) from (
    select d.id, d.file_path as path, d.file_name as name, d.mime, d.file_size as size, d.company, d.kind, d.category, d.drive_tries as tries
      from public.company_docs d
     where d.drive_file_id is null
       and not d.admin_only
       and coalesce(d.file_size, 0) > 0
       -- 화면이 올리는 중일 수 있어 30분 기다림
       and greatest(d.created_at, d.updated_at) < now() - interval '30 minutes'
       and (d.drive_tries < 5 or d.drive_at < now() - interval '1 day')
     order by d.created_at
     limit least(greatest(coalesce(p_limit, 2), 1), 5)
  ) q
$$;
revoke all on function public.company_docs_drive_queue(integer) from public, anon, authenticated;
grant execute on function public.company_docs_drive_queue(integer) to service_role;

create or replace function private.drive_auto_save_tick()
returns bigint language plpgsql security definer set search_path to '' as $$
declare v_key text;
begin
  if jsonb_array_length(public.interview_files_drive_queue(1)) = 0
     and jsonb_array_length(public.board_images_drive_queue(1)) = 0
     and jsonb_array_length(public.company_docs_drive_queue(1)) = 0 then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/drive-auto-save',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
end $$;

update public.field_uploads f set in_project = true, updated_at = now()
 where not f.in_project and f.project_id is not null
   and exists (select 1 from public.drive_index d where d.id = f.folder_id and d.project_id = f.project_id and d.path like '03.현장일보/01.현장사진%');
