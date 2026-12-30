-- 실제 구글 계정으로만 확인할 수 있는 것: 개인 메일 캘린더 연결 (2026-12-28)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('my-google-calendar', '업무', 'PC', '대표', '개인 지메일 일정이 달력에 보이는지',
   E'개인 업무 › 달력의 ''구글 연동''을 누릅니다.\n''구글 계정 연결''을 누르고 개인 지메일을 고른 뒤 허용합니다.\n달력에서 개인 일정이 있는 날을 누릅니다.\n구글 창에 ''액세스 차단됨''이 나오면 ''안 됨''으로 적습니다.',
   '그날 목록에 🔒 표시로 개인 구글 일정이 보이고, 업무 일지에는 없습니다.', '/my', '2026-12-28', 1340)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
