create or replace function public.juso_http(p_url text) returns http_response
language plpgsql security definer set search_path to 'public','extensions' as $$
declare r http_response; i int; last_err text;
begin
  for i in 1..4 loop
    begin
      perform http_set_curlopt('CURLOPT_TIMEOUT', '20');
      r := http_get(p_url);
      return r;
    exception when others then
      last_err := regexp_replace(SQLERRM, 'confmKey=[^&"]*', 'confmKey=***', 'g');
      perform pg_sleep(0.7 * i);
    end;
  end loop;
  raise exception 'juso_http failed after retries: %', last_err;
end $$;
revoke all on function public.juso_http(text) from public, anon, authenticated;

create or replace function public.juso_search(p_keyword text, p_agent text default null)
returns jsonb language plpgsql security definer set search_path to 'public','extensions' as $$
declare k text; r http_response; rid bigint;
begin
  k := btrim(public.research_secret('JUSO_SEARCH_KEY'), E' \t\r\n');
  insert into public.research_requests(kind, agent, query) values ('juso', p_agent, p_keyword) returning id into rid;
  if k is null or k = '' then
    update public.research_requests set state='키 없음', finished_at=now() where id=rid;
    return jsonb_build_object('request_id', rid, 'state','키 없음');
  end if;
  r := public.juso_http('https://business.juso.go.kr/addrlink/addrLinkApi.do?confmKey=' || urlencode(k) || '&currentPage=1&countPerPage=5&resultType=json&keyword=' || urlencode(p_keyword));
  update public.research_requests set state = case when r.status between 200 and 299 then '완료' else '실패' end, result=left(r.content, 20000), finished_at=now() where id=rid;
  return jsonb_build_object('request_id', rid, 'status', r.status, 'body', case when left(btrim(r.content),1)='{' then btrim(r.content)::jsonb else to_jsonb(left(r.content,2000)) end);
exception when others then
  update public.research_requests set state='실패', result=left(regexp_replace(SQLERRM,'confmKey=[^&"]*','confmKey=***','g'),300), finished_at=now() where id=rid;
  return jsonb_build_object('request_id', rid, 'status', 0, 'error', regexp_replace(SQLERRM, 'confmKey=[^&"]*', 'confmKey=***', 'g'));
end $$;

create or replace function public.juso_coord(p_keyword text, p_agent text default null)
returns jsonb language plpgsql security definer set search_path to 'public','extensions' as $$
declare k text; s jsonb; j jsonb; r http_response; rid bigint; c jsonb;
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
    return jsonb_build_object('request_id', rid, 'state','주소 없음', 'search', coalesce(s #> '{body,results,common}', s - 'body'));
  end if;
  r := public.juso_http('https://business.juso.go.kr/addrlink/addrCoordApi.do?confmKey=' || urlencode(k)
     || '&admCd=' || (j->>'admCd') || '&rnMgtSn=' || (j->>'rnMgtSn') || '&udrtYn=' || (j->>'udrtYn')
     || '&buldMnnm=' || (j->>'buldMnnm') || '&buldSlno=' || (j->>'buldSlno') || '&resultType=json');
  c := case when left(btrim(r.content),1)='{' then btrim(r.content)::jsonb end;
  update public.research_requests set state = case when r.status between 200 and 299 and c #> '{results,juso,0}' is not null then '완료' else '실패' end,
    result = left(r.content, 5000), finished_at = now() where id = rid;
  return jsonb_build_object('request_id', rid, 'status', r.status, 'roadAddr', j->>'roadAddr', 'jibunAddr', j->>'jibunAddr',
    'bdNm', j->>'bdNm', 'siNm', j->>'siNm', 'sggNm', j->>'sggNm', 'emdNm', j->>'emdNm', 'admCd', j->>'admCd',
    'entX', c #>> '{results,juso,0,entX}', 'entY', c #>> '{results,juso,0,entY}', 'coord_common', c #> '{results,common}');
exception when others then
  update public.research_requests set state='실패', result=left(regexp_replace(SQLERRM,'confmKey=[^&"]*','confmKey=***','g'),300), finished_at=now() where id=rid;
  return jsonb_build_object('request_id', rid, 'status', 0, 'error', regexp_replace(SQLERRM, 'confmKey=[^&"]*', 'confmKey=***', 'g'));
end $$;;

