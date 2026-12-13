CREATE OR REPLACE FUNCTION public.seoul_data_get(p_service text, p_rest text, p_agent text DEFAULT NULL::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'extensions', 'net'
AS $function$
-- pg_net 비동기 2단계. 경로 조각(장소명 등)은 URL 인코딩한다. 오류 메시지에 키가 남지 않게 감싼다 (2026-10-22).
declare k text; rid bigint; nid bigint; rest text;
begin
  k := btrim(public.research_secret('SEOUL_DATA_KEY'), E' \t\r\n');
  insert into public.research_requests(kind, agent, query) values ('seoul_data', p_agent, p_service || p_rest) returning id into rid;
  if k is null or k = '' then
    update public.research_requests set state='키 없음', finished_at=now() where id=rid;
    return jsonb_build_object('request_id', rid, 'state','키 없음');
  end if;
  select coalesce(string_agg(case when s = '' then '' else urlencode(s) end, '/' order by o), '')
    into rest from unnest(string_to_array(coalesce(p_rest,''), '/')) with ordinality as t(s, o);
  begin
    nid := net.http_get('http://openapi.seoul.go.kr:8088/' || k || '/json/' || urlencode(p_service) || rest, timeout_milliseconds => 60000);
  exception when others then
    update public.research_requests set state='실패', result='요청 주소 오류(장소명·인자 확인)', finished_at=now() where id=rid;
    return jsonb_build_object('request_id', rid, 'state','실패', 'error','요청 주소 오류(장소명·인자 확인)');
  end;
  update public.research_requests set state='진행', result = 'net_id ' || nid where id=rid;
  return jsonb_build_object('request_id', rid, 'net_id', nid, 'state','진행', 'next', 'select public.seoul_data_result(' || nid || ') — 3~5초 뒤 호출');
end $function$;;

