-- 계약 금액이 언제 누구 손으로 얼마에서 얼마로 바뀌었는지 남김 (2026-12-31) — 프로젝트 화면의 계약 금액 아래에 최근 세 번을 보임
--  줄은 트리거만 넣음(화면에서 넣거나 고치거나 지우지 못함) · 읽기는 활성 팀원(계약 금액과 같음)
create table if not exists public.project_finance_log (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  old_amount bigint,
  new_amount bigint,
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now()
);
comment on table public.project_finance_log is '매출 계약 금액(공급가) 변경 기록 — project_finances 트리거가 넣음 · changed_by 가 비면 서버가 바꾼 것';
create index if not exists project_finance_log_project_idx on public.project_finance_log (project_id, changed_at desc);
create index if not exists project_finance_log_changed_by_idx on public.project_finance_log (changed_by);
alter table public.project_finance_log enable row level security;
revoke all on table public.project_finance_log from public, anon, authenticated;
grant select on table public.project_finance_log to authenticated;
grant all on table public.project_finance_log to service_role;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'project_finance_log' and policyname = 'project_finance_log_read') then
    create policy project_finance_log_read on public.project_finance_log for select to authenticated using ((select public.is_active_member()));
  end if;
end $$;

-- 표에 쓰기 권한을 주지 않으려고 소유자 권한으로 돎. 누가 바꿀 수 있는지는 project_finances 의 RLS 가 이미 확인함.
--  로그인 id 가 profiles 에 없으면(서버 작업) 비워 둠 — 기록 때문에 계약 저장이 막히지 않게
create or replace function private.project_finance_log_add()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_old bigint;
begin
  if tg_op = 'UPDATE' then v_old := old.contract_amount; end if;
  if new.contract_amount is distinct from v_old then
    insert into public.project_finance_log (project_id, old_amount, new_amount, changed_by)
    values (new.project_id, v_old, new.contract_amount, (select p.id from public.profiles p where p.id = (select auth.uid())));
  end if;
  return null;
end $$;
revoke all on function private.project_finance_log_add() from public, anon, authenticated;
create or replace trigger project_finance_log_add after insert or update on public.project_finances for each row execute function private.project_finance_log_add();

notify pgrst, 'reload schema';
