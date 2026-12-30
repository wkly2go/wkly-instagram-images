-- 브랜드가 서면 인터뷰지에 올린 자료를 회사 드라이브에 자동 저장 (2026-12-26 · 드라이브 ↔ 인트라넷 연동 규칙의 남은 곳)
alter table public.sales_interview_files
  add column if not exists drive_file_id text,
  add column if not exists drive_url text,
  add column if not exists drive_tries integer not null default 0,
  add column if not exists drive_error text,
  add column if not exists drive_at timestamptz;

-- 서버 함수가 할 일 (서비스 계정만) · 올린 뒤 30분은 브랜드가 지우고 다시 올릴 수 있게 기다림 · 5번 실패하면 하루에 한 번만
create or replace function public.interview_files_drive_queue(p_limit integer default 5)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(q), '[]'::jsonb) from (
    select f.id, f.path, f.name, f.mime, f.created_at, i.brand, f.drive_tries as tries
      from public.sales_interview_files f
      join public.sales_interviews i on i.id = f.interview_id
     where f.drive_file_id is null
       and f.created_at < now() - interval '30 minutes'
       and (f.drive_tries < 5 or f.drive_at < now() - interval '1 day')
     order by f.created_at
     limit least(greatest(coalesce(p_limit, 5), 1), 10)
  ) q
$$;
revoke all on function public.interview_files_drive_queue(integer) from public, anon, authenticated;
grant execute on function public.interview_files_drive_queue(integer) to service_role;

create or replace function private.interview_files_drive_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if jsonb_array_length(public.interview_files_drive_queue(1)) = 0 then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/interview-files-drive',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
end $$;
revoke all on function private.interview_files_drive_tick() from public, anon, authenticated;
select cron.schedule('interview_files_drive', '3,13,23,33,43,53 * * * *', 'select private.interview_files_drive_tick()');

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('interview-drive', '제작실 · 인터뷰', 'PC', '누구나', '브랜드가 올린 인터뷰 자료가 드라이브에 저절로 저장되는지', E'인터뷰지 주소(/i/…)를 열어 시험 파일을 하나 올립니다.\n1시간쯤 뒤 그 인터뷰의 ''브랜드가 올린 자료''를 봅니다.', '파일 옆에 ''드라이브''가 보이고, 회사 자료실 (인트라넷) › 더위클리 › 자료 › 인터뷰 자료 › 브랜드 폴더에 파일이 있습니다.', '/review', '2026-12-26', 1332)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
