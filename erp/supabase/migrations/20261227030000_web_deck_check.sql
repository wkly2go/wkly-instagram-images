-- 효과 버전(웹 화면) 포트폴리오를 실제 휴대폰에서 확인하는 줄 (2026-12-27 · 표 · 권한은 그대로)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('company-web-deck', '협업·자료', '휴대폰', '누구나', '효과 버전 포트폴리오를 휴대폰에서 열고 넘길 수 있는지',
   E'회사 자료실에서 ''효과 버전'' 카드의 ''공유''를 누릅니다.\n''링크 만들기''를 누르고 ''링크 복사''를 누릅니다.\n복사한 주소를 로그인하지 않은 휴대폰에서 엽니다.\n위로 밀어 다음 장으로 넘기고, 위쪽 화살표도 눌러 봅니다.',
   '로그인 없이 첫 장이 보이고, 밀 때마다 사진과 글이 빠짐없이 다음 장으로 넘어갑니다.',
   '/company', '2026-12-27', 1101)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
