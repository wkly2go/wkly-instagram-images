-- 네이버 메일 → 인트라넷 메일 기록 (2026-11-30 대표 지시 '네이버 이메일을 더위클리 계정으로 자동으로 불러오고싶어' → '개발해')
-- 함수 naver-mail(verify_jwt false · 예약은 x-sync-key · 화면은 관리자 확인)이 IMAP 으로 읽어 mail_index 에 넣는다.
-- 열쇠: 금고 NAVER_MAIL_USER · NAVER_MAIL_APP_PASSWORD (관리자가 화면에서 넣음 · 다시 보여 주지 않음 · 읽기는 서버만)
-- 진행 상태: app_settings naver_mail_sync (메일함마다 읽은 위치 · 건너뛸 메일함 skip · 예전 메일 시작일 since)

create or replace function public.naver_mail_secret_set(p_user text, p_password text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_u uuid; v_p uuid;
begin
  if not public.is_admin() then raise exception '관리자만 연결할 수 있습니다.' using errcode = '42501'; end if;
  select id into v_u from vault.secrets where name = 'NAVER_MAIL_USER';
  select id into v_p from vault.secrets where name = 'NAVER_MAIL_APP_PASSWORD';
  if coalesce(btrim(p_user), '') = '' and coalesce(btrim(p_password), '') = '' then
    -- 연결 끊기
    if v_u is not null then delete from vault.secrets where id = v_u; end if;
    if v_p is not null then delete from vault.secrets where id = v_p; end if;
    return;
  end if;
  p_user := lower(btrim(p_user));
  p_password := btrim(p_password);
  if p_user !~ '^[a-z0-9._-]{3,40}(@naver\.com)?$' then raise exception '네이버 아이디(또는 아이디@naver.com)를 확인해 주세요.'; end if;
  if length(p_password) < 8 or length(p_password) > 64 or p_password ~ '\s' then raise exception '애플리케이션 비밀번호 형식을 확인해 주세요.'; end if;
  if v_u is null then perform vault.create_secret(p_user, 'NAVER_MAIL_USER', '네이버 메일 IMAP 아이디 (naver-mail 함수)');
  else perform vault.update_secret(v_u, p_user); end if;
  if v_p is null then perform vault.create_secret(p_password, 'NAVER_MAIL_APP_PASSWORD', '네이버 메일 애플리케이션 비밀번호 (naver-mail 함수 · 읽기만)');
  else perform vault.update_secret(v_p, p_password); end if;
end $$;

create or replace function public.naver_mail_secret_get(p_name text)
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets
   where name = p_name and p_name in ('NAVER_MAIL_USER', 'NAVER_MAIL_APP_PASSWORD') limit 1
$$;

-- 화면용 상태: 연결 여부 · 진행 상태 (비밀번호는 절대 주지 않음)
create or replace function public.naver_mail_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.is_admin() then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  select value into v from public.app_settings where key = 'naver_mail_sync';
  return jsonb_build_object(
    'connected', exists (select 1 from vault.secrets where name = 'NAVER_MAIL_APP_PASSWORD'),
    'state', coalesce(v, '{}'::jsonb),
    'mails', (select count(*) from public.mail_index where id like 'naver:%'),
    'linked', (select count(*) from public.mail_index where id like 'naver:%' and cardinality(project_ids) > 0)
  );
end $$;

-- 건너뛸 메일함 · 예전 메일 시작일
create or replace function public.naver_mail_settings(p_skip text[], p_since date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  if p_since is not null and (p_since < date '2015-01-01' or p_since > current_date) then raise exception '시작일을 확인해 주세요.'; end if;
  insert into public.app_settings (key, value, updated_at)
  values ('naver_mail_sync', jsonb_build_object('skip', to_jsonb(coalesce(p_skip, '{}')), 'since', coalesce(p_since, date '2025-01-01')::text), now())
  on conflict (key) do update set
    value = public.app_settings.value
      || jsonb_build_object('skip', to_jsonb(coalesce(p_skip, '{}')))
      || case when p_since is null then '{}'::jsonb else jsonb_build_object('since', p_since::text) end,
    updated_at = now();
end $$;

revoke all on function public.naver_mail_secret_set(text, text), public.naver_mail_secret_get(text), public.naver_mail_status(), public.naver_mail_settings(text[], date) from public, anon, authenticated;
grant execute on function public.naver_mail_secret_set(text, text), public.naver_mail_status(), public.naver_mail_settings(text[], date) to authenticated;
grant execute on function public.naver_mail_secret_get(text) to service_role;

-- 10분마다 (연결돼 있고 DB 가 한가할 때만)
create or replace function private.naver_mail_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if not exists (select 1 from vault.secrets where name = 'NAVER_MAIL_APP_PASSWORD') then return; end if;
  if not private.db_calm() then return; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return; end if;
  perform net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/naver-mail',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
end $$;
revoke all on function private.naver_mail_tick() from public, anon, authenticated;

select cron.schedule('naver_mail_sync', '2,12,22,32,42,52 * * * *', 'select private.naver_mail_tick()');
