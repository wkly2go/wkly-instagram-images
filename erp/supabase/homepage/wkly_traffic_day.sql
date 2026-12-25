-- 홈페이지 DB(qtfxdqvrqtwuswjriosj)에 2026-12-25 적용한 함수 — 인트라넷 DB 의 마이그레이션이 아님. 하루 방문 합계만 돌려준다
--  <열쇠 지문> = 인트라넷 금고 HOME_TRAFFIC_KEY 의 sha256 (운영 함수에는 실제 값이 들어 있음)
CREATE OR REPLACE FUNCTION public.wkly_traffic_day(p_key text, p_day date)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
declare v jsonb;
begin
  if encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') <> '<열쇠 지문>' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  with p as (
    select vid, board, dwell_ms, coalesce(ref_host, '') h, lower(coalesce(utm_source, '')) s, lower(coalesce(utm_medium, '')) m
    from public.wkly_pageviews
    where created_at >= (p_day::timestamp at time zone 'Asia/Seoul') and created_at < ((p_day + 1)::timestamp at time zone 'Asia/Seoul')
  ), c as (
    select *, case
      when m in ('cpc', 'ppc', 'paid', 'demandgen', 'display', 'paid_social') then '광고'
      when h ~ '(chatgpt|openai|perplexity|gemini\.google|claude\.ai|copilot|liner\.com|vertexaisearch)' or s ~ '(chatgpt|openai|perplexity|gemini|claude|copilot)' then 'AI 답변'
      when h ~ '(^|\.)search\.naver\.com$' or h in ('naver.com', 'www.naver.com', 'm.naver.com') then '네이버'
      when h ~ '(^|\.)google\.[a-z.]+$' and h !~ '(mail|docs|drive)\.google' or h = 'com.google.android.googlequicksearchbox' then '구글'
      when h ~ '(^|\.)daum\.net$' then '다음'
      when h ~ '(^|\.)bing\.com$' then '빙'
      when h ~ '(^|\.)yahoo\.' then '야후'
      when h ~ '(^|\.)zum\.com$' then '줌'
      when h ~ '(^|\.)nate\.com$' then '네이트'
      when h ~ '(^|\.)baidu\.com$' then '바이두'
      when h ~ '(^|\.)(yandex\.[a-z.]+|ya\.ru)$' then '얀덱스'
      when h ~ '(^|\.)duckduckgo\.com$' then '덕덕고'
      when h ~ '(instagram|facebook|threads|youtube|tiktok|twitter|x\.com|t\.co|kakao)' or s ~ '(instagram|facebook|meta|ig|youtube|tiktok|kakao)' then 'SNS'
      when h = '(internal)' then '홈페이지 안 이동'
      when h = '' and s = '' then '직접 방문'
      else '그 밖의 사이트' end ch
    from p
  )
  select jsonb_agg(x) into v from (
    -- quick: 어디서 왔는지 없고 5초도 안 머문 조회. 자동 프로그램이 섞여 있을 수 있어 따로 센다
    select 'total' dim, '전체' name, jsonb_build_object('views', count(*), 'visitors', count(distinct vid), 'quick', count(*) filter (where ch = '직접 방문' and coalesce(dwell_ms, 0) < 5000)) metrics from c having count(*) > 0
    union all
    select case when ch in ('네이버', '구글', '다음', '빙', '야후', '줌', '네이트', '바이두', '얀덱스', '덕덕고') then 'portal' else 'channel' end, ch, jsonb_build_object('views', count(*), 'visitors', count(distinct vid)) from c group by ch
    union all
    -- 포털에서 들어온 사람이 처음 본 게시판
    select 'landing', left(ch || ' · ' || coalesce(nullif(board, ''), '기타'), 300), jsonb_build_object('views', count(*), 'visitors', count(distinct vid)) from c where ch in ('네이버', '구글', '다음', '빙', '야후', '줌', '네이트', '바이두', '얀덱스', '덕덕고', 'AI 답변') group by 2
  ) x;
  return coalesce(v, '[]'::jsonb);
end $function$;
