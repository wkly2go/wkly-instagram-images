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
    arr := arr || jsonb_build_array(jsonb_build_object('r', x.r, 'a', x.a, 'h', substr(it->>'PPLTN_TIME',12,2), 'l', lv->(it->>'AREA_CONGEST_LVL'), 'f', fc,
      'mn', (it->>'AREA_PPLTN_MIN')::numeric, 'mx', (it->>'AREA_PPLTN_MAX')::numeric, 'r20', (it->>'PPLTN_RATE_20')::numeric));
  end loop;
  if jsonb_array_length(arr) = 0 then return null; end if;
  out := jsonb_build_object('at', (select max(substr(e->>'h',1,2)) from jsonb_array_elements(arr) e), 'ts', to_char(now() at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI'), 'src', '서울 실시간 도시데이터', 'areas', arr);
  insert into public.congest_now(id,data,at) values (1,out,now()) on conflict (id) do update set data=excluded.data, at=excluded.at;
  return out;
end $$;
revoke all on function public.congest_collect() from public, anon, authenticated;

create or replace function public.area_visitors() returns jsonb language sql stable security definer set search_path to 'public' as $$
  with m as (select max(base_ymd) d from tour_visitors),
  g as (select * from (values ('성수팝업','성동구'),('여의도팝업','영등포구'),('잠실팝업','송파구'),('홍대팝업','마포구'),('용산팝업','용산구'),('강남팝업','강남구'),('도심팝업','종로구')) v(r,gu)),
  s as (select g.r, g.gu,
      sum(tou_num) filter (where tou_div like '현지인%') loc, sum(tou_num) filter (where tou_div like '외지인%') ou, sum(tou_num) filter (where tou_div like '외국인%') fo
    from g join tour_visitors t on t.signgu_nm=g.gu join m on t.base_ymd=m.d group by g.r,g.gu)
  select jsonb_build_object('d',(select d from m),'items',coalesce(jsonb_agg(jsonb_build_object('r',r,'gu',gu,
    'loc',round(100*loc/nullif(loc+ou+fo,0)),'out',round(100*ou/nullif(loc+ou+fo,0)),'fo',round(100*fo/nullif(loc+ou+fo,0)))),'[]'::jsonb)) from s $$;
revoke all on function public.area_visitors() from public, anon, authenticated;
grant execute on function public.area_visitors() to service_role;

create table if not exists public.site_report_requests(
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  company text not null, name text not null, phone text not null, email text not null, region text not null,
  address text, period text, size_py text, target text,
  consent boolean not null, consent_at timestamptz not null default now(), retain_until date not null default ((now() at time zone 'Asia/Seoul')::date + 365),
  source text default 'thewklyn.com/schedule', status text not null default '접수', memo text);
alter table public.site_report_requests enable row level security;
grant select, insert, update on public.site_report_requests to service_role;
select public.area_visitors()::text;;

