-- 게시물 현황: 매체에 올린 게시물의 숫자를 날마다 쌓고 한곳에서 봄 (2026-12-25)
--  대표 '매체들에 업데이트한 자료들을 매일 경과 보고해줘 다양한 측정 기록들을 기록 보고하고 개선 사항을 찾아, 그리고 게시물 배포 자료를 한곳에서 확인할 수 있도록 만들어'
--  인스타그램 · 유튜브는 서버가 매일 09:35 에 스스로 받고, 틱톡 · 홈페이지는 매일 보고하는 세션이 넣는다. 값은 고치지 않고 쌓기만 한다.
--  확인하지 못한 값은 0 이 아니라 빈칸. 매체마다 조회를 세는 방법이 달라 더하지 않는다.

-- 게시물을 알아보는 이름: 주소가 조금 달라도(shorts/ · watch?v= · 끝의 / · 꼬리표) 같은 게시물이면 같은 값 (lib/contentPerf.ts postRef 와 같은 규칙)
create or replace function private.post_ref(p_url text)
returns text language sql immutable set search_path = '' as $$
  select case private.post_media(btrim(p_url))
    when 'instagram' then 'instagram:' || coalesce((regexp_match(p_url, '/(?:reel|reels|p|tv)/([A-Za-z0-9_-]+)'))[1], btrim(p_url))
    when 'youtube' then 'youtube:' || coalesce((regexp_match(p_url, '(?:/shorts/|/live/|youtu\.be/|[?&]v=)([A-Za-z0-9_-]{6,})'))[1], btrim(p_url))
    when 'tiktok' then 'tiktok:' || coalesce((regexp_match(p_url, '/(?:video|photo)/(\d+)'))[1], btrim(p_url))
    when 'homepage' then 'homepage:' || coalesce((regexp_match(p_url, '[?&]idx=(\d+)'))[1], btrim(p_url)) end
$$;

create table if not exists public.post_metrics (
  id bigint generated always as identity primary key,
  ref text not null,
  media text not null check (media in ('instagram', 'youtube', 'tiktok', 'homepage')),
  url text not null check (char_length(url) <= 500 and url ~ '^https://'),
  post_key text not null default '' check (char_length(post_key) <= 80),
  title text not null default '' check (char_length(title) <= 200),
  published_at timestamptz,
  measured_at timestamptz not null,
  views bigint check (views >= 0), ad_views bigint check (ad_views >= 0), reach bigint check (reach >= 0),
  likes bigint check (likes >= 0), comments bigint check (comments >= 0), saves bigint check (saves >= 0), shares bigint check (shares >= 0),
  avg_watch_sec numeric(8, 2) check (avg_watch_sec >= 0),
  note text not null default '' check (char_length(note) <= 500),
  via text not null default 'hand' check (via in ('auto', 'hand')),
  unique (ref, measured_at)
);
create index if not exists post_metrics_measured_idx on public.post_metrics (measured_at desc);
create table if not exists public.channel_metrics (
  day date not null,
  media text not null check (media in ('instagram', 'youtube', 'tiktok', 'homepage')),
  metric text not null check (metric ~ '^[a-z_]{2,40}$'),
  value numeric not null check (value >= 0),
  updated_at timestamptz not null default now(),
  primary key (day, media, metric)
);
-- 매일 보고: 잘된 것 · 안된 것 · 오늘 바꿀 것
create table if not exists public.content_reports (
  day date primary key,
  good text not null default '' check (char_length(good) <= 1000),
  bad text not null default '' check (char_length(bad) <= 1000),
  next text not null default '' check (char_length(next) <= 1000),
  body text not null default '' check (char_length(body) <= 20000),
  updated_at timestamptz not null default now()
);
alter table public.post_metrics enable row level security;
alter table public.channel_metrics enable row level security;
alter table public.content_reports enable row level security;
revoke all on table public.post_metrics, public.channel_metrics, public.content_reports from anon, authenticated;
grant select on table public.post_metrics, public.channel_metrics, public.content_reports to authenticated;
grant all on table public.post_metrics, public.channel_metrics, public.content_reports to service_role;
create policy post_metrics_read on public.post_metrics for select to authenticated using ((select public.is_active_member()));
create policy channel_metrics_read on public.channel_metrics for select to authenticated using ((select public.is_active_member()));
create policy content_reports_read on public.content_reports for select to authenticated using ((select public.is_active_member()));

-- 잰 값 넣기 (자동 수집과 매일 보고하는 세션). 빈 글자는 빈칸으로, 같은 게시물을 같은 시각에 잰 것은 한 번만
create or replace function private.post_metrics_put(p jsonb, p_via text default 'hand')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_all int := jsonb_array_length(p); v_saved int;
begin
  insert into public.post_metrics (ref, media, url, post_key, title, published_at, measured_at, views, ad_views, reach, likes, comments, saves, shares, avg_watch_sec, note, via)
  select private.post_ref(x ->> 'url'), private.post_media(btrim(x ->> 'url')), btrim(x ->> 'url'), left(coalesce(x ->> 'post_key', ''), 80), left(btrim(coalesce(x ->> 'title', '')), 200),
    nullif(x ->> 'published_at', '')::timestamptz, (x ->> 'measured_at')::timestamptz,
    nullif(x ->> 'views', '')::bigint, nullif(x ->> 'ad_views', '')::bigint, nullif(x ->> 'reach', '')::bigint, nullif(x ->> 'likes', '')::bigint, nullif(x ->> 'comments', '')::bigint,
    nullif(x ->> 'saves', '')::bigint, nullif(x ->> 'shares', '')::bigint, nullif(x ->> 'avg_watch_sec', '')::numeric, left(coalesce(x ->> 'note', ''), 500), p_via
  from jsonb_array_elements(p) x
  where private.post_media(btrim(x ->> 'url')) is not null and nullif(x ->> 'measured_at', '') is not null
  on conflict (ref, measured_at) do nothing;
  get diagnostics v_saved = row_count;
  return jsonb_build_object('saved', v_saved, 'skipped', v_all - v_saved);
end $$;
create or replace function private.channel_metrics_put(p jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.channel_metrics (day, media, metric, value)
  select (x ->> 'date')::date, x ->> 'channel', x ->> 'metric', (x ->> 'value')::numeric from jsonb_array_elements(p) x where nullif(x ->> 'value', '') is not null
  on conflict (day, media, metric) do update set value = excluded.value, updated_at = now();
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function private.content_report_put(p jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.content_reports (day, good, bad, next, body)
  values ((p ->> 'day')::date, btrim(coalesce(p ->> 'good', '')), btrim(coalesce(p ->> 'bad', '')), btrim(coalesce(p ->> 'next', '')), btrim(coalesce(p ->> 'body', '')))
  on conflict (day) do update set good = excluded.good, bad = excluded.bad, next = excluded.next, body = excluded.body, updated_at = now()
$$;

-- 화면용: 게시물마다 날짜별 마지막 값. 같은 날 여러 번 쟀으면 항목마다 빈칸이 아닌 마지막 값(자동과 사람이 잰 것이 섞여도 서로 지우지 않음)
create or replace function public.post_performance(p_days int default 30)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with m as (
    select *, (measured_at at time zone 'Asia/Seoul')::date as d from public.post_metrics
    where measured_at > now() - interval '15 days'
      and (published_at is null or published_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 400)))
  ), day as (
    select ref, d, max(measured_at) as at,
      (array_agg(views order by measured_at desc) filter (where views is not null))[1] as views,
      (array_agg(ad_views order by measured_at desc) filter (where ad_views is not null))[1] as ad_views,
      (array_agg(reach order by measured_at desc) filter (where reach is not null))[1] as reach,
      (array_agg(likes order by measured_at desc) filter (where likes is not null))[1] as likes,
      (array_agg(comments order by measured_at desc) filter (where comments is not null))[1] as comments,
      (array_agg(saves order by measured_at desc) filter (where saves is not null))[1] as saves,
      (array_agg(shares order by measured_at desc) filter (where shares is not null))[1] as shares,
      (array_agg(avg_watch_sec order by measured_at desc) filter (where avg_watch_sec is not null))[1] as watch
    from m group by ref, d
  ), post as (
    select ref, (array_agg(media))[1] as media, (array_agg(url order by measured_at desc))[1] as url,
      coalesce((array_agg(title order by measured_at desc) filter (where title <> ''))[1], '') as title, min(published_at) as published_at from m group by ref
  )
  select coalesce(jsonb_agg(jsonb_build_object('ref', p.ref, 'media', p.media, 'url', p.url, 'title', p.title, 'published_at', p.published_at,
    'days', (select jsonb_agg(jsonb_build_object('d', x.d, 'at', x.at, 'views', x.views, 'ad_views', x.ad_views, 'reach', x.reach, 'likes', x.likes, 'comments', x.comments, 'saves', x.saves, 'shares', x.shares, 'watch', x.watch) order by x.d) from day x where x.ref = p.ref))
    order by p.published_at desc nulls last), '[]'::jsonb) from post p
$$;
revoke all on function public.post_performance(int) from public, anon;
grant execute on function public.post_performance(int) to authenticated, service_role;

-- 매일 자동으로 받기: 인스타그램 · 유튜브 우리 계정의 최근 게시물 50개와 팔로워 · 구독자 (열쇠는 금고 · 읽기만)
create or replace function private.post_metrics_tick()
returns text language plpgsql security definer set search_path = '' as $$
declare
  k text; r extensions.http_response; ids text; v_rows jsonb; x record;
  v_at timestamptz := date_trunc('minute', now()); v_day date := (now() at time zone 'Asia/Seoul')::date;
  v_out text := ''; v_watch jsonb := '{}';
begin
  -- 한 매체가 실패해도 다른 매체는 받음
  begin
    select btrim(decrypted_secret) into k from vault.decrypted_secrets where name = 'INSTAGRAM_ACCESS_TOKEN' limit 1;
    if coalesce(k, '') <> '' then
      perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '25');
      r := extensions.http_get('https://graph.instagram.com/v21.0/me/media?fields=id,permalink,caption,timestamp,media_product_type,like_count,comments_count,insights.metric(views,reach,saved,shares)&limit=50&access_token=' || k);
      if r.status = 200 then
        -- 평균 시청 시간은 릴스에만 있어 하나씩 (올린 지 열흘 안의 것만)
        for x in select m ->> 'id' as id from jsonb_array_elements(r.content::jsonb -> 'data') m
                  where m ->> 'media_product_type' = 'REELS' and (m ->> 'timestamp')::timestamptz > now() - interval '10 days' limit 20 loop
          declare w extensions.http_response;
          begin
            perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '5');
            w := extensions.http_get('https://graph.instagram.com/v21.0/' || x.id || '/insights?metric=ig_reels_avg_watch_time&access_token=' || k);
            if w.status = 200 then v_watch := v_watch || jsonb_build_object(x.id, round((w.content::jsonb #>> '{data,0,values,0,value}')::numeric / 1000, 2)); end if;
          exception when others then null;
          end;
        end loop;
        select jsonb_agg(jsonb_build_object('url', m ->> 'permalink', 'measured_at', v_at, 'published_at', m ->> 'timestamp',
            'title', left(split_part(coalesce(m ->> 'caption', ''), E'\n', 1), 200), 'likes', m ->> 'like_count', 'comments', m ->> 'comments_count', 'avg_watch_sec', v_watch ->> (m ->> 'id'),
            'views', i.v ->> 'views', 'reach', i.v ->> 'reach', 'saves', i.v ->> 'saved', 'shares', i.v ->> 'shares')) into v_rows
          from jsonb_array_elements(r.content::jsonb -> 'data') m
          left join lateral (select jsonb_object_agg(n ->> 'name', n #> '{values,0,value}') v from jsonb_array_elements(coalesce(m #> '{insights,data}', '[]'::jsonb)) n) i on true;
        v_out := v_out || 'instagram ' || coalesce(private.post_metrics_put(coalesce(v_rows, '[]'::jsonb), 'auto') ->> 'saved', '0');
      else v_out := v_out || 'instagram 실패 ' || r.status; end if;
      perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '25');
      r := extensions.http_get('https://graph.instagram.com/v21.0/me?fields=followers_count&access_token=' || k);
      if r.status = 200 then perform private.channel_metrics_put(jsonb_build_array(jsonb_build_object('date', v_day, 'channel', 'instagram', 'metric', 'followers', 'value', r.content::jsonb ->> 'followers_count'))); end if;
    end if;
  exception when others then v_out := v_out || 'instagram 오류 ' || sqlstate; -- 주소에 열쇠가 들어 있어 오류 글은 남기지 않음
  end;
  begin
    k := null;
    select btrim(decrypted_secret) into k from vault.decrypted_secrets where name = 'YOUTUBE_API_KEY' limit 1;
    if coalesce(k, '') <> '' then
      perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '25');
      r := extensions.http_get('https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=UUITLe5OTpW8s3Y9iAmDYqEw&key=' || k);
      if r.status = 200 then
        select string_agg(m -> 'contentDetails' ->> 'videoId', ',') into ids from jsonb_array_elements(r.content::jsonb -> 'items') m;
        r := extensions.http_get('https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&hl=ko&maxResults=50&id=' || ids || '&key=' || k);
      end if;
      if r.status = 200 and ids is not null then
        select jsonb_agg(jsonb_build_object('url', 'https://www.youtube.com/watch?v=' || (m ->> 'id'), 'measured_at', v_at, 'published_at', m #>> '{snippet,publishedAt}', 'title', m #>> '{snippet,title}',
            'views', m #>> '{statistics,viewCount}', 'likes', m #>> '{statistics,likeCount}', 'comments', m #>> '{statistics,commentCount}')) into v_rows from jsonb_array_elements(r.content::jsonb -> 'items') m;
        v_out := v_out || ' youtube ' || coalesce(private.post_metrics_put(coalesce(v_rows, '[]'::jsonb), 'auto') ->> 'saved', '0');
      else v_out := v_out || ' youtube 실패 ' || r.status; end if;
      r := extensions.http_get('https://www.googleapis.com/youtube/v3/channels?part=statistics&id=UCITLe5OTpW8s3Y9iAmDYqEw&key=' || k);
      if r.status = 200 then perform private.channel_metrics_put(jsonb_build_array(jsonb_build_object('date', v_day, 'channel', 'youtube', 'metric', 'subscribers', 'value', r.content::jsonb #>> '{items,0,statistics,subscriberCount}'))); end if;
    end if;
  exception when others then v_out := v_out || ' youtube 오류 ' || sqlstate;
  end;
  return btrim(v_out);
end $$;
revoke all on function private.post_ref(text), private.post_metrics_put(jsonb, text), private.channel_metrics_put(jsonb), private.content_report_put(jsonb), private.post_metrics_tick() from public, anon, authenticated;
select cron.schedule('post_metrics', '35 0 * * *', 'select private.post_metrics_tick()');

-- 광고 수치는 자동 운영이 꺼져 있어도 매일 받음 (읽기만 · 판단과 실행은 함수 ad-autopilot 이 mode 를 보고 하지 않음)
--  2026-12-22 자동 운영을 끄면서 켜져 있는 캠페인의 수치까지 끊겨 화면이 12/21 에 멈춰 있던 것
create or replace function private.ad_autopilot_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if not exists (
    select 1 from public.ad_autopilot_settings s where s.id = 1 and (
      (s.meta_account_id is not null and exists (select 1 from vault.secrets where name = 'META_ADS_TOKEN'))
      or (s.naver_customer_id is not null and exists (select 1 from vault.secrets where name = 'NAVER_SEARCHAD_KEY'))))
  then return; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return; end if;
  perform net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/ad-autopilot',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{"action":"tick"}'::jsonb,
    timeout_milliseconds := 120000
  );
end $$;
revoke all on function private.ad_autopilot_tick() from public;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('post-board', '마케팅', 'PC · 휴대폰', '누구나', '게시물 현황에 매체별 숫자가 맞게 보이는지', E'마케팅 › 광고·콘텐츠를 엽니다\n인스타그램 숫자 하나를 골라 앱에서 보이는 조회와 견줍니다\n게시물을 눌러 날짜별 숫자를 봅니다', '앱의 조회와 비슷하고(매일 오전 9시 35분에 잰 값) 링크가 그 게시물로 열립니다', '/ads', '2026-12-25', 1281)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path;
notify pgrst, 'reload schema';
