-- 실사용 확인 한 줄: 제작실에서 기존 디자인 캐러셀 만들기 (2026-12-23 · 실제 계정 · 실제 드라이브 저장)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-classic-carousel', '마케팅', 'PC', '누구나', '제작실에서 인스타그램 캐러셀이 만들어지는지',
   E'콘텐츠 제작실 › 제작 › 캐러셀에서 만들 게시물을 누릅니다.\n글을 적고 ''사진 넣기''로 사진을 넣습니다.\n''검수 보내기''를 누릅니다.\n검수 탭에서 그 게시물을 열어 모든 장을 넘겨 봅니다.',
   '지금 인스타그램에 올라간 게시물과 같은 디자인이고, 글자가 잘리거나 겹치지 않습니다. 빈칸이 있으면 무엇이 남았는지 알려 줍니다.',
   '/review?m=carousel', '2026-12-23', 1160)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
