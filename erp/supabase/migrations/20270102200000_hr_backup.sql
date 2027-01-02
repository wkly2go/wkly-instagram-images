-- 인사 서류 자동 백업: 대표 개인 드라이브로만 (2027-01-02 대표 '인트라넷과 연동하는 2027년도 폴더를 만들어서 백업하고' · '대표 드라이브로')
--  회사 드라이브(여러 사람이 함께 쓰는 계정)에는 넣지 않는다. 구글 권한은 drive.file(인트라넷이 올린 것만) 하나
--  열쇠는 금고에만, 연결 정보와 기록은 서버 권한으로만 읽음. 인트라넷에서 지워도 백업은 지우지 않음
create table if not exists public.hr_backup_link (
  one boolean primary key default true check (one),
  client_id text check (client_id is null or client_id ~ '^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$'),
  account text, connected_at timestamptz, folders jsonb not null default '{}', ran_at timestamptz, last_error text
);
create table if not exists public.hr_backups (
  key text primary key check (key ~ '^(doc|pay|edu):[0-9a-f-]{36}(:[0-9]+)?$'),
  file_id text, tries int not null default 0, last_error text, updated_at timestamptz not null default now()
);
alter table public.hr_backup_link enable row level security;
alter table public.hr_backups enable row level security;
revoke all on public.hr_backup_link, public.hr_backups from public, anon, authenticated;
grant all on public.hr_backup_link, public.hr_backups to service_role;
insert into public.hr_backup_link (one) values (true) on conflict do nothing;

create or replace function public.hr_backup_secret_get(p_name text) returns text language sql stable security definer set search_path to '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_name and p_name in ('HR_BACKUP_CLIENT_SECRET', 'HR_BACKUP_REFRESH_TOKEN', 'GDRIVE_SYNC_KEY') limit 1
$$;
create or replace function public.hr_backup_secret_set(p_name text, p_value text) returns void language plpgsql security definer set search_path to '' as $$
declare v_id uuid;
begin
  if p_name not in ('HR_BACKUP_CLIENT_SECRET', 'HR_BACKUP_REFRESH_TOKEN') then raise exception 'not allowed'; end if;
  select id into v_id from vault.secrets where name = p_name;
  if v_id is null then perform vault.create_secret(p_value, p_name, '인사 서류 백업 (hr-backup 함수)'); else perform vault.update_secret(v_id, p_value); end if;
end $$;

-- 아직 백업하지 않은 것 (보낸 급여명세서는 보낸 판마다 하나씩 · 실패는 다섯 번까지 바로, 그 뒤는 하루 한 번)
create or replace function private.hr_backup_todo() returns table (key text, kind text, company text, year text, at timestamptz, data jsonb) language sql stable security definer set search_path to '' as $$
  select q.key, q.kind, q.company, q.year, q.at, q.data from (
    select 'doc:' || d.id as key, 'doc' as kind, d.company, to_char(coalesce(d.starts_on, (d.created_at at time zone 'Asia/Seoul')::date), 'YYYY') as year, d.created_at as at,
      jsonb_build_object('person', d.person, 'kind', d.kind, 'title', d.title, 'path', d.file_path, 'file', d.file_name, 'size', d.file_size, 'mime', d.mime) as data from public.hr_docs d
    union all
    select 'pay:' || p.id || ':' || floor(extract(epoch from p.sent_at) * 1000)::bigint, 'pay', p.company, left(p.month, 4), p.sent_at, p.sent from public.payslips p where p.sent is not null
    union all
    select 'edu:' || t.id, 'edu', t.company, to_char(t.done_on, 'YYYY'), t.created_at, jsonb_build_object('duty', t.duty, 'done_on', t.done_on, 'how', t.how, 'people', t.people) from public.hr_trainings t
  ) q left join public.hr_backups b on b.key = q.key where b.file_id is null
$$;
create or replace function public.hr_backup_queue(p_limit int default 5) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (
    select t.*, coalesce(b.tries, 0) as tries from private.hr_backup_todo() t left join public.hr_backups b on b.key = t.key
    where coalesce(b.tries, 0) < 5 or b.updated_at < now() - interval '1 day' order by coalesce(b.tries, 0), t.at limit least(greatest(coalesce(p_limit, 5), 1), 10)) x
$$;
create or replace function public.hr_backup_counts() returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('done', (select count(*) from public.hr_backups where file_id is not null), 'left', (select count(*) from private.hr_backup_todo()), 'failed', (select count(*) from public.hr_backups where file_id is null and tries > 0))
$$;
create or replace function private.hr_backup_tick() returns bigint language plpgsql security definer set search_path to '' as $$
declare v_key text;
begin
  if not exists (select 1 from public.hr_backup_link where connected_at is not null) or jsonb_array_length(public.hr_backup_queue(1)) = 0 then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/hr-backup', headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key), body := '{}'::jsonb, timeout_milliseconds := 120000);
end $$;
revoke all on function public.hr_backup_secret_get(text), public.hr_backup_secret_set(text, text), private.hr_backup_todo(), public.hr_backup_queue(int), public.hr_backup_counts(), private.hr_backup_tick() from public, anon, authenticated;
grant execute on function public.hr_backup_secret_get(text), public.hr_backup_secret_set(text, text), public.hr_backup_queue(int), public.hr_backup_counts() to service_role;
select cron.schedule('hr_backup', '7,17,27,37,47,57 * * * *', 'select private.hr_backup_tick()');
notify pgrst, 'reload schema';
