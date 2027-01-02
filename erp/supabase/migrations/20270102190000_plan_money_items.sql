-- 경영 계획 2단계 (2027-01-02 대표 '2단계 시작' — 매출 달성률 · 투자 일정)
--  ① plan_items  : 다른 메뉴에 없는 계획만 적는 표(아이템 · 신사업 · 인허가 · 투자 · 결정). 투자와 결정은 관리자만, 나머지도 admin_only 면 관리자만(관리자 전용 계획서에서 온 것). 금액은 투자에만.
--  ② plan_money  : 회사별 매출(세금계산서 공급가) · 입금 · 수주 · 수금 예정을 관리자에게만 집계해 줌. 두 회사 사이 계산서는 따로 세어 합산에서 뺌.
--  ③ plan_goals_set : 매출 목표 · 두 회사 사이 하도급 · 분기 배분을 관리자가 화면에서 고침.
--  실제 금액과 계획 내용은 이 파일에 적지 않는다.
create table if not exists public.plan_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('아이템', '신사업', '인허가', '투자', '결정')),
  company text check (company in ('AR', 'TW')),
  title text not null check (length(btrim(title)) between 1 and 120),
  stage text not null,
  start_on date,
  due_on date,
  owner_id uuid references public.profiles (id) on delete set null,
  project_id uuid references public.projects (id) on delete set null,
  blocked text check (length(blocked) <= 300),
  note text check (length(note) <= 500),
  amount bigint check (amount is null or (kind = '투자' and amount >= 0)),
  admin_only boolean not null default false,
  created_by uuid default auth.uid(),
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint plan_items_days check (start_on is null or due_on is null or start_on <= due_on),
  constraint plan_items_stage check (stage = any (case
    when kind in ('아이템', '신사업') then array['구상', '검증', '시험', '판매', '멈춤']
    when kind = '인허가' then array['예정', '진행', '완료', '멈춤']
    when kind = '투자' then array['준비', '접촉', '미팅', '조건 협의', '계약', '납입', '멈춤']
    else array['대기', '결정함'] end))
);
comment on table public.plan_items is '경영 계획 항목 — 프로젝트 · 할 일 · 지원사업에 없는 계획만. 투자 · 결정은 관리자만 (2027-01-02)';
alter table public.plan_items enable row level security;
revoke all on public.plan_items from anon;
grant select, insert, update, delete on public.plan_items to authenticated;
drop policy if exists plan_items_select on public.plan_items;
create policy plan_items_select on public.plan_items for select to authenticated
  using ((select public.is_active_member()) and ((kind not in ('투자', '결정') and not admin_only) or (select public.is_admin())));
drop policy if exists plan_items_insert on public.plan_items;
create policy plan_items_insert on public.plan_items for insert to authenticated with check ((select public.is_admin()));
drop policy if exists plan_items_delete on public.plan_items;
create policy plan_items_delete on public.plan_items for delete to authenticated using ((select public.is_admin()));
-- 담당자는 자기 항목의 단계 · 날짜 · 막힌 이유를 고칠 수 있음(투자 · 결정은 아님)
drop policy if exists plan_items_update on public.plan_items;
create policy plan_items_update on public.plan_items for update to authenticated
  using ((select public.is_admin()) or ((select public.is_active_member()) and owner_id = (select auth.uid()) and kind not in ('투자', '결정') and not admin_only))
  with check ((select public.is_admin()) or ((select public.is_active_member()) and owner_id = (select auth.uid()) and kind not in ('투자', '결정') and not admin_only));

create or replace function private.plan_items_touch() returns trigger language plpgsql set search_path to '' as $$
begin
  new.updated_at := now(); new.updated_by := auth.uid();
  if tg_op = 'UPDATE' then new.created_by := old.created_by; new.created_at := old.created_at; end if;
  return new;
end $$;
drop trigger if exists plan_items_touch on public.plan_items;
create trigger plan_items_touch before insert or update on public.plan_items for each row execute function private.plan_items_touch();

-- 회사: 세금계산서는 우리 쪽 사업자번호, 프로젝트는 구분 칸 (lib/company.ts 와 같은 규칙 · 공통 RS 는 더위클리)
create or replace function private.plan_company(p_division text) returns text language sql immutable set search_path to '' as
$$ select case when p_division = 'AR' then 'AR' when p_division in ('TW', 'RS') then 'TW' end $$;

create or replace function public.plan_money(p_year int) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  a date := make_date(p_year, 1, 1); b date := make_date(p_year, 12, 31); out jsonb;
begin
  if not coalesce(public.is_admin(), false) then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  if p_year is null or p_year not between 2020 and 2100 then raise exception '연도를 다시 골라 주세요.'; end if;
  with inv as (
    select case regexp_replace(coalesce(our_biz_no, ''), '\D', '', 'g') when '3028802334' then 'AR' when '2188703900' then 'TW' end co,
           regexp_replace(coalesce(partner_biz_no, ''), '\D', '', 'g') in ('3028802334', '2188703900') inner_deal,
           direction, write_date, supply, created_at
      from public.tax_invoices
  ), sale as (
    select co, extract(month from write_date)::int m, sum(supply) s, coalesce(sum(supply) filter (where inner_deal), 0) i
      from inv where direction = '매출' and co is not null and write_date between a and b group by 1, 2
  ), pay as (
    select private.plan_company(coalesce(p.division, left(p.code, 2))) co, y.direction, y.status, y.due_date, y.paid_date, y.amount, y.vat
      from public.payments y left join public.projects p on p.id = y.project_id
     where not y.is_estimate and y.status <> '취소'
  ), deal as (
    select private.plan_company(coalesce(p.division, left(p.code, 2))) co, extract(month from (p.deal_at at time zone 'Asia/Seoul'))::int m, count(*) n,
           sum(f.contract_amount) s, count(*) filter (where f.contract_amount is null) blank
      from public.projects p left join public.project_finances f on f.project_id = p.id
     where p.deal_result = '수주' and (p.deal_at at time zone 'Asia/Seoul')::date between a and b group by 1, 2
  )
  select jsonb_build_object(
    'year', p_year,
    'sales', (select coalesce(jsonb_agg(jsonb_build_object('co', co, 'm', m, 'sum', s, 'inner', i)), '[]') from sale),
    -- 그해 계산서(매출 · 매입)가 한 장이라도 들어왔는지 · 마지막 작성일 · 마지막으로 올린 날
    'files', (select coalesce(jsonb_agg(x), '[]') from (select co, count(*) filter (where write_date between a and b) n, max(write_date) last, max((created_at at time zone 'Asia/Seoul')::date) put from inv where co is not null group by co) x),
    'paid', (select coalesce(jsonb_agg(x), '[]') from (select co, extract(month from paid_date)::int m, sum(amount - vat) sum, count(*) n from pay where direction = '수금' and status = '완료' and paid_date between a and b group by 1, 2) x),
    'deals', (select coalesce(jsonb_agg(jsonb_build_object('co', co, 'm', m, 'n', n, 'sum', coalesce(s, 0), 'blank', blank)), '[]') from deal),
    -- 아직 안 끝난 수금 · 지급(실제 오갈 돈 = 부가세 포함). 날짜가 없으면 due 가 null
    'open', (select coalesce(jsonb_agg(x), '[]') from (select co, direction dir, due_date due, count(*) n, sum(amount) sum from pay where status in ('예정', '청구', '대기', '보류') group by 1, 2, 3 order by 3 nulls last) x)
  ) into out;
  return out;
end $$;
revoke all on function public.plan_money(int) from public, anon;
grant execute on function public.plan_money(int) to authenticated;

-- 팀원에게는 달성 비율(%)만. 금액은 내보내지 않음. 그해 계산서나 목표가 없으면 그 회사는 null
create or replace function public.plan_rates(p_year int) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare g jsonb; tw numeric; ar numeric; inn numeric; gt numeric; ga numeric; gi numeric;
begin
  if not coalesce(public.is_active_member(), false) then raise exception '로그인이 필요합니다.' using errcode = '42501'; end if;
  if p_year is null or p_year not between 2020 and 2100 then raise exception '연도를 다시 골라 주세요.'; end if;
  select value into g from public.app_settings where key = 'business_goals_' || p_year;
  gt := (g ->> 'wkly_revenue_krw')::numeric; ga := (g ->> 'arterior_revenue_krw')::numeric; gi := (g ->> 'inner_revenue_krw')::numeric;
  -- 그해 계산서가 한 장도 없는 회사는 null (sum 은 줄이 없으면 null)
  select sum(case when direction = '매출' then supply else 0 end) filter (where co = '2188703900'), sum(case when direction = '매출' then supply else 0 end) filter (where co = '3028802334'),
         coalesce(sum(supply) filter (where direction = '매출' and regexp_replace(coalesce(partner_biz_no, ''), '\D', '', 'g') in ('3028802334', '2188703900')), 0)
    into tw, ar, inn
    from (select *, regexp_replace(coalesce(our_biz_no, ''), '\D', '', 'g') co from public.tax_invoices where write_date between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)) i
   where co in ('2188703900', '3028802334');
  return jsonb_build_object('TW', round(tw * 100 / nullif(gt, 0)), 'AR', round(ar * 100 / nullif(ga, 0)), 'ALL', round((tw + ar - inn) * 100 / nullif(gt + ga - gi, 0)));
end $$;
revoke all on function public.plan_rates(int) from public, anon;
grant execute on function public.plan_rates(int) to authenticated;

create or replace function public.plan_goals_set(p_year int, p_goals jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare k text; v jsonb;
begin
  if not coalesce(public.is_admin(), false) then raise exception '관리자만 고칠 수 있습니다.' using errcode = '42501'; end if;
  if p_year is null or p_year not between 2020 and 2100 or jsonb_typeof(p_goals) is distinct from 'object' then raise exception '목표를 다시 적어 주세요.'; end if;
  for k, v in select * from jsonb_each(p_goals) loop
    if k in ('wkly_revenue_krw', 'arterior_revenue_krw', 'inner_revenue_krw') then
      if jsonb_typeof(v) <> 'number' or v::numeric < 0 or v::numeric > 1e12 then raise exception '금액을 다시 적어 주세요.'; end if;
    elsif k in ('wkly_quarters', 'arterior_quarters', 'inner_quarters') then
      if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) <> 4 or exists (select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) <> 'number' or e::numeric < 0) then raise exception '분기 금액 네 칸을 다시 적어 주세요.'; end if;
    elsif k = 'quarters_set' then
      if jsonb_typeof(v) <> 'boolean' then raise exception '목표를 다시 적어 주세요.'; end if;
    else raise exception '고칠 수 없는 칸입니다: %', k; end if;
  end loop;
  insert into public.app_settings (key, value) values ('business_goals_' || p_year, p_goals)
  on conflict (key) do update set value = public.app_settings.value || excluded.value;
end $$;
revoke all on function public.plan_goals_set(int, jsonb) from public, anon;
grant execute on function public.plan_goals_set(int, jsonb) to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('plan-board-money', '업무', 'PC', '관리자', '경영 계획의 매출과 수금 숫자가 장부와 같은지',
   E'업무 › 경영 계획에서 연간을 누릅니다.\n매출 칸의 아트리어 숫자를 입출금 장부의 세금계산서 매출 공급가 합계와 견줍니다.\n계획 항목에서 더하기를 눌러 시험 항목을 넣고 지웁니다.',
   '두 숫자가 같고, 계산서를 올리지 않은 회사는 확인 안 됨으로 보입니다. 넣은 항목이 달력에 보였다가 지우면 사라집니다.', '/plan', '2027-01-02', 1121)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
