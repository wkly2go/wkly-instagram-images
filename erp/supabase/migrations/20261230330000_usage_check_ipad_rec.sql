-- 아이패드 회의 녹음 확인 한 줄 (2026-12-30 대표 '아이패드가 크롬에서 녹음이 안됨 … 고쳐') — 표 구조 변경 없음
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('board-meeting-ipad', '위클리 보드', '아이패드', '누구나', '아이패드 크롬 · 사파리에서 회의 녹음에 소리가 들어가는지',
   E'아이패드 크롬에서 프로젝트 보드를 새로고침해 엽니다.\n머리 줄의 마이크 단추 › ''녹음 시작''을 누르고 마이크를 허용합니다.\n10초쯤 말한 뒤 ''끝내고 저장''을 누릅니다.\n''녹음 내려받기''나 드라이브 폴더의 파일을 재생합니다.',
   '재생하면 말한 소리가 들립니다. 아이패드에서는 받아쓰기 없이 녹음만 저장됩니다.', '/boards', '2026-12-30', 961)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
