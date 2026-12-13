create table if not exists public.congest_now (id int primary key default 1, data jsonb not null, at timestamptz not null default now(), constraint congest_now_one check (id=1));
alter table public.congest_now enable row level security;

create or replace function public.congest_areas() returns table(r text, a text) language sql immutable as $$
  values ('성수팝업','성수카페거리'),('여의도팝업','여의도'),('잠실팝업','잠실 관광특구'),('홍대팝업','홍대 관광특구'),('용산팝업','이태원 관광특구'),('강남팝업','강남역'),('도심팝업','명동 관광특구') $$;

create or replace function public.congest_fetch() returns void language plpgsql security definer set search_path to 'public' as $$
declare x record;
begin
  for x in select * from public.congest_areas() loop
    perform public.seoul_data_get('citydata_ppltn','/1/5/'||x.a,'SYS');
  end loop;
end $$;

create or replace function public.congest_collect() returns jsonb language plpgsql security definer set search_path to 'public','net' as $$
declare x record; q record; body jsonb; it jsonb; arr jsonb := '[]'::jsonb; fc jsonb; lv jsonb := '{"여유":1,"보통":2,"약간 붐빔":3,"붐빔":4}'::jsonb; t text; out jsonb;
begin
  for q in select id, substring(result from 'net_id (\d+)')::bigint nid from research_requests where kind='seoul_data' and state='진행' and query like 'citydata_ppltn/%' loop
    if q.nid is not null then perform public.seoul_data_result(q.nid); end if;
  end loop;
  for x in select * from public.congest_areas() loop
    select result into t from research_requests where kind='seoul_data' and state='완료' and query = 'citydata_ppltn/1/5/'||x.a and created_at > now() - interval '3 hours' order by id desc limit 1;
    if t is null then continue; end if;
    begin body := t::jsonb; exception when others then continue; end;
    it := body->'SeoulRtd.citydata_ppltn'->0;
    if it is null then continue; end if;
    select coalesce(jsonb_agg(jsonb_build_object('h', substr(f->>'FCST_TIME',12,2), 'l', lv->(f->>'FCST_CONGEST_LVL')) order by f->>'FCST_TIME'),'[]'::jsonb)
      into fc from jsonb_array_elements(coalesce(it->'FCST_PPLTN','[]'::jsonb)) f;
    arr := arr || jsonb_build_array(jsonb_build_object('r', x.r, 'a', x.a, 'h', substr(it->>'PPLTN_TIME',12,2), 'l', lv->(it->>'AREA_CONGEST_LVL'), 'f', fc));
  end loop;
  if jsonb_array_length(arr) = 0 then return null; end if;
  out := jsonb_build_object('at', (select max(substr(e->>'h',1,2)) from jsonb_array_elements(arr) e), 'ts', to_char(now() at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI'), 'src', '서울 실시간 도시데이터', 'areas', arr);
  insert into public.congest_now(id,data,at) values (1,out,now()) on conflict (id) do update set data=excluded.data, at=excluded.at;
  return out;
end $$;

revoke all on function public.congest_fetch() from public, anon, authenticated;
revoke all on function public.congest_collect() from public, anon, authenticated;

select cron.schedule('congest_fetch','5 * * * *','select public.congest_fetch()');
select cron.schedule('congest_collect','9 * * * *','select public.congest_collect()');;

