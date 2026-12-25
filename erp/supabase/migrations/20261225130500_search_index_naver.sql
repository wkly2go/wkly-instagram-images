-- 네이버 색인 자동 알림 (2026-12-25 대표 '네이버 색인은 자동으로 못하고있는데 해결해')
--  서버 함수 search-index 가 매시간 새 글 주소를 네이버 IndexNow 로 알린다. 열쇠는 홈페이지 app-ads.txt 에 같은 값만 적혀 있어야 한다(공개 값)
alter table public.search_index_pages add column if not exists naver_sent_at timestamptz;

create or replace function public.search_index_work(p_google integer, p_bing integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  with t as materialized (
    select p.*, case when kind = 'page' then 0 when kind in ('interview', 'trend', 'portfolio', 'space') then 1 when kind = 'popup' then 2 else 3 end + case lang when 'ko' then 0 when 'en' then 1 else 2 end ord
    from public.search_index_pages p where listed)
  select jsonb_build_object(
    'google', (select coalesce(jsonb_agg(url), '[]'::jsonb) from (
      select url from t where google_checked_at is null
        or google_state = 'indexed' and google_checked_at < now() - interval '14 days'
        or google_state is distinct from 'indexed' and google_checked_at < now() - case when coalesce(published_at, now()) > now() - interval '14 days' then interval '23 hours' else interval '4 days' end
      order by google_checked_at is not null, ord, published_at desc nulls first, url limit greatest(p_google, 0)) q),
    'bing_check', (select coalesce(jsonb_agg(url), '[]'::jsonb) from (
      select url from t where bing_crawled_at is null and (bing_checked_at is null or bing_checked_at < now() - interval '2 days')
      order by bing_checked_at is not null, ord, published_at desc nulls first, url limit greatest(p_bing, 0)) q),
    -- 빙이 아직 읽지 않은 것을 확인한 글만 · 한 번 보낸 글은 저절로 다시 보내지 않는다
    'bing_send', (select coalesce(jsonb_agg(url), '[]'::jsonb) from (
      select url from t where bing_sent_at is null and bing_crawled_at is null and bing_checked_at is not null
      order by coalesce(published_at, now()) < now() - interval '7 days', ord, published_at desc nulls first, url limit 100) q),
    -- 네이버에는 이 기능을 켠 뒤 새로 생긴 글(번역 글 포함)과 일주일 안의 글만, 한 번씩. 예전 글은 사이트맵이 맡는다(네이버 안내)
    'naver_send', (select coalesce(jsonb_agg(url), '[]'::jsonb) from (
      select url from t where naver_sent_at is null and (published_at > now() - interval '7 days' or created_at > timestamptz '2026-12-25 14:00+09')
      order by ord, published_at desc nulls first, url limit 100) q))
$$;

create or replace function public.search_index_put(p_rows jsonb)
returns void language sql security definer set search_path = '' as $$
  update public.search_index_pages t set
    google_state = coalesce(x.google_state, t.google_state), google_note = case when x.google_state is null then t.google_note else left(x.google_note, 200) end,
    google_crawled_at = coalesce(x.google_crawled_at, t.google_crawled_at), google_checked_at = coalesce(x.google_checked_at, t.google_checked_at), google_link = coalesce(x.google_link, t.google_link),
    bing_sent_at = coalesce(x.bing_sent_at, t.bing_sent_at), bing_crawled_at = coalesce(x.bing_crawled_at, t.bing_crawled_at), bing_checked_at = coalesce(x.bing_checked_at, t.bing_checked_at),
    naver_sent_at = coalesce(x.naver_sent_at, t.naver_sent_at)
  from jsonb_to_recordset(p_rows) x(url text, google_state text, google_note text, google_crawled_at timestamptz, google_checked_at timestamptz, google_link text, bing_sent_at timestamptz, bing_crawled_at timestamptz, bing_checked_at timestamptz, naver_sent_at timestamptz)
  where t.url = x.url
$$;

insert into public.app_settings (key, value) values ('indexnow_key', to_jsonb('d10a7dddb352ffad302a7e8753fdc9d7'::text)) on conflict (key) do nothing;
