-- 제작 첫 화면에서 모든 콘텐츠를 차례로 확인하고 배포 (2027-01-01) · 실사용 확인 한 줄만
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-ready-line', '제작실', 'PC', '검수자', '준비된 것이 차례로 열리고 배포까지 이어지는지',
   E'제작 › 한 주 편성에서 ''준비된 건 확인하고 배포''를 누릅니다.\n영상이나 글을 끝까지 보고 맞으면 배포 단추를 누릅니다.\n이어서 열리는 다음 것을 봅니다. 지금 정하지 않을 것은 ''다음''을 누릅니다.\n창을 닫고 남은 수를 봅니다.',
   '누른 것만 적힌 시각에 올라가고, 다음 것이 저절로 열리며, 단추의 수가 하나씩 줄어듭니다.', '/review?s=make', '2027-01-01', 1190)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
