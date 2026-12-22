-- 실사용 확인 한 줄: 새 방식으로 만든 릴스 (2026-12-23 · 실제 맥 · 실제 촬영분)
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-reel-quality', '마케팅', 'PC', '누구나', '제작실에서 촬영 영상으로 만든 릴스가 볼 만한지',
   E'콘텐츠 제작실 › 제작 › 촬영 영상 편집을 엽니다.\n촬영 폴더를 고르고 ''편집 요청''을 누릅니다.\n십여 분 뒤 요청 기록에서 완성본을 소리 켜고 봅니다.',
   '여러 촬영 영상이 쓰이고, 노란 제목 · 대사 · AI 목소리 · 음악이 들어 있습니다. 빠진 영상이 있으면 이름이 적혀 있습니다. 대사가 화면에 보이는 것과 맞습니다.',
   '/review', '2026-12-23', 1150)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
