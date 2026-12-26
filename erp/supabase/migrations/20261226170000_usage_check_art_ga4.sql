-- 아트리어 애널리틱스가 저절로 이어지는지 (2026-12-26) — 사람이 구글 계정으로 해 볼 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('traffic-art-ga4', '마케팅', 'PC', '관리자', '아트리어 애널리틱스가 이어지는지',
   E'외부 연결에서 ''구글 통계 (아트리어)'' 줄을 봅니다.\n''켜는 화면 열기''를 누르고 구글 화면에서 ''사용''을 누릅니다.\n2분쯤 뒤 같은 줄의 ''다시 확인''을 누릅니다.',
   '''검색만'' 대신 ''연결됨''이라고 보입니다.', '/connect', '2026-12-26', 1320)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
