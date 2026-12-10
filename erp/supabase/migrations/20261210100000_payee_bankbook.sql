-- 협력업체 통장사본 보관 (2026-12-10 대표 '이미지칼라 통장사본 인트라넷에 넣어')
-- 업체 기억(payee_book)에 통장사본 파일(드라이브 주소 · 이름)을 둔다 — 모든 프로젝트의 그 업체 줄에서 '통장' 단추로 바로 열림.
-- 파일은 드라이브에만 있고 여기엔 주소만. 쓰기는 활성 팀원이 RPC 로만(표 직접 쓰기는 여전히 트리거만).
alter table public.payee_book add column if not exists bankbook_url text;
alter table public.payee_book add column if not exists bankbook_name text;

create or replace function public.payee_bankbook_set(p_payee text, p_url text, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare k text := private.payee_key(p_payee);
begin
  if not public.is_active_member() then raise exception '권한이 없습니다.'; end if;
  if k is null then raise exception '업체 이름이 필요합니다.'; end if;
  if p_url is not null and p_url !~ '^https://(drive|docs)\.google\.com/' then raise exception '드라이브 주소만 넣을 수 있습니다.'; end if;
  insert into public.payee_book (payee_key, payee, bankbook_url, bankbook_name, updated_at)
  values (k, trim(p_payee), p_url, left(p_name, 200), now())
  on conflict (payee_key) do update set bankbook_url = excluded.bankbook_url, bankbook_name = excluded.bankbook_name, updated_at = now();
end $$;
revoke all on function public.payee_bankbook_set(text, text, text) from public, anon;
grant execute on function public.payee_bankbook_set(text, text, text) to authenticated;

-- 이미지칼라: 드라이브에 있던 사업자등록증 · 통장사본 (AR2610-08 업체수신 폴더)
update public.payee_book
   set bankbook_url = 'https://drive.google.com/file/d/1jtrO9yIXIPaNai5ldbPPrUwMKYVpiS_W/view',
       bankbook_name = '사업장등록증통장사본.jpg', updated_at = now()
 where payee_key = private.payee_key('이미지칼라') and bankbook_url is null;
