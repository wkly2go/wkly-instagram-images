-- 실사용 확인: 스크롤 정리를 실제 휴대폰 · 아이패드에서 (2026-12-25 대표 '인트라넷 스크롤 문제있는것 점검하고 수정해 가독성 높여')
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('scroll-phone', '공통', '휴대폰', '누구나', '휴대폰에서 화면 넘기기',
   E'''프로젝트''에서 목록을 조금 내린 뒤 하나를 엽니다.\n왼쪽 위 ''목록으로'' 화살표를 누릅니다.\n''채팅''에서 방을 열고 입력 칸을 눌러 글을 씁니다.',
   '프로젝트는 맨 위부터 열리고, 돌아오면 보던 줄에 있습니다. 대화방은 가장 새 말이 보이고 자판이 떠도 입력 칸이 가려지지 않습니다.',
   '/projects', '2026-12-25', 1160),
  ('scroll-tablet', '공통', '아이패드', '누구나', '아이패드 왼쪽 메뉴와 위쪽 바',
   E'아이패드를 세로로 들고 ''프로젝트''를 엽니다.\n화면을 아래로 끝까지 내립니다.\n왼쪽 아이콘으로 다른 화면으로 옮깁니다.',
   '내려도 위쪽 바와 왼쪽 아이콘 메뉴가 그대로 보이고, 새 화면은 맨 위부터 열립니다.',
   '/projects', '2026-12-25', 1161)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
