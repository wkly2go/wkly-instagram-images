-- 실사용 확인 목록 한 줄 (2026-12-24 '새 버전으로 열기'를 눌러도 안내가 계속 나오던 것 고침)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('new-version-open', '마케팅', 'PC', '모두', '새 버전 안내가 떴던 컴퓨터에서 메뉴가 다시 열리는지',
   E'안내가 떴던 컴퓨터에서 인트라넷을 엽니다.\n안내가 보이면 ''새 버전으로 열기'' 또는 ''다시 받아 열기''를 누릅니다.\n마케팅 › 콘텐츠 제작실을 열고, F5 를 한 번 더 누릅니다.',
   '안내 없이 콘텐츠 제작실이 열리고, 새로고침해도 그대로 열립니다.', '/review', '2026-12-24', 1280)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
