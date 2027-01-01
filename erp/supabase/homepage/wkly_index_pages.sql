-- 홈페이지 DB(qtfxdqvrqtwuswjriosj)에 적용하는 함수 — 인트라넷 DB 의 마이그레이션이 아님. 색인을 챙길 주소와 제목만 돌려준다(읽기만)
--  사이트맵(wkly_static 'sm-wkly' · 세 시간마다 새로 씀)에 있는 주소만 — 숨긴 글과 비공개 사본은 사이트맵에서 이미 빠져 있다
--  공개한 글 모두 + 게시판 첫 화면(2026-12-26 부터 · 그전에는 최근 45일). 45일이 지난 글은 인트라넷이 archive 로 나눠 둠. 팝업 아이템은 하루 수십 건이라 한국어만, 나머지 글은 외국어 페이지까지
--  <열쇠 지문> = 인트라넷 금고 HOME_TRAFFIC_KEY 의 sha256 (wkly_traffic_day 와 같은 값 · 운영 함수에는 실제 값이 들어 있음)
create or replace function public.wkly_index_pages(p_key text, p_days integer default 3650)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') <> '<열쇠 지문>' then raise exception 'forbidden' using errcode = '42501'; end if;
  return (
    with s as (select updated_at, body from public.wkly_static where name = 'sm-wkly'),
    u as materialized (
      select x url, coalesce(substring(x from '[?&]ln=([a-z-]+)'), 'ko') lang, coalesce(substring(x from '[?&]idx=([0-9]+)'), substring(x from '[?&]post=([0-9]+)'))::bigint idx
      from s, regexp_split_to_table(s.body, E'\n') x where x like 'https://www.thewklyn.com/%' and x not like '%?popup=%'),
    c as materialized (
      select distinct on (idx) idx, kind, title, published_at from public.wkly_contents
      where hidden is false and kind in ('popup', 'space', 'portfolio', 'item', 'interview', 'trend')
        and published_at > now() - make_interval(days => least(greatest(p_days, 1), 3650)) order by idx, id desc)
    select jsonb_build_object('sitemap_at', (select updated_at from s), 'sitemap_urls', (select count(*) from u), 'pages', coalesce(jsonb_agg(p), '[]'::jsonb)) from (
      select u.url, u.lang, 'page' kind, null::text title, null::timestamptz published_at from u where u.idx is null
      union all
      select u.url, u.lang, c.kind, left(c.title, 200), c.published_at from u join c using (idx) where u.lang = 'ko' or c.kind <> 'item'
      union all
      -- 2026-12-30: 특집기사(/feature)는 wkly_contents 에 없어 알림에서 빠져 있었음. 제목은 wk-links-data 에서
      select u.url, u.lang, 'trend', left(f.j->>'title', 200), (f.j->>'posted')::timestamptz from u join (
        select jsonb_array_elements(regexp_replace(regexp_replace(body, '^window\.WKCH=', ''), ';\s*$', '')::jsonb->'stories') j from public.wkly_static where name = 'wk-links-data') f
        on f.j->>'idx' = u.idx::text where u.url like 'https://www.thewklyn.com/feature/%'
      union all
      -- 2027-01-01: 월간 상권 리포트(/area-report)
      select u.url, u.lang, 'trend', left(r.title, 200), r.published_at from u join public.wkly_contents r on r.idx = u.idx and r.kind = 'area' and r.hidden is false
        where u.url like 'https://www.thewklyn.com/area-report/%') p);
end $function$;
revoke all on function public.wkly_index_pages(text, integer) from public, authenticated;
grant execute on function public.wkly_index_pages(text, integer) to anon;
