-- 네이버 검색광고 몫을 300,000 → 380,000 으로 (부가세 포함 · 2026-12-31 12:17 대표 승인 '22,000으로 늘리기')
--  멈춘 ChatGPT 광고의 몫 440,000 가운데 80,000 을 옮긴다. 총액 2,300,000 · 기간 12/28~1/22 는 그대로.
--  올린 집행안(ad_plans)은 고칠 수 없으니, 승인한 범위를 적는 ad_trial_limits 에 'move' 로 적는다(ad-autopilot trial.ts 가 읽음).
--  다시 돌려도 두 번 옮기지 않음(더하지 않고 같은 값으로 바꿈).
update public.app_settings
   set value = value || '{"move":[{"from":"더위클리 · ChatGPT","to":"더위클리 · 네이버 검색","amount":80000}]}'::jsonb
 where key = 'ad_trial_limits' and value->>'plan_id' = '34a6c6fc-7dca-4951-9023-8e086bbb0ce4';
