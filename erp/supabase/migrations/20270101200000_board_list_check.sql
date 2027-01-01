-- 위클리 보드 첫 화면 다시 짬 (2027-01-01 대표 '화이트보드를 사용성 높게 만들어')
--  - 표 · 함수 · 권한은 그대로. 실사용 확인 한 줄만 더한다
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('board-list-cards', '협업·자료', 'PC · 휴대폰', '누구나', '위클리 보드를 그림으로 찾아 열 수 있는지',
   E'위클리 보드를 엽니다.\n그림 카드를 눌러 보드를 열고, 한 가지를 그린 뒤 30초쯤 두었다가 ''뒤로''를 누릅니다.\n위 칸에 프로젝트 이름을 적어 찾습니다.\n카드의 ''⋯''를 눌러 ''이름 바꾸기''를 해 봅니다.',
   '''뒤로''를 누르면 보드 목록으로 돌아오고, 카드의 그림에 방금 그린 것이 보입니다. 프로젝트 이름으로 그 보드가 나오고, 바꾼 이름이 카드에 보입니다.', '/boards', '2027-01-01', 1106)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
