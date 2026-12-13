create or replace function public.juso_search(p_keyword text, p_agent text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare k text; r http_response; rid bigint;
begin
  k := btrim(public.research_secret('JUSO_SEARCH_KEY'), E' \t\r\n');
  insert into public.research_requests(kind, agent, query) values ('juso', p_agent, p_keyword) returning id into rid;
  if k is null or k = '' then
    update public.research_requests set state='키 없음', finished_at=now() where id=rid;
    return jsonb_build_object('request_id', rid, 'state','키 없음');
  end if;
  perform http_set_curlopt('CURLOPT_TIMEOUT', '30');
  r := http_get('https://business.juso.go.kr/addrlink/addrLinkApi.do?confmKey=' || urlencode(k) || '&currentPage=1&countPerPage=5&resultType=json&keyword=' || urlencode(p_keyword));
  update public.research_requests set state = case when r.status between 200 and 299 then '완료' else '실패' end, result=left(r.content, 20000), finished_at=now() where id=rid;
  return jsonb_build_object('request_id', rid, 'status', r.status, 'body', case when left(btrim(r.content),1)='{' then btrim(r.content)::jsonb else to_jsonb(left(r.content,2000)) end);
exception when others then
  update public.research_requests set state='실패', result=left(SQLERRM,300), finished_at=now() where id=rid;
  return jsonb_build_object('request_id', rid, 'status', 0, 'error', '주소 검색 호출 오류');
end $$;
revoke all on function public.juso_search(text, text) from public, anon;;

