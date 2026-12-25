-- 릴스 첫 3초 규칙을 켜고 끄는 곳 (2026-12-25 · 서버 함수 video-worker 가 지시서를 쓸 때 읽음)
--  끄기: update public.app_settings set value = '{"on": false}', updated_at = now() where key = 'reel_hook';
--  켜져 있을 때 새로 만든 릴스만 바뀌고 plan->>'hook' 이 남는다. 이미 만든 릴스와 그 복사본은 그대로
insert into public.app_settings (key, value, updated_at) values ('reel_hook', '{"on": true}', now()) on conflict (key) do nothing;
