-- 더위클리 구글 광고 비용 받기와 한도 지키기를 열쇠 없는 길로 바꿈 (2026-12-25 대표 '너가 직접하고 꼭내가 필요한거만 말해' — 스크립트를 사람이 붙이지 않아도 되게)
-- 구글 애즈 스크립트(src/lib/googleAdsGuard.js) → 회사 드라이브의 시트 → 함수 ad-autopilot guard(매시 23분) → ad_daily · 집행 한도
-- 앞의 열쇠 함수(ad_google_key_new · ad_google_key_get)는 이제 쓰지 않음
insert into public.app_settings (key, value) values
  ('ad_google_trial_sheet', to_jsonb('1QzVqoSqqKWPqZZPcgZSDYY-mm1YpFrxEff5NXQSjYkk'::text)),
  ('ad_google_trial_local', '{"start": "2026-12-28", "end": "2027-01-22", "cap": 1000000}')
on conflict (key) do update set value = excluded.value;

update public.usage_checks set
  title = '더위클리 구글 광고 비용이 들어오는지',
  steps = E'콘텐츠 제작실 대시보드를 엽니다.\n광고 칸의 ''Google'' 비용을 구글 애즈 화면과 견줍니다.',
  expect = '광고가 나간 날에는 두 시간 안의 비용이 보입니다.', path = '/review', status = '대기'
where key = 'ad-google-guard';
