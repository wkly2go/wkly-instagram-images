-- Research tooling for ARTERIOR 시장조사·디자인자동화 and 공통 트렌드리서처.
-- Keys live in Supabase Vault (대표 registers). Functions run as definer and never return keys.
create table if not exists public.research_requests (
  id bigserial primary key,
  kind text not null,                    -- 'gemini_deep_research' | 'public_data'
  agent text,                            -- job_name of the caller
  query text,
  interaction_id text,                   -- Gemini Interactions API id
  state text default '요청',             -- 요청 | 진행 | 완료 | 실패 | 키 없음
  result text,
  input_tokens int, output_tokens int,
  created_at timestamptz default now(), finished_at timestamptz
);

create or replace function public.research_secret(p_name text) returns text
language sql security definer stable as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_name limit 1
$$;
revoke all on function public.research_secret(text) from public, anon, authenticated;

-- 1) Gemini Deep Research (Interactions API, background). Returns request row id; poll with research_deep_poll.
create or replace function public.research_deep_start(p_query text, p_agent text default null, p_max boolean default false)
returns jsonb language plpgsql security definer as $$
declare k text; r http_response; body jsonb; rid bigint; agent_name text;
begin
  k := public.research_secret('GEMINI_API_KEY');
  insert into public.research_requests(kind, agent, query) values ('gemini_deep_research', p_agent, p_query) returning id into rid;
  if k is null then
    update public.research_requests set state='키 없음', finished_at=now() where id=rid;
    return jsonb_build_object('request_id', rid, 'state', '키 없음', 'message', 'Supabase Vault에 GEMINI_API_KEY가 없습니다. 대표가 등록해야 합니다.');
  end if;
  agent_name := case when p_max then 'deep-research-max-preview' else 'deep-research-pro-preview-12-2025' end;
  perform http_set_curlopt('CURLOPT_TIMEOUT', '60');
  r := http(('POST', 'https://generativelanguage.googleapis.com/v1beta/interactions',
      array[http_header('x-goog-api-key', k), http_header('content-type','application/json')],
      'application/json',
      jsonb_build_object('agent', agent_name, 'background', true, 'store', true,
        'input', p_query || E'\n\n출력은 한국어. 출처 URL을 각 주장 뒤에 붙일 것. 개인정보·연락처 수집 금지.')::text)::http_request);
  body := r.content::jsonb;
  if r.status between 200 and 299 then
    update public.research_requests set interaction_id = body->>'id', state='진행' where id=rid;
    return jsonb_build_object('request_id', rid, 'interaction_id', body->>'id', 'state', '진행', 'agent', agent_name);
  else
    update public.research_requests set state='실패', result=left(r.content, 2000), finished_at=now() where id=rid;
    return jsonb_build_object('request_id', rid, 'state', '실패', 'status', r.status, 'message', left(r.content, 500));
  end if;
end $$;

create or replace function public.research_deep_poll(p_request_id bigint)
returns jsonb language plpgsql security definer as $$
declare k text; req public.research_requests; r http_response; body jsonb; st text; txt text;
begin
  select * into req from public.research_requests where id = p_request_id;
  if req.id is null then return jsonb_build_object('error','없는 요청'); end if;
  if req.state in ('완료','실패','키 없음') then return jsonb_build_object('request_id', req.id, 'state', req.state, 'result', req.result); end if;
  k := public.research_secret('GEMINI_API_KEY');
  perform http_set_curlopt('CURLOPT_TIMEOUT', '60');
  r := http(('GET', 'https://generativelanguage.googleapis.com/v1beta/interactions/' || req.interaction_id,
      array[http_header('x-goog-api-key', k)], null, null)::http_request);
  body := r.content::jsonb;
  st := body->>'state';
  if st = 'COMPLETED' then
    select string_agg(coalesce(o->>'text',''), E'\n') into txt from jsonb_array_elements(coalesce(body->'outputs','[]'::jsonb)) o where o ? 'text';
    update public.research_requests set state='완료', result=txt, finished_at=now(),
      input_tokens=(body#>>'{usage,input_tokens}')::int, output_tokens=(body#>>'{usage,output_tokens}')::int where id=req.id;
    return jsonb_build_object('request_id', req.id, 'state','완료', 'result', txt);
  elsif st in ('FAILED','CANCELLED') then
    update public.research_requests set state='실패', result=left(r.content,2000), finished_at=now() where id=req.id;
    return jsonb_build_object('request_id', req.id, 'state','실패', 'message', left(r.content,500));
  else
    return jsonb_build_object('request_id', req.id, 'state','진행', 'remote_state', st);
  end if;
end $$;

-- 2) 공공데이터 (data.go.kr) GET proxy. p_path = endpoint path after https://apis.data.go.kr/ ; serviceKey added from Vault.
create or replace function public.public_data_get(p_path text, p_params jsonb default '{}'::jsonb, p_agent text default null)
returns jsonb language plpgsql security definer as $$
declare k text; r http_response; qs text := ''; kv record; rid bigint; url text;
begin
  k := public.research_secret('DATA_GO_KR_KEY');
  insert into public.research_requests(kind, agent, query) values ('public_data', p_agent, p_path || ' ' || p_params::text) returning id into rid;
  if k is null then
    update public.research_requests set state='키 없음', finished_at=now() where id=rid;
    return jsonb_build_object('request_id', rid, 'state','키 없음', 'message','Supabase Vault에 DATA_GO_KR_KEY가 없습니다. 대표가 공공데이터포털 인증키를 등록해야 합니다.');
  end if;
  for kv in select key, value from jsonb_each_text(coalesce(p_params,'{}'::jsonb)) loop
    qs := qs || '&' || kv.key || '=' || urlencode(kv.value);
  end loop;
  url := 'https://apis.data.go.kr/' || ltrim(p_path,'/') || '?serviceKey=' || k || '&type=json' || qs;
  perform http_set_curlopt('CURLOPT_TIMEOUT', '60');
  r := http_get(url);
  update public.research_requests set state = case when r.status between 200 and 299 then '완료' else '실패' end, result=left(r.content, 200000), finished_at=now() where id=rid;
  return jsonb_build_object('request_id', rid, 'status', r.status, 'body', case when left(r.content,1) in ('{','[') then r.content::jsonb else to_jsonb(left(r.content, 20000)) end);
end $$;

-- 3) 서울 열린데이터광장 (data.seoul.go.kr) GET. p_service e.g. 'SPOP_LOCAL_RESD_DONG', p_rest = '/1/5/20261018'
create or replace function public.seoul_data_get(p_service text, p_rest text, p_agent text default null)
returns jsonb language plpgsql security definer as $$
declare k text; r http_response; rid bigint;
begin
  k := public.research_secret('SEOUL_DATA_KEY');
  insert into public.research_requests(kind, agent, query) values ('seoul_data', p_agent, p_service || p_rest) returning id into rid;
  if k is null then
    update public.research_requests set state='키 없음', finished_at=now() where id=rid;
    return jsonb_build_object('request_id', rid, 'state','키 없음', 'message','Supabase Vault에 SEOUL_DATA_KEY가 없습니다.');
  end if;
  perform http_set_curlopt('CURLOPT_TIMEOUT', '60');
  r := http_get('http://openapi.seoul.go.kr:8088/' || k || '/json/' || p_service || p_rest);
  update public.research_requests set state = case when r.status between 200 and 299 then '완료' else '실패' end, result=left(r.content, 200000), finished_at=now() where id=rid;
  return jsonb_build_object('request_id', rid, 'status', r.status, 'body', case when left(r.content,1) in ('{','[') then r.content::jsonb else to_jsonb(left(r.content, 20000)) end);
end $$;

-- 4) key status for agents (never returns values)
create or replace function public.research_keys_status() returns jsonb language sql security definer stable as $$
  select jsonb_build_object(
    'GEMINI_API_KEY', exists(select 1 from vault.secrets where name='GEMINI_API_KEY'),
    'DATA_GO_KR_KEY', exists(select 1 from vault.secrets where name='DATA_GO_KR_KEY'),
    'SEOUL_DATA_KEY', exists(select 1 from vault.secrets where name='SEOUL_DATA_KEY'))
$$;

comment on function public.research_deep_start is 'Gemini Deep Research 시작(백그라운드). 호출: select research_deep_start(''질문'', ''ARTERIOR-인테리어 시장조사 · 이채원''); → request_id. 20~60분 후 research_deep_poll(request_id).';
comment on function public.public_data_get is '공공데이터포털 GET. 예: select public_data_get(''B553077/api/open/sdsc2/storeListInDong'', ''{"divId":"adongCd","key":"1168058000","numOfRows":"50"}'', ''agent'')';;

