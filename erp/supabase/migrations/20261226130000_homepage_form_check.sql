-- 홈페이지 문의 기획서 드롭다운 · 언어 단추 자리(2026-12-26 대표 지시)를 실제 홈페이지에서 확인하는 한 줄
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('homepage-form-lang', '홈페이지', '휴대폰', '누구나', '문의 양식 드롭다운과 바닥글 언어 단추가 맞게 보이는지', E'홈페이지의 문의하기를 엽니다.\n기본 조건의 ''업종''을 눌러 하나를 고릅니다.\n맨 아래 바닥글까지 내려 ''한국어'' 단추를 누릅니다.', '업종 · 상권 · 면적 · 운영 기간이 고르는 목록이고, 언어 단추는 위쪽에 없고 바닥글에만 있으며 누르면 다섯 언어가 보입니다.', '/checks', '2026-12-26', 1010)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
