-- 홈페이지 글 색인 (2026-12-25 대표 '인트라넷에서 색인작업까지 모두 완료할 수 있도록 만들오')
--  최근 45일에 올린 홈페이지 글과 게시판 첫 화면을 한 줄씩 두고, 서버 함수 search-index 가 매시간
--   ① 새 글을 찾아 넣고 ② 빙에 보내고(빙 웹마스터 API · 남은 하루 한도 안) ③ 구글 색인 결과를 조회한다(서치 콘솔 URL 검사 API · 하루 2,000건 안)
--  구글의 '색인 생성 요청'과 네이버의 '웹 페이지 수집 요청'은 프로그램으로 받지 않아 사람이 누르고, 누른 때만 여기 적는다
create table if not exists public.search_index_pages (
  url text primary key check (url ~ '^https://www\.thewklyn\.com/' and char_length(url) <= 500),
  kind text not null check (kind in ('page', 'popup', 'space', 'portfolio', 'item', 'interview', 'trend')),
  lang text not null default 'ko' check (lang in ('ko', 'en', 'ja', 'zh-tw', 'zh-cn')),
  title text check (char_length(title) <= 200),
  published_at timestamptz,
  listed boolean not null default true,
  google_state text check (google_state in ('indexed', 'waiting', 'skipped', 'problem')),
  google_note text check (char_length(google_note) <= 200),
  google_crawled_at timestamptz,
  google_checked_at timestamptz,
  google_link text check (google_link ~ '^https://search\.google\.com/'),
  google_asked_at timestamptz,
  bing_sent_at timestamptz,
  bing_crawled_at timestamptz,
  bing_checked_at timestamptz,
  naver_asked_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.search_index_pages is '홈페이지 글의 색인 요청과 결과 (서버 함수 search-index)';
alter table public.search_index_pages enable row level security;
drop policy if exists search_index_pages_read on public.search_index_pages;
create policy search_index_pages_read on public.search_index_pages for select to authenticated using ((select public.is_active_member()));
revoke all on public.search_index_pages from public, anon, authenticated;
grant select on public.search_index_pages to authenticated;

-- 홈페이지에서 받은 목록을 맞춘다. 달라진 줄만 고치고, 사이트맵에서 빠진 글은 지우지 않고 listed 만 끈다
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
  every as (select * from src union all select * from posted),
  gone as (update public.search_index_pages t set listed = false where t.listed and not exists (select 1 from every e where e.url = t.url) returning 1),
  put as (
    insert into public.search_index_pages as t (url, kind, lang, title, published_at) select url, kind, lang, title, published_at from every
    on conflict (url) do update set kind = excluded.kind, title = excluded.title, published_at = excluded.published_at, listed = true
      where (t.kind, t.title, t.published_at, t.listed) is distinct from (excluded.kind, excluded.title, excluded.published_at, true)
    returning (xmax = 0) is_new)
  select count(*) filter (where is_new) into v_new from put;
  -- 오래된 글은 더 챙기지 않으므로 90일 뒤 지운다(홈페이지 글은 그대로)
  delete from public.search_index_pages where not listed and created_at < now() - interval '90 days';
  return v_new;
end $$;

-- 이번 차례에 할 일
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
      order by coalesce(published_at, now()) < now() - interval '7 days', ord, published_at desc nulls first, url limit 100) q))
$$;

create or replace function public.search_index_put(p_rows jsonb)
returns void language sql security definer set search_path = '' as $$
  update public.search_index_pages t set
    google_state = coalesce(x.google_state, t.google_state), google_note = case when x.google_state is null then t.google_note else left(x.google_note, 200) end,
    google_crawled_at = coalesce(x.google_crawled_at, t.google_crawled_at), google_checked_at = coalesce(x.google_checked_at, t.google_checked_at), google_link = coalesce(x.google_link, t.google_link),
    bing_sent_at = coalesce(x.bing_sent_at, t.bing_sent_at), bing_crawled_at = coalesce(x.bing_crawled_at, t.bing_crawled_at), bing_checked_at = coalesce(x.bing_checked_at, t.bing_checked_at)
  from jsonb_to_recordset(p_rows) x(url text, google_state text, google_note text, google_crawled_at timestamptz, google_checked_at timestamptz, google_link text, bing_sent_at timestamptz, bing_crawled_at timestamptz, bing_checked_at timestamptz)
  where t.url = x.url
$$;

-- 사람이 구글 · 네이버 화면에서 요청을 누른 뒤 적는다 (잘못 눌렀으면 p_done false)
create or replace function public.search_index_asked(p_url text, p_engine text, p_done boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select public.is_active_member()), false) then raise exception '팀원만 할 수 있습니다.' using errcode = '42501'; end if;
  if p_engine not in ('google', 'naver') then raise exception '요청 형식을 확인해 주세요.' using errcode = '22023'; end if;
  update public.search_index_pages set
    google_asked_at = case when p_engine = 'google' then case when p_done then now() end else google_asked_at end,
    naver_asked_at = case when p_engine = 'naver' then case when p_done then now() end else naver_asked_at end
  where url = p_url;
  if not found then raise exception '목록에 없는 글입니다.' using errcode = 'P0002'; end if;
end $$;

-- 화면의 마지막 결과 (열쇠 없음)
create or replace function public.search_index_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select public.is_active_member()) then (select value from public.app_settings where key = 'search_index_info') end
$$;

create or replace function private.search_index_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if not private.db_calm() then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/search-index',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{"action":"tick"}'::jsonb, timeout_milliseconds := 140000);
end $$;

revoke all on function public.search_index_sync(jsonb), public.search_index_work(integer, integer), public.search_index_put(jsonb), public.search_index_asked(text, text, boolean), public.search_index_status() from public, anon, authenticated;
revoke all on function private.search_index_tick() from public, anon, authenticated, service_role;
grant execute on function public.search_index_sync(jsonb), public.search_index_work(integer, integer), public.search_index_put(jsonb) to service_role;
grant execute on function public.search_index_asked(text, text, boolean), public.search_index_status() to authenticated;

select cron.schedule('search_index', '41 * * * *', 'select private.search_index_tick()');
notify pgrst, 'reload schema';

-- 실제 계정으로 사람이 해 볼 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('search-index-ask', '마케팅', 'PC', '관리자', '구글과 네이버 색인 요청 화면이 바로 열리는지',
   E'콘텐츠 제작실의 리서치에서 검색 노출 맨 위 ''홈페이지 색인''을 엽니다.\n구글 줄의 ''구글 열기''를 누르고 열린 화면에서 ''색인 생성 요청''을 누릅니다.\n돌아와 ''요청함''을 누릅니다.\n네이버 줄의 ''주소 복사하고 열기''를 누르고 붙여 넣어 확인을 누릅니다.',
   '글마다 구글 검사 화면이 그 글로 열리고, 요청한 날짜가 표에 남습니다.', '/review?s=research', '2026-12-25', 1281)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
