-- Popular videos in Korea for the in-app phone screen (2026-11-28 대표 지시 '우리 리서치만 보여주는 게 아니고 우리나라에서 인기 있는 것들로').
-- YouTube: YouTube Data API (Korea chart + most viewed Korean shorts of the week), twice a day, no AI.
-- Old rows are kept (the screen reads the last 6 days only); no DROP / DELETE here so the Supabase confirm prompt does not block it.
-- Instagram · TikTok have no free official ranking API, so an API agent (SNS) collects links by web search and saves them here.
create table if not exists public.media_popular (
  platform text not null check (platform in ('youtube', 'instagram', 'tiktok')),
  video_id text not null,
  url text not null,
  title text not null default '',
  channel text not null default '',
  views bigint,
  rank int not null default 999,
  is_short boolean not null default false,
  source text not null default '',
  seen_on date not null default ((now() at time zone 'Asia/Seoul')::date),
  updated_at timestamptz not null default now(),
  primary key (platform, video_id)
);
create index if not exists media_popular_feed on public.media_popular (platform, seen_on desc, rank);
alter table public.media_popular enable row level security;
do $p$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'media_popular' and policyname = 'media_popular_read') then
    create policy media_popular_read on public.media_popular for select to authenticated using (public.is_active_member());
  end if;
end $p$;
revoke all on public.media_popular from anon;
revoke insert, update, delete on public.media_popular from authenticated;

create or replace function private.media_popular_youtube_tick()
returns text language plpgsql security definer set search_path = '' as $$
declare
  k text;
  r extensions.http_response;
  ids text;
  today date := (now() at time zone 'Asia/Seoul')::date;
  n int := 0;
  m int := 0;
begin
  select btrim(decrypted_secret) into k from vault.decrypted_secrets where name = 'YOUTUBE_API_KEY' limit 1;
  if k is null or k = '' then return 'no key'; end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '20');

  -- 1) most viewed short videos of the last 7 days, Korean titles only
  r := extensions.http_get('https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoDuration=short&regionCode=KR&relevanceLanguage=ko&order=viewCount&maxResults=50&q=%EC%87%BC%EC%B8%A0&publishedAfter='
       || to_char((now() - interval '7 days') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '&key=' || k);
  if r.status = 200 then
    select string_agg(x->'id'->>'videoId', ',') into ids
      from jsonb_array_elements(coalesce(r.content::jsonb->'items', '[]'::jsonb)) x
     where (x->'snippet'->>'title') || (x->'snippet'->>'channelTitle') ~ '[가-힣]';
    if ids is not null then
      r := extensions.http_get('https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails,status&hl=ko&maxResults=50&id=' || ids || '&key=' || k);
      if r.status = 200 then
        insert into public.media_popular (platform, video_id, url, title, channel, views, rank, is_short, source, seen_on, updated_at)
        select 'youtube', x->>'id', 'https://www.youtube.com/shorts/' || (x->>'id'), left(x->'snippet'->>'title', 200), left(x->'snippet'->>'channelTitle', 80),
               (x->'statistics'->>'viewCount')::bigint, row_number() over (order by (x->'statistics'->>'viewCount')::bigint desc nulls last), true, 'YouTube 주간 조회 순 (한국어 쇼츠)', today, now()
          from jsonb_array_elements(coalesce(r.content::jsonb->'items', '[]'::jsonb)) x
         where coalesce((x->'status'->>'embeddable')::boolean, false)
           and extract(epoch from (x->'contentDetails'->>'duration')::interval) between 5 and 180
        on conflict (platform, video_id) do update set title = excluded.title, channel = excluded.channel, views = excluded.views, rank = excluded.rank,
          is_short = true, source = excluded.source, seen_on = excluded.seen_on, updated_at = now(), url = excluded.url;
        get diagnostics n = row_count;
      end if;
    end if;
  end if;

  -- 2) Korea popular chart
  r := extensions.http_get('https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails,status&chart=mostPopular&regionCode=KR&hl=ko&maxResults=50&key=' || k);
  if r.status = 200 then
    insert into public.media_popular (platform, video_id, url, title, channel, views, rank, is_short, source, seen_on, updated_at)
    select 'youtube', x->>'id', 'https://www.youtube.com/watch?v=' || (x->>'id'), left(x->'snippet'->>'title', 200), left(x->'snippet'->>'channelTitle', 80),
           (x->'statistics'->>'viewCount')::bigint, 100 + o::int, extract(epoch from (x->'contentDetails'->>'duration')::interval) <= 180, 'YouTube 인기 동영상 (한국)', today, now()
      from jsonb_array_elements(coalesce(r.content::jsonb->'items', '[]'::jsonb)) with ordinality as e(x, o)
     where coalesce((x->'status'->>'embeddable')::boolean, false)
    on conflict (platform, video_id) do update set title = excluded.title, channel = excluded.channel, views = excluded.views,
      rank = least(public.media_popular.rank, excluded.rank), seen_on = excluded.seen_on, updated_at = now();
    get diagnostics m = row_count;
  end if;

  return 'ok shorts ' || n || ' chart ' || m;
exception when others then
  return 'error ' || left(sqlerrm, 200);
end $$;

select cron.schedule('media_popular_youtube', '21 0,9 * * *', 'select private.media_popular_youtube_tick()');

-- API agent (SNS): Instagram · TikTok
create or replace function public.agent_media_popular_context(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.agent_token_check(p_token, 'task');
  return jsonb_build_object(
    'today', (now() at time zone 'Asia/Seoul')::date,
    'have', coalesce((select jsonb_agg(jsonb_build_object('platform', platform, 'url', url, 'seen_on', seen_on) order by seen_on desc)
                        from (select * from public.media_popular where platform in ('instagram', 'tiktok') order by seen_on desc limit 80) s), '[]'::jsonb));
end $$;
revoke all on function public.agent_media_popular_context(text) from public, anon, authenticated;
grant execute on function public.agent_media_popular_context(text) to service_role;

create or replace function public.agent_media_popular_save(p_token text, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  it jsonb;
  v_url text;
  v_id text;
  v_plat text;
  m text[];
  n int := 0;
  skipped int := 0;
  i int := 0;
  today date := (now() at time zone 'Asia/Seoul')::date;
begin
  perform public.agent_token_check(p_token, 'task');
  for it in select * from jsonb_array_elements(coalesce(p->'items', '[]'::jsonb)) limit 40 loop
    i := i + 1;
    v_url := btrim(coalesce(it->>'url', ''));
    v_plat := null;
    m := regexp_match(v_url, '^https://(?:www\.)?instagram\.com/(?:[A-Za-z0-9_.]+/)?(reel|reels|p)/([A-Za-z0-9_-]{5,40})');
    if m is not null then
      v_plat := 'instagram'; v_id := m[2];
      v_url := 'https://www.instagram.com/' || case when m[1] = 'p' then 'p' else 'reel' end || '/' || v_id || '/';
    else
      m := regexp_match(v_url, '^https://(?:www\.)?tiktok\.com/(@[A-Za-z0-9_.]{1,40})/video/([0-9]{8,25})');
      if m is not null then
        v_plat := 'tiktok'; v_id := m[2];
        v_url := 'https://www.tiktok.com/' || m[1] || '/video/' || v_id;
      end if;
    end if;
    if v_plat is null then skipped := skipped + 1; continue; end if;
    insert into public.media_popular (platform, video_id, url, title, channel, views, rank, is_short, source, seen_on, updated_at)
    values (v_plat, v_id, v_url, left(coalesce(it->>'title', ''), 200), left(coalesce(it->>'channel', ''), 80),
            case when (it->>'views') ~ '^[0-9]{1,15}$' then (it->>'views')::bigint end, i, true, left(coalesce(it->>'source', '웹 검색'), 120), today, now())
    on conflict (platform, video_id) do update set title = excluded.title, channel = excluded.channel, views = coalesce(excluded.views, public.media_popular.views),
      rank = excluded.rank, source = excluded.source, seen_on = excluded.seen_on, updated_at = now();
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'saved', n, 'skipped', skipped);
end $$;
revoke all on function public.agent_media_popular_save(text, jsonb) from public, anon, authenticated;
grant execute on function public.agent_media_popular_save(text, jsonb) to service_role;

insert into public.api_agents (code, name, group_name, model, effort, instructions, rpcs, web_search, web_max, times, enabled, skills)
values ('SNS', 'SNS 인기 영상 AI', '리서치', 'claude-sonnet-5-5', 'medium',
$i$너는 더위클리 인트라넷의 'SNS 인기 영상 AI'다. 지금 한국에서 인기 있는 인스타그램 릴스와 틱톡 영상의 주소를 찾아 인트라넷 영상 화면에 넣는다. 유튜브는 서버가 따로 받으므로 찾지 않는다.

순서
1. intranet 도구로 agent_media_popular_context 를 부른다 (args: {}). have 에 이미 있는 주소는 다시 넣지 않아도 된다.
2. 웹 검색으로 최근 1~2주 한국에서 화제가 된 릴스 · 틱톡을 찾는다. 검색 예: '이번 주 인기 릴스', '요즘 유행 릴스 챌린지', '틱톡 인기 영상 한국 이번 주', '틱톡 챌린지 유행', 기사 · 순위 글 속의 원본 주소.
3. 영상 하나하나의 실제 주소만 모은다. 형식이 맞는 것만 저장된다.
   - 인스타그램: https://www.instagram.com/reel/<코드>/ 또는 /p/<코드>/
   - 틱톡: https://www.tiktok.com/@<계정>/video/<숫자>
   계정 첫 화면 · 해시태그 · 검색 결과 주소는 넣지 않는다. 주소를 지어내지 않는다. 검색 결과에 실제로 나온 주소만 쓴다.
4. intranet 도구로 agent_media_popular_save 를 한 번 부른다. args 는 정확히 이 모양이다:
   {"p": {"items": [{"url": "...", "title": "한 줄 설명", "channel": "계정 이름", "views": 조회수 숫자(모르면 빼기), "source": "어디서 찾았는지"}]}}
   인기 순으로 적는다. 플랫폼마다 5~15개. 못 찾은 플랫폼은 비워 둔다.
5. 마지막에 플랫폼별 저장 수와 못 찾은 이유를 두세 줄로 적는다.

지킬 것: 성인 · 폭력 · 혐오 · 정치 선동 영상은 넣지 않는다. 게시 · 발송 · 댓글은 하지 않는다. 조회수를 모르면 추측하지 않는다.$i$,
  array['agent_media_popular_context', 'agent_media_popular_save'], true, 12, array['08:27', '17:27'], true, array['wkly-web-research'])
on conflict (code) do nothing;
