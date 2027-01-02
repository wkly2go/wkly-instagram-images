-- 위클리 보드 ↔ 피그마: 실제 피그마 앱에서 사람이 해 볼 확인 (2027-01-02 · 가짜 피그마로는 모양과 자리를 끝까지 말할 수 없음)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('figma-look', '위클리 보드', 'PC', '누구나', '보드에서 돌리고 그린 것이 피그마에도 같은 모양인지',
   E'피그마에서 새로 받은 플러그인을 열고, 시험용 파일을 연결한 보드를 엽니다.\n보드에서 사각형을 돌리고, 손그림과 마름모를 하나씩 그립니다.\n사각형 하나를 맨 뒤로 보냅니다.\n피그마에서 같은 자리를 봅니다.',
   '돌린 각도와 자리, 손그림 모양, 앞뒤 순서가 피그마에서도 보드와 같습니다.', '/boards', '2027-01-02', 1130),
  ('figma-photo', '위클리 보드', 'PC', '누구나', '보드에 넣은 사진과 둥근 모서리가 피그마에도 들어가는지',
   E'피그마에서 새로 받은 플러그인을 열고, 시험용 파일을 연결한 보드를 엽니다.\n연결된 슬라이드 안에 사진을 하나 넣습니다.\n사각형의 모서리 값을 24로, 다시 0으로 바꿉니다.\n피그마에서 플러그인 창을 닫고 보드를 봅니다.',
   '사진과 모서리가 몇 초 안에 피그마에 들어가고, 창을 닫으면 보드에 바로 끊긴 것으로 보입니다.', '/boards', '2027-01-02', 1131)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
