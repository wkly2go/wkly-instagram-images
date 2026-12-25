-- 색인 실사용 확인 글 고침 (2026-12-25 네이버 알림이 자동이 되어 손으로 할 것이 줄어듦 · 글만 바꿈, 결과는 안 건드림)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('search-index-ask', '마케팅', 'PC', '관리자', '구글 색인 요청 화면이 그 글로 바로 열리는지',
   E'콘텐츠 제작실의 리서치에서 검색 노출 맨 위 ''홈페이지 색인''을 엽니다.\n''구글에서 눌러야 할 것''의 ''구글 열기''를 누르고 열린 화면에서 ''색인 생성 요청''을 누릅니다.\n돌아와 ''요청함''을 누릅니다.',
   '구글 검사 화면이 그 글로 열리고, 요청한 날짜가 표에 남습니다.', '/review?s=research', '2026-12-25', 1281)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
