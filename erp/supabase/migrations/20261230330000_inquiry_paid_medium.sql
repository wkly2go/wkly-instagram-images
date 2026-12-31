-- 검색광고 문의도 '광고 유입'으로 셈 (2026-12-30 대표 '광고비 관리 타이트하게 효과적으로헤')
-- web_inquiries.is_ad 는 유입 꼬리표가 'paid' 일 때만 참이라, 네이버 · 구글 검색광고(cpc)와 메타 자동 집행(paid_social)으로 온 문의가 광고 성과에서 빠졌음.
-- 저절로 계산되는 칸이라 식만 바꾸면 이미 들어온 문의도 다시 계산됨. 꼬리표가 없으면 그대로 비워 둠(모르는 것을 '아님'으로 적지 않음).
alter table public.web_inquiries
  alter column is_ad set expression as (lower(utm_medium) in ('paid', 'cpc', 'ppc', 'paid_social', 'paidsocial', 'paid_search'));

comment on column public.web_inquiries.is_ad is '광고로 온 문의 (utm_medium 이 paid · cpc · ppc · paid_social · paidsocial · paid_search)';
