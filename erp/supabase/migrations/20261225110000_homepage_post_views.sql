-- 홈페이지 글마다 조회 (2026-12-25 대표 '확인 안되는 데이터 오류 수정해서 모든 데이터 불러오도록하고')
--  그동안 홈페이지는 게시판 · 포털별 합계만 받아 글마다의 조회가 비어 있었음. 홈페이지 DB 의 wkly_post_views(supabase/homepage)를 읽어 post_metrics 에 쌓음
--  방문 기록이 시작하기 전에 올린 글은 값이 모자라므로 넣지 않음. 홈페이지를 바꾸는 요청은 없음
create or replace function private.homepage_posts_tick()
returns text language plpgsql security definer set search_path = '' as $$
declare v_key text; v_pub text; v_ids jsonb; r extensions.http_response; v_at timestamptz := date_trunc('minute', now()); v_rows jsonb;
begin
  select btrim(decrypted_secret) into v_key from vault.decrypted_secrets where name = 'HOME_TRAFFIC_KEY' limit 1;
  select value #>> '{}' into v_pub from public.app_settings where key = 'homepage_publishable_key';
  if coalesce(v_key, '') = '' or coalesce(v_pub, '') = '' then return '홈페이지: 연결 안 됨'; end if;
  select jsonb_agg(distinct split_part(private.post_ref(p.url), ':', 2)::bigint) into v_ids from public.content_posts p
    where p.media = 'homepage' and private.post_ref(p.url) ~ '^homepage:\d+$' and p.posted_at > now() - interval '120 days';
  if v_ids is null then return '홈페이지 0'; end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '20');
  r := extensions.http(('POST', 'https://qtfxdqvrqtwuswjriosj.supabase.co/rest/v1/rpc/wkly_post_views', array[extensions.http_header('apikey', v_pub)], 'application/json',
    jsonb_build_object('p_key', v_key, 'p_ids', v_ids)::text)::extensions.http_request);
  if r.status <> 200 then return '홈페이지 실패 ' || r.status; end if;
  select jsonb_agg(jsonb_build_object('url', x.url, 'title', x.title, 'published_at', x.posted_at, 'measured_at', v_at, 'views', h ->> 'views', 'reach', h ->> 'visitors')) into v_rows
  from jsonb_array_elements(r.content::jsonb -> 'posts') h
  join lateral (select p.url, p.posted_at, left(coalesce(nullif(p.label, ''), c.title), 200) as title from public.content_posts p join public.content_reviews c on c.id = p.review_id
    where p.media = 'homepage' and private.post_ref(p.url) = 'homepage:' || (h ->> 'idx') order by p.posted_at limit 1) x on true
  where x.posted_at >= (r.content::jsonb ->> 'since')::timestamptz;
  return '홈페이지 ' || coalesce(private.post_metrics_put(coalesce(v_rows, '[]'::jsonb), 'auto') ->> 'saved', '0');
exception when others then return '홈페이지 오류 ' || sqlstate; -- 열쇠가 섞일 수 있어 오류 글은 남기지 않음
end $$;
revoke all on function private.homepage_posts_tick() from public, anon, authenticated;
-- 하루 한 번이면 그 뒤에 올린 글이 다음 날까지 비어 있어, 09:35 부터 21:35 까지 세 시간마다 (한국 시간 · 같은 이름이라 앞의 예약을 바꿈)
select cron.schedule('post_metrics', '35 0,3,6,9,12 * * *', 'select private.post_metrics_tick(), private.homepage_posts_tick()');
