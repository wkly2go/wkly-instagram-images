-- 월간 상권 리포트 게시판(/area-report) · 홈페이지 DB(wkly-reco) · 2027-01-01 적용
-- 목록 화면은 wk-area.js (wkly_static 'wk-area'), 부르는 줄은 wkly_static 'wk-qa' 맨 아래.
-- 되돌리기: wkly_static 'wk-qa-bak-20270101area', wkly_fn_bak '…-20270101area'

-- 1) 사이트맵에 게시판과 글을 넣음 (wkly_sitemap_refresh 가 이 함수를 읽음)
create or replace function public.wkly_feature_urls() returns table(loc text, lm timestamptz, image text) language sql stable set search_path to 'public' as $function$
 with s as (select jsonb_array_elements(regexp_replace(regexp_replace(body,'^window\.WKCH=',''),';\s*$','')::jsonb->'stories') j from wkly_static where name='wk-links-data'),
 a as (select idx, published_at, thumb from wkly_contents where kind='area' and hidden is false)
 select 'https://www.thewklyn.com/feature/?bmode=view&idx='||(j->>'idx'), greatest((j->>'posted')::timestamptz,(j->>'edited')::timestamptz), j->>'image' from s where j->>'idx' ~ '^\d+$'
 union all select 'https://www.thewklyn.com/feature', null, null where exists(select 1 from s)
 union all select 'https://www.thewklyn.com/area-report/?bmode=view&idx='||idx, published_at, thumb from a
 union all select 'https://www.thewklyn.com/area-report', null, null where exists(select 1 from a) $function$;

-- 2) 색인 알림 목록은 wkly_index_pages.sql 에 함께 넣음

-- 3) 트렌드 게시판에서 옮긴 글: 새 게시판 주소로 바꿈 (동기화는 area-report 를 읽지 않으니 새 호는 한 줄을 직접 넣음)
-- update public.wkly_contents set board='area-report', kind='area', hidden=false,
--   url='https://www.thewklyn.com/area-report/?idx='||idx||'&bmode=view' where idx in (<글 번호>);
-- select public.wkly_sitemap_refresh();
