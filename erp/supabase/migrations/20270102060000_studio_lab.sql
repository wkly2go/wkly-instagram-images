-- 분석실 (2027-01-02 대표 '제작실에 우리 인스타그램과 유튜브 틱톡을 분석하는 기능을 만들어, 1주일 단위로 분석에서 나온 자료들을 다음주에 반영하는 시스템으로')
--  매주 월요일 09:52 서버 함수 studio-lab 이 지난주를 분석해 lab_weeks 에 두고, 다음 주에 시험할 것을 content_improvements 에 '제안'으로 넣는다 (AI 없음)
--  '반영'은 사람이 누르고(content_improve), 반영한 '제작 규칙'은 이미 릴스 대본(video-worker learnedText)에 들어간다. 다음 분석이 통했는지 다시 잰다
alter table public.post_metrics add column if not exists skip_rate numeric check (skip_rate between 0 and 100);
comment on column public.post_metrics.skip_rate is '릴스를 첫 3초에 넘긴 비율(%). 못 받으면 비움';
-- 분석에서 나온 제안: {key, want, media, measure, base}. 사람이 조사로 넣은 것은 비움
alter table public.content_improvements add column if not exists lab jsonb check (lab is null or jsonb_typeof(lab) = 'object');

create table if not exists public.lab_weeks (
  week date primary key check (extract(isodow from week) = 1),
  made_at timestamptz not null default now(),
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  hot jsonb not null default '[]'::jsonb,
  sources jsonb not null default '[]'::jsonb,
  news jsonb not null default '[]'::jsonb,
  research jsonb
);
alter table public.lab_weeks enable row level security;
drop policy if exists lab_weeks_read on public.lab_weeks;
create policy lab_weeks_read on public.lab_weeks for select to authenticated using ((select public.is_active_member()));
revoke all on public.lab_weeks from anon, authenticated, service_role;
grant select on public.lab_weeks to authenticated;

-- 영상마다 올린 지 이틀째 값. 지시서의 여는 말 · 길이 · 시리즈를 함께
create or replace function private.lab_posts(p_days int)
returns jsonb language sql stable security definer set search_path = '' as $$
  with link as (
    select distinct on (ref) ref, review_id, body from (
      select private.post_ref(url) as ref, review_id, body, 1 as o from public.reel_posts where url is not null
      union all select private.post_ref(url), review_id, null, 2 from public.content_posts where url is not null
      union all select private.post_ref(posted_url), id, null, 3 from public.content_reviews where posted_url is not null) x
    where ref is not null order by ref, o
  ), m as (
    select p.*, extract(epoch from p.measured_at - p.published_at) / 3600 as h from public.post_metrics p
    where p.media in ('instagram', 'youtube', 'tiktok') and p.published_at > now() - make_interval(days => least(greatest(p_days, 7), 120)) and (p.media <> 'instagram' or p.url ~ '/reels?/')
  ), n as (
    select ref, media, (array_agg(url order by measured_at desc))[1] as url, min(published_at) as at,
      coalesce((array_agg(title order by measured_at desc) filter (where title <> '' and via = 'auto'))[1], (array_agg(title order by measured_at desc) filter (where title <> ''))[1], '') as title,
      (array_agg(views order by abs(h - 48)) filter (where views is not null and h between 36 and 72))[1] as views,
      (array_agg(reach order by abs(h - 48)) filter (where reach is not null and h between 36 and 72))[1] as reach,
      (array_agg(likes order by abs(h - 48)) filter (where likes is not null and h between 36 and 72))[1] as likes,
      (array_agg(comments order by abs(h - 48)) filter (where comments is not null and h between 36 and 72))[1] as comments,
      (array_agg(saves order by abs(h - 48)) filter (where saves is not null and h between 36 and 72))[1] as saves,
      (array_agg(shares order by abs(h - 48)) filter (where shares is not null and h between 36 and 72))[1] as shares,
      -- 시청 시간과 넘긴 비율은 하루 넘게 늦게 오는 날이 있어 조금 더 넓게
      (array_agg(avg_watch_sec order by abs(h - 48)) filter (where avg_watch_sec is not null and h between 36 and 120))[1] as watch,
      (array_agg(skip_rate order by abs(h - 48)) filter (where skip_rate is not null and h between 36 and 120))[1] as skip
    from m group by ref, media
  ), s as (select name, sum((metrics ->> 'subscribers')::numeric) as subs from public.traffic_metrics where source = 'youtube' and dim = 'video' and metrics ? 'subscribers' group by name)
  select coalesce(jsonb_agg(jsonb_build_object('ref', n.ref, 'media', n.media, 'url', n.url, 'title', n.title, 'at', n.at,
    'open', coalesce(nullif(btrim(j.plan #>> '{blocks,0,say}'), ''), nullif(split_part(btrim(coalesce(l.body, r.caption)), E'\n', 1), ''), case when n.media = 'instagram' then n.title end, ''),
    'caption', left(coalesce(l.body, r.caption, ''), 3000), 'series', coalesce(j.look ->> 'series', ''), 'sec', j.duration_seconds,
    'views', n.views, 'reach', n.reach, 'likes', n.likes, 'comments', n.comments, 'saves', n.saves, 'shares', n.shares, 'watch', n.watch, 'skip', n.skip, 'subs', s.subs) order by n.at), '[]'::jsonb)
  from n left join link l on l.ref = n.ref left join public.content_reviews r on r.id = l.review_id left join public.video_edit_jobs j on j.id = r.reel_job_id and j.removed_at is null
    left join s on n.media = 'youtube' and s.name = split_part(n.ref, ':', 2)
$$;
-- 분석에 쓰는 것 한 번에
create or replace function public.lab_material(p_days int)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('posts', private.lab_posts(p_days),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'media', media, 'metric', metric, 'value', value) order by day), '[]'::jsonb) from public.channel_metrics
      where day > (now() at time zone 'Asia/Seoul')::date - p_days and media in ('instagram', 'youtube', 'tiktok') and metric in ('followers', 'subscribers', 'follows', 'unfollows')),
    'rules', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'why', why, 'status', status, 'decided_at', decided_at, 'day', day, 'lab', lab)), '[]'::jsonb) from public.content_improvements where lab is not null),
    'guided', exists (select 1 from public.content_improvements where action = '제작 규칙' and lab is null and day >= date_trunc('week', now() at time zone 'Asia/Seoul')::date),
    'sources', coalesce((select sources from public.lab_weeks order by made_at desc limit 1), '[]'::jsonb))
$$;
create or replace function public.lab_week_put(p_week date, p_result jsonb, p_hot jsonb, p_sources jsonb, p_news jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.lab_weeks (week, result, hot, sources, news) values (p_week, p_result, coalesce(p_hot, '[]'::jsonb), coalesce(p_sources, '[]'::jsonb), coalesce(p_news, '[]'::jsonb))
  on conflict (week) do update set result = excluded.result, made_at = now(), sources = excluded.sources,
    hot = case when jsonb_typeof(p_hot) = 'array' then p_hot else public.lab_weeks.hot end, news = case when jsonb_typeof(p_news) = 'array' then p_news else public.lab_weeks.news end
$$;
-- 제안만 넣는다. 반영은 사람이
create or replace function public.lab_propose(p_items jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.content_improvements (day, title, why, action, url, lab)
  select (now() at time zone 'Asia/Seoul')::date, left(btrim(x ->> 'title'), 200), left(btrim(coalesce(x ->> 'why', '')), 500), '제작 규칙', nullif(btrim(x ->> 'url'), ''), case when jsonb_typeof(x -> 'lab') = 'object' then x -> 'lab' end
  from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) x
  where btrim(coalesce(x ->> 'title', '')) <> ''
    and not exists (select 1 from public.content_improvements i where i.title = btrim(x ->> 'title') and i.status in ('제안', '반영'))
    and not exists (select 1 from public.content_improvements i where i.lab ->> 'key' = x #>> '{lab,key}' and i.status in ('제안', '반영'))
  on conflict (day, title) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function public.lab_titles()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(title), '[]'::jsonb) from (select title from public.content_improvements where action <> '할 일' and (status <> '넘김' or day > current_date - 60) order by day desc limit 20) x
$$;
-- 한 번에 한 조사, 하루 한 번. 지난 조사가 실패했으면 다시 할 수 있다
create or replace function public.lab_research_take(p_week date)
returns jsonb language sql security definer set search_path = '' as $$
  update public.lab_weeks set research = jsonb_build_object('state', '조사 중', 'at', now(), 'note', '', 'items', coalesce(research -> 'items', '[]'::jsonb))
  where week = p_week and not exists (select 1 from public.lab_weeks w where (w.research ->> 'state' = '조사 중' and (w.research ->> 'at')::timestamptz > now() - interval '7 minutes')
    or (w.research ->> 'state' = '끝' and (w.research ->> 'at')::timestamptz > now() - interval '20 hours'))
  returning result
$$;
create or replace function public.lab_research_done(p_week date, p_research jsonb)
returns void language sql security definer set search_path = '' as $$ update public.lab_weeks set research = p_research where week = p_week $$;
create or replace function public.lab_who(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('member', exists (select 1 from public.profiles p where p.id = p_id and p.active and not coalesce(p.is_agent, false)), 'reviewer', coalesce(private.review_is_reviewer(p_id), false))
$$;
create or replace function public.lab_youtube_key()
returns text language sql stable security definer set search_path = '' as $$ select btrim(decrypted_secret) from vault.decrypted_secrets where name = 'YOUTUBE_API_KEY' limit 1 $$;

-- 릴스를 첫 3초에 넘긴 비율과, 날마다 팔로우 · 언팔로우한 수. 여섯 시간마다. 못 받은 것은 비워 둔다
create or replace function private.lab_metrics_tick()
returns text language plpgsql security definer set search_path = '' as $$
declare k text; r extensions.http_response; x record; n int := 0; f int := 0; v_day date; v_from timestamptz; v jsonb;
begin
  select btrim(decrypted_secret) into k from vault.decrypted_secrets where name = 'INSTAGRAM_ACCESS_TOKEN' limit 1;
  if coalesce(k, '') = '' then return 'instagram 열쇠 없음'; end if;
  begin
    perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '25');
    r := extensions.http_get('https://graph.instagram.com/v21.0/me/media?fields=id,permalink,timestamp,media_product_type&limit=50&access_token=' || k);
    if r.status = 200 then
      for x in select m ->> 'id' as id, private.post_ref(m ->> 'permalink') as ref from jsonb_array_elements(r.content::jsonb -> 'data') m
                where m ->> 'media_product_type' = 'REELS' and (m ->> 'timestamp')::timestamptz > now() - interval '6 days' limit 25 loop
        declare w extensions.http_response; rate numeric;
        begin
          perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '4');
          w := extensions.http_get('https://graph.instagram.com/v21.0/' || x.id || '/insights?metric=reels_skip_rate&access_token=' || k);
          if w.status = 200 then
            rate := (w.content::jsonb #>> '{data,0,values,0,value}')::numeric;
            update public.post_metrics set skip_rate = round(rate, 1) where id = (select id from public.post_metrics where ref = x.ref and via = 'auto' order by measured_at desc limit 1) and rate between 0 and 100;
            if found then n := n + 1; end if;
          end if;
        exception when others then null;
        end;
      end loop;
    end if;
  exception when others then null; -- 주소에 열쇠가 들어 있어 오류 글은 남기지 않음
  end;
  -- 지난 사흘 (인스타그램이 이틀까지 늦게 채움)
  for i in 1..3 loop
    begin
      v_day := (now() at time zone 'Asia/Seoul')::date - i; v_from := v_day::timestamp at time zone 'Asia/Seoul';
      perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '10');
      r := extensions.http_get('https://graph.instagram.com/v21.0/me/insights?metric=follows_and_unfollows&period=day&metric_type=total_value&breakdown=follow_type&since=' || extract(epoch from v_from)::bigint || '&until=' || extract(epoch from v_from + interval '1 day')::bigint || '&access_token=' || k);
      if r.status = 200 then
        select jsonb_agg(jsonb_build_object('date', v_day, 'channel', 'instagram', 'metric', case e #>> '{dimension_values,0}' when 'FOLLOWER' then 'follows' else 'unfollows' end, 'value', e ->> 'value')) into v
          from jsonb_array_elements(r.content::jsonb #> '{data,0,total_value,breakdowns,0,results}') e where e #>> '{dimension_values,0}' in ('FOLLOWER', 'NON_FOLLOWER');
        if v is not null then f := f + private.channel_metrics_put(v); end if;
      end if;
    exception when others then null;
    end;
  end loop;
  return 'skip ' || n || ' follows ' || f;
end $$;

create or replace function private.lab_tick(p_week date default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/studio-lab',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := jsonb_strip_nulls(jsonb_build_object('action', 'tick', 'week', p_week)), timeout_milliseconds := 120000);
end $$;

revoke all on function private.lab_posts(int), private.lab_metrics_tick(), private.lab_tick(date) from public, anon, authenticated, service_role;
revoke all on function public.lab_material(int), public.lab_week_put(date, jsonb, jsonb, jsonb, jsonb), public.lab_propose(jsonb), public.lab_titles(), public.lab_research_take(date), public.lab_research_done(date, jsonb), public.lab_who(uuid), public.lab_youtube_key() from public, anon, authenticated;
grant execute on function public.lab_material(int), public.lab_week_put(date, jsonb, jsonb, jsonb, jsonb), public.lab_propose(jsonb), public.lab_titles(), public.lab_research_take(date), public.lab_research_done(date, jsonb), public.lab_who(uuid), public.lab_youtube_key() to service_role;

-- 글쓰기 몫에서 셈
create or replace function private.ai_budget_group(p_source text) returns text language sql immutable set search_path to '' as $$
  select case
    when p_source in ('wkly-draft','wkly-review','wkly-translate','wkly-check','wkly-seo','wkly-reel','wkly-facts','wkly-summary') then 'write'
    when p_source in ('wkly-copy-editor', 'ai-team') then 'etc'
    when p_source = 'agent-chat' then 'chat'
    when p_source like 'video-%' then 'reels'
    when p_source = 'api-agents' then 'agents'
    when p_source in ('auto-writer', 'trend-cards', 'auto-make', 'backlink-writer', 'studio-lab') then 'write'
    when p_source in ('comment-reply', 'outreach') then 'reply'
    else 'etc' end
$$;

-- 숫자 모으기(매 3시간 35분)가 끝난 뒤
select cron.schedule('lab_metrics', '50 */6 * * *', 'select private.lab_metrics_tick()');
-- 월요일 09:52 (한국 시간). 수요일에는 이틀 늦게 오는 팔로우 수까지 채워 한 번 더
select cron.schedule('studio_lab', '52 0 * * 1,3', 'select private.lab_tick()');
notify pgrst, 'reload schema';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-lab-week', '마케팅', 'PC', '검수자', '분석실에서 고른 것이 다음 주 영상에 들어가는지',
   E'콘텐츠 제작실 › 분석실을 엽니다.\n''다음 주 영상에 넣을 것''에서 ''반영''을 누릅니다.\n촬영 영상 편집에서 새 릴스의 멘트를 봅니다.',
   '멘트 칸 위에 반영한 규칙이 보이고, 새 멘트가 그 규칙을 따릅니다.', '/review?s=lab', '2027-01-02', 1410)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
