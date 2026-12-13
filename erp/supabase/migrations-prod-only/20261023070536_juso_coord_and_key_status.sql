create or replace function public.juso_coord(p_keyword text, p_agent text default null)
returns jsonb language plpgsql security definer set search_path to 'public','extensions' as $$
declare k text; s jsonb; j jsonb; r http_response; rid bigint;
begin
  k := btrim(public.research_secret('JUSO_COORD_KEY'), E' \t\r\n');
  insert into public.research_requests(kind, agent, query) values ('juso_coord', p_agent, p_keyword) returning id into rid;
  if k is null or k = '' then
    update public.research_requests set state='키 없음', finished_at=now() where id=rid;
    return jsonb_build_object('request_id', rid, 'state','키 없음');
  end if;
  s := public.juso_search(p_keyword, p_agent);
  j := s #> '{body,results,juso,0}';
  if j is null then
    update public.research_requests set state='실패', result='주소 검색 결과 없음', finished_at=now() where id=rid;
    return jsonb_build_object('request_id', rid, 'state','주소 없음', 'search', s->'body'->'results'->'common');
  end if;
  perform http_set_curlopt('CURLOPT_TIMEOUT', '30');
  r := http_get('https://business.juso.go.kr/addrlink/addrCoordApi.do?confmKey=' || urlencode(k)
     || '&admCd=' || (j->>'admCd') || '&rnMgtSn=' || (j->>'rnMgtSn') || '&udrtYn=' || (j->>'udrtYn')
     || '&buldMnnm=' || (j->>'buldMnnm') || '&buldSlno=' || (j->>'buldSlno') || '&resultType=json');
  update public.research_requests set state = case when r.status between 200 and 299 then '완료' else '실패' end,
    result = left(r.content, 5000), finished_at = now() where id = rid;
  return jsonb_build_object('request_id', rid, 'status', r.status, 'roadAddr', j->>'roadAddr',
    'coord_utmk', (case when left(btrim(r.content),1)='{' then btrim(r.content)::jsonb #> '{results,juso,0}' end));
exception when others then
  update public.research_requests set state='실패', result=left(regexp_replace(SQLERRM,'confmKey=[^&"]*','confmKey=***','g'),300), finished_at=now() where id=rid;
  return jsonb_build_object('request_id', rid, 'status', 0, 'error', regexp_replace(SQLERRM, 'confmKey=[^&"]*', 'confmKey=***', 'g'));
end $$;
revoke all on function public.juso_coord(text,text) from public, anon, authenticated;

create or replace function public.research_keys_status()
returns jsonb language sql stable security definer set search_path to 'public','vault' as $$
  select jsonb_build_object(
    'GEMINI_API_KEY(사용 중지)', exists(select 1 from vault.secrets where name='GEMINI_API_KEY'),
    'DATA_GO_KR_KEY', exists(select 1 from vault.secrets where name='DATA_GO_KR_KEY'),
    'SEOUL_DATA_KEY', exists(select 1 from vault.secrets where name='SEOUL_DATA_KEY'),
    'NCP_APIGW (네이버)', exists(select 1 from vault.secrets where name='NCP_APIGW_API_KEY') and exists(select 1 from vault.secrets where name='NCP_APIGW_API_KEY_ID'),
    'KOSIS_KEY', exists(select 1 from vault.secrets where name='KOSIS_KEY'),
    'JUSO_SEARCH_KEY (도로명주소 검색)', exists(select 1 from vault.secrets where name='JUSO_SEARCH_KEY'),
    'JUSO_COORD_KEY (좌표제공 검색)', exists(select 1 from vault.secrets where name='JUSO_COORD_KEY'),
    'JUSO_MAP_KEY (지도제공 검색)', exists(select 1 from vault.secrets where name='JUSO_MAP_KEY'),
    'JUSO_POPUP_KEY (도로명주소 팝업)', exists(select 1 from vault.secrets where name='JUSO_POPUP_KEY'),
    'JUSO_COORD_POPUP_KEY (좌표제공 팝업)', exists(select 1 from vault.secrets where name='JUSO_COORD_POPUP_KEY'))
$$;;

