-- 실사용 확인: 급여명세서가 본인 휴대폰에만 가는지 (2027-01-02)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('hr-payslip', '관리', '휴대폰', '관리자', '급여명세서가 본인 휴대폰에만 보이는지',
   E'인사관리의 ''급여명세서''에서 한 사람을 골라 ''적기''를 누르고 저장합니다.\n''보고 보내기''로 내용을 본 뒤 보내기를 누릅니다.\n그 직원의 휴대폰에서 알림을 눌러 명세서를 엽니다.\n다른 직원의 휴대폰에서 ''내 업무''를 봅니다.',
   '받은 사람의 내 업무에만 명세서가 있고, 알림에는 금액이 없습니다. 관리자 화면에는 ''본인 확인함''으로 바뀝니다.', '/hr?tab=pay', '2027-01-02', 1110)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
