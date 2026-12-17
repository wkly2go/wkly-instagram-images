-- DRAFT ONLY — 운영 적용 금지. 대표 결재('[AI 결재 요청] 선금·중도금·잔금 자동 정산 DB') 후
-- erp/supabase/migrations/ 에 번호를 붙여 옮긴다. 2026-12-17 초안.
-- 원칙: 기존 payments 를 '회차(단계) 한 줄'로 그대로 쓴다. 새 표는 결제 조건과 대사 기록만.
-- 자동 확정은 '금액 일치 + 거래처 일치 + 후보 1건'일 때만. 나머지는 검토 대기.
-- 알림 제목·본문에 금액을 쓰지 않는다. 08~21시(KST)에만 알림을 만든다.

-- 1) 결제 조건 (계약 1건 = 1줄)
create table if not exists public.payment_terms (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects(id) on delete cascade,
  direction     text not null check (direction in ('수금','지급')),
  client_id     uuid references public.clients(id) on delete set null,
  payee         text,                                    -- 지급 쪽 업체 이름(payee_book 키와 같은 규칙)
  document_id   uuid references public.project_documents(id) on delete set null, -- 근거 계약서
  contract_supply bigint not null check (contract_supply > 0),  -- 공급가액
  vat_rate      numeric(4,3) not null default 0.1 check (vat_rate in (0, 0.1)),
  plan          jsonb not null,   -- [{"kind":"선금","ratio":30,"due":{"rule":"contract","days":7}}, ...]
  status        text not null default '초안' check (status in ('초안','확정','종료','취소')),
  confirmed_by  uuid references public.profiles(id),
  confirmed_at  timestamptz,
  memo          text check (memo is null or char_length(memo) <= 500),
  created_by    uuid references public.profiles(id) default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
comment on table public.payment_terms is '선금·중도금·잔금 결제 조건(계약 1건 = 1줄). 확정하면 payments 에 회차 줄을 만든다. 관리자 전용';

-- 2) payments 에 회차 정보 (기존 줄은 그대로, 새 칸은 비어 있어도 됨)
alter table public.payments
  add column if not exists terms_id     uuid references public.payment_terms(id) on delete set null,
  add column if not exists stage_kind   text check (stage_kind is null or stage_kind in ('선금','중도금','잔금','기타')),
  add column if not exists stage_seq    smallint,
  add column if not exists due_rule     jsonb,          -- {"rule":"date|contract|start|finish|invoice","days":N}
  add column if not exists settled      bigint not null default 0,   -- 대사로 확인된 입금 합계(부가세 포함)
  add column if not exists settle_state text not null default '미확인'
       check (settle_state in ('미확인','부분','완료','초과','검토'));

-- 3) 대사 기록 (통장 줄 ↔ 회차)
create table if not exists public.payment_settlements (
  id           bigint generated always as identity primary key,
  payment_id   uuid not null references public.payments(id) on delete cascade,
  ledger_id    bigint not null references public.cash_ledger(id) on delete cascade,
  invoice_id   uuid references public.tax_invoices(id) on delete set null,
  amount       bigint not null check (amount > 0),
  how          text not null,       -- exact | invoice | split | rounding | manual
  state        text not null default '자동' check (state in ('자동','검토','확정','거절')),
  decided_by   uuid references public.profiles(id),
  decided_at   timestamptz,
  created_at   timestamptz not null default now(),
  unique (payment_id, ledger_id)
);
comment on table public.payment_settlements is '입금·출금 통장 줄과 결제 회차 대사 기록. 자동 확정은 후보 1건 · 금액 일치 · 거래처 일치일 때만';

-- 4) 알림 단계 기록 (같은 단계 한 번)
create table if not exists public.payment_reminder_log (
  payment_id uuid not null references public.payments(id) on delete cascade,
  step       text not null,         -- D7 | D3 | D0 | LATE1 | LATE7 | LATE14 | SETTLED | REVIEW
  sent_at    timestamptz not null default now(),
  primary key (payment_id, step)
);

alter table public.payment_terms        enable row level security;
alter table public.payment_settlements  enable row level security;
alter table public.payment_reminder_log enable row level security;
create policy payment_terms_admin       on public.payment_terms        for all using (public.is_admin()) with check (public.is_admin());
create policy payment_settlements_admin on public.payment_settlements  for all using (public.is_admin()) with check (public.is_admin());
create policy payment_reminder_admin    on public.payment_reminder_log for select using (public.is_admin());

-- 5) 결제 조건 확정 → 회차 줄 만들기 (끝전은 잔금에)
create or replace function public.payment_terms_confirm(p_terms uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  t public.payment_terms; s jsonb; i int := 0; n int; v_sum bigint := 0; v_amt bigint; v_supply bigint; v_mid int := 0;
begin
  if not public.is_admin() then raise exception 'admin only'; end if;
  select * into t from public.payment_terms where id = p_terms for update;
  if t.id is null or t.status <> '초안' then raise exception 'terms not in draft'; end if;
  if (select coalesce(sum((x->>'ratio')::numeric),0) from jsonb_array_elements(t.plan) x) <> 100 then
    raise exception 'ratio sum must be 100';
  end if;
  n := jsonb_array_length(t.plan);
  for s in select x from jsonb_array_elements(t.plan) x loop
    i := i + 1;
    if s->>'kind' = '중도금' then v_mid := v_mid + 1; end if;
    v_supply := case when i = n then t.contract_supply - v_sum
                     else round(t.contract_supply * (s->>'ratio')::numeric / 100)::bigint end;
    v_sum := v_sum + v_supply;
    v_amt := v_supply + round(v_supply * t.vat_rate)::bigint;
    insert into public.payments(direction, project_id, client_id, payee, title, stage, stage_kind, stage_seq,
                                amount, vat, status, tax_invoice, due_rule, due_date, terms_id, created_by)
    values (t.direction, t.project_id, t.client_id, t.payee,
            coalesce(s->>'title', s->>'kind'),
            case when s->>'kind' = '중도금' then '중도금 ' || v_mid || '차' else s->>'kind' end,
            s->>'kind', i, v_amt, round(v_supply * t.vat_rate)::bigint, '예정',
            case when t.vat_rate = 0 then '해당 없음' else '미발행' end,
            s->'due', nullif(s->'due'->>'date','')::date, t.id, auth.uid());
  end loop;
  update public.payment_terms set status = '확정', confirmed_by = auth.uid(), confirmed_at = now() where id = t.id;
  return i;
end $$;

-- 6) 자동 대사 (p_dry = true 면 고치지 않고 결과만 돌려줌)
--    후보: 아직 대사 안 된 입금(수금) / 출금(지급) 통장 줄, 이체 제외,
--          거래처 키 일치(통장 상대 이름 · 세금계산서 상대 이름 · 거래처 이름),
--          날짜는 예정일 -30일 ~ +60일(예정일 없으면 계약 확정일 이후),
--          금액은 남은 금액과 같거나 끝전 1,000원 이내.
create or replace function private.payment_settle_tick(p_dry boolean default true)
returns table(payment_id uuid, ledger_id bigint, amount bigint, how text, state text)
language plpgsql security definer set search_path = '' as $$
declare r record; c record; k int; v_used bigint[] := '{}';
begin
  for r in
    select p.*, coalesce(cl.name, p.payee) as party,
           (p.amount - p.settled) as remain
      from public.payments p
      left join public.clients cl on cl.id = p.client_id
     where p.status not in ('완료','취소','보류') and p.settle_state in ('미확인','부분')
       and p.amount > p.settled
     order by p.due_date nulls last, p.stage_seq, p.created_at   -- 이른 회차가 먼저 통장 줄을 가져감
  loop
    -- (a) 세금계산서 대사가 이미 통장 줄을 찾은 경우: tax_invoices.payment_id = 회차 · ledger_ids 사용
    -- (b) 금액 · 거래처 일치 후보
    select count(*) into k
      from public.cash_ledger l
     where l.direction = case r.direction when '수금' then '입금' else '출금' end
       and not coalesce(l.is_transfer,false)
       and not exists (select 1 from public.payment_settlements s where s.ledger_id = l.id and s.state in ('자동','확정'))
       and not (l.id = any(v_used))
       and private.payee_key(coalesce(l.counterparty,'')) = private.payee_key(coalesce(r.party,''))
       and abs(l.amount - r.remain) <= 1000
       and l.entry_date between coalesce(r.due_date, r.created_at::date) - 30 and coalesce(r.due_date, r.created_at::date) + 60;
    for c in
      select l.id, l.amount
        from public.cash_ledger l
       where l.direction = case r.direction when '수금' then '입금' else '출금' end
         and not coalesce(l.is_transfer,false)
         and not exists (select 1 from public.payment_settlements s where s.ledger_id = l.id and s.state in ('자동','확정'))
         and not (l.id = any(v_used))
         and private.payee_key(coalesce(l.counterparty,'')) = private.payee_key(coalesce(r.party,''))
         and abs(l.amount - r.remain) <= 1000
         and l.entry_date between coalesce(r.due_date, r.created_at::date) - 30 and coalesce(r.due_date, r.created_at::date) + 60
       order by abs(l.entry_date - coalesce(r.due_date, l.entry_date)), l.id
       limit 3
    loop
      payment_id := r.id; ledger_id := c.id; amount := c.amount;
      how := case when c.amount = r.remain then 'exact' else 'rounding' end;
      state := case when k = 1 then '자동' else '검토' end;
      return next;
      if k = 1 then v_used := v_used || c.id; end if;
      if not p_dry then
        insert into public.payment_settlements(payment_id, ledger_id, amount, how, state)
        values (r.id, c.id, c.amount, how, state) on conflict do nothing;
      end if;
      exit when k = 1;
    end loop;
  end loop;

  if not p_dry then
    -- 자동 · 확정 대사 합계를 회차에 반영 → 다 받으면 완료(결제일 = 마지막 통장 날짜)
    update public.payments p set
      settled = x.total,
      settle_state = case when x.total >= p.amount + 1000 then '초과'
                          when x.total >= p.amount - 1000 then '완료' else '부분' end,
      status = case when x.total >= p.amount - 1000 then '완료' else p.status end,
      paid_date = case when x.total >= p.amount - 1000 then x.last_day else p.paid_date end
    from (select s.payment_id, sum(s.amount) total, max(l.entry_date) last_day
            from public.payment_settlements s join public.cash_ledger l on l.id = s.ledger_id
           where s.state in ('자동','확정') group by s.payment_id) x
    where p.id = x.payment_id and p.settled is distinct from x.total;
    update public.payments p set settle_state = '검토'
     where exists (select 1 from public.payment_settlements s where s.payment_id = p.id and s.state = '검토')
       and p.settle_state in ('미확인','부분');
  end if;
end $$;

-- 7) 알림 (금액 없음 · 08~21시 · 같은 단계 한 번 · 담당자 + 관리자)
create or replace function private.payment_reminder_tick(p_dry boolean default true)
returns table(payment_id uuid, step text, title text)
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamp := now() at time zone 'Asia/Seoul';
  v_day date := v_now::date; r record; v_step text; v_title text; u uuid;
begin
  if extract(hour from v_now) < 8 or extract(hour from v_now) >= 21 then return; end if;
  for r in
    select p.id, p.direction, p.stage, p.due_date, p.project_id, pr.code, pr.owner_id
      from public.payments p join public.projects pr on pr.id = p.project_id
     where p.terms_id is not null and p.status not in ('완료','취소','보류') and p.due_date is not null
  loop
    v_step := case
      when r.due_date - v_day = 7 then 'D7'
      when r.due_date - v_day = 3 then 'D3'
      when r.due_date = v_day     then 'D0'
      when v_day - r.due_date between 1 and 6  then 'LATE1'
      when v_day - r.due_date between 7 and 13 then 'LATE7'
      when v_day - r.due_date >= 14 then 'LATE14' end;
    continue when v_step is null
      or exists (select 1 from public.payment_reminder_log l where l.payment_id = r.id and l.step = v_step);
    v_title := '[' || case r.direction when '수금' then '받을 돈' else '줄 돈' end || '] '
               || coalesce(r.code,'') || ' ' || coalesce(r.stage,'') || ' · '
               || case when v_step like 'LATE%' then (v_day - r.due_date) || '일 지남'
                       when v_step = 'D0' then '오늘' else 'D-' || (r.due_date - v_day) end;
    payment_id := r.id; step := v_step; title := v_title; return next;
    if not p_dry then
      insert into public.payment_reminder_log(payment_id, step) values (r.id, v_step);
      for u in select distinct x from unnest(array[r.owner_id] ||
               array(select id from public.profiles where active and not is_agent and role = 'admin')) x where x is not null loop
        perform public.notify(u, '결제', v_title,
          case r.direction when '수금' then '세금계산서 발행 · 청구 안내 여부를 확인해 주세요.'
                           else '지급 결재 · 이체 여부를 확인해 주세요.' end,
          '/payments?id=' || r.id);
      end loop;
    end if;
  end loop;
end $$;

-- 8) 예약 (결재 후에만): 대사 30분마다, 알림 평일 09:20 KST
-- select cron.schedule('wkly_payment_settle',   '*/30 * * * *', $$select private.payment_settle_tick(false)$$);
-- select cron.schedule('wkly_payment_reminder', '20 0 * * 1-5', $$select private.payment_reminder_tick(false)$$);
