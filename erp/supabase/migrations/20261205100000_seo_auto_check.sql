-- 검색 노출 자동 점검 (2026-12-05 대표 지시 '미측정 미흡 항목 자동으로 정검하고 개선하도록 만들어, 신규 아이템들 매일 업데이트')
--  ① 서버가 매일 06:07 KST 두 홈페이지를 직접 읽어(http_get · AI 없음 · 무료) 기술 항목을 잰다 — 그동안 검색 노출 AI 가
--     '확인 수단이 없어 미측정'으로 두던 것(메타 · canonical · og:image · H1 · 구조화 데이터 · 모바일 · robots · sitemap · AI 크롤러).
--  ② 새 게시물(RSS)을 날마다 찾아 한 번에 6개씩 제목 · 설명 · 제작 메모 노출을 점검하고, 문제가 있던 글은 고쳐졌는지 다시 본다.
--  ③ 검색 노출 AI(06:17)는 이 값을 읽고(context.auto) 질문 20개를 모두 재서 미흡 · 주의 항목마다 '개선: …'을 적는다.
--  홈페이지는 고치지 않는다(아임웹에 자동 수정 API 없음 · 제작은 사람이 원할 때만) — 개선은 항목마다 적는 '무엇을 어떻게'까지.

create table if not exists private.seo_pages (
  url text primary key,
  title text,
  first_seen date not null default (now() at time zone 'Asia/Seoul')::date,
  checked_on date,
  problems text[] not null default '{}'
);

-- 한 쪽을 읽어 머리말 정보만 뽑는다 (본문은 돌려주지 않음)
create or replace function private.seo_page_facts(p_url text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record; c text; v_title text; v_desc text;
begin
  begin
    select status, content into r from extensions.http_get(p_url);
  exception when others then
    return jsonb_build_object('ok', false, 'status', 0);
  end;
  c := coalesce(r.content, '');
  v_title := btrim((regexp_match(c, '<title[^>]*>([^<]*)</title>', 'i'))[1]);
  v_desc := coalesce(
    (regexp_match(c, '<meta[^>]+name=["'']description["''][^>]*content=["'']([^"'']*)', 'i'))[1],
    (regexp_match(c, '<meta[^>]+content=["'']([^"'']*)["''][^>]*name=["'']description["'']', 'i'))[1]);
  return jsonb_build_object(
    'ok', r.status = 200, 'status', r.status,
    'title', v_title, 'desc', v_desc,
    'canonical', coalesce((regexp_match(c, '<link[^>]+rel=["'']canonical["''][^>]*href=["'']([^"'']*)', 'i'))[1], (regexp_match(c, '<link[^>]+href=["'']([^"'']*)["''][^>]*rel=["'']canonical["'']', 'i'))[1]),
    'og_image', (regexp_match(c, '<meta[^>]+property=["'']og:image["''][^>]*content=["'']([^"'']*)', 'i'))[1],
    'h1', (select count(*) from regexp_matches(c, '<h1[\s>]', 'gi')),
    'viewport', c ~* '<meta[^>]+name=["'']viewport',
    'ld', (select coalesce(jsonb_agg(distinct m[1]), '[]'::jsonb) from regexp_matches(c, '"@type"\s*:\s*"([A-Za-z]+)"', 'g') m),
    'google', c ~* 'google-site-verification', 'naver', c ~* 'naver-site-verification');
end $$;

-- robots.txt 에서 AI 크롤러가 막혀 있는지 (묶음마다: 이름이 있는 묶음에 'Disallow: /' 한 줄이 있으면 막힘 · 이름이 없으면 * 묶음을 따름)
create or replace function private.seo_ai_crawl(p_robots text)
returns jsonb language sql immutable set search_path = '' as $$
  with g as (select grp from regexp_split_to_table(replace(coalesce(p_robots, ''), E'\r', ''), E'\n\\s*\n') grp),
  named as (select grp from g where grp ~* 'User-agent:\s*(GPTBot|OAI-SearchBot|ClaudeBot|Claude-SearchBot|PerplexityBot|Google-Extended)'),
  star as (select grp from g where grp ~* 'User-agent:\s*\*')
  select jsonb_build_object(
    'named', (select count(*) from named) > 0,
    'blocked', case when (select count(*) from named) > 0 then exists (select 1 from named where grp ~* '(^|\n)Disallow:\s*/\s*(\n|$)')
                    else exists (select 1 from star where grp ~* '(^|\n)Disallow:\s*/\s*(\n|$)') end)
$$;

create or replace function private.seo_auto_check()
returns jsonb language plpgsql security definer set search_path = '' set statement_timeout = '150s' as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  s record; f jsonb; rb record; ai jsonb; n int; v_llms boolean;
  home jsonb := '{}'::jsonb; -- 사이트 이름 → 사실
  v_home_desc text; x xml; i int; v_link text; v_title text; v_new int := 0; v_checked int := 0;
  p record; pr text[]; t_len int; d_len int;
  v text; nt text; st text; sc int; bad int; total int;
  parts text[]; notes text[]; worst int;
  -- 상태 순서: 0 양호 · 1 주의 · 2 미흡
  names constant text[] := array['양호', '주의', '미흡'];
begin
  begin perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '15000'); exception when others then null; end;

  for s in select * from (values ('더위클리', 'https://www.thewklyn.com'), ('아트리어', 'https://arteriors.co.kr')) t(name, url) loop
    f := private.seo_page_facts(s.url || '/');
    begin select status, content into rb from extensions.http_get(s.url || '/robots.txt'); exception when others then rb := null; end;
    ai := private.seo_ai_crawl(case when rb.status = 200 then rb.content end);
    f := f || jsonb_build_object('robots', coalesce(rb.status = 200, false), 'ai', ai, 'sitemap_ref', coalesce(rb.content ~* 'Sitemap:', false));
    begin select status, content into rb from extensions.http_get(s.url || '/sitemap.xml'); exception when others then rb := null; end;
    f := f || jsonb_build_object('sitemap', coalesce(rb.status = 200, false), 'sitemap_urls', case when rb.status = 200 then (select count(*) from regexp_matches(rb.content, '<loc>', 'g')) else 0 end);
    begin select status = 200 and length(content) > 50 and content !~* '<html' into v_llms from extensions.http_get(s.url || '/llms.txt'); exception when others then v_llms := false; end;
    f := f || jsonb_build_object('llms', coalesce(v_llms, false));
    home := home || jsonb_build_object(s.name, f);
  end loop;
  v_home_desc := home->'더위클리'->>'desc';

  -- 항목마다 두 사이트 값을 한 줄로 · 상태는 더 나쁜 쪽
  -- 1) 접속
  parts := '{}'; notes := '{}'; worst := 0;
  for s in select key as name, value as f from jsonb_each(home) loop
    parts := parts || (s.name || ' ' || coalesce(s.f->>'status', '0'));
    if not coalesce((s.f->>'ok')::boolean, false) then worst := 2; notes := notes || (s.name || ' 홈페이지가 열리지 않습니다 — 아임웹 관리 화면에서 사이트 상태를 확인'); end if;
  end loop;
  perform private.seo_put(v_today, 'SEO', '[SEO] 홈페이지 접속', case worst when 0 then 100 else 0 end, names[worst + 1], array_to_string(parts, ' · '), '두 사이트 모두 200', notes);

  -- 2) 메타 제목 · 설명
  parts := '{}'; notes := '{}'; worst := 0;
  for s in select key as name, value as f from jsonb_each(home) loop
    t_len := char_length(coalesce(s.f->>'title', '')); d_len := char_length(coalesce(s.f->>'desc', ''));
    parts := parts || (s.name || ' 제목 ' || t_len || '자 · 설명 ' || d_len || '자');
    if t_len = 0 or d_len = 0 then worst := 2; notes := notes || (s.name || ' 홈 ' || case when t_len = 0 then '제목' else '설명' end || '이 비어 있습니다 — 아임웹 › 환경설정 › SEO 에서 입력');
    elsif t_len < 15 or t_len > 60 or d_len < 50 or d_len > 160 then worst := greatest(worst, 1); notes := notes || (s.name || ' 홈 제목은 15~60자 · 설명은 50~160자로 맞추기 (지금 ' || t_len || '자 · ' || d_len || '자)'); end if;
  end loop;
  perform private.seo_put(v_today, 'SEO', '[SEO] 메타 제목 · 설명', case worst when 0 then 100 when 1 then 60 else 20 end, names[worst + 1], array_to_string(parts, ' / '), '제목 15~60자 · 설명 50~160자', notes);

  -- 3) canonical · og:image · H1
  parts := '{}'; notes := '{}'; worst := 0;
  for s in select key as name, value as f from jsonb_each(home) loop
    parts := parts || (s.name || ' canonical ' || case when s.f->>'canonical' is null then '없음' else '있음' end || ' · og:image ' || case when s.f->>'og_image' is null then '없음' else '있음' end || ' · H1 ' || coalesce(s.f->>'h1', '0') || '개');
    if s.f->>'canonical' is null or s.f->>'og_image' is null then worst := 2; notes := notes || (s.name || ' 홈에 ' || case when s.f->>'canonical' is null then 'canonical' else '대표 이미지(og:image)' end || '가 없습니다 — 아임웹 SEO 설정에서 지정'); end if;
    if coalesce((s.f->>'h1')::int, 0) <> 1 then worst := greatest(worst, 1); notes := notes || (s.name || ' 홈 화면에 H1 제목이 ' || coalesce(s.f->>'h1', '0') || '개 — 맨 위 큰 제목 하나만 H1(제목 1)로 지정하고 핵심 낱말(팝업스토어 · 지역)을 넣기'); end if;
  end loop;
  perform private.seo_put(v_today, 'SEO', '[SEO] canonical · og:image · H1', case worst when 0 then 100 when 1 then 60 else 20 end, names[worst + 1], array_to_string(parts, ' / '), 'canonical · og:image 있음 · H1 1개', notes);

  -- 4) 구조화 데이터
  parts := '{}'; notes := '{}'; worst := 0;
  for s in select key as name, value as f from jsonb_each(home) loop
    parts := parts || (s.name || ' ' || case when jsonb_array_length(s.f->'ld') = 0 then '없음' else (select string_agg(e, ' · ') from jsonb_array_elements_text(s.f->'ld') e) end);
    if jsonb_array_length(s.f->'ld') = 0 then worst := 2; notes := notes || (s.name || ' 홈에 구조화 데이터(JSON-LD)가 없습니다 — Organization · WebSite 를 머리말 코드에 넣기');
    elsif not (s.f->'ld' ? 'Organization') then worst := greatest(worst, 1); notes := notes || (s.name || ' 구조화 데이터에 Organization(회사 정보)이 없습니다'); end if;
  end loop;
  perform private.seo_put(v_today, 'SEO', '[SEO] 구조화 데이터 (JSON-LD)', case worst when 0 then 100 when 1 then 60 else 20 end, names[worst + 1], array_to_string(parts, ' / '), 'Organization · WebSite', notes);

  -- 5) 모바일 적합성
  parts := '{}'; notes := '{}'; worst := 0;
  for s in select key as name, value as f from jsonb_each(home) loop
    parts := parts || (s.name || ' 모바일 화면 설정 ' || case when coalesce((s.f->>'viewport')::boolean, false) then '있음' else '없음' end);
    if not coalesce((s.f->>'viewport')::boolean, false) then worst := 2; notes := notes || (s.name || ' 홈에 모바일 화면 설정(viewport)이 없습니다'); end if;
  end loop;
  perform private.seo_put(v_today, 'SEO', '[SEO] 모바일 적합성 (viewport)', case worst when 0 then 100 else 20 end, names[worst + 1], array_to_string(parts, ' / '), '두 사이트 모두 있음', notes);

  -- 6) sitemap · robots
  parts := '{}'; notes := '{}'; worst := 0;
  for s in select key as name, value as f from jsonb_each(home) loop
    parts := parts || (s.name || ' robots ' || case when (s.f->>'robots')::boolean then '있음' else '없음' end || ' · sitemap 주소 ' || coalesce(s.f->>'sitemap_urls', '0') || '개');
    if not (s.f->>'robots')::boolean or not (s.f->>'sitemap')::boolean then worst := 2; notes := notes || (s.name || case when not (s.f->>'robots')::boolean then ' robots.txt' else ' sitemap.xml' end || ' 을 읽지 못했습니다');
    elsif (s.f->>'sitemap_urls')::int < 5 or not (s.f->>'sitemap_ref')::boolean then worst := greatest(worst, 1); notes := notes || (s.name || ' sitemap 주소가 적거나 robots.txt 에 Sitemap 줄이 없습니다'); end if;
  end loop;
  perform private.seo_put(v_today, 'SEO', '[SEO] sitemap.xml · robots.txt', case worst when 0 then 100 when 1 then 60 else 20 end, names[worst + 1], array_to_string(parts, ' / '), '둘 다 열림 · robots 에 Sitemap 줄', notes);

  -- 7) 검색 등록 확인 태그
  parts := '{}'; notes := '{}'; worst := 0;
  for s in select key as name, value as f from jsonb_each(home) loop
    parts := parts || (s.name || ' 구글 ' || case when (s.f->>'google')::boolean then '있음' else '없음' end || ' · 네이버 ' || case when (s.f->>'naver')::boolean then '있음' else '없음' end);
    if not coalesce((s.f->>'google')::boolean, false) or not coalesce((s.f->>'naver')::boolean, false) then worst := greatest(worst, 1); notes := notes || (s.name || case when not coalesce((s.f->>'google')::boolean, false) then ' 구글 서치 콘솔' else ' 네이버 서치어드바이저' end || ' 확인 태그가 없습니다 — 등록 뒤 머리말에 태그 넣기'); end if;
  end loop;
  perform private.seo_put(v_today, 'SEO', '[SEO] 검색 등록 확인 태그 (구글 · 네이버)', case worst when 0 then 100 else 60 end, names[worst + 1], array_to_string(parts, ' / '), '두 사이트 모두 구글 · 네이버 태그', notes);

  -- 8) AI 크롤러 허용 (GEO)
  parts := '{}'; notes := '{}'; worst := 0;
  for s in select key as name, value as f from jsonb_each(home) loop
    parts := parts || (s.name || ' AI 크롤러 ' || case when (s.f->'ai'->>'blocked')::boolean then '막힘' when (s.f->'ai'->>'named')::boolean then '허용(이름 명시)' else '허용(기본 규칙)' end || ' · llms.txt ' || case when (s.f->>'llms')::boolean then '있음' else '없음' end);
    if (s.f->'ai'->>'blocked')::boolean then worst := 2; notes := notes || (s.name || ' robots.txt 가 AI 크롤러를 막고 있습니다 — GPTBot · ClaudeBot · PerplexityBot 묶음의 Disallow: / 를 지우기');
    elsif not (s.f->>'llms')::boolean then worst := greatest(worst, 1); notes := notes || (s.name || ' llms.txt 가 없습니다 — 회사 소개 · 대표 글 주소를 적은 llms.txt 를 사이트 맨 위에 올리기'); end if;
  end loop;
  perform private.seo_put(v_today, 'GEO', '[GEO] AI 크롤러 허용(robots.txt·llms.txt)', case worst when 0 then 100 when 1 then 60 else 10 end, names[worst + 1], array_to_string(parts, ' / '), 'AI 크롤러 허용 · llms.txt 있음', notes);

  -- 9) 새 게시물 (더위클리 RSS) — 처음 보는 주소를 적고, 안 본 글 6개 + 문제가 있던 글 4개를 점검
  begin
    select content into v from extensions.http_get('https://www.thewklyn.com/rss');
    x := v::xml;
    n := coalesce(array_length(xpath('//item', x), 1), 0);
    for i in 1..least(n, 60) loop
      v_link := replace((xpath('//item[' || i || ']/link/text()', x))[1]::text, '&amp;', '&');
      v_title := left(replace((xpath('//item[' || i || ']/title/text()', x))[1]::text, '&amp;', '&'), 200);
      if v_link is null or v_link !~ '^https://www\.thewklyn\.com/' then continue; end if;
      insert into private.seo_pages (url, title) values (v_link, v_title) on conflict (url) do nothing;
      if found then v_new := v_new + 1; end if;
    end loop;
  exception when others then n := -1;
  end;

  for p in (select url, title from private.seo_pages where checked_on is null order by first_seen desc, url desc limit 6)
           union all
           (select url, title from private.seo_pages where checked_on < v_today and cardinality(problems) > 0 order by checked_on limit 4) loop
    f := private.seo_page_facts(p.url);
    pr := '{}';
    if not coalesce((f->>'ok')::boolean, false) then pr := pr || '쪽이 열리지 않음'::text;
    else
      if char_length(coalesce(f->>'title', '')) < 10 then pr := pr || ('제목이 짧음(' || char_length(coalesce(f->>'title', '')) || '자) — 브랜드 · 지역 · 무엇인지 넣어 15자 이상으로'); end if;
      if coalesce(f->>'desc', '') = '' or f->>'desc' = v_home_desc then pr := pr || '설명이 사이트 기본 문구 — 이 글만의 요약 2문장을 넣기'::text; end if;
      if concat_ws(' ', f->>'title', f->>'desc', p.title) ~* '(내부 검토용|\[(hero|map|[a-z]{1,3}[0-9]{1,2})\])' then pr := pr || '제작 메모 · 자리 표시가 그대로 보임 — 제목 · 요약에서 지우기'::text; end if;
    end if;
    update private.seo_pages set checked_on = v_today, problems = pr, title = coalesce(nullif(f->>'title', ''), title) where url = p.url;
    v_checked := v_checked + 1;
  end loop;

  select count(*), count(*) filter (where cardinality(problems) > 0) into total, bad from private.seo_pages where checked_on is not null and first_seen >= v_today - 30;
  select array_agg(line) into notes from (select left(coalesce(title, url), 40) || ' — ' || array_to_string(problems, ' · ') || ' (' || url || ')' as line
    from private.seo_pages where cardinality(problems) > 0 and first_seen >= v_today - 30 order by first_seen desc, url desc limit 6) q;
  st := case when total = 0 then '주의' when bad = 0 then '양호' when bad * 3 >= total then '미흡' else '주의' end;
  sc := case when total = 0 then null else round(100.0 * (total - bad) / total)::int end;
  perform private.seo_put(v_today, 'SEO', '[SEO] 새 게시물 점검 (제목 · 설명 · 제작 메모)', sc, st,
    case when n < 0 then 'RSS 를 읽지 못했습니다' else '오늘 새 글 ' || v_new || '개 · 최근 30일 점검 ' || total || '개 중 문제 ' || bad || '개 · 점검 대기 ' || (select count(*) from private.seo_pages where checked_on is null) || '개' end,
    '문제 0개', coalesce(notes, '{}'));

  return jsonb_build_object('ok', true, 'new_posts', v_new, 'checked', v_checked, 'problems', bad);
end $$;

-- 한 줄 적기 (그날 같은 항목은 덮어씀 · 개선 글은 '개선: ' 로 시작)
create or replace function private.seo_put(p_day date, p_kind text, p_item text, p_score int, p_status text, p_value text, p_target text, p_notes text[])
returns void language sql security definer set search_path = '' as $$
  insert into public.seo_checks (checked_on, kind, item, score, status, value, target, note, source, updated_at)
  values (p_day, p_kind, p_item, p_score, p_status, left(p_value, 500), p_target,
          case when cardinality(coalesce(p_notes, '{}')) > 0 then left('개선: ' || array_to_string(p_notes, E'\n· '), 1600) end, '자동 점검 (서버)', now())
  on conflict (checked_on, kind, item) do update set score = excluded.score, status = excluded.status, value = excluded.value,
    target = excluded.target, note = excluded.note, source = excluded.source, updated_at = now()
$$;

revoke all on function private.seo_page_facts(text), private.seo_ai_crawl(text), private.seo_auto_check(), private.seo_put(date, text, text, int, text, text, text, text[]) from public, anon, authenticated;

-- 화면 '지금 자동 점검' (관리자)
create or replace function public.seo_auto_check_now()
returns jsonb language plpgsql security definer set search_path = '' set statement_timeout = '150s' as $$
begin
  if not public.is_admin() then raise exception '관리자만 실행할 수 있습니다.'; end if;
  return private.seo_auto_check();
end $$;
revoke all on function public.seo_auto_check_now() from public, anon;
grant execute on function public.seo_auto_check_now() to authenticated;

-- 검색 노출 AI 가 읽는 자료: 항목마다 가장 최근 값(7일 안 · 서버 점검 줄은 auto 로 따로) — 서버 점검이 먼저 돌아도 어제 질문 목록을 잃지 않게
create or replace function public.agent_seo_context(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  perform public.agent_token_check(p_token, 'task');
  return jsonb_build_object(
    'today', v_today,
    'sites', jsonb_build_array(
      jsonb_build_object('name', '더위클리', 'url', 'https://www.thewklyn.com', 'main', true),
      jsonb_build_object('name', '아트리어', 'url', 'https://arteriors.co.kr', 'main', false)),
    'last_checked_on', (select max(checked_on) from public.seo_checks where source is distinct from '자동 점검 (서버)' and checked_on < v_today),
    'last', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'item', item, 'score', score, 'status', status, 'value', left(value, 200), 'target', left(target, 120), 'date', checked_on) order by kind, item), '[]'::jsonb)
               from (select distinct on (kind, item) * from public.seo_checks where checked_on >= v_today - 7 and source is distinct from '자동 점검 (서버)' order by kind, item, checked_on desc) q),
    'auto', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'item', item, 'status', status, 'value', left(value, 300), 'note', left(note, 600)) order by kind, item), '[]'::jsonb)
               from public.seo_checks where checked_on = v_today and source = '자동 점검 (서버)'),
    'problem_pages', (select coalesce(jsonb_agg(jsonb_build_object('title', left(title, 60), 'url', url, 'problems', problems)), '[]'::jsonb) from (select * from private.seo_pages where cardinality(problems) > 0 order by first_seen desc limit 8) q),
    'last_log', (select jsonb_build_object('date', report_date, 'summary', summary) from public.agent_reports where job_name = 'SEO 검색 노출' order by run_at desc limit 1),
    'directives', (select coalesce(jsonb_agg(jsonb_build_object('directive', d.directive, 'priority', d.priority)), '[]'::jsonb) from public.agent_directives d where d.agent_code = 'SEO' and d.active and (d.expires_at is null or d.expires_at > now()) and d.created_at >= '2026-11-22')
  );
end $$;
revoke all on function public.agent_seo_context(text) from public, anon, authenticated;
grant execute on function public.agent_seo_context(text) to service_role;

-- 저장: 서버가 잰 줄은 AI 가 덮어쓰지 못함 · 나빠진 항목 이름을 돌려줌
create or replace function public.agent_seo_save(p_token text, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_items jsonb := coalesce(p->'items', '[]'::jsonb);
  v_summary text := left(coalesce(p->>'summary', ''), 600);
  v_body text := coalesce(p->>'body', '');
  v_n int := 0; v_worse int; v_names text; v_id uuid; v_ceo uuid;
begin
  perform public.agent_token_check(p_token, 'task');
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) > 80 then raise exception 'items 는 80개 이하의 목록이어야 합니다.'; end if;
  if char_length(v_summary) < 10 or char_length(v_body) < 50 then raise exception 'summary 와 body 를 채워 주세요.'; end if;

  insert into public.seo_checks (checked_on, kind, item, score, status, value, target, note, source, updated_at)
  select v_today, i->>'kind', left(i->>'item', 120),
         case when (i->>'score') ~ '^\d{1,3}$' and (i->>'score')::int between 0 and 100 then (i->>'score')::int end,
         case when i->>'status' in ('양호', '주의', '미흡', '미측정') then i->>'status' else '미측정' end,
         left(i->>'value', 500), left(i->>'target', 200), left(i->>'note', 800), left(coalesce(i->>'source', '검색 노출 AI'), 300), now()
    from jsonb_array_elements(v_items) i
   where i->>'kind' in ('SEO', 'AEO', 'GEO') and char_length(coalesce(i->>'item', '')) between 1 and 120
  on conflict (checked_on, kind, item) do update set score = excluded.score, status = excluded.status, value = excluded.value,
    target = excluded.target, note = excluded.note, source = excluded.source, updated_at = now()
    where public.seo_checks.source is distinct from '자동 점검 (서버)';
  get diagnostics v_n = row_count;

  insert into public.agent_reports (job_name, report_date, run_at, verdict, title, summary, body)
  values ('SEO 검색 노출', v_today, now(), '완료', '검색 노출 일지 · ' || v_today, v_summary, left(v_body, 30000))
  on conflict (job_name, report_date, title) do update set run_at = excluded.run_at, verdict = excluded.verdict, summary = excluded.summary, body = excluded.body
  returning id into v_id;

  -- 지난 측정보다 나빠진 항목(양호 → 주의 · 미흡, 주의 → 미흡)이 있을 때만 대표에게 알림 (20시간에 한 번 · 제목 고정)
  select count(*), string_agg(t.item, ' · ') into v_worse, v_names from public.seo_checks t
    join lateral (select status from public.seo_checks y where y.kind = t.kind and y.item = t.item and y.checked_on < v_today and y.checked_on >= v_today - 7 order by y.checked_on desc limit 1) y on true
   where t.checked_on = v_today and ((y.status = '양호' and t.status in ('주의', '미흡')) or (y.status = '주의' and t.status = '미흡'));
  if v_worse > 0 then
    select id into v_ceo from public.profiles where role = 'admin' and active and not coalesce(is_agent, false) order by created_at limit 1;
    if v_ceo is not null and not exists (select 1 from public.notifications where user_id = v_ceo and title = '검색 노출 · 나빠진 항목이 있습니다' and created_at > now() - interval '20 hours') then
      perform public.notify(v_ceo, '시스템', '검색 노출 · 나빠진 항목이 있습니다', v_worse || '개 항목 · ' || left(v_names, 160), '/ads?tab=seo');
    end if;
  end if;
  return jsonb_build_object('ok', true, 'saved', v_n, 'worse', v_worse, 'worse_items', left(coalesce(v_names, ''), 400), 'report_id', v_id);
end $$;
revoke all on function public.agent_seo_save(text, jsonb) from public, anon, authenticated;
grant execute on function public.agent_seo_save(text, jsonb) to service_role;

-- 매일 06:07 KST (검색 노출 AI 06:17 바로 앞) · DB 가 바쁘면 그날은 건너뜀
select cron.schedule('seo_auto_check', '7 21 * * *', $$select case when private.db_calm() then private.seo_auto_check() end$$);
