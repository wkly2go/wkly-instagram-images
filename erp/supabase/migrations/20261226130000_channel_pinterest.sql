-- 2026-12-26 계정 숫자에 핀터레스트를 더함(대표 '인트라넷에 가입된거 연결하기해'). 게시물 표(post_metrics)는 그대로 네 매체.
-- 넣는 곳: 매일 보고가 Metricool 값을 private.channel_metrics_put 으로 넣음 — channel 'pinterest', metric 'impressions'(노출) · 'outbound_clicks'(홈페이지로 간 클릭) · 'followers'
alter table public.channel_metrics drop constraint if exists channel_metrics_media_check;
alter table public.channel_metrics add constraint channel_metrics_media_check
  check (media in ('instagram', 'youtube', 'tiktok', 'homepage', 'pinterest'));
