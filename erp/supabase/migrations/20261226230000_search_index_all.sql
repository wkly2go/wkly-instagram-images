-- 예전 글까지 모두 색인을 챙긴다 (2026-12-26 대표 '모든 포털 색인하고 seo,geo,aeo 개선 작업 시작해')
--  그전에는 최근 45일 글만 보아, 그보다 오래된 글(한국어 3천여 건)은 네이버 · 빙에 한 번도 알리지 않았고 구글 결과도 몰랐다
--  홈페이지가 모든 글을 돌려주면 45일이 지난 글은 archive 로 둔다: 서버가 새 글 다음 차례로 챙기고, 화면 목록(listed)에는 넣지 않는다
alter table public.search_index_pages add column if not exists archive boolean not null default false;
comment on column public.search_index_pages.archive is '45일이 지난 글 — 화면 목록에는 없고 서버만 챙김';

create or replace function public.search_index_sync(p_pages jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_new integer;
begin
  if jsonb_typeof(p_pages) <> 'array' or jsonb_array_length(p_pages) < 20 then raise exception '목록이 비어 있습니다.' using errcode = '22023'; end if;
  with src as materialized (
    select distinct on (x.url) x.url, x.kind, x.lang, x.title, x.published_at from jsonb_to_recordset(p_pages) x(url text, kind text, lang text, title text, published_at timestamptz)
    where x.url ~ '^https://www\.thewklyn\.com/' and char_length(x.url) <= 500),
  -- 제작실이나 개발실에서 방금 올린 글은 홈페이지 사이트맵(세 시간마다)보다 먼저
  posted as (
    select distinct on (p.url) p.url, case when p.url ~* '/trend/' then 'trend' when p.url ~* '/interview/' then 'interview' when p.url ~* '/schedule/' then 'popup' when p.url ~* '/popup-items/' then 'item' when p.url ~* '/space/' then 'space' when p.url ~* '/popup-portfolio/' then 'portfolio' else 'page' end kind,
      'ko' lang, left(coalesce(nullif(p.label, ''), c.title), 200) title, p.posted_at published_at
    from public.content_posts p left join public.content_reviews c on c.id = p.review_id
    where p.media = 'homepage' and p.url ~ '^https://www\.thewklyn\.com/[A-Za-z-]+/\?bmode=view&idx=[0-9]+$' and p.posted_at between now() - interval '2 days' and now()
      and not exists (select 1 from src where src.url = p.url) order by p.url, p.posted_at),
  every as materialized (
    select a.*, coalesce(a.published_at < now() - interval '45 days', false) archive from (select * from src union all select * from posted) a),
  gone as (update public.search_index_pages t set listed = false, archive = false where (t.listed or t.archive) and not exists (select 1 from every e where e.url = t.url) returning 1),
  put as (
    insert into public.search_index_pages as t (url, kind, lang, title, published_at, listed, archive) select url, kind, lang, title, published_at, not archive, archive from every
    on conflict (url) do update set kind = excluded.kind, title = excluded.title, published_at = excluded.published_at, listed = excluded.listed, archive = excluded.archive
      where (t.kind, t.title, t.published_at, t.listed, t.archive) is distinct from (excluded.kind, excluded.title, excluded.published_at, excluded.listed, excluded.archive)
    returning (xmax = 0) is_new)
  select count(*) filter (where is_new) into v_new from put;
  -- 사이트맵에서 빠진 글은 90일 뒤 지운다(홈페이지 글은 그대로)
  delete from public.search_index_pages where not listed and not archive and created_at < now() - interval '90 days';
  return v_new;
end $$;

create or replace function public.search_index_work(p_google integer, p_bing integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  with t as materialized (
    -- 45일이 지난 글은 새 글을 다 챙긴 다음
    select p.*, case when archive then 10 else 0 end + case when kind = 'page' then 0 when kind in ('interview', 'trend', 'portfolio', 'space') then 1 when kind = 'popup' then 2 else 3 end + case lang when 'ko' then 0 when 'en' then 1 else 2 end ord
    from public.search_index_pages p where listed or archive)
  select jsonb_build_object(
    'google', (select coalesce(jsonb_agg(url), '[]'::jsonb) from (
      select url from t where google_checked_at is null
        or google_state = 'indexed' and google_checked_at < now() - case when archive then interval '60 days' else interval '14 days' end
        or google_state is distinct from 'indexed' and google_checked_at < now() - case when archive then interval '21 days' when coalesce(published_at, now()) > now() - interval '14 days' then interval '23 hours' else interval '4 days' end
      order by archive, google_checked_at is not null, ord, published_at desc nulls first, url limit greatest(p_google, 0)) q),
    'bing_check', (select coalesce(jsonb_agg(url), '[]'::jsonb) from (
      select url from t where bing_crawled_at is null and (bing_checked_at is null or bing_checked_at < now() - case when archive then interval '14 days' else interval '2 days' end)
      order by archive, bing_checked_at is not null, ord, published_at desc nulls first, url limit greatest(p_bing, 0)) q),
    -- 빙이 아직 읽지 않은 것을 확인한 글만 · 한 번 보낸 글은 저절로 다시 보내지 않는다
    'bing_send', (select coalesce(jsonb_agg(url), '[]'::jsonb) from (
      select url from t where bing_sent_at is null and bing_crawled_at is null and bing_checked_at is not null
      order by coalesce(published_at, now()) < now() - interval '7 days', ord, published_at desc nulls first, url limit 100) q),
    -- 네이버와 외국 검색(IndexNow)에는 모든 글을 한 번씩만 · 한 시간에 100건 · 새 글 먼저.
    -- 예전 글도 11월 말부터 검색용 제목과 설명을 새로 쓴 뒤 알린 적이 없다
    'naver_send', (select coalesce(jsonb_agg(url), '[]'::jsonb) from (
      select url from t where naver_sent_at is null
      order by coalesce(published_at, now()) < now() - interval '7 days', ord, published_at desc nulls first, url limit 100) q))
$$;
