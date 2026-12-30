-- 검색 질문 Q01 ~ Q20 의 순위를 AI 없이 재기 + 섭외 '새 팝업 찾기 (AI)' 단추
-- (2026-12-30 대표 '인트라넷의 ai 사용을 최소한으로 만들어 인트라넷 자체로 운영 되도록 성능을 올려')
--  네이버: 웹문서 검색 결과 30개 안에서 우리 홈페이지가 처음 나오는 자리(공식 API · 하루 스무 번).
--  구글 · 빙: 매일 받는 검색 실적(traffic_metrics)에서 그 질문의 낱말이 모두 든 검색어의 평균 순위.
--  못 잰 곳은 '확인 안 됨'이고 0 으로 적지 않는다. 검색 결과 목록은 남기지 않고 순위와 우리 주소만 적는다. AI 답변에 우리가 나오는지는 이것으로 알 수 없다.
set lock_timeout = '3s';

-- 운영에 있는 정의 그대로, 허용 경로에 웹문서(webkr)만 더함
create or replace function public.naver_api(p_path text, p_params jsonb default '{}'::jsonb, p_body jsonb default null::jsonb, p_agent text default null::text)
returns jsonb language plpgsql security definer set search_path to 'public', 'extensions' as $function$
declare kid text; ksec text; r http_response; qs text := ''; kv record; url text; rid bigint;
begin
  -- 허용 경로: search/v1/news · blog · local · webkr (GET), search-trend/v1/search (POST)
  if p_path !~ '^/?(search/v1/(news|blog|local|webkr)|search-trend/v1/search)$' then
    return jsonb_build_object('error','허용되지 않는 경로 (search/v1/news|blog|local|webkr, search-trend/v1/search)');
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
  r := http((case when p_body is null then 'GET' else 'POST' end, url,
             array[http_header('X-NCP-APIGW-API-KEY-ID', kid), http_header('X-NCP-APIGW-API-KEY', ksec)],
             case when p_body is null then null else 'application/json' end,
             case when p_body is null then null else p_body::text end)::http_request);
  update public.research_requests set state = case when r.status between 200 and 299 then '완료' else '실패' end, result=left(r.content, 200000), finished_at=now() where id=rid;
  return jsonb_build_object('request_id', rid, 'status', r.status,
    'body', case when left(coalesce(r.content,''),1) in ('{','[') then r.content::jsonb else to_jsonb(left(coalesce(r.content,''), 2000)) end);
end $function$;
revoke all on function public.naver_api(text, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.naver_api(text, jsonb, jsonb, text) to service_role;

-- 네이버 웹문서 30개 안의 자리. 못 재면 {"rank": null, "ok": false}, 없으면 {"rank": null, "ok": true}
create or replace function private.seo_naver_rank(p_query text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; v_rank int; v_url text;
begin
  r := public.naver_api('search/v1/webkr', jsonb_build_object('query', p_query, 'display', '30', 'format', 'json'), null, 'seo_questions');
  -- 남의 글 목록은 쌓아 두지 않는다
  update public.research_requests set result = null where id = (r ->> 'request_id')::bigint;
  if coalesce((r ->> 'status')::int, 0) not between 200 and 299 or jsonb_typeof(r -> 'body' -> 'items') is distinct from 'array' then return '{"ok": false}'; end if;
  select x.n, x.i ->> 'link' into v_rank, v_url from jsonb_array_elements(r -> 'body' -> 'items') with ordinality x(i, n) where x.i ->> 'link' ~* '^https?://([a-z0-9-]+\.)*thewklyn\.com([/?#]|$)' order by x.n limit 1;
  return jsonb_build_object('ok', true, 'rank', v_rank, 'url', left(v_url, 300));
exception when others then return '{"ok": false}';
end $$;

-- 검색 실적의 평균 순위. 최근 7일(그 매체에서 가장 나중에 받은 날부터)에 노출된 것만, 노출이 많은 날에 무게를 둠. 없으면 null
create or replace function private.seo_query_rank(p_source text, p_query text, p_day date)
returns numeric language sql stable security definer set search_path = '' as $$
  with last as (select max(day) d from public.traffic_metrics where source = p_source and dim = 'query' and day between p_day - 14 and p_day),
  hit as (
    select (t.metrics ->> 'position')::numeric pos, (t.metrics ->> 'impressions')::numeric imp from public.traffic_metrics t, last
    where t.source = p_source and t.dim = 'query' and t.day > last.d - 7 and t.day <= last.d and (t.metrics ->> 'impressions')::numeric > 0 and (t.metrics ->> 'position')::numeric > 0
      and not exists (select 1 from regexp_split_to_table(lower(btrim(p_query)), '\s+') w where position(w in replace(lower(t.name), ' ', '')) = 0))
  select round(sum(pos * imp) / sum(imp), 1) from hit
$$;

create or replace function private.seo_questions(p_day date default (now() at time zone 'Asia/Seoul')::date)
returns jsonb language plpgsql security definer set search_path = '' set statement_timeout = '150s' as $$
declare q record; nv jsonb; v_google numeric; v_bing numeric; v_ranks numeric[]; v_text text; v_fail int := 0; v_n int := 0; v_ok int := 0; v_status text; v_note text; v_ask text;
begin
  for q in
    select distinct on (c.item) c.item, c.kind, c.target,
      -- 앞서 적은 개선안(그 질문에 맞춘 글)은 이어 쓴다
      (select split_part(regexp_replace(o.note, '^개선: ', ''), E'\n', 1) from public.seo_checks o where o.item = c.item and o.kind = c.kind and o.note like '개선: %' and o.checked_on > p_day - 90 order by o.checked_on desc limit 1) old_note
    from public.seo_checks c where c.item ~ '^Q[0-9]{2} ' and c.checked_on > p_day - 60 order by c.item, c.checked_on desc, c.updated_at desc limit 20
  loop
    v_ask := regexp_replace(q.item, '^Q[0-9]{2} ', '');
    -- 두 번 잇달아 막히면 그날 네이버는 더 부르지 않는다
    nv := case when v_fail >= 2 then '{"ok": false}'::jsonb else private.seo_naver_rank(v_ask) end;
    v_fail := case when (nv ->> 'ok')::boolean then 0 else v_fail + 1 end;
    v_google := private.seo_query_rank('gsc', v_ask, p_day);
    v_bing := private.seo_query_rank('bing', v_ask, p_day);
    -- 30위 밖은 31로 견준다(글에는 '30위 밖')
    v_ranks := array_remove(array[case when (nv ->> 'ok')::boolean then coalesce((nv ->> 'rank')::numeric, 31) end, v_google, v_bing], null);
    v_text := '네이버 ' || case when not (nv ->> 'ok')::boolean then '확인 안 됨' when nv ->> 'rank' is null then '30위 밖' else (nv ->> 'rank') || '위' end
      || ' · 구글 ' || coalesce(trim_scale(v_google) || '위', '확인 안 됨') || ' · 빙 ' || coalesce(trim_scale(v_bing) || '위', '확인 안 됨')
      || coalesce(' · ' || (nv ->> 'url'), '');
    v_status := case when cardinality(v_ranks) = 0 then '미측정' when 5 >= all (v_ranks) then '양호' when 10 >= any (v_ranks) then '주의' else '미흡' end;
    v_note := case when v_status in ('주의', '미흡') then coalesce(q.old_note, '이 질문을 제목으로 쓰고 첫 문단에 바로 답하는 글을 하나 두기') end;
    perform private.seo_put(p_day, q.kind, q.item, null, v_status, v_text, coalesce(q.target, 'thewklyn.com'), case when v_note is null then '{}'::text[] else array[v_note] end);
    v_n := v_n + 1;
    if v_status <> '미측정' then v_ok := v_ok + 1; end if;
  end loop;
  return jsonb_build_object('questions', v_n, 'measured', v_ok, 'naver', v_fail < 2);
end $$;
create or replace function public.seo_questions_now()
returns jsonb language plpgsql security definer set search_path = '' set statement_timeout = '150s' as $$
begin
  if not public.is_admin() then raise exception '관리자만 실행할 수 있습니다.' using errcode = '42501'; end if;
  return private.seo_questions();
end $$;

-- 섭외: 검수자가 누를 때만 웹에서 새 팝업을 찾는다. 두 번 누른 것은 한 번만
create or replace function public.outreach_find()
returns void language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  v := public.ai_budget_state('outreach', true);
  if (v ->> 'ok')::boolean is false then raise exception '%', coalesce(nullif(v ->> 'say', ''), '지금은 AI를 쓸 수 없습니다.') using errcode = '22023'; end if;
  insert into public.app_settings as s (key, value, updated_at) values ('auto_outreach_find', jsonb_build_object('at', now(), 'by', (select auth.uid())), now())
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at where s.updated_at < now() - interval '10 minutes';
  if not found then raise exception '조금 전에 찾기를 시작했습니다. 10분 뒤에 다시 눌러 주세요.' using errcode = '22023'; end if;
  if private.auto_week_call('outreach', 'find') is null then raise exception '찾기를 시작하지 못했습니다.' using errcode = '22023'; end if;
end $$;

revoke all on function private.seo_naver_rank(text), private.seo_query_rank(text, text, date), private.seo_questions(date), public.seo_questions_now(), public.outreach_find() from public, anon, authenticated;
grant execute on function public.seo_questions_now() to authenticated, service_role;
grant execute on function public.outreach_find() to authenticated;
-- 매일 06:20 (한국 시간) · 기술 점검(06:07) 다음
select cron.schedule('seo_questions', '20 21 * * *', $$select private.seo_questions() where private.db_calm()$$);
notify pgrst, 'reload schema';
