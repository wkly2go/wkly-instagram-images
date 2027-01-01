-- 위클리 보드 ↔ 피그마 실시간 맞추기 고침 (2027-01-02 대표 '실시간 연동 가능하게 수정해')
--  - 표 · 함수 · 권한은 그대로. 실사용 확인 한 줄만 더한다
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('board-figma-live', '협업·자료', 'PC', '누구나', '피그마에서 고친 것이 누르지 않아도 보드에 따라 바뀌는지',
   E'위클리 보드에서 피그마를 이어 둔 보드를 열고 ''피그마 연결''에 ''실시간''이 보이는지 봅니다.\n보드와 피그마를 창 두 개로 나란히 둡니다.\n피그마에서 글 한 줄을 고치고 ''지금 맞추기''를 누르지 않은 채 30초 기다립니다.\n피그마에서 줄 앞에 ''1. ''을 쳐서 번호 목록을 만들고 다시 기다립니다.',
   '15~20초 안팎(늦어도 30초)에 보드의 글이 저절로 바뀌고, 번호 목록은 번호까지 보입니다.', '/boards', '2027-01-02', 1107)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
