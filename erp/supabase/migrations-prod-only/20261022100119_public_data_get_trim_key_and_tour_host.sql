CREATE OR REPLACE FUNCTION public.public_data_get(p_path text, p_params jsonb DEFAULT '{}'::jsonb, p_agent text DEFAULT NULL::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $function$
declare k text; r http_response; qs text := ''; kv record; rid bigint; url text; base text; path text;
begin
  k := btrim(public.research_secret('DATA_GO_KR_KEY'), E' \t\r\n');
  insert into public.research_requests(kind, agent, query) values ('public_data', p_agent, p_path || ' ' || p_params::text) returning id into rid;
  if k is null or k = '' then
    update public.research_requests set state='키 없음', finished_at=now() where id=rid;
    return jsonb_build_object('request_id', rid, 'state','키 없음', 'message','Supabase Vault에 DATA_GO_KR_KEY가 없습니다.');
  end if;
  for kv in select key, value from jsonb_each_text(coalesce(p_params,'{}'::jsonb)) loop
    qs := qs || '&' || kv.key || '=' || urlencode(kv.value);
  end loop;
  -- 'tour:' 접두어 = 한국문화관광연구원 구형 서버(openapi.tour.go.kr, XML)
  if p_path like 'tour:%' then
    base := 'http://openapi.tour.go.kr/openapi/service/'; path := ltrim(substr(p_path,6),'/');
    url := base || path || '?serviceKey=' || k || qs;
  else
    base := 'https://apis.data.go.kr/'; path := ltrim(p_path,'/');
    url := base || path || '?serviceKey=' || k || '&type=json' || qs;
  end if;
  perform http_set_curlopt('CURLOPT_TIMEOUT', '60');
  r := http_get(url);
  update public.research_requests set state = case when r.status between 200 and 299 then '완료' else '실패' end, result=left(r.content, 200000), finished_at=now() where id=rid;
  return jsonb_build_object('request_id', rid, 'status', r.status, 'body', case when left(btrim(r.content),1) in ('{','[') then btrim(r.content)::jsonb else to_jsonb(left(r.content, 20000)) end);
exception when others then
  update public.research_requests set state='실패', result=left(SQLERRM,500), finished_at=now() where id=rid;
  return jsonb_build_object('request_id', rid, 'status', 0, 'error', SQLERRM);
end $function$;;

