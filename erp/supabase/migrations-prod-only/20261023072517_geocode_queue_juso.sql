create or replace function public.utmk_to_wgs84(p_x double precision, p_y double precision)
returns table(lat double precision, lng double precision) language plpgsql immutable as $$
declare a double precision := 6378137; f double precision := 1/298.257222101;
 k0 double precision := 0.9996; lat0 double precision := radians(38); lon0 double precision := radians(127.5);
 fe double precision := 1000000; fn double precision := 2000000;
 e2 double precision; ep2 double precision; m0 double precision; m double precision; mu double precision; e1 double precision;
 phi1 double precision; n1 double precision; t1 double precision; c1 double precision; r1 double precision; d double precision;
 la double precision; lo double precision;
begin
  e2 := f*(2-f); ep2 := e2/(1-e2);
  m0 := a*((1-e2/4-3*e2^2/64-5*e2^3/256)*lat0 - (3*e2/8+3*e2^2/32+45*e2^3/1024)*sin(2*lat0) + (15*e2^2/256+45*e2^3/1024)*sin(4*lat0) - (35*e2^3/3072)*sin(6*lat0));
  m := m0 + (p_y-fn)/k0;
  mu := m/(a*(1-e2/4-3*e2^2/64-5*e2^3/256));
  e1 := (1-sqrt(1-e2))/(1+sqrt(1-e2));
  phi1 := mu + (3*e1/2-27*e1^3/32)*sin(2*mu) + (21*e1^2/16-55*e1^4/32)*sin(4*mu) + (151*e1^3/96)*sin(6*mu) + (1097*e1^4/512)*sin(8*mu);
  n1 := a/sqrt(1-e2*sin(phi1)^2); t1 := tan(phi1)^2; c1 := ep2*cos(phi1)^2;
  r1 := a*(1-e2)/power(1-e2*sin(phi1)^2,1.5); d := (p_x-fe)/(n1*k0);
  la := phi1 - (n1*tan(phi1)/r1)*(d^2/2-(5+3*t1+10*c1-4*c1^2-9*ep2)*d^4/24+(61+90*t1+298*c1+45*t1^2-252*ep2-3*c1^2)*d^6/720);
  lo := lon0 + (d-(1+2*t1+c1)*d^3/6+(5-2*c1+28*t1-3*c1^2+8*ep2+24*t1^2)*d^5/120)/cos(phi1);
  return query select degrees(la), degrees(lo);
end $$;

create table if not exists public.geocode_jobs(
  id bigserial primary key, address text not null unique, agent text, state text not null default '대기',
  search_net bigint, coord_net bigint, road_addr text, jibun_addr text, bd_nm text, sgg_nm text, emd_nm text, adm_cd text,
  ent_x double precision, ent_y double precision, lat double precision, lng double precision, error text, tries int default 0,
  created_at timestamptz default now(), updated_at timestamptz default now());
alter table public.geocode_jobs enable row level security;

create or replace function public.geocode_enqueue(p_address text, p_agent text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare r public.geocode_jobs;
begin
  insert into public.geocode_jobs(address, agent) values (btrim(p_address), p_agent)
  on conflict (address) do update set state = case when geocode_jobs.state='실패' and geocode_jobs.tries < 3 then '대기' else geocode_jobs.state end, updated_at=now()
  returning * into r;
  return jsonb_build_object('id', r.id, 'state', r.state, 'road_addr', r.road_addr, 'lat', r.lat, 'lng', r.lng, 'note', '1~2분 뒤 public.geocode_get(주소)로 결과 확인');
end $$;

create or replace function public.geocode_get(p_address text)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select to_jsonb(g) - 'search_net' - 'coord_net' from public.geocode_jobs g where address = btrim(p_address)
$$;

create or replace function public.geocode_tick()
returns int language plpgsql security definer set search_path to 'public','extensions','net' as $$
declare g record; ks text; kc text; resp record; j jsonb; c jsonb; n int := 0;
begin
  ks := btrim(public.research_secret('JUSO_SEARCH_KEY'), E' \t\r\n');
  kc := btrim(public.research_secret('JUSO_COORD_KEY'), E' \t\r\n');
  if ks is null or kc is null then return 0; end if;
  -- step 3: coord responses
  for g in select * from public.geocode_jobs where state='좌표중' order by id limit 30 loop
    select status_code, content, error_msg into resp from net._http_response where id = g.coord_net;
    continue when not found;
    c := case when left(btrim(resp.content),1)='{' then btrim(resp.content)::jsonb end;
    if resp.status_code = 200 and c #> '{results,juso,0,entX}' is not null then
      update public.geocode_jobs set ent_x=(c #>> '{results,juso,0,entX}')::float8, ent_y=(c #>> '{results,juso,0,entY}')::float8,
        lat=(select u.lat from public.utmk_to_wgs84((c #>> '{results,juso,0,entX}')::float8,(c #>> '{results,juso,0,entY}')::float8) u),
        lng=(select u.lng from public.utmk_to_wgs84((c #>> '{results,juso,0,entX}')::float8,(c #>> '{results,juso,0,entY}')::float8) u),
        state='완료', error=null, updated_at=now() where id=g.id;
    else
      update public.geocode_jobs set state='실패', tries=tries+1, error=left(coalesce(c #>> '{results,common,errorMessage}', resp.error_msg, 'coord 응답 오류'),200), updated_at=now() where id=g.id;
    end if; n := n+1;
  end loop;
  -- step 2: search responses → fire coord
  for g in select * from public.geocode_jobs where state='검색중' order by id limit 30 loop
    select status_code, content, error_msg into resp from net._http_response where id = g.search_net;
    continue when not found;
    c := case when left(btrim(resp.content),1)='{' then btrim(resp.content)::jsonb end;
    j := c #> '{results,juso,0}';
    if resp.status_code = 200 and j is not null then
      update public.geocode_jobs set road_addr=j->>'roadAddr', jibun_addr=j->>'jibunAddr', bd_nm=nullif(j->>'bdNm',''), sgg_nm=j->>'sggNm', emd_nm=j->>'emdNm', adm_cd=j->>'admCd',
        coord_net = net.http_get('https://business.juso.go.kr/addrlink/addrCoordApi.do?confmKey='||urlencode(kc)||'&admCd='||(j->>'admCd')||'&rnMgtSn='||(j->>'rnMgtSn')||'&udrtYn='||(j->>'udrtYn')||'&buldMnnm='||(j->>'buldMnnm')||'&buldSlno='||(j->>'buldSlno')||'&resultType=json', timeout_milliseconds=>30000),
        state='좌표중', updated_at=now() where id=g.id;
    else
      update public.geocode_jobs set state='실패', tries=tries+1, error=left(coalesce(nullif(c #>> '{results,common,errorMessage}','정상'),'주소 검색 결과 없음', resp.error_msg),200), updated_at=now() where id=g.id;
    end if; n := n+1;
  end loop;
  -- step 1: queued → fire search
  for g in select * from public.geocode_jobs where state='대기' order by id limit 30 loop
    update public.geocode_jobs set search_net = net.http_get('https://business.juso.go.kr/addrlink/addrLinkApi.do?confmKey='||urlencode(ks)||'&currentPage=1&countPerPage=1&resultType=json&keyword='||urlencode(g.address), timeout_milliseconds=>30000),
      state='검색중', updated_at=now() where id=g.id;
    n := n+1;
  end loop;
  -- stuck > 10 min → retry
  update public.geocode_jobs set state='대기', tries=tries+1, updated_at=now() where state in ('검색중','좌표중') and updated_at < now()-interval '10 minutes' and tries < 3;
  return n;
end $$;
revoke all on function public.geocode_tick() from public, anon, authenticated;
revoke all on function public.geocode_enqueue(text,text) from public, anon, authenticated;
revoke all on function public.geocode_get(text) from public, anon, authenticated;

select cron.unschedule('geocode_tick') where exists (select 1 from cron.job where jobname='geocode_tick');
select cron.schedule('geocode_tick', '* * * * *', 'select public.geocode_tick()');;

