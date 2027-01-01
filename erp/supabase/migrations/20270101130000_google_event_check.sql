-- 실사용 확인: 내 구글 일정을 인트라넷에서 만들고 고치고 지우기 (2027-01-01 · 표 변경 없음)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('my-google-edit', '업무', 'PC', '회사 구글 계정으로 연결한 사람', '내 구글 일정을 인트라넷에서 만들고 고치고 지우기', E'개인 업무의 ''구글 추가''에서 ''회사 계정으로 로그인''을 누르고 일정 수정을 허용합니다.\n달력에서 날짜를 누르고 ''새 일정'' › ''구글 일정''으로 시험 일정을 저장합니다.\n그 일정을 눌러 시각을 바꾸고 저장한 뒤 ''삭제''를 누릅니다.', '저장 · 수정 · 삭제가 구글 캘린더에도 바로 보이고, 같은 일정이 두 번 나오지 않습니다.', '/my', '2027-01-01', 1341)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
