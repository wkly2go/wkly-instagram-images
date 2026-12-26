-- 홈페이지 DB(qtfxdqvrqtwuswjriosj)에 적용하는 함수 — 인트라넷 DB 의 마이그레이션이 아님. 인용에 쓰는 합계만 돌려준다(읽기만 · 방문자 번호는 나가지 않음)
--  ① AI 답변에서 온 방문 ② 우리를 적은 듯한 바깥 사이트 ③ 매체에 내놓을 숫자의 바탕 ④ 글 앞부분 500자에 숫자 · 출처 · 날짜가 있는지(전체 글 칸 body 는 10월 뒤로 비어 있어 summary 로 봄)
--  <열쇠 지문> = 인트라넷 금고 HOME_TRAFFIC_KEY 의 sha256 (wkly_traffic_day 와 같은 값 · 운영 함수에는 실제 값이 들어 있음)
create or replace function public.wkly_cite_stats(p_key text, p_day date default (now() at time zone 'Asia/Seoul')::date)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') <> '<열쇠 지문>' then raise exception 'forbidden' using errcode = '42501'; end if;
  return (
    with v as materialized (
      select vid, board, idx, (created_at at time zone 'Asia/Seoul')::date d, lower(coalesce(ref_host, '')) h, lower(coalesce(utm_source, '')) s
      from public.wkly_pageviews where created_at >= ((p_day - 30)::timestamp at time zone 'Asia/Seoul') and created_at < ((p_day + 1)::timestamp at time zone 'Asia/Seoul')),
    ai as materialized (
      select *, case when h ~ '(chatgpt\.com|openai)' or s ~ '(chatgpt|openai)' then 'ChatGPT' when h ~ 'gemini\.google' or s = 'gemini' then 'Gemini' when h ~ 'perplexity' or s ~ 'perplexity' then 'Perplexity'
        when h ~ 'copilot' or s ~ 'copilot' then 'Copilot' when h ~ 'claude\.ai' then 'Claude' when h ~ 'liner\.com' then 'Liner' end who
      from v where h ~ '(chatgpt\.com|openai|gemini\.google|perplexity|copilot|claude\.ai|liner\.com)' or s ~ '^(chatgpt|openai|gemini|perplexity|copilot)'),
    c as materialized (
      select distinct on (board, idx) board, idx, kind, title, published_at, coalesce(body, '') body, left(coalesce(nullif(summary, ''), body, ''), 500) head
      from public.wkly_contents where hidden is false and board in ('schedule', 'trend', 'interview', 'space') order by board, idx, id desc),
    hit as (select board, idx, count(distinct vid) n from ai where idx is not null and d > p_day - 14 group by 1, 2),
    post as (
      select c.board, c.idx, left(c.title, 200) title, c.published_at::date at, coalesce(hit.n, 0) ai,
        c.head ~ '[0-9][0-9,.]*\s?(%|명|개|곳|원|평|㎡|배|건|일|시간|m|cm)' num, c.head ~ '(출처|자료\s?[:：]|에 따르면|공식 (홈페이지|계정|인스타그램|안내)|보도자료)' src,
        c.head ~ '(20[0-9]{2}\s?[년.-]\s?[0-9]{1,2}|[0-9]{1,2}월\s?[0-9]{1,2}일)' dated
      from c left join hit using (board, idx) where hit.n > 0 or c.board in ('trend', 'interview') and c.published_at > p_day - 60 or c.board = 'space' and c.published_at > p_day - 90),
    pop as (
      select case when region in ('성수', '홍대', '여의도', '용산', '잠실', '강남', '도심') then region else '그 밖' end area, end_date - start_date + 1 days, start_date
      from public.wkly_popups where start_date between p_day - 89 and p_day and end_date >= start_date and region <> '페스티벌' and coalesce(tag, '') not in ('축제', '페스티벌')),
    scene as (
      select bool_or(category = '포토스팟') photo, bool_or(category = '외부파사드') facade, bool_or(category = '인포데스크') desk, bool_or(category = '이벤트존') event
      from public.wkly_contents where board = 'POPUP-ITEMS' and hidden is false and category is not null and title !~* '(페스티벌|축제|festival|박람회|플래그십|도서관|홍보관|백화점|전시)' group by title having count(*) >= 8)
    select jsonb_build_object(
      'day', p_day,
      'ai', coalesce((select jsonb_agg(x order by x.d, x.who) from (select d, who, count(distinct vid) n from ai where who is not null and d > p_day - 14 group by 1, 2) x), '[]'::jsonb),
      'refs', coalesce((select jsonb_agg(x order by x.n desc) from (select h host, count(distinct vid) n, max(d) last from v where h ~ '^[a-z0-9.-]+\.[a-z]{2,}$' group by 1 having count(distinct vid) >= 2 order by 2 desc limit 80) x), '[]'::jsonb),
      'popups', (select jsonb_build_object('from', p_day - 89, 'n', count(*), 'median', percentile_cont(0.5) within group (order by days), 'short', count(*) filter (where days <= 7), 'friday', count(*) filter (where extract(isodow from start_date) = 5),
        'areas', (select coalesce(jsonb_agg(a order by a.n desc), '[]'::jsonb) from (select area, count(*) n, percentile_cont(0.5) within group (order by days) median from pop group by 1) a)) from pop),
      'scenes', (select jsonb_build_object('n', count(*), 'photo', count(*) filter (where photo), 'facade', count(*) filter (where facade), 'desk', count(*) filter (where desk), 'event', count(*) filter (where event)) from scene),
      'fees', (select jsonb_build_object('n', count(*), 'fee', count(*) filter (where body ~ '대관료[^▪]*[0-9][0-9,.]*\s?만\s?원')) from c where board = 'space'),
      'posts', coalesce((select jsonb_agg(p order by p.ai desc, p.at desc nulls last) from post p), '[]'::jsonb)));
end $function$;
revoke all on function public.wkly_cite_stats(text, date) from public, authenticated;
grant execute on function public.wkly_cite_stats(text, date) to anon;
