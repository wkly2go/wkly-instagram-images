-- 오늘 상태 '현장' (2026-12-13 대표 '현장도 만들어' — 왼쪽 칸 출근 고르기)
--  현장으로 바로 출근 = 근태 기록(attendance.kind)은 예전 그대로 '현장 직출', 오늘 상태만 '외근' 대신 '현장'으로 보임.
--  외근 · 재택처럼 그날 승인된 '현장 직출' 신청이 있어야 확인됨 (규칙 그대로).
alter table public.profiles
  drop constraint if exists profiles_today_status_check,
  add constraint profiles_today_status_check check (today_status in ('출근', '외근', '현장', '미팅', '재택', '휴가', '퇴근'));
-- attendance_punch: 마지막 줄의 '현장 직출' → '외근' 을 '현장' 으로 (나머지는 운영 본문 그대로 · 아래 do 블록이 그 한 줄만 바꿈)
do $$
declare v_def text;
begin
  select pg_get_functiondef(p.oid) into v_def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'attendance_punch';
  if v_def is null or position($q$when '현장 직출' then '외근'$q$ in v_def) = 0 then return; end if;
  execute replace(v_def, $q$when '현장 직출' then '외근'$q$, $q$when '현장 직출' then '현장'$q$);
end $$;
