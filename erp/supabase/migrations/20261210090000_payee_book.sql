-- 협력업체 기본 정보 기억 · 자동 입력 (2026-12-10 대표 '협력업체의 계좌번호등 기본 사항들은 기억해서 자동 입력되도록 만들어')
-- 결제 대장(payments)에 계좌가 적히면 업체 이름(띄어쓰기 · (주) · ㈜ · 주식회사 · 대소문자 무시)마다
-- 은행 · 계좌 · 예금주 · 계약 형태 · 공사구분을 기억하고, 새 결제 줄이 그 칸을 비워 두면 채운다.
-- 어느 길로 넣든(화면 · 비서 save_payment · 엑셀 올리기) 같다. 이미 적힌 값은 덮어쓰지 않는다.
-- 계좌를 고치면 기억도 새 값으로 바뀌고, 같은 업체의 아직 끝나지 않은 결제 중 계좌가 빈 줄도 채운다.

create table if not exists public.payee_book (
  payee_key text primary key,
  payee text not null,
  bank_name text,
  account_no text,
  account_holder text,
  contract_type text,
  category text,
  updated_at timestamptz not null default now()
);
alter table public.payee_book enable row level security;
revoke all on public.payee_book from anon;
grant select on public.payee_book to authenticated;
create policy payee_book_select on public.payee_book for select to authenticated using ((select public.is_active_member()));

create or replace function private.payee_key(p text)
returns text language sql immutable set search_path = '' as $$
  select nullif(lower(regexp_replace(coalesce(p, ''), '\s|㈜|\(주\)|주식회사', '', 'g')), '')
$$;

-- 새 결제 줄: 빈 칸을 기억으로 채움
create or replace function private.payments_fill_from_book()
returns trigger language plpgsql security definer set search_path = '' as $$
declare b public.payee_book;
begin
  if new.payee is null then return new; end if;
  select * into b from public.payee_book where payee_key = private.payee_key(new.payee);
  if not found then return new; end if;
  if coalesce(new.account_no, '') = '' and b.account_no is not null then
    new.bank_name := coalesce(nullif(new.bank_name, ''), b.bank_name);
    new.account_no := b.account_no;
    new.account_holder := coalesce(nullif(new.account_holder, ''), b.account_holder);
  end if;
  if new.contract_type is null and b.contract_type is not null and new.direction is distinct from '수금' then
    begin new.contract_type := b.contract_type; exception when others then null; end;
  end if;
  if coalesce(new.category, '') = '' and b.category is not null and new.direction is distinct from '수금' then
    new.category := b.category;
  end if;
  return new;
end $$;

-- 계좌가 적히거나 바뀌면 기억을 새로 · 같은 업체의 끝나지 않은 빈 계좌 줄도 채움
create or replace function private.payments_remember_payee()
returns trigger language plpgsql security definer set search_path = '' as $$
declare k text := private.payee_key(new.payee);
begin
  if k is null or coalesce(new.account_no, '') = '' then return null; end if;
  if tg_op = 'UPDATE' and new.account_no is not distinct from old.account_no
     and new.bank_name is not distinct from old.bank_name
     and new.account_holder is not distinct from old.account_holder
     and new.payee is not distinct from old.payee then
    return null;
  end if;
  insert into public.payee_book as pb (payee_key, payee, bank_name, account_no, account_holder, contract_type, category, updated_at)
  values (k, trim(new.payee), nullif(new.bank_name, ''), new.account_no, nullif(new.account_holder, ''), new.contract_type::text,
          case when new.direction = '수금' then null else nullif(new.category, '') end, now())
  on conflict (payee_key) do update set
    payee = excluded.payee,
    bank_name = coalesce(excluded.bank_name, pb.bank_name),
    account_no = excluded.account_no,
    account_holder = coalesce(excluded.account_holder, pb.account_holder),
    contract_type = coalesce(excluded.contract_type, pb.contract_type),
    category = coalesce(excluded.category, pb.category),
    updated_at = now();
  if pg_trigger_depth() = 1 then
    update public.payments p set bank_name = coalesce(nullif(p.bank_name, ''), new.bank_name), account_no = new.account_no,
           account_holder = coalesce(nullif(p.account_holder, ''), new.account_holder)
     where p.id <> new.id and coalesce(p.account_no, '') = '' and p.status not in ('완료', '취소')
       and private.payee_key(p.payee) = k;
  end if;
  return null;
end $$;

create or replace trigger payments_fill_from_book before insert on public.payments
  for each row execute function private.payments_fill_from_book();
create or replace trigger payments_remember_payee after insert or update of account_no, bank_name, account_holder, payee on public.payments
  for each row execute function private.payments_remember_payee();

-- 지금까지의 결제에서 업체마다 가장 최근 계좌로 채워 둠
insert into public.payee_book (payee_key, payee, bank_name, account_no, account_holder, contract_type, category, updated_at)
select distinct on (private.payee_key(payee)) private.payee_key(payee), trim(payee), nullif(bank_name, ''), account_no, nullif(account_holder, ''),
       contract_type::text, case when direction = '수금' then null else nullif(category, '') end, coalesce(updated_at, created_at)
  from public.payments
 where coalesce(account_no, '') <> '' and private.payee_key(payee) is not null
 order by private.payee_key(payee), coalesce(updated_at, created_at) desc
on conflict (payee_key) do nothing;
