-- 실사용 확인 목록: 위클리 보드 ↔ 피그마 양방향 (실제 피그마 데스크톱 앱에서 플러그인을 켜 보는 것은 사람이)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('board-figma-two-way', '협업·자료', 'PC', '누구나', '보드에서 고친 것이 피그마 원본에도 바뀌는지 (시험 파일에서)',
   E'위클리 보드 ''피그마 연결 시험''의 ''피그마 연결''에서 ''양방향 켜기''를 누르고 ''플러그인 받기''로 받은 압축을 풉니다.\n피그마 데스크톱 앱에서 시험 파일을 열고 플러그인 › 개발 › ''매니페스트에서 플러그인 가져오기''로 푼 폴더의 manifest.json 을 고릅니다.\n''위클리 보드 연결''을 켜고 보드에서 ''번호 복사''한 번호를 붙여 넣습니다.\n보드에서 글 한 줄과 상자 하나를 옮기고, 피그마에서도 글 한 줄을 고칩니다.',
   '플러그인 창에 ''위클리 보드와 연결됨''이 보이고, 양쪽 모두 몇 초 안에 따라 바뀝니다.', '/boards', '2027-01-02', 1108)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
