-- 매일 성과 자료에 아트리어 홈페이지를 더함 (2026-12-25 대표 '구글 통계와 광고가 더위클리와 아트리어 두개다 등록됐는지 확인하고 실행해')
--  source 를 나눠(ga4_art · gsc_art) 더위클리 숫자와 섞이지 않게 한다. 자료는 바꾸지 않음
alter table public.traffic_metrics drop constraint if exists traffic_metrics_source_check;
alter table public.traffic_metrics add constraint traffic_metrics_source_check check (source in ('home', 'ga4', 'gsc', 'ga4_art', 'gsc_art', 'bing', 'meta_ad', 'youtube'));
