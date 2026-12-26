-- 조회를 빠짐없이 · 밤에도 재기 (2026-12-27 대표 '콘텐츠의 조회수등을 정확하게 측정하도록 만들어')
--  고친 것 셋: ① 최근 50개만 받아 한 주 32편을 올리면 열흘 남짓 지난 글의 숫자가 멈춤 → 하루 한 번(아침)은 다음 쪽까지 150개
--  ② 21:35 부터 다음 날 09:35 까지 12시간을 재지 않음 → 밤에도 ③ 지운 게시물이 마지막 숫자로 계속 보임 → gone 으로 알림
--  평균 시청 시간은 그대로 열흘 안의 릴스만. 값은 앞과 같이 쌓기만 하고 고치지 않음
create or replace function private.post_metrics_tick()
returns text language plpgsql security definer set search_path = '' as $$
declare
  k text; r extensions.http_response; ids text; v_next text; v_rows jsonb; x record;
  v_at timestamptz := date_trunc('minute', now()); v_day date := (now() at time zone 'Asia/Seoul')::date;
  v_out text := ''; v_watch jsonb := '{}'; v_saved int;
  v_pages int := case when extract(hour from now() at time zone 'Asia/Seoul') between 9 and 11 then 3 else 1 end;
begin
  -- 한 매체가 실패해도 다른 매체는 받음
  begin
    select btrim(decrypted_secret) into k from vault.decrypted_secrets where name = 'INSTAGRAM_ACCESS_TOKEN' limit 1;
    if coalesce(k, '') <> '' then
      v_saved := 0;
      v_next := 'https://graph.instagram.com/v21.0/me/media?fields=id,permalink,caption,timestamp,media_product_type,like_count,comments_count,insights.metric(views,reach,saved,shares)&limit=50&access_token=' || k;
      for i in 1..v_pages loop
        exit when v_next is null or v_next not like 'https://graph.instagram.com/%';
        perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '25');
        r := extensions.http_get(v_next);
        exit when r.status <> 200;
        v_next := r.content::jsonb #>> '{paging,next}';
        -- 평균 시청 시간은 릴스에만 있어 하나씩 (올린 지 열흘 안의 것만)
        for x in select m ->> 'id' as id from jsonb_array_elements(r.content::jsonb -> 'data') m
                  where m ->> 'media_product_type' = 'REELS' and (m ->> 'timestamp')::timestamptz > now() - interval '10 days' limit 30 loop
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
        v_saved := v_saved + coalesce((private.post_metrics_put(coalesce(v_rows, '[]'::jsonb), 'auto') ->> 'saved')::int, 0);
      end loop;
      v_out := v_out || 'instagram ' || v_saved || case when r.status <> 200 then ' 실패 ' || r.status else '' end;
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
      v_saved := 0; v_next := '';
      for i in 1..v_pages loop
        exit when v_next is null;
        perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '25');
        r := extensions.http_get('https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=UUITLe5OTpW8s3Y9iAmDYqEw' || case when v_next = '' then '' else '&pageToken=' || v_next end || '&key=' || k);
        exit when r.status <> 200;
        v_next := r.content::jsonb ->> 'nextPageToken';
        select string_agg(m -> 'contentDetails' ->> 'videoId', ',') into ids from jsonb_array_elements(r.content::jsonb -> 'items') m;
        exit when ids is null;
        r := extensions.http_get('https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&hl=ko&maxResults=50&id=' || ids || '&key=' || k);
        exit when r.status <> 200;
        select jsonb_agg(jsonb_build_object('url', 'https://www.youtube.com/watch?v=' || (m ->> 'id'), 'measured_at', v_at, 'published_at', m #>> '{snippet,publishedAt}', 'title', m #>> '{snippet,title}',
            'views', m #>> '{statistics,viewCount}', 'likes', m #>> '{statistics,likeCount}', 'comments', m #>> '{statistics,commentCount}')) into v_rows from jsonb_array_elements(r.content::jsonb -> 'items') m;
        v_saved := v_saved + coalesce((private.post_metrics_put(coalesce(v_rows, '[]'::jsonb), 'auto') ->> 'saved')::int, 0);
      end loop;
      v_out := v_out || ' youtube ' || case when r.status <> 200 then '실패 ' || r.status else v_saved::text end;
      r := extensions.http_get('https://www.googleapis.com/youtube/v3/channels?part=statistics&id=UCITLe5OTpW8s3Y9iAmDYqEw&key=' || k);
      if r.status = 200 then perform private.channel_metrics_put(jsonb_build_array(jsonb_build_object('date', v_day, 'channel', 'youtube', 'metric', 'subscribers', 'value', r.content::jsonb #>> '{items,0,statistics,subscriberCount}'))); end if;
    end if;
  exception when others then v_out := v_out || ' youtube 오류 ' || sqlstate;
  end;
  return btrim(v_out);
end $$;
revoke all on function private.post_metrics_tick() from public, anon, authenticated;
-- 한국 시간 00:35 부터 세 시간마다 하루 여덟 번. 분을 그대로 두어 앞의 기록과 견줄 수 있음
select cron.schedule('post_metrics', '35 */3 * * *', 'select private.post_metrics_tick(), private.homepage_posts_tick()');

-- 지운 게시물 알아보기: 그 매체를 마지막으로 받은 묶음에 없는데, 묶음에 든 가장 오래된 글보다 나중에 올린 것
create or replace function public.post_performance(p_days int default 30)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with m as (
    select *, (measured_at at time zone 'Asia/Seoul')::date as d from public.post_metrics
    where measured_at > now() - interval '15 days'
      and (published_at is null or published_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 400)))
  ), batch as (
    select b.media, b.at, min(p.published_at) as oldest from (select media, max(measured_at) as at from public.post_metrics where via = 'auto' and media in ('instagram', 'youtube') group by media) b
    join public.post_metrics p on p.media = b.media and p.measured_at = b.at and p.via = 'auto' group by b.media, b.at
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
      coalesce((array_agg(title order by measured_at desc) filter (where title <> ''))[1], '') as title, min(published_at) as published_at,
      max(measured_at) filter (where via = 'auto') as seen from m group by ref
  )
  select coalesce(jsonb_agg(jsonb_build_object('ref', p.ref, 'media', p.media, 'url', p.url, 'title', p.title, 'published_at', p.published_at,
    'gone', coalesce(p.seen < b.at and p.published_at > b.oldest, false),
    'days', (select jsonb_agg(jsonb_build_object('d', x.d, 'at', x.at, 'views', x.views, 'ad_views', x.ad_views, 'reach', x.reach, 'likes', x.likes, 'comments', x.comments, 'saves', x.saves, 'shares', x.shares, 'watch', x.watch) order by x.d) from day x where x.ref = p.ref))
    order by p.published_at desc nulls last), '[]'::jsonb) from post p left join batch b on b.media = p.media
$$;
revoke all on function public.post_performance(int) from public, anon;
grant execute on function public.post_performance(int) to authenticated, service_role;
