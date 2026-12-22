-- 실사용 확인 (2026-12-22): 견적 내부용 보기 — 운영 관리자 계정 · 실제 견적으로 아직 못 해 본 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('estimate-internal-view', '설계·견적', 'PC', '관리자', '견적 내부용 보기의 원가 · 이윤이 실제와 맞는지',
   E'설계 › 프로젝트 › ''견적''을 엽니다.\n''내부용''을 누릅니다.\n줄마다 원가 · 이윤 · 이윤율을 실행 단가와 견줍니다.\n관리자가 아닌 계정으로 같은 화면을 엽니다.',
   '원가는 승인된 실행 단가 중 가장 싼 곳으로 계산되고, 원가를 모르는 줄은 ''–''로 나옵니다. 이윤이 0 아래인 줄은 빨강입니다. 관리자가 아닌 계정에는 ''고객용 · 내부용'' 고르기가 보이지 않습니다.',
   '/design', '2026-12-22', 1140)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
