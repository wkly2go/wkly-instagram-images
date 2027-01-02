-- 실사용 확인: 인사 서류가 대표 개인 드라이브에 백업되는지 (2027-01-02)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('hr-backup', '관리', 'PC', '관리자', '인사 서류가 대표 드라이브에 백업되는지',
   E'인사관리의 ''서류''에서 ''대표 드라이브 연결''을 누르고 개인 구글 계정으로 허용합니다.\n''서류 넣기''로 시험 파일 하나를 넣습니다.\n''지금 백업''을 누릅니다.\n아래에 생긴 폴더 이름을 눌러 엽니다.',
   '대표 개인 드라이브의 인사 백업 폴더에 그 파일이 있고, 화면의 ''남은 것''이 0건입니다.', '/hr?tab=docs', '2027-01-02', 1120)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
