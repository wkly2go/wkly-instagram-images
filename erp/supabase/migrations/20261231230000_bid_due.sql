-- 제출 마감과 계약 뒤 준비 (2026-12-31) — 20261231220000_doc_confirm.sql 바로 뒤에 적용
--  ① 마감을 한 번 넣으면 할 일 네 가지(제안서 · 견적서 · 대표 확인 · 제출)를 업무일로 거꾸로 세어 만들고, 자료가 올라오고 확정되면 저절로 끝남
--  ② 계약 뒤: 받을 회차와 세금계산서 할 일을 한 번에 — 사람이 금액을 보고 눌렀을 때만, 회차가 이미 있으면 만들지 않음
--  할 일의 출처(tasks.origin_ref): 'bid:<프로젝트>:<단계>' · 지난 회차는 'bidpast:…' · 'invoice:<결제>'

create table if not exists public.project_bids (
  project_id uuid primary key references public.projects(id) on delete cascade,
  due_at timestamptz not null,
  place text check (char_length(place) <= 200),
  owner_id uuid references public.profiles(id) on delete set null,
  -- 이때 뒤의 자료만 이번 제출 것으로 봄 (예전 제안서를 뒤늦게 정리해도 '올림'이 되지 않게)
  docs_from timestamptz not null default now() - interval '30 days',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.project_bids is '제출 마감 (프로젝트에 하나 · 고치기는 함수 project_bid_save 로만)';
alter table public.project_bids enable row level security;
revoke all on public.project_bids from public, anon, authenticated;
grant select on public.project_bids to authenticated;
drop policy if exists project_bids_select on public.project_bids;
create policy project_bids_select on public.project_bids for select to authenticated using ((select public.is_active_member()));

-- 한 단계 · 한 결제에 할 일 하나
create unique index if not exists tasks_bid_invoice_ref on public.tasks (origin_ref) where origin_ref like 'bid:%' or origin_ref like 'invoice:%';

-- 채팅방 카드(tasks_card)에서 'bid:' · 'invoice:' 를 빼는 것과 배정 알림을 잠깐 멈추는 표시(app.task_quiet)는 20261231220000 에 함께 있음
--  (운영에서 읽은 바탕: tasks_notify_assignee 8a33629bb10b2c4ccaf69d28b2c1950b · task_card 5b62105cb97239f24c73c62836226782)

-- 업무일로 n일 앞 (주말 · 공휴일 acct_holidays 는 세지 않음)
create or replace function private.bid_day(p_day date, p_back int) returns date language plpgsql stable set search_path = '' as $$
declare d date := p_day; n int := 0;
begin
  while n < p_back loop
    d := d - 1;
    if not private.rule_day_off(d) then n := n + 1; end if;
  end loop;
  return d;
end $$;

-- 이번 제출의 자료인지: 넣은 때와 문서 날짜를 함께 봄 ('지난 자료도 차수로 정리'로 넣은 예전 파일은 넣은 때가 오늘이라)
create or replace function private.bid_doc_counts(d public.project_documents, p_from timestamptz) returns boolean language sql immutable set search_path = '' as $$
  select d.status <> '폐기' and d.created_at >= p_from and coalesce(d.doc_date >= ((p_from - interval '30 days') at time zone 'Asia/Seoul')::date, true)
$$;

-- 올라온 자료를 보고 할 일을 끝냄 · p_reopen = 확정이 풀렸거나 확정본 뒤에 새 차수가 올라옴
create or replace function private.bid_docs_sync(p_project uuid, p_reopen boolean) returns void language plpgsql security definer set search_path = '' as $$
declare b public.project_bids; v_ref text := 'bid:' || p_project || ':'; v_ok boolean;
begin
  select * into b from public.project_bids where project_id = p_project;
  if not found then return; end if;
  update public.tasks t set status = '완료'
   where t.origin_ref in (v_ref || 'proposal', v_ref || 'quote') and t.status <> '완료'
     and exists (select 1 from public.project_documents d where d.project_id = p_project and private.bid_doc_counts(d, b.docs_from)
       and d.kind = case when t.origin_ref = v_ref || 'proposal' then '제안서' else '견적서' end);
  -- 문서마다 가장 새 차수가 모두 확정 (아직 안 올린 자료가 있으면 끝난 것이 아님)
  select bool_and(d.status = '확정') into v_ok from public.project_documents d
   where d.project_id = p_project and d.kind in ('제안서', '견적서') and d.is_latest and private.bid_doc_counts(d, b.docs_from);
  if coalesce(v_ok, false) then
    update public.tasks set status = '완료' where origin_ref = v_ref || 'confirm' and status <> '완료'
      and not exists (select 1 from public.tasks o where o.origin_ref in (v_ref || 'proposal', v_ref || 'quote') and o.status <> '완료');
  elsif p_reopen and b.due_at > now() then
    -- 제출까지 끝낸 뒤의 새 차수(협의)로는 다시 열지 않음
    update public.tasks set status = '할 일' where origin_ref = v_ref || 'confirm' and status = '완료'
      and not exists (select 1 from public.tasks o where o.origin_ref = v_ref || 'submit' and o.status = '완료');
  end if;
end $$;

create or replace function private.bid_docs_trigger() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.bid_docs_sync(new.project_id, tg_op = 'UPDATE' and old.status = '확정' and old.is_latest and (new.status <> '확정' or not new.is_latest));
  return null;
exception when others then
  raise warning 'bid_docs_sync: % (document %)', sqlerrm, new.id; -- 할 일을 못 고쳐도 문서는 저장됨
  return null;
end $$;
create or replace trigger project_documents_bid_tasks after insert or update of status, is_latest on public.project_documents
  for each row when (new.kind in ('제안서', '견적서')) execute function private.bid_docs_trigger();

-- 안 내는 자료의 할 일을 사람이 '완료'로 바꾸거나 지웠을 때: 나머지가 이미 확정됐으면 '대표 확인'도 끝남
create or replace function private.bid_step_trigger() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.bid_docs_sync(split_part(old.origin_ref, ':', 2)::uuid, false);
  return null;
exception when others then
  raise warning 'bid_step: % (task %)', sqlerrm, old.id;
  return null;
end $$;
create or replace trigger tasks_bid_step_done after update of status on public.tasks
  for each row when (old.origin_ref ~ '^bid:.+:(proposal|quote)$' and new.status = '완료' and old.status <> '완료') execute function private.bid_step_trigger();
create or replace trigger tasks_bid_step_gone after delete on public.tasks
  for each row when (old.origin_ref ~ '^bid:.+:(proposal|quote)$') execute function private.bid_step_trigger();

-- 마감을 지우거나 다음 회차로 넘어갈 때: 시작하지 않은 할 일(과 만들 때 이미 되어 있던 단계)만 지우고, 하고 있거나 끝낸 것은 지난 것으로 남김
create or replace function private.bid_close(p_project uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.tasks where origin_ref like 'bid:' || p_project || ':%' and (status = '할 일' or (status = '완료' and completed_at = created_at));
  update public.tasks set origin_ref = 'bidpast' || substr(origin_ref, 4) where origin_ref like 'bid:' || p_project || ':%';
$$;

create or replace function public.project_bid_save(p_project uuid, p_due timestamptz, p_owner uuid, p_place text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_day date := (p_due at time zone 'Asia/Seoul')::date;
  v_at text := to_char(p_due at time zone 'Asia/Seoul', 'HH24:MI');
  v_ref text := 'bid:' || p_project || ':';
  v_project text;
  v_owner uuid;
  v_place text := nullif(btrim(coalesce(p_place, '')), '');
  b public.project_bids;
  v_new boolean;
  v_moved boolean;
  v_from timestamptz := now() - interval '30 days';
  s record;
  v_open int;
  v_first uuid;
begin
  if not exists (select 1 from public.profiles where id = v_me and active and not coalesce(is_agent, false)) then
    raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501';
  end if;
  -- 두 사람이 함께 눌러도 한 번씩 차례로
  select name into v_project from public.projects where id = p_project for update;
  if not found then raise exception '프로젝트를 찾지 못했습니다.' using errcode = 'P0002'; end if;
  select * into b from public.project_bids where project_id = p_project;
  v_new := not found;
  if p_due is null then
    delete from public.project_bids where project_id = p_project; -- 먼저 지움: 할 일을 거두는 동안 '대표 확인'이 저절로 끝나지 않게
    perform private.bid_close(p_project);
    return;
  end if;
  if p_due <= now() and p_due is distinct from b.due_at then
    raise exception '이미 지난 시각입니다. 앞으로 올 마감을 넣어 주세요.' using errcode = '22023';
  end if;
  if char_length(v_place) > 200 then raise exception '제출 방법은 200자까지 적을 수 있습니다.' using errcode = '22023'; end if;
  v_owner := coalesce(p_owner, v_me);
  if not exists (select 1 from public.profiles where id = v_owner and active and not coalesce(is_agent, false)) then
    raise exception '담당할 팀원을 다시 골라 주세요.' using errcode = '22023';
  end if;
  v_moved := p_due is distinct from b.due_at;
  -- 제출을 마친 뒤 넣은 다른 마감은 새 제출 (마감 전에 일찍 낸 것도 · 화면의 '다음 마감 넣기'와 같은 기준)
  if not v_new and v_moved and exists (select 1 from public.tasks where origin_ref = v_ref || 'submit' and status = '완료') then
    delete from public.project_bids where project_id = p_project; -- 먼저 지움: 할 일을 거두는 동안 '대표 확인'이 저절로 끝나지 않게
    perform private.bid_close(p_project);
    v_new := true;
    v_from := now();
  end if;
  insert into public.project_bids (project_id, due_at, place, owner_id, docs_from, created_by) values (p_project, p_due, v_place, v_owner, v_from, v_me)
  on conflict (project_id) do update set due_at = excluded.due_at, place = excluded.place, owner_id = excluded.owner_id, updated_at = now();

  perform set_config('app.task_quiet', 'on', true); -- 배정 알림은 아래에서 한 통만
  for s in select * from (values
      ('proposal', '입찰제안서 올리기', greatest(v_today, private.bid_day(v_day, 3))),
      ('quote', '견적서 올리기', greatest(v_today, private.bid_day(v_day, 3))),
      ('confirm', '대표 확인 받기', greatest(v_today, private.bid_day(v_day, 2))),
      ('submit', '제출하기 (' || v_at || ' 마감)', v_day)) x(step, title, due) loop
    if v_new then
      insert into public.tasks (project_id, title, assignee_id, due_date, status, created_by, origin_ref)
      values (p_project, s.title, v_owner, s.due, '할 일', v_me, v_ref || s.step);
    else
      -- 사람이 지운 단계는 다시 만들지 않고, 끝낸 것과 다른 사람에게 따로 맡긴 것은 그대로
      update public.tasks t set
        title = case when s.step = 'submit' and t.title ~ '^제출하기 \([0-9:]+ 마감\)$' then s.title else t.title end,
        due_date = case when v_moved then s.due else t.due_date end,
        start_date = case when v_moved and t.start_date > s.due then s.due else t.start_date end,
        assignee_id = case when t.assignee_id is not distinct from b.owner_id then v_owner else t.assignee_id end
       where t.origin_ref = v_ref || s.step and t.status <> '완료';
    end if;
  end loop;
  perform set_config('app.task_quiet', '', true);

  if v_new then
    -- 이미 올라와 있는 자료는 된 것으로 · 오늘 한 일은 아니니 업무 일지에 저절로 적힌 줄은 뺌
    perform private.bid_docs_sync(p_project, false);
    delete from public.work_logs l using public.tasks t where l.task_id = t.id and t.origin_ref like v_ref || '%' and l.created_at = now();
  end if;

  if v_owner <> v_me and (v_new or v_owner is distinct from b.owner_id) then
    select count(*), (array_agg(id order by due_date, created_at, id))[1] into v_open, v_first from public.tasks
     where origin_ref like v_ref || '%' and status <> '완료' and assignee_id = v_owner;
    if v_open > 0 then
      perform public.notify(v_owner, '할 일', '새 할 일 배정 · 제출 마감 준비 ' || v_open || '가지',
        coalesce((select nullif(btrim(name), '') from public.profiles where id = v_me), '누군가') || '님이 배정했어요 · ' || v_project || ' · 마감 ' || to_char(v_day, 'MM.DD') || ' ' || v_at,
        '/projects?task=' || v_first);
    end if;
  end if;
end $$;

-- ── 계약 뒤 준비 ──
-- 아직 끊지 않은 받을 회차마다 세금계산서 할 일 (입금 예정일 7일 전 · 이미 있으면 건너뜀) → 만든 수
create or replace function private.invoice_tasks(p_project uuid, p_who uuid) returns int language plpgsql security definer set search_path = '' as $$
declare r record; v_today date := (now() at time zone 'Asia/Seoul')::date; v_title text; v_due date; v_seen text[] := '{}'; v_key text; n int := 0;
begin
  for r in select p.id, p.due_date, p.title, nullif(btrim(regexp_replace(coalesce(p.stage, ''), '\s*·?\s*\d+(\.\d+)?\s*%', '', 'g')), '') stage from public.payments p
      where p.project_id = p_project and p.direction = '수금' and not p.is_estimate and p.amount > 0 and p.status not in ('완료', '취소') and p.tax_invoice = '미발행'
        and not exists (select 1 from public.tasks t where t.origin_ref = 'invoice:' || p.id)
      order by p.due_date nulls last, p.created_at, p.id loop
    v_title := left('세금계산서 발행 · ' || coalesce(r.stage, r.title), 190);
    v_due := greatest(v_today, r.due_date - 7);
    if r.due_date is null then v_due := null; end if;
    -- 이름과 날짜가 같은 회차가 둘이면 번호로 나눔 (두 번 저장 막기에 걸리지 않게)
    v_key := v_title || coalesce(v_due::text, '');
    v_seen := v_seen || v_key;
    if cardinality(array_positions(v_seen, v_key)) > 1 then v_title := v_title || ' ' || cardinality(array_positions(v_seen, v_key)); end if;
    insert into public.tasks (project_id, title, memo, assignee_id, due_date, status, created_by, origin_ref)
    values (p_project, v_title, coalesce('입금 예정일 ' || to_char(r.due_date, 'YYYY.MM.DD') || E'\n', '') || '결제 대장에서 세금계산서를 ''발행''으로 바꾸면 저절로 끝납니다.', p_who, v_due, '할 일', p_who, 'invoice:' || r.id);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.project_invoice_tasks(p_project uuid) returns int language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid());
begin
  if not exists (select 1 from public.profiles where id = v_me and active and not coalesce(is_agent, false)) then
    raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501';
  end if;
  perform 1 from public.projects where id = p_project for update;
  if not found then raise exception '프로젝트를 찾지 못했습니다.' using errcode = 'P0002'; end if;
  return private.invoice_tasks(p_project, v_me);
end $$;

-- 받을 회차 만들기: 화면에서 본 계약 금액 그대로일 때만 · 회차가 하나라도 있으면 만들지 않음 (두 번 눌러도, 두 사람이 눌러도 한 번)
--  p_rows [{stage, amount(부가세 포함), vat, due_date}] · 공급가 합 = 매출 계약 금액
create or replace function public.project_receipts_create(p_project uuid, p_contract bigint, p_rows jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_client uuid;
  v_payee text;
  v_n int;
begin
  if not exists (select 1 from public.profiles where id = v_me and active and not coalesce(is_agent, false)) then
    raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501';
  end if;
  -- 결제를 넣는 다른 저장도 이 줄(외래 키)을 기다림
  select client_id into v_client from public.projects where id = p_project for update;
  if not found then raise exception '프로젝트를 찾지 못했습니다.' using errcode = 'P0002'; end if;
  if exists (select 1 from public.payments where project_id = p_project and direction = '수금' and not is_estimate and status <> '취소') then
    raise exception '받을 회차가 이미 있습니다. 결제 대장에서 확인해 주세요.' using errcode = 'P0001';
  end if;
  if coalesce(p_contract, 0) <= 0 or p_contract is distinct from (select contract_amount from public.project_finances where project_id = p_project) then
    raise exception '매출 계약 금액이 바뀌었습니다. 금액을 다시 확인해 주세요.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 12 then
    raise exception '회차는 1개부터 12개까지 나눌 수 있습니다.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_rows) r(stage text, amount bigint, vat bigint) where coalesce(r.amount, 0) <= 0 or coalesce(r.vat, -1) < 0 or r.vat >= r.amount or coalesce(btrim(r.stage), '') = '')
     or (select sum(r.amount - r.vat) from jsonb_to_recordset(p_rows) r(amount bigint, vat bigint)) <> p_contract then
    raise exception '회차 금액의 합이 계약 금액과 다릅니다.' using errcode = '22023';
  end if;
  select nullif(btrim(name), '') into v_payee from public.clients where id = v_client;
  insert into public.payments (direction, project_id, client_id, payee, title, contract_type, stage, amount, vat, tax_invoice, status, is_estimate, requested_date, due_date, created_by)
  select '수금', p_project, v_client, v_payee, coalesce(v_payee, '발주처') || ' ' || btrim(split_part(r.stage, '·', 1)), '세금계산서', btrim(r.stage), r.amount, r.vat, '미발행', '예정', false, null, r.due_date, v_me
    from jsonb_to_recordset(p_rows) r(stage text, amount bigint, vat bigint, due_date date);
  get diagnostics v_n = row_count;
  perform private.invoice_tasks(p_project, v_me);
  return v_n;
end $$;

-- 결제가 바뀌면 세금계산서 할 일도 따라감: 발행 → 완료(잘못 눌러 되돌리면 다시 할 일) · 취소 · 삭제 → 시작 안 한 것은 지움 · 예정일을 옮기면 기한도
create or replace function private.invoice_task_follow() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_ref text := 'invoice:' || old.id;
begin
  begin
    if tg_op = 'DELETE' then
      delete from public.tasks where origin_ref = v_ref and status = '할 일';
    elsif new.tax_invoice is distinct from old.tax_invoice and new.tax_invoice = '발행' then
      update public.tasks set status = '완료' where origin_ref = v_ref and status <> '완료';
    elsif new.status = '취소' or new.tax_invoice = '해당 없음' then
      delete from public.tasks where origin_ref = v_ref and status = '할 일';
    elsif old.tax_invoice = '발행' and new.tax_invoice = '미발행' then
      update public.tasks set status = '할 일' where origin_ref = v_ref and status = '완료';
    elsif new.due_date is distinct from old.due_date and new.due_date is not null then
      update public.tasks t set due_date = d.due, start_date = least(t.start_date, d.due)
        from (select greatest((now() at time zone 'Asia/Seoul')::date, new.due_date - 7) due) d where t.origin_ref = v_ref and t.status <> '완료';
    end if;
  exception when others then raise warning 'invoice_task_follow: % (payment %)', sqlerrm, old.id;
  end;
  return null;
end $$;
create or replace trigger payments_invoice_task_update after update of tax_invoice, status, due_date on public.payments
  for each row when (old.direction = '수금' and (new.tax_invoice, new.status, new.due_date) is distinct from (old.tax_invoice, old.status, old.due_date)) execute function private.invoice_task_follow();
create or replace trigger payments_invoice_task_delete after delete on public.payments
  for each row when (old.direction = '수금') execute function private.invoice_task_follow();

revoke all on function private.bid_day(date, int), private.bid_doc_counts(public.project_documents, timestamptz), private.bid_docs_sync(uuid, boolean), private.bid_docs_trigger(), private.bid_step_trigger(), private.bid_close(uuid), private.invoice_tasks(uuid, uuid), private.invoice_task_follow() from public, anon, authenticated;
revoke all on function public.project_bid_save(uuid, timestamptz, uuid, text), public.project_invoice_tasks(uuid), public.project_receipts_create(uuid, bigint, jsonb) from public, anon;
grant execute on function public.project_bid_save(uuid, timestamptz, uuid, text), public.project_invoice_tasks(uuid), public.project_receipts_create(uuid, bigint, jsonb) to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('bid-due-tasks', '프로젝트', 'PC', '팀원', '제출 마감을 넣으면 준비할 일이 생기기',
   E'프로젝트를 열고 ''제출 · 계약 자료''의 ''제출 마감 넣기''를 누릅니다.\n마감 날짜와 시각, 담당을 고르고 저장합니다.\n담당한 사람의 ''내 할 일''을 엽니다.',
   '제안서 · 견적서 · 대표 확인 · 제출 네 가지가 날짜와 함께 보이고, 담당에게 알림이 한 통만 옵니다.', '/projects', '2026-12-31', 1420)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';
