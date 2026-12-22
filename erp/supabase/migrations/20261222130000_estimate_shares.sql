-- 견적 고객 확인 링크 (2026-12-22) — 설계 견적 한 부를 고객이 로그인 없이 보고 '확인' · '수정 요청'을 남긴다
--  public.estimate_shares : 링크 한 건. 링크의 토큰(32바이트 무작위)은 저장하지 않고 sha256 만 둔다(token_hash) — 표가 새어도 링크를 못 만든다
--    snapshot = 만들 때 찍어 둔 고객용 사본(품목 · 규격 · 단위 · 수량 · 단가 · 금액 · 합계). 원가 · 업체 · 이익 · 내부 메모는 넣지 않는다(lib/estimateShare.ts)
--  고객(anon)은 표를 직접 못 본다. 서버 함수 둘만 쓴다: estimate_share_view(토큰) · estimate_share_respond(토큰, 답, 이름, 남길 말)
--    없는 링크 · 만료 · 끈 링크는 모두 같은 답(null / false). 답은 한 번만. 메일 · 문자 · 알림 없음(결과는 견적 화면을 열 때 보임)
--  팀원(authenticated)은 읽기 · 만들기 · 끄기(revoked_at)만 — 고객의 답 칸은 팀원도 못 고친다(칸 단위 권한). 지우기 없음.
--    끈 링크는 다시 켤 수 없다: 고칠 수 있는 줄은 아직 안 끈 줄뿐(using) · 고친 뒤에는 revoked_at 이 차 있어야 함(with check)
--    견적이 지워진 링크(estimate_id null)는 목록에 안 보여 끌 수 없으므로 함수가 열어 주지 않는다
create table if not exists public.estimate_shares (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid references design.estimates (id) on delete set null,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  snapshot jsonb not null,
  expires_at timestamptz not null default (now() + interval '14 days'),
  revoked_at timestamptz,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  response text check (response in ('확인', '수정 요청')),
  responder_name text check (char_length(responder_name) <= 40),
  responder_note text check (char_length(responder_note) <= 500),
  constraint estimate_shares_snapshot_shape check (
    jsonb_typeof(snapshot) = 'object' and jsonb_typeof(snapshot -> 'lines') = 'array' and jsonb_typeof(snapshot -> 'totals') = 'object'
    and octet_length(snapshot::text) <= 400000),
  -- 화면이 잘못 만들어도 원가 · 업체 · 이익 이름의 칸이 든 사본은 받지 않는다
  constraint estimate_shares_snapshot_safe check (snapshot::text !~ '"[a-z_]*(cost|vendor|margin|profit)[a-z_]*"\s*:'),
  constraint estimate_shares_response_whole check ((responded_at is null) = (response is null))
);
create index if not exists estimate_shares_estimate on public.estimate_shares (estimate_id, created_at desc);

alter table public.estimate_shares enable row level security;
drop policy if exists estimate_shares_select on public.estimate_shares;
drop policy if exists estimate_shares_insert on public.estimate_shares;
drop policy if exists estimate_shares_update on public.estimate_shares;
create policy estimate_shares_select on public.estimate_shares for select to authenticated
  using ((select public.is_active_member()));
create policy estimate_shares_insert on public.estimate_shares for insert to authenticated
  with check ((select public.is_active_member()) and estimate_id is not null and created_by = (select auth.uid()));
create policy estimate_shares_update on public.estimate_shares for update to authenticated
  using ((select public.is_active_member()) and revoked_at is null)
  with check ((select public.is_active_member()) and revoked_at is not null);

revoke all on table public.estimate_shares from public;
revoke all on table public.estimate_shares from anon;
revoke all on table public.estimate_shares from authenticated;
grant select on table public.estimate_shares to authenticated;
grant insert (estimate_id, token_hash, snapshot) on table public.estimate_shares to authenticated;
grant update (revoked_at) on table public.estimate_shares to authenticated;
grant all on table public.estimate_shares to service_role;

-- 링크로 견적 보기 (로그인 없음): 살아 있는 링크의 사본과 답 여부만. 없음 · 만료 · 끔은 모두 null
create or replace function public.estimate_share_view(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('snapshot', s.snapshot, 'expires_at', s.expires_at, 'response', s.response, 'responded_at', s.responded_at)
  from public.estimate_shares s
  where p_token ~ '^[0-9a-f]{64}$'
    and s.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    and s.revoked_at is null and s.expires_at > now() and s.estimate_id is not null
$$;

-- 답 남기기 (로그인 없음): 살아 있는 동안 한 번만. 길이 · 값은 여기서 다시 본다(넘치면 자르지 않고 거절)
--  앞뒤 빈 글자는 화면(lib/estimateShare.ts shareTrim)과 같은 목록으로 뗀다 — 빈칸 · 탭 · 줄 바꿈 · 쪽 넘김 · 세로 탭 · U+00A0 · U+3000
--  한 번만 = update 한 문장의 where responded_at is null (읽고 나서 쓰지 않음 · 동시에 두 번 눌러도 한 건만)
create or replace function public.estimate_share_respond(p_token text, p_response text, p_name text, p_note text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''), E' \t\n\r\f\u000B\u00A0\u3000');
  v_note text := btrim(coalesce(p_note, ''), E' \t\n\r\f\u000B\u00A0\u3000');
  n integer;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return false; end if;
  if p_response is null or p_response not in ('확인', '수정 요청') then return false; end if;
  if v_name = '' or char_length(v_name) > 40 or char_length(v_note) > 500 then return false; end if;
  update public.estimate_shares
     set responded_at = now(), response = p_response, responder_name = v_name, responder_note = nullif(v_note, '')
   where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and revoked_at is null and expires_at > now() and responded_at is null and estimate_id is not null;
  get diagnostics n = row_count;
  return n = 1;
end $$;

-- 실행 권한: public 과 (Supabase 기본 권한으로 붙는) anon · authenticated 를 먼저 떼고 필요한 것만 다시 준다
revoke all on function public.estimate_share_view(text) from public, anon, authenticated;
revoke all on function public.estimate_share_respond(text, text, text, text) from public, anon, authenticated;
grant execute on function public.estimate_share_view(text) to anon, authenticated;
grant execute on function public.estimate_share_respond(text, text, text, text) to anon, authenticated;

-- 실사용 확인: 실제 견적 · 고객 휴대폰으로 아직 못 해 본 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('estimate-share-link', '설계·견적', '휴대폰', '누구나', '견적 고객 확인 링크를 고객 휴대폰에서 열고 답할 수 있는지',
   E'설계 › 프로젝트 › ''견적''에서 ''고객 확인 링크 만들기''를 누릅니다.\n''링크 복사''로 복사한 주소를 로그인하지 않은 휴대폰에서 엽니다.\n이름을 적고 ''확인했습니다''를 누릅니다.\n견적 화면을 다시 엽니다.',
   '휴대폰에 품목 · 수량 · 단가 · 금액 · 합계만 보이고(원가 · 업체 없음), 견적 화면에 고객 답과 이름이 보입니다. 같은 링크로 다시 답할 수 없고 ''링크 끄기'' 뒤에는 열리지 않습니다.',
   '/design', '2026-12-22', 1090)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';
