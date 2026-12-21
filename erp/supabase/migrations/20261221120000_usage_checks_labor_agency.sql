-- 실사용 확인: 노무비 인력사무소 입금 한 건 (2026-12-21)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('labor-agency', '노무비 · 근로자사업소득', 'PC', '누구나', '인력사무소 대행 노무비가 입금 한 건으로 묶이는지', E'포켓몬 광주화석박물관 팝업 VMD 프로젝트 › 협력업체 관리 › 노무비 줄을 펼칩니다.\n''인력사무소 입금'' 칸의 은행 · 계좌 · 예금주를 적고 칸 밖을 누릅니다.\n''결제'' 메뉴의 결제 대장에서 일가인력 줄을 찾습니다.', '노무비 칸에 일가인력 입금 합계 2,814,440 과 7명 명세가 보이고, 결제 대장에는 일가인력 한 줄(계좌 포함)만 있습니다.', '/projects', '2026-12-21', 905)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
