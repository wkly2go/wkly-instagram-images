-- 인터뷰 편에서 홈페이지 글까지 함께 올라가는지: 실제 크롬으로 해 봐야 아는 것(실사용 확인 한 줄)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('interview-home-post', '제작실', 'PC', '검수자', '인터뷰 편의 홈페이지 글이 함께 올라가는지',
   E'제작 › 한 주 편성에서 WHAT’S INTERVIEW 편을 엽니다.\n아래 홈페이지 글에서 분류를 고르고 브랜드가 보낸 사진을 넣습니다.\n글을 읽고 맞으면 ''확인하고 배포''를 누릅니다.\n올라가는 시각이 지난 뒤 ''배포 상태 보기''에서 주소를 눌러 봅니다.',
   '홈페이지 인터뷰 게시판에 답변이 받은 그대로 보이고, 예산과 향후 계획 답은 보이지 않습니다.', '/review?s=make', '2027-01-01', 1201)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
