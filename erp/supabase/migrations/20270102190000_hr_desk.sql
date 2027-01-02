-- 인사관리: 서류 · 급여명세서 · 법정 의무 (2027-01-02 대표 '관리자만 열람가능하게 만들고' · '인트라넷에서 급여 명세서 발송되게 만들어' · '5인 미만 회사의 필수 법적 교육 … 5인 이상으로 되면 자동으로 적용해')
--  ① 서류: 관리자만 읽고 쓰는 표와 비공개 보관함 hr-files. 회사 자료실 · 비서 · 검색 · 드라이브 · 공유 링크와 잇지 않는다
--  ② 급여명세서: 관리자가 내용을 보고 누른 것만 본인 화면으로. 저절로 만들거나 보내는 길 없음. 본인은 보낸 판만 본다
--  ③ 법정 의무: 규칙은 화면(lib/hrDuties.ts) 한 곳, 여기에는 회사별 사정과 한 교육 기록만
alter table public.hr_records add column if not exists company text check (company is null or company in ('아트리어', '더위클리'));
comment on column public.hr_records.company is '고용한 회사 (급여명세서 · 상시 인원 계산)';

create table if not exists public.hr_docs (
  id uuid primary key default gen_random_uuid(),
  company text not null check (company in ('아트리어', '더위클리')),
  profile_id uuid references public.profiles(id) on delete set null,
  person text not null default '' check (char_length(person) <= 40),
  kind text not null check (kind in ('근로계약서', '동의서 · 서약서', '증명서', '신분 · 자격', '교육 기록', '양식 · 검토', '기타')),
  title text not null check (char_length(title) between 1 and 200),
  starts_on date, ends_on date,
  note text not null default '' check (char_length(note) <= 500),
  file_path text not null unique, file_name text not null, file_size bigint not null default 0, mime text not null default '',
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create table if not exists public.payslips (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete restrict,
  company text not null check (company in ('아트리어', '더위클리')),
  month text not null check (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  pay_on date not null,
  from_on date not null, to_on date not null,
  pays jsonb not null default '[]', cuts jsonb not null default '[]',
  gross bigint not null default 0, cut bigint not null default 0, net bigint not null default 0,
  note text not null default '' check (char_length(note) <= 500),
  status text not null default '작성 중' check (status in ('작성 중', '보냄')),
  sent jsonb, sent_at timestamptz, sent_by uuid references public.profiles(id) on delete set null, seen_at timestamptz,
  history jsonb not null default '[]',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (profile_id, company, month), check (to_on >= from_on)
);
create table if not exists public.hr_firms (
  company text primary key check (company in ('아트리어', '더위클리')),
  extra int not null default 0 check (extra between 0 and 500),
  office_only boolean not null default false, builder boolean not null default false, pension boolean not null default false,
  together boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.hr_firms (company) values ('아트리어'), ('더위클리') on conflict do nothing;
create table if not exists public.hr_trainings (
  id uuid primary key default gen_random_uuid(),
  company text not null check (company in ('아트리어', '더위클리')),
  duty text not null check (duty ~ '^[a-z_]{2,30}$'),
  done_on date not null,
  how text not null default '' check (char_length(how) <= 200),
  people text not null default '' check (char_length(people) <= 300),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
do $$ declare t text; begin
  foreach t in array array['hr_docs', 'payslips', 'hr_firms', 'hr_trainings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))', t || '_admin', t);
  end loop;
end $$;
grant select, insert, update, delete on public.hr_docs, public.hr_trainings to authenticated;
grant select, update on public.hr_firms to authenticated;
grant select on public.payslips to authenticated; -- 쓰기는 아래 함수로만

insert into storage.buckets (id, name, public, file_size_limit) values ('hr-files', 'hr-files', false, 52428800) on conflict (id) do update set public = false;
drop policy if exists hr_files_admin on storage.objects;
create policy hr_files_admin on storage.objects for all to authenticated
  using (bucket_id = 'hr-files' and (select public.is_admin())) with check (bucket_id = 'hr-files' and (select public.is_admin()));

-- 항목 한 줄: {name, amount, how}. 연장 · 야간 · 휴일은 시간과 계산 방법이 있어야 함 (근로기준법 시행령 제27조의2)
create or replace function private.payslip_sum(p jsonb, p_pay boolean) returns bigint language plpgsql immutable set search_path to '' as $$
declare r jsonb; v bigint := 0;
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) > 30 then raise exception '항목을 확인해 주세요.' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(p) loop
    if char_length(btrim(coalesce(r ->> 'name', ''))) not between 1 and 40 or coalesce(r ->> 'amount', '') !~ '^[0-9]{1,10}$' or char_length(coalesce(r ->> 'how', '')) > 120 then
      raise exception '항목 이름과 금액을 확인해 주세요.' using errcode = '22023';
    end if;
    if p_pay and (r ->> 'name') ~ '연장|야간|휴일' and (r ->> 'amount')::bigint > 0 and coalesce(r ->> 'how', '') !~ '[0-9.]+ *시간' then
      raise exception '% 항목에는 시간과 계산 방법을 적어 주세요. 예: 통상시급 12,000 × 1.5 × 11시간', r ->> 'name' using errcode = '22023';
    end if;
    v := v + (r ->> 'amount')::bigint;
  end loop;
  return v;
end $$;

create or replace function public.payslip_save(p_id uuid, p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_id uuid; v_gross bigint := private.payslip_sum(p -> 'pays', true); v_cut bigint := private.payslip_sum(p -> 'cuts', false);
begin
  if not public.is_admin() then raise exception '관리자만 할 수 있습니다.' using errcode = '42501'; end if;
  if p::text ~ '[0-9]{6} *- *[1-8][0-9]{6}' then raise exception '주민등록번호는 적지 않습니다.' using errcode = '22023'; end if;
  if v_cut > v_gross then raise exception '공제가 지급 합계보다 큽니다.' using errcode = '22023'; end if;
  if p_id is null then
    insert into public.payslips (profile_id, company, month, pay_on, from_on, to_on, pays, cuts, gross, cut, net, note)
    values ((p ->> 'profile_id')::uuid, p ->> 'company', p ->> 'month', (p ->> 'pay_on')::date, (p ->> 'from_on')::date, (p ->> 'to_on')::date, p -> 'pays', p -> 'cuts', v_gross, v_cut, v_gross - v_cut, coalesce(p ->> 'note', '')) returning id into v_id;
  else
    update public.payslips set pay_on = (p ->> 'pay_on')::date, from_on = (p ->> 'from_on')::date, to_on = (p ->> 'to_on')::date, pays = p -> 'pays', cuts = p -> 'cuts',
      gross = v_gross, cut = v_cut, net = v_gross - v_cut, note = coalesce(p ->> 'note', ''), updated_at = clock_timestamp()
      where id = p_id and status = '작성 중' returning id into v_id;
    if v_id is null then raise exception '보낸 명세서는 고치기를 누른 뒤에 바꿀 수 있습니다.' using errcode = '55000'; end if;
  end if;
  return v_id;
exception when unique_violation then raise exception '그 달 명세서가 이미 있습니다.' using errcode = '23505';
end $$;

-- 관리자가 화면에서 본 그대로일 때만 한 번 보냄 (p_seen = 본 판의 updated_at)
create or replace function public.payslip_send(p_id uuid, p_seen timestamptz) returns boolean language plpgsql security definer set search_path to '' as $$
declare s public.payslips; v_old jsonb;
begin
  if not public.is_admin() then raise exception '관리자만 할 수 있습니다.' using errcode = '42501'; end if;
  select * into s from public.payslips where id = p_id for update;
  if s.id is null or s.status <> '작성 중' then raise exception '이미 보냈거나 없는 명세서입니다.' using errcode = '55000'; end if;
  if s.updated_at is distinct from p_seen then raise exception '본 뒤에 내용이 바뀌었습니다. 다시 확인해 주세요.' using errcode = '55000'; end if;
  if s.gross <= 0 then raise exception '지급 금액이 없습니다.' using errcode = '22023'; end if;
  v_old := s.sent;
  update public.payslips p set status = '보냄', sent_at = now(), sent_by = auth.uid(), seen_at = null,
    history = case when v_old is null then p.history else p.history || jsonb_build_array(v_old) end,
    sent = jsonb_build_object('company', s.company, 'month', s.month, 'pay_on', s.pay_on, 'from_on', s.from_on, 'to_on', s.to_on, 'pays', s.pays, 'cuts', s.cuts, 'gross', s.gross, 'cut', s.cut, 'net', s.net, 'note', s.note, 'sent_at', now(), 'again', v_old is not null,
      'name', (select x.name from public.profiles x where x.id = s.profile_id), 'no', (select h.employee_no from public.hr_records h where h.profile_id = s.profile_id), 'birthday', (select h.birthday from public.hr_records h where h.profile_id = s.profile_id))
    where p.id = p_id;
  -- 알림에는 금액을 넣지 않음. 인턴처럼 잠긴 계정에는 알림이 가지 않아 false 를 돌려줌
  return public.notify(s.profile_id, '알람', '급여명세서 도착 · ' || ltrim(right(s.month, 2), '0') || '월', '개인 업무에서 확인해 주세요. 본인만 볼 수 있습니다.', '/my?payslip=' || p_id) is not null;
end $$;

-- 보낸 것을 고치기: 다시 보낼 때까지 본인은 먼저 받은 판을 봄
create or replace function public.payslip_fix(p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 할 수 있습니다.' using errcode = '42501'; end if;
  update public.payslips set status = '작성 중', updated_at = clock_timestamp() where id = p_id and status = '보냄';
  if not found then raise exception '보낸 명세서가 아닙니다.' using errcode = '55000'; end if;
end $$;
create or replace function public.payslip_drop(p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 할 수 있습니다.' using errcode = '42501'; end if;
  delete from public.payslips where id = p_id and sent is null;
  if not found then raise exception '한 번 보낸 명세서는 지울 수 없습니다.' using errcode = '55000'; end if;
end $$;
create or replace function public.payslips_mine() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not (public.is_active_member() or private.intern_on(auth.uid())) then return '[]'; end if;
  return coalesce((select jsonb_agg(p.sent || jsonb_build_object('id', p.id, 'seen', p.seen_at is not null) order by p.month desc, p.company) from public.payslips p where p.profile_id = auth.uid() and p.sent is not null), '[]');
end $$;
create or replace function public.payslip_seen(p_id uuid) returns void language plpgsql security definer set search_path to '' as $$
begin
  if not (public.is_active_member() or private.intern_on(auth.uid())) then return; end if;
  update public.payslips set seen_at = now() where id = p_id and profile_id = auth.uid() and sent is not null and seen_at is null;
end $$;
revoke all on function private.payslip_sum(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.payslip_save(uuid, jsonb), public.payslip_send(uuid, timestamptz), public.payslip_fix(uuid), public.payslip_drop(uuid), public.payslips_mine(), public.payslip_seen(uuid) from public, anon;
grant execute on function public.payslip_save(uuid, jsonb), public.payslip_send(uuid, timestamptz), public.payslip_fix(uuid), public.payslip_drop(uuid), public.payslips_mine(), public.payslip_seen(uuid) to authenticated;


-- 알림 규칙: 20261231233000_mail_send.sql 의 본문에 급여명세서 한 줄만 더함
create or replace function private.notification_must_see(p_kind text, p_title text, p_link text, p_user uuid)
 returns boolean
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare v_task uuid; v_by uuid; v_staff boolean := private.notification_staff(p_user);
begin
  -- 급여명세서는 바로 (2027-01-02)
  if p_kind = '알람' and p_title like '급여명세서 도착 · %' then return true; end if;
  if p_title like '외부 협업방 · %' then return true; end if;
  -- 내가 보낸 메일의 답장 · 못 간 메일 · 갔는지 모르는 메일은 바로 (2026-12-31)
  if p_kind = '알람' and p_title ~ '^(메일 답장 도착|메일이 전달되지 않았습니다|메일 발송 확인 필요) · ' then return true; end if;
  if v_staff then
    if p_title like '아침 알림 · %' then return true; end if;
    -- 끝난 일을 알리기만 하는 것: 콘텐츠 승인됨 · 게시됨, 외근 · 재택 신청 승인, 휴대폰 출근 승인 (반려는 바로)
    if p_kind = '승인' and ((p_title ~ '^(승인됨|게시됨):' and coalesce(p_link, '') ~ '^/review')
         or p_title ~ ' 신청 승인 · [0-9]{2}-[0-9]{2}$' or p_title like '휴대폰 출근 승인%') then
      return false;
    end if;
    -- 근태 · 기한 지난 내 일 · 답을 기다리는 고객 · 스스로 맞춰 둔 알림 · 눌러 줘야 이어지는 확인
    if p_title ~ '^(출근 기록이 없습니다|기한 초과|고객 답장 · 회신 필요|인터뷰 섭외 답장|인터뷰 자료 수령 예정일 지남|나중에 보기 · |릴스 멘트 확인|내 비서가 권한을 요청했습니다)' then
      return true;
    end if;
    -- 할 일 알림은 날마다 되풀이되는 안내만 모으고, 비서가 전한 말('3시에 알려 줘' · 다른 팀원이 부탁한 것)은 바로
    if p_kind = '할 일' and p_title not like '새 할 일 배정%' then
      return p_title !~ '^(오늘 확인할 할 일|오늘 마감 미완료|오늘 요약|주간 보고 초안|AI 지시 )';
    end if;
  end if;
  if p_kind in ('승인', '멘션') then return true; end if;
  if p_kind = '알람' and (p_title like '문의 답장 필요%' or p_title like '후속 연락 시점%'
       or p_title like '%홈페이지 새 문의%' or p_title like '알람 · %') then
    return true;
  end if;
  -- '○○ 대표 지시 · 비서 전달' 처럼 제목 맨 앞이 대표 지시인 것만 ('AI 지시 완료 · …' 안의 낱말은 아님)
  if p_kind = '할 일' and p_title ~ '^[^ ]+ 대표 지시' then return true; end if;
  if p_kind = '할 일' and p_title like '마감 점검 · %' then return true; end if;
  if p_kind = '할 일' and p_title like '새 할 일 배정%' then
    begin
      v_task := substring(coalesce(p_link, '') from 'task=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})')::uuid;
    exception when others then v_task := null; end;
    -- 팀원: 내가 만든 것만 빼고 모두 바로 (AI 가 맡긴 것 · 만든 사람이 없는 자동 할 일 · 실사용 확인처럼 주소가 다른 것도)
    if v_task is null then return v_staff; end if;
    select t.created_by into v_by from public.tasks t where t.id = v_task;
    if v_staff then return v_by is distinct from p_user; end if;
    return v_by is not null and v_by <> p_user and exists (select 1 from public.profiles p where p.id = v_by and not p.is_agent);
  end if;
  return false;
end
$function$;
revoke all on function private.notification_must_see(text, text, text, uuid) from public, anon, authenticated;
