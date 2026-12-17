-- 결재 알림을 그 신청 한 건으로 바로 연결 (2026-12-17 대표 '결재를 올리면 해당 페이지로 바로 연결하게 만들어' · '모든 결재가 동일한 사항이야')
-- 결재함(approvals) 알림은 2026-12-02 부터 이미 '/approvals?id=<id>'. 이 파일은 남은 세 가지: 휴가 · 근무 신청(외근 · 재택 · 현장 직출) · 휴대폰 출근 확인 결과.
--
-- ① 휴가
-- 예전 링크(view=leave)는 업무·근태 첫 탭(현황)에 떨어졌음.
-- 새 링크 '/team?tab=leave&leave=<id>' → 휴가 탭이 열리고 그 신청 줄로 내려가 표시(관리자는 그 자리에서 승인 · 반려).
-- 네 함수 모두 바뀌는 것은 알림 링크뿐. 받는 사람 · 제목 · 본문 · 권한 검사 · 트리거는 운영 정의(2026-12-17 확인)와 같음. 표 · 기록 변경 없음.
create or replace function public.leave_records_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  r record;
begin
  select p.name into v_name from public.profiles p where p.id = new.profile_id;
  if tg_op = 'INSERT' and new.status = '신청' then
    for r in select p.id from public.profiles p where p.role = 'admin' and p.active and p.id <> new.profile_id loop
      perform public.notify(r.id, '승인',
        '휴가 신청 · ' || coalesce(v_name, '팀원') || ' ' || new.kind,
        to_char(new.start_date, 'MM.DD') || case when new.end_date > new.start_date then '~' || to_char(new.end_date, 'MM.DD') else '' end
          || ' · ' || new.days || '일',
        '/team?tab=leave&leave=' || new.id);
    end loop;
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status and new.status in ('승인', '반려')
        and new.profile_id is distinct from auth.uid() then
    perform public.notify(new.profile_id, '승인',
      '휴가 ' || new.status || ' · ' || new.kind,
      to_char(new.start_date, 'MM.DD') || ' · ' || new.days || '일',
      '/team?tab=leave&leave=' || new.id);
  end if;
  return null;
end;
$$;

revoke execute on function public.leave_records_notify() from public, anon, authenticated;

-- ② 근무 신청(외근 · 재택 · 현장 직출) → 관리자 알림: '/team?tab=attendance&plan=<id>' (그 신청 줄로 내려가 승인 · 반려)
create or replace function private.work_plan_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_name text := (select name from public.profiles where id = new.user_id);
begin
  if new.task_id is not null then
    return null;
  end if;
  for r in select p.id from public.profiles p where p.active and not p.is_agent and p.role = 'admin' and p.id <> new.user_id loop
    perform public.notify(r.id, '승인', '근무 신청 · ' || coalesce(v_name, '') || ' ' || new.kind || ' ' || to_char(new.day, 'MM-DD') || case when new.late then ' (늦은 신청)' else '' end, coalesce(new.place, '') || case when new.reason is not null then ' · ' || new.reason else '' end, '/team?tab=attendance&plan=' || new.id);
  end loop;
  return null;
end;
$$;

-- ③ 근무 신청 승인 · 반려 → 신청한 사람: 같은 주소
create or replace function public.decide_work_plan(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.work_plans;
begin
  if not public.is_admin() then
    raise exception '관리자만 승인할 수 있습니다.' using errcode = '42501';
  end if;
  if p_status not in ('승인', '반려') then
    raise exception '승인 또는 반려만 가능합니다.' using errcode = '22023';
  end if;
  update public.work_plans set status = p_status, decided_by = auth.uid(), decided_at = now() where id = p_id returning * into v;
  if v.id is null then
    raise exception '신청을 찾을 수 없습니다.' using errcode = '22023';
  end if;
  if p_status = '승인' then
    perform private.apply_work_plan(v.id);
  end if;
  perform public.notify(v.user_id, '승인', v.kind || ' 신청 ' || p_status || ' · ' || to_char(v.day, 'MM-DD'),
    case when p_status = '승인' then '그날 근태에 ' || v.kind || '(으)로 기록됩니다' || coalesce(' · ' || v.place, '') else coalesce(v.place, '') end, '/team?tab=attendance&plan=' || v.id);
end $$;

-- ④ 휴대폰 출근 인정 · 반려 → 본인: '/team?tab=attendance&checkin=<id>'
create or replace function public.decide_checkin(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.attendance_checkins;
begin
  if not public.is_admin() then
    raise exception '관리자만 확인할 수 있습니다.' using errcode = '42501';
  end if;
  if p_status not in ('승인', '반려') then
    raise exception '승인 또는 반려만 가능합니다.' using errcode = '22023';
  end if;
  update public.attendance_checkins set status = p_status, decided_by = auth.uid(), decided_at = now() where id = p_id returning * into v;
  if v.id is null then
    raise exception '기록을 찾을 수 없습니다.' using errcode = '22023';
  end if;
  perform public.notify(v.user_id, '승인', '휴대폰 출근 ' || p_status || ' · ' || to_char(v.day, 'MM-DD'), v.kind, '/team?tab=attendance&checkin=' || v.id);
end;
$$;
