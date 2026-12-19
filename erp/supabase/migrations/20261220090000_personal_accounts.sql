-- 대표 개인 계정 여러 개 (2026-12-20 대표 지시 '내 개인 계정을 넣고 외부에 노출 안되게' · '여러가지 계정을 모두 관리' · '네이버도 연결해')
-- 구글 = 캘린더 · 메일 · 드라이브 읽기 / 네이버 = 메일 읽기(IMAP).
-- 열쇠(구글 갱신 토큰 · 네이버 앱 비밀번호)는 금고(vault)에만 · 이름 'PA_<id>'. 표는 private 구역이라 화면 · 팀원 · 다른 AI 가 못 봄.
-- 화면은 주인 본인의 목록(메일 주소 · 이름 · 연결일)만 · 내용은 비서(agent-chat)가 주인과의 1:1 대화에서만 읽음.

create table if not exists private.personal_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('google', 'naver')),
  email text not null,
  label text,
  scopes text,
  connected_at timestamptz not null default now(),
  last_used_at timestamptz,
  last_error text,
  removed_at timestamptz,
  unique (owner_id, provider, email)
);
alter table private.personal_accounts enable row level security;
revoke all on private.personal_accounts from public, anon, authenticated;

-- 서버 함수(gdrive · naver-mail)가 연결 끝에 부름 — service_role 만
create or replace function public.personal_account_save(p_owner uuid, p_provider text, p_email text, p_label text, p_secret text, p_scopes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_sec uuid; v_n int;
begin
  p_email := lower(btrim(coalesce(p_email, '')));
  if p_provider not in ('google', 'naver') then raise exception 'provider'; end if;
  if p_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception '메일 주소를 확인해 주세요.'; end if;
  if coalesce(p_secret, '') = '' then raise exception '열쇠가 비었습니다.'; end if;
  select count(*) into v_n from private.personal_accounts where owner_id = p_owner and removed_at is null and not (provider = p_provider and email = p_email);
  if v_n >= 12 then raise exception '개인 계정은 12개까지 넣을 수 있습니다.'; end if;
  insert into private.personal_accounts (owner_id, provider, email, label, scopes)
  values (p_owner, p_provider, p_email, nullif(btrim(coalesce(p_label, '')), ''), p_scopes)
  on conflict (owner_id, provider, email) do update
    set label = coalesce(excluded.label, private.personal_accounts.label), scopes = excluded.scopes,
        connected_at = now(), removed_at = null, last_error = null
  returning id into v_id;
  select id into v_sec from vault.secrets where name = 'PA_' || v_id;
  if v_sec is null then perform vault.create_secret(p_secret, 'PA_' || v_id, '개인 계정 열쇠 (agent-chat · 읽기만)');
  else perform vault.update_secret(v_sec, p_secret); end if;
  return v_id;
end $$;

create or replace function public.personal_account_secret(p_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret from vault.decrypted_secrets s
    join private.personal_accounts a on s.name = 'PA_' || a.id
   where a.id = p_id and a.removed_at is null limit 1
$$;

create or replace function public.personal_accounts_for(p_owner uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'provider', provider, 'email', email, 'label', label) order by provider, connected_at), '[]'::jsonb)
    from private.personal_accounts where owner_id = p_owner and removed_at is null
$$;

create or replace function public.personal_account_mark(p_id uuid, p_error text)
returns void language sql security definer set search_path = '' as $$
  update private.personal_accounts set last_used_at = now(), last_error = left(p_error, 300) where id = p_id
$$;

-- 화면: 본인 목록 · 이름 · 빼기 (열쇠는 절대 안 줌)
create or replace function public.my_personal_accounts()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'provider', provider, 'email', email, 'label', label,
           'connected_at', connected_at, 'last_used_at', last_used_at, 'last_error', last_error) order by provider, connected_at), '[]'::jsonb)
    from private.personal_accounts where owner_id = auth.uid() and removed_at is null
$$;

create or replace function public.my_personal_account_label(p_id uuid, p_label text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update private.personal_accounts set label = nullif(left(btrim(coalesce(p_label, '')), 30), '')
   where id = p_id and owner_id = auth.uid() and removed_at is null;
  if not found then raise exception '그 계정을 찾지 못했습니다.'; end if;
end $$;

create or replace function public.my_personal_account_remove(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_sec uuid;
begin
  update private.personal_accounts set removed_at = now(), last_error = null
   where id = p_id and owner_id = auth.uid() and removed_at is null;
  if not found then raise exception '그 계정을 찾지 못했습니다.'; end if;
  select id into v_sec from vault.secrets where name = 'PA_' || p_id;
  -- 열쇠는 빈 값으로 덮어 다시 쓸 수 없게 (구글 연결 해제는 구글 계정 › 보안 › 타사 앱에서)
  if v_sec is not null then perform vault.update_secret(v_sec, '-'); end if;
end $$;

revoke all on function public.personal_account_save(uuid, text, text, text, text, text), public.personal_account_secret(uuid),
  public.personal_accounts_for(uuid), public.personal_account_mark(uuid, text), public.my_personal_accounts(),
  public.my_personal_account_label(uuid, text), public.my_personal_account_remove(uuid) from public, anon, authenticated;
grant execute on function public.personal_account_save(uuid, text, text, text, text, text), public.personal_account_secret(uuid),
  public.personal_accounts_for(uuid), public.personal_account_mark(uuid, text) to service_role;
grant execute on function public.my_personal_accounts(), public.my_personal_account_label(uuid, text), public.my_personal_account_remove(uuid) to authenticated;
