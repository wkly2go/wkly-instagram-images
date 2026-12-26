-- 실사용 확인: 문서 편집 창 (2026-12-26)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('office-edit', '협업·자료', 'PC', '모두', '엑셀 · 워드 · PPT · 한글을 인트라넷 안에서 고칠 수 있는지',
   E'프로젝트 파일에서 엑셀 파일을 누릅니다.\n한 칸을 고치고 ''저장''을 누른 뒤 ''닫기''를 누릅니다.\n같은 폴더를 다시 열어 봅니다.\n워드, PPT, 한글 파일도 한 번씩 해 봅니다.',
   '원본은 그대로 있고 같은 폴더에 이름 끝이 _수정 인 새 파일이 생깁니다. 한글은 글과 표만 옮겨져 워드 파일로 저장됩니다.', '/drive', '2026-12-26', 1330),
  ('office-board', '협업·자료', 'PC', '모두', '위클리 보드에 넣은 문서를 고쳐 새 슬라이드로 받을 수 있는지',
   E'보드에 PPT 파일을 넣습니다.\n그 슬라이드를 누르고 위쪽 ''원본 편집''을 누릅니다.\n글을 고치고 ''저장''과 ''닫기''를 누릅니다.',
   '고친 내용의 새 슬라이드가 맨 뒤에 들어오고 앞의 슬라이드는 그대로 있습니다.', '/boards', '2026-12-26', 1331)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
