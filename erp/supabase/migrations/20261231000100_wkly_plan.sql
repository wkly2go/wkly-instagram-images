-- 한정된 경로의 기획서만 가져오는 수신 작업. 기존 10분 주기 발신 예약에 하루 한 번 확인을 더한다.
create or replace function private.wkly_plan_due()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_settings where key = 'company_drive_folder'
    and jsonb_typeof(value) = 'string' and (value #>> '{}') ~ '^[A-Za-z0-9_-]{10,200}$')
    and exists (select 1 from storage.buckets where id = 'company-files' and public is false)
    and not exists (select 1 from public.app_settings where key = 'wkly_plan_poll'
      and updated_at > now() - interval '1 day')
$$;
revoke all on function private.wkly_plan_due() from public, anon, authenticated;

create or replace function public.wkly_plan_claim()
returns text language plpgsql security definer set search_path = '' as $$
begin
  if not private.wkly_plan_due() then return null; end if;
  insert into public.app_settings as s (key, value, updated_at)
    values ('wkly_plan_poll', '"checking"'::jsonb, now())
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
    where s.updated_at <= now() - interval '1 day';
  if not found then return null; end if;
  return (select value #>> '{}' from public.app_settings where key = 'company_drive_folder');
end $$;
revoke all on function public.wkly_plan_claim() from public, anon, authenticated;
grant execute on function public.wkly_plan_claim() to service_role;

-- 파일을 내려받기 전에는 원본 ID만 검사한다. 자료실에서 삭제·교체해도 같은 ID는 재등록하지 않는다.
create or replace function public.wkly_plan_register(p_root text, p_file text, p_hash text default null, p_size bigint default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  receipt text := 'wkly_plan_received_' || p_file;
  path text := 'team/wkly-plan/' || p_file || '-' || p_hash || '.pdf';
  outcome text := 'present';
begin
  if coalesce(p_file, '') !~ '^[A-Za-z0-9_-]{10,200}$' or coalesce(p_root, '') !~ '^[A-Za-z0-9_-]{10,200}$'
    or not exists (select 1 from public.app_settings where key = 'company_drive_folder' and value = to_jsonb(p_root))
    or not exists (select 1 from storage.buckets where id = 'company-files' and public is false)
    then raise exception '회사 자료실을 확인하세요.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(receipt, 0));
  if exists (select 1 from public.app_settings where key = receipt) then return outcome; end if;
  if not exists (select 1 from public.company_docs where drive_file_id = p_file) then
    if p_hash is null and p_size is null then return 'ready'; end if;
    if coalesce(p_hash,'') !~ '^[a-f0-9]{64}$' or coalesce(p_size,0) not between 5 and 16777216
      or not exists (select 1 from storage.objects o where o.bucket_id = 'company-files' and o.name = path
        and o.metadata->>'mimetype' = 'application/pdf' and o.metadata->>'size' = p_size::text)
      then raise exception '기획서 사본을 확인하세요.'; end if;
    insert into public.company_docs (company, kind, category, title, file_path, file_name, file_size, mime,
      admin_only, drive_file_id, drive_url, drive_at)
    values ('더위클리', '자료', '기획서', '더위클리 90일 편집 계획', path, 'WKLY-90Days.pdf', p_size, 'application/pdf',
      false, p_file, 'https://drive.google.com/file/d/' || p_file || '/view', now());
    outcome := 'imported';
  end if;
  insert into public.app_settings (key, value) values (receipt, to_jsonb(outcome));
  return outcome;
end $$;
revoke all on function public.wkly_plan_register(text,text,text,bigint) from public, anon, authenticated;
grant execute on function public.wkly_plan_register(text,text,text,bigint) to service_role;

-- 기존 발신 큐 네 곳과 호출 주소·인증은 그대로 둔다. 수신만 필요한 날에도 호출한다.
create or replace function private.drive_auto_save_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if jsonb_array_length(public.interview_files_drive_queue(1)) = 0
     and jsonb_array_length(public.board_images_drive_queue(1)) = 0
     and jsonb_array_length(public.company_docs_drive_queue(1)) = 0
     and jsonb_array_length(public.mail_files_drive_queue(1)) = 0
     and not private.wkly_plan_due() then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/drive-auto-save',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
end $$;
revoke all on function private.drive_auto_save_tick() from public, anon, authenticated;
