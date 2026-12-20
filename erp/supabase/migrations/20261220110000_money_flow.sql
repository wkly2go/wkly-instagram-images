-- 2026-12-20 돈 흐름 닫기 (대표 지시 '제안 모두 실행해' — 관리자 보고서 '인트라넷 제안 (12/20)' 2번)
--
-- 잰 것: 열린 수금 9건 147,950,000 중 8건 139,700,000 은 입금 예정일이 없어 '밀린 미수금'에 안 잡힘
-- (계산서 발행 뒤 33 ~ 318일). 입출금 장부는 11/11 에서 멈춤(39일) · 더위클리 장부는 한 줄도 없음.
-- 지급은 끝났는데 계산서를 못 받은 매입 4건.
--
-- ① 통장 파일 → 장부 → 계산서 대사(settled) → 그 계산서에 이어진 결제 대장 수금 줄을 자동 '완료'
-- ② 예정일 없는 수금 줄은 계산서 발행일 + 30일을 기본 예정일로 (계산서를 발행하는 순간 한 번 · 사람이 고칠 수 있음)
-- ③ 세무 일정 알림에 '장부가 며칠 밀렸는지 · 못 받은 매입 계산서 몇 건'을 함께, 장부가 35일 넘게 밀리면 주 1회 대표에게
-- ④ 관리 › 대표 확인 목록에 '통장 · 카드 내역 올리기'(회사마다 · 장부가 35일 안이면 저절로 끝남)
-- DROP · DELETE · unschedule 문장은 쓰지 않는다.

-- ── ① 입금이 확인된 수금 줄 닫기 ─────────────────────────────────────────
-- 그 수금 줄에 이어진 매출 계산서들의 대사 금액 합이 수금 금액 이상일 때만 닫는다(부분 입금은 그대로).
-- 입금일 = 짝지어진 통장 줄 가운데 가장 늦은 날. 사람이 '완료' · '취소'로 둔 줄은 건드리지 않는다.
create or replace function private.payment_close_if_settled(p_payment uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_sum bigint; v_day date; v_n int; v_ceo record; v_what text;
begin
  if p_payment is null then return false; end if;
  select coalesce(sum(i.settled), 0),
         max((select max(l.entry_date) from public.cash_ledger l where l.id = any (coalesce(i.ledger_ids, '{}'::bigint[]))))
    into v_sum, v_day
    from public.tax_invoices i
   where i.payment_id = p_payment and i.direction = '매출';
  if v_sum <= 0 then return false; end if;
  v_day := coalesce(v_day, (now() at time zone 'Asia/Seoul')::date);
  update public.payments p
     set status = '완료', paid_date = v_day,
         memo = left(concat_ws(E'\n', nullif(btrim(coalesce(p.memo, '')), ''), '[자동] 통장 입금 확인 ' || to_char(v_day, 'YYYY-MM-DD')), 2000)
   where p.id = p_payment and p.direction = '수금' and p.status not in ('완료', '취소')
     and p.amount > 0 and v_sum >= p.amount;
  get diagnostics v_n = row_count;
  if v_n = 0 then return false; end if;
  -- 대표에게 한 줄 (제목에 금액 없음)
  select coalesce(pr.code || ' ' || pr.name, '프로젝트 없음') || ' · ' || coalesce(nullif(btrim(p.title), ''), nullif(btrim(p.stage), ''), '수금')
    into v_what
    from public.payments p left join public.projects pr on pr.id = p.project_id where p.id = p_payment;
  for v_ceo in select pf.id from public.profiles pf where pf.active and not pf.is_agent and pf.role = 'admin' and pf.title = '대표' loop
    perform public.notify(v_ceo.id, '결제', '입금 확인 · 수금 줄 자동 완료',
      v_what || E'\n통장 입금(' || to_char(v_day, 'MM.DD') || ')이 계산서와 맞아 결제 대장을 완료로 바꿨습니다. 틀리면 결제 대장에서 되돌려 주세요.',
      '/payments?dir=수금');
  end loop;
  return true;
end $$;
revoke all on function private.payment_close_if_settled(uuid) from public, anon, authenticated;

create or replace function private.invoice_settled_closes_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.direction = '매출' and new.payment_id is not null and coalesce(new.settled, 0) > 0
     and (tg_op = 'INSERT' or new.settled is distinct from old.settled or new.payment_id is distinct from old.payment_id) then
    begin
      perform private.payment_close_if_settled(new.payment_id);
    exception when others then null;  -- 결제 대장 쪽이 실패해도 대사 저장은 막지 않음
    end;
  end if;
  return new;
end $$;
revoke all on function private.invoice_settled_closes_payment() from public, anon, authenticated;
create or replace trigger tax_invoices_close_payment
  after insert or update of settled, payment_id on public.tax_invoices
  for each row execute function private.invoice_settled_closes_payment();

-- ── ② 수금 줄 기본 예정일 ────────────────────────────────────────────────
-- 새 줄이거나 계산서를 발행하는 순간(발행일이 처음 들어올 때)에만 채운다 → 사람이 비우거나 고친 날짜는 그대로.
create or replace function private.payments_recv_due_default()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.direction = '수금' and new.due_date is null and new.tax_invoice_date is not null
     and new.status not in ('완료', '취소')
     and (tg_op = 'INSERT' or old.tax_invoice_date is null) then
    new.due_date := new.tax_invoice_date + 30;
  end if;
  return new;
end $$;
revoke all on function private.payments_recv_due_default() from public, anon, authenticated;
create or replace trigger payments_recv_due_default
  before insert or update on public.payments
  for each row execute function private.payments_recv_due_default();

-- ── ③ 장부가 얼마나 밀렸는지 한 줄 ───────────────────────────────────────
create or replace function private.acct_books_note()
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  c record; v_last date; v_miss int; parts text[] := '{}';
begin
  for c in select s.company from public.acct_settings s where s.alerts order by s.company loop
    select max(l.entry_date) into v_last from public.cash_ledger l where coalesce(l.company, 'AR') = c.company;
    if v_last is null then
      parts := parts || (case c.company when 'AR' then '아트리어' else '더위클리' end || ' 통장 내역 없음');
    elsif v_today - v_last > 35 then
      parts := parts || (case c.company when 'AR' then '아트리어' else '더위클리' end || ' 통장 내역 ' || to_char(v_last, 'FMMM/FMDD') || ' 까지(' || (v_today - v_last) || '일 전)');
    end if;
  end loop;
  select count(*) into v_miss from public.payments p
   where p.direction = '지급' and p.status = '완료' and not coalesce(p.card_paid, false)
     and p.contract_type in ('세금계산서', '계산서') and p.tax_invoice = '미발행' and p.paid_date > v_today - 120;
  if v_miss > 0 then parts := parts || ('계산서를 못 받은 매입 ' || v_miss || '건'); end if;
  if cardinality(parts) = 0 then return null; end if;
  return '장부 확인: ' || array_to_string(parts, ' · ');
end $$;
revoke all on function private.acct_books_note() from public, anon, authenticated;

-- 장부가 35일 넘게 밀렸으면 주 1회 대표에게 (세무 기한과 상관없이)
create or replace function private.acct_books_lag_alert()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_key text := 'books_lag:' || to_char((now() at time zone 'Asia/Seoul')::date, 'IYYY-IW');
  v_note text := private.acct_books_note(); v_ceo record; v_n int := 0;
begin
  if v_note is null or v_note not like '%통장 내역%' then return 0; end if;
  if extract(isodow from v_today) in (6, 7) then return 0; end if;
  if exists (select 1 from private.acct_notes n where n.key = v_key) then return 0; end if;
  insert into private.acct_notes (key) values (v_key);
  for v_ceo in select p.id from public.profiles p where p.active and not p.is_agent and p.role = 'admin' and p.title = '대표' loop
    perform public.notify(v_ceo.id, '알람', '입출금 장부가 밀렸습니다',
      v_note || E'\n\n은행 · 카드사에서 받은 거래 내역 파일을 올리면 분류 · 계산서 대사 · 수금 완료 처리가 이어집니다. 회사를 먼저 고른 뒤 올려 주세요.',
      '/ledger?tab=folder');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function private.acct_books_lag_alert() from public, anon, authenticated;

-- 세무 일정 알림(매일 08:45)에 두 가지를 얹는다: 본문에 장부 한 줄, 같은 회차에 주 1회 장부 밀림 알림. 다시 돌려도 한 번만.
do $$
declare d text := pg_get_functiondef('private.acct_tax_alert'::regproc); d2 text;
begin
  if position('acct_books_note' in d) > 0 then return; end if;
  d2 := replace(d, $a$|| E'\n\n준비물 · 근거는$a$, $b$|| coalesce(E'\n\n' || private.acct_books_note(), '') || E'\n\n준비물 · 근거는$b$);
  d2 := replace(d2, $a$  if v_n = 0 then return 0; end if;$a$, $b$  begin perform private.acct_books_lag_alert(); exception when others then null; end;
  if v_n = 0 then return 0; end if;$b$);
  if d2 = d or position('acct_books_lag_alert' in d2) = 0 or position('acct_books_note' in d2) = 0 then
    raise exception 'acct_tax_alert: 바꿀 곳을 찾지 못했습니다';
  end if;
  execute d2;
end $$;

-- ── ④ 대표 확인 목록: 회사마다 마지막 통장 내역 날짜 ─────────────────────
create or replace function public.admin_owner_checklist()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_drive timestamptz;
  v_figma int;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select nullif(value->>'connected_at', '')::timestamptz into v_drive from public.app_settings where key = 'google_drive_account';
  select count(*) into v_figma from public.project_boards where jsonb_array_length(coalesce(figma_links, '[]'::jsonb)) > 0;
  return jsonb_build_object(
    'kma', exists (select 1 from public.app_settings where key = 'kma_weather'),
    'holiday', exists (select 1 from public.acct_holidays where source = 'KASI 특일정보 API'),
    'calendar', coalesce(v_drive >= timestamptz '2026-12-17 00:00+09', false),
    'drive_connected_at', v_drive,
    'anthropic_admin', exists (select 1 from vault.secrets where name = 'ANTHROPIC_ADMIN_KEY'),
    'naver_mail', exists (select 1 from vault.secrets where name = 'NAVER_MAIL_APP_PASSWORD'),
    'figma_boards', v_figma,
    'photos_no_project', (select count(*) from public.field_uploads where project_id is null and memo in ('휴대폰 카메라', '휴대폰 앨범')),
    'ledger_ar_last', (select max(l.entry_date) from public.cash_ledger l where coalesce(l.company, 'AR') = 'AR'),
    'ledger_tw_last', (select max(l.entry_date) from public.cash_ledger l where l.company = 'TW')
  );
end $$;

-- ── 지금 있는 자료에 한 번 적용 ──────────────────────────────────────────
-- 이미 입금이 확인된 계산서에 이어진 수금 줄(12/20 기준 1건)을 닫고, 예정일 없는 청구 줄에 기본 예정일을 넣는다.
select private.payment_close_if_settled(i.payment_id)
  from public.tax_invoices i
 where i.direction = '매출' and i.payment_id is not null and i.total > 0 and coalesce(i.settled, 0) >= i.total;
update public.payments set due_date = tax_invoice_date + 30
 where direction = '수금' and due_date is null and tax_invoice_date is not null and status not in ('완료', '취소');
