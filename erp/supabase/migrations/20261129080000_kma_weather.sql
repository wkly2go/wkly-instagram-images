-- 아이폰 홈 화면 날씨를 기상청 단기예보로 (2026-11-29 대표 '무료를 사용해')
-- 공공데이터포털 '기상청_단기예보 조회서비스'(1360000/VilageFcstInfoService_2.0) · 금고 DATA_GO_KR_KEY · 활용신청 전에는 403 → 저장 안 함
-- 서울 마포구 합정동 격자 (nx 59, ny 127) 고정 — 사람 위치를 받지 않음

-- 받은 예보 항목을 하루치 값으로 합침 (최고 · 최저는 그날 새벽 발표에만 있어서 앞의 값을 지킴)
create or replace function private.kma_weather_merge(p_prev jsonb, p_items jsonb, p_today text)
returns jsonb language sql immutable set search_path = '' as $$
  with it as (
    select i->>'category' c, i->>'fcstTime' t, i->>'fcstValue' v
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) i
    where i->>'fcstDate' = p_today
  ), hrs as (
    select substr(t, 1, 2) h,
      jsonb_strip_nulls(jsonb_build_object(
        't', max(v) filter (where c = 'TMP'), 'sky', max(v) filter (where c = 'SKY'),
        'pty', max(v) filter (where c = 'PTY'), 'pop', max(v) filter (where c = 'POP'))) o
    from it where c in ('TMP', 'SKY', 'PTY', 'POP') group by 1
  ), prev as (
    select case when p_prev->>'date' = p_today then p_prev else '{}'::jsonb end p
  )
  select jsonb_strip_nulls(jsonb_build_object(
    'date', p_today,
    'hi', coalesce((select max(v) from it where c = 'TMX'), (select p->>'hi' from prev)),
    'lo', coalesce((select max(v) from it where c = 'TMN'), (select p->>'lo' from prev)),
    'hours', coalesce((select p->'hours' from prev), '{}'::jsonb) || coalesce((select jsonb_object_agg(h, o) from hrs), '{}'::jsonb)))
$$;

create or replace function private.kma_weather_tick()
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamp := now() at time zone 'Asia/Seoul';
  v_base timestamp := v_now - interval '10 minutes';
  v_hour int := ((extract(hour from v_base)::int + 1) / 3) * 3 - 1;
  v_date date := v_base::date;
  r jsonb; items jsonb; merged jsonb;
begin
  -- 발표 시각 02 · 05 · … · 23시 가운데 이미 나온 가장 최근 것 (발표 10분 뒤부터 받을 수 있음)
  if v_hour < 0 then v_hour := 23; v_date := v_date - 1; end if;
  r := public.public_data_get('1360000/VilageFcstInfoService_2.0/getVilageFcst', jsonb_build_object(
    'pageNo', '1', 'numOfRows', '400', 'dataType', 'JSON',
    'base_date', to_char(v_date, 'YYYYMMDD'), 'base_time', lpad(v_hour::text, 2, '0') || '00', 'nx', '59', 'ny', '127'), 'kma_weather');
  items := r #> '{body,response,body,items,item}';
  if items is null or jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then
    return 'no data ' || coalesce(r->>'status', '') || ' ' || left(coalesce(r #>> '{body,OpenAPI_ServiceResponse,cmmMsgHeader,errMsg}', r #>> '{body,response,header,resultMsg}', ''), 80);
  end if;
  merged := private.kma_weather_merge((select value from public.app_settings where key = 'kma_weather'), items, to_char(v_now, 'YYYYMMDD'))
    || jsonb_build_object('at', now());
  insert into public.app_settings (key, value, updated_at) values ('kma_weather', merged, now())
    on conflict (key) do update set value = excluded.value, updated_at = now();
  return 'ok ' || jsonb_array_length(items);
end $$;

-- 화면이 읽는 값: 오늘 것이 있을 때만 (없으면 null → 화면은 예비 길로)
create or replace function public.phone_weather()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb; v_now timestamp := now() at time zone 'Asia/Seoul';
  h text := to_char(v_now, 'HH24'); cur jsonb;
begin
  if not public.is_active_member() then return null; end if;
  select value into v from public.app_settings where key = 'kma_weather';
  if v is null or v->>'date' <> to_char(v_now, 'YYYYMMDD') or v->>'hi' is null or v->>'lo' is null then return null; end if;
  -- 지금 시각 칸이 없으면 가장 가까운 뒤 시각
  select e.value into cur from jsonb_each(v->'hours') e where e.key >= h and e.value ? 't' order by e.key limit 1;
  if cur is null then select e.value into cur from jsonb_each(v->'hours') e where e.value ? 't' order by e.key desc limit 1; end if;
  if cur is null then return null; end if;
  return jsonb_build_object('source', 'kma', 'now', cur->>'t', 'hi', v->>'hi', 'lo', v->>'lo', 'sky', cur->>'sky', 'pty', cur->>'pty',
    'rain', (select max((e.value->>'pop')::numeric) from jsonb_each(v->'hours') e where e.key >= h and e.value ? 'pop'),
    'wet', (select bool_or(coalesce(e.value->>'pty', '0') in ('1', '2', '4')) from jsonb_each(v->'hours') e where e.key >= h),
    'snow', (select bool_or(coalesce(e.value->>'pty', '0') in ('2', '3')) from jsonb_each(v->'hours') e where e.key >= h),
    'at', v->>'at');
end $$;
revoke all on function public.phone_weather() from public, anon;
grant execute on function public.phone_weather() to authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- 기상청 발표(02 · 05 · … · 23시 10분 KST) 뒤 · 하루 8번 · 한 번에 한 번 호출
    perform cron.schedule('kma_weather', '17 2,5,8,11,14,17,20,23 * * *', 'select private.kma_weather_tick()');
  end if;
end $$;
