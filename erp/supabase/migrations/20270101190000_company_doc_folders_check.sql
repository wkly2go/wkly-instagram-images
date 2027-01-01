-- 회사 자료실 폴더를 보던 화면에서 바로 정리 (2027-01-01 대표 '이상태에서 폴더이동하고 이름 바꾸고 폴더 새로 만들 수 있게 만들어')
--  - 표 · 함수 · 권한은 그대로(20261231120000 · 20270101140000 을 이어 씀). 실사용 확인의 글만 새 화면에 맞춘다
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('company-doc-groups', '협업·자료', 'PC', '관리자', '회사 자료실에서 폴더를 만들고 자료를 바로 옮길 수 있는지',
   E'회사 자료실에서 ''새 폴더''를 누르고 이름을 적어 ''만들기''를 누릅니다.\n자료 한 줄을 끌어 새 폴더에 놓습니다.\n자료와 폴더의 연필을 눌러 이름을 바꿔 봅니다.\n아래에 뜨는 ''되돌리기''를 누릅니다.',
   '옮긴 자료가 새 폴더 아래에 보이고, 되돌리기를 누르면 바로 앞 모습으로 돌아옵니다. 이미 보낸 공유 링크도 그대로 열립니다.', '/company', '2027-01-01', 1105)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
