-- NAVER API HUB (한시적 무료) 호출 — 2026-10-22 대표 키 등록. 키는 Vault, 반환·출력하지 않음.
create or replace function public.naver_api(p_path text, p_params jsonb default '{}'::jsonb, p_body jsonb default null, p_agent text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare kid text; ksec text; r http_response; qs text := ''; kv record; url text; rid bigint;
begin
  if p_path !~ '^/?(v1/search/(news|blog|local)\.json|v1/datalab/search)$' then
    return jsonb_build_object('error','허용되지 않는 경로 (뉴스·블로그·지역 검색, 검색어트렌드만)');
  end if;
  kid := public.research_secret('NCP_APIGW_API_KEY_ID');
  ksec := public.research_secret('NCP_APIGW_API_KEY');
  insert into public.research_requests(kind, agent, query) values ('naver', p_agent, p_path || ' ' || coalesce(p_params::text,'') || ' ' || coalesce(left(p_body::text,500),'')) returning id into rid;
  if kid is null or ksec is null then
    update public.research_requests set state='키 없음', finished_at=now() where id=rid;
    return jsonb_build_object('request_id', rid, 'state','키 없음');
  end if;
  for kv in select key, value from jsonb_each_text(coalesce(p_params,'{}'::jsonb)) loop
    qs := qs || case when qs = '' then '?' else '&' end || kv.key || '=' || urlencode(kv.value);
  end loop;
  url := 'https://naverapihub.apigw.ntruss.com/' || ltrim(p_path,'/') || qs;
  perform http_set_curlopt('CURLOPT_TIMEOUT', '30');
  r := http((case when p_body is null then 'GET' else 'POST' end,
             url,
             array[http_header('X-NCP-APIGW-API-KEY-ID', kid), http_header('X-NCP-APIGW-API-KEY', ksec)],
             case when p_body is null then null else 'application/json' end,
             case when p_body is null then null else p_body::text end)::http_request);
  update public.research_requests set state = case when r.status between 200 and 299 then '완료' else '실패' end, result=left(r.content, 200000), finished_at=now() where id=rid;
  return jsonb_build_object('request_id', rid, 'status', r.status,
    'body', case when left(coalesce(r.content,''),1) in ('{','[') then r.content::jsonb else to_jsonb(left(coalesce(r.content,''), 2000)) end);
end $$;
revoke all on function public.naver_api(text,jsonb,jsonb,text) from public, anon, authenticated;

create or replace function public.research_keys_status()
 returns jsonb language sql stable security definer as $$
  select jsonb_build_object(
    'GEMINI_API_KEY(사용 중지)', exists(select 1 from vault.secrets where name='GEMINI_API_KEY'),
    'DATA_GO_KR_KEY', exists(select 1 from vault.secrets where name='DATA_GO_KR_KEY'),
    'SEOUL_DATA_KEY', exists(select 1 from vault.secrets where name='SEOUL_DATA_KEY'),
    'NCP_APIGW (네이버)', exists(select 1 from vault.secrets where name='NCP_APIGW_API_KEY') and exists(select 1 from vault.secrets where name='NCP_APIGW_API_KEY_ID'),
    'KOSIS_KEY', exists(select 1 from vault.secrets where name='KOSIS_KEY'))
$$;;

