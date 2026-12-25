-- 실사용 확인: 위쪽 바 장식이 화면을 계속 다시 그리던 것을 멈춘 뒤 실제 PC 에서 가벼워졌는지 (2026-12-25 대표 '인트라넷이 지금 너무 느려 해결해')
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('rest-motion', '공통', 'PC', '누구나', '인트라넷이 가벼워졌는지',
   E'인트라넷 위쪽 띠의 ''업데이트''를 누릅니다.\n메뉴 서너 곳을 옮겨 다닙니다.\n채팅이나 메모에 글을 입력합니다.',
   '누르면 바로 바뀌고 글자가 밀리지 않습니다. 아직 느리면 어느 화면에서 무엇을 눌렀을 때인지 적어 주세요.',
   '/', '2026-12-25', 1150)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
