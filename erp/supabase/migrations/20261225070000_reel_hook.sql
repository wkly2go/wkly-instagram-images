-- 릴스 첫 3초 규칙을 켜고 끄는 곳 (2026-12-25 · 서버 함수 video-worker 가 지시서를 쓸 때 읽음)
--  처음에는 꺼 둔다. 대표가 켜기로 하면: update public.app_settings set value = '{"on": true}', updated_at = now() where key = 'reel_hook';
--  켜져 있을 때 새로 만든 릴스만 바뀌고 plan->>'hook' 이 남는다. 이미 만든 릴스와 그 복사본은 그대로
insert into public.app_settings (key, value, updated_at) values ('reel_hook', '{"on": false}', now()) on conflict (key) do nothing;
