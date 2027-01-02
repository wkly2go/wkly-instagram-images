-- 경영 계획 (2027-01-02 대표 '위치와 권한 확정' — 금액은 관리자만, 팀원 계정으로는 불러올 수도 없게)
--  매출 목표가 든 app_settings 의 business_goals_… 줄을 지금은 로그인한 팀원이면 누구나 읽을 수 있어 관리자만 읽게 한다.
--  다른 설정 줄의 읽기와, 값은 바꾸지 않는다. 이 줄을 읽는 화면 · DB 함수는 아직 없다(2단계 매출 화면에서 관리자가 읽음).
alter policy app_settings_select on public.app_settings
  using ((select public.is_active_member()) and (not starts_with(key, 'business_goals') or (select public.is_admin())));

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('plan-board-member', '업무', 'PC', '팀원', '경영 계획이 팀원에게 금액 없이 보이는지',
   E'팀원 계정으로 로그인합니다.\n업무 › 경영 계획을 엽니다.\n연간, 월간, 주간을 차례로 누릅니다.',
   '프로젝트와 업무 일정이 보이고, 금액과 지원사업, 세무 일정은 보이지 않습니다.', '/plan', '2027-01-02', 1120)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
