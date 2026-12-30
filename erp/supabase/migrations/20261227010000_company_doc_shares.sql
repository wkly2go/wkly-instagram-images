-- 회사 자료 공유 링크 (2026-12-27 대표 '인트라넷에서 볼수 있도록 만들어 보고 필요하면 공유하고 다운받게 하는 시스템을 개발 적용해')
--  public.company_doc_shares : 링크 한 건. 토큰(32바이트 무작위)은 저장하지 않고 sha256 만 둔다 — 견적 고객 확인 링크와 같은 방식
--  받는 분(로그인 없음)은 표를 못 본다. 서버 함수 company-share 가 토큰을 확인하고 그 파일 하나만 여는 1시간짜리 주소를 준다
--  '관리자만 보기' 자료는 링크를 만들 수 없고, 만든 뒤 바뀌었어도 열리지 않는다. 끈 링크는 다시 켤 수 없다. 메일 · 알림은 보내지 않는다
create table if not exists public.company_doc_shares (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references public.company_docs (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default (now() + interval '30 days'),
  revoked_at timestamptz,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  views integer not null default 0,
  last_viewed_at timestamptz,
  constraint company_doc_shares_days check (expires_at > created_at and expires_at <= created_at + interval '91 days')
);
create index if not exists company_doc_shares_doc on public.company_doc_shares (doc_id, created_at desc);
alter table public.company_doc_shares enable row level security;
drop policy if exists company_doc_shares_select on public.company_doc_shares;
drop policy if exists company_doc_shares_insert on public.company_doc_shares;
drop policy if exists company_doc_shares_update on public.company_doc_shares;
create policy company_doc_shares_select on public.company_doc_shares for select to authenticated
  using ((select public.is_active_member()) and exists (select 1 from public.company_docs d where d.id = doc_id));
create policy company_doc_shares_insert on public.company_doc_shares for insert to authenticated
  with check ((select public.is_active_member()) and created_by = (select auth.uid())
    and exists (select 1 from public.company_docs d where d.id = doc_id and not d.admin_only));
create policy company_doc_shares_update on public.company_doc_shares for update to authenticated
  using ((select public.is_active_member()) and revoked_at is null and (created_by = (select auth.uid()) or (select public.is_admin())))
  with check (revoked_at is not null);
revoke all on table public.company_doc_shares from public, anon, authenticated;
grant select on table public.company_doc_shares to authenticated;
grant insert (doc_id, token_hash, expires_at) on table public.company_doc_shares to authenticated;
grant update (revoked_at) on table public.company_doc_shares to authenticated;
grant all on table public.company_doc_shares to service_role;

-- 살아 있는 링크의 파일 하나 (서버 함수만 부름). 없음 · 만료 · 끔 · 관리자 전용은 모두 null · 열어 본 수를 한 번 더함
create or replace function public.company_doc_share_open(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  update public.company_doc_shares s set views = s.views + 1, last_viewed_at = now()
    from public.company_docs d
   where s.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and s.revoked_at is null and s.expires_at > now() and d.id = s.doc_id and not d.admin_only
  returning jsonb_build_object('title', d.title, 'company', d.company, 'file_name', d.file_name, 'file_size', d.file_size,
    'mime', d.mime, 'file_path', d.file_path, 'expires_at', s.expires_at) into r;
  return r;
end $$;
revoke all on function public.company_doc_share_open(text) from public, anon, authenticated;
grant execute on function public.company_doc_share_open(text) to service_role;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('company-doc-share', '협업·자료', '휴대폰', '누구나', '회사 자료 공유 링크를 받는 분 휴대폰에서 열고 내려받을 수 있는지',
   E'회사 자료실에서 포트폴리오의 ''공유''를 누릅니다.\n''링크 만들기''를 누르고 ''링크 복사''를 누릅니다.\n복사한 주소를 로그인하지 않은 휴대폰에서 엽니다.\n아래로 내려 보고 ''내려받기''를 누릅니다.',
   '로그인 없이 자료가 보이고 파일이 내려받아집니다. ''링크 끄기''를 누른 뒤에는 같은 주소가 열리지 않습니다.',
   '/company', '2026-12-27', 1100)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';
