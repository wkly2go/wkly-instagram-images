-- 통합 검색(Ctrl+K)에서 두 낱말로 찾기 · 맥에서 올린 한글 이름 찾기 (2026-12-31)
--  - '오브제 견적' 처럼 띄어 쓴 글을 통째로 견줘 아무것도 못 찾았음 → 낱말마다 모두 맞으면 찾음
--  - 드라이브 파일은 화면이 최근 1,000개만 받아 그 안에서 찾았음(파일은 19만 개) → 서버가 전체에서 찾음
--  - 파일 이름 · 경로의 상당수가 풀어쓴 한글(NFD): 이름을 바꾸거나 줄마다 바꿔 읽지 않고(2.4초), 찾는 낱말을 두 꼴로 만들어 견줌
--  - 색인을 더하지 않음: collate "C" 로 견주면 전체를 읽어도 0.2 ~ 0.4초(운영에서 잰 값)이고, 두 글자 한글 낱말은 trgm 색인을 못 탐
-- 읽기만 · 부른 사람의 권한 그대로(security invoker)
create or replace function public.drive_search(p_q text, p_limit integer default 20) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  k text := lower(normalize(btrim(left(coalesce(p_q, ''), 80)), NFC));
  words text[];
  w text; pat text;
  col text;                            -- 영문이 든 낱말만 소문자로 바꿔 견줌 (한글은 그대로가 두 배 빠름)
  in_name text; in_path text; proj uuid[];
  starts text := ''; has text := '';   -- 찾는 글 전체로 시작 · 들어 있음 (순서)
  every_name text := '';               -- 모든 낱말이 이름에 (순서)
  own text := ''; cond text := ''; loose boolean := true; -- 고르는 조건
  r jsonb;
begin
  if not coalesce((select public.is_active_member()), false) then return '[]'::jsonb; end if;
  select array_agg(x order by n) into words from (
    select x, min(n) n from regexp_split_to_table(k, '\s+') with ordinality t(x, n) where x <> '' group by x order by 2 limit 6) s;
  if words is null or length(k) < 2 then return '[]'::jsonb; end if;

  col := case when k ~ '[a-z]' then 'lower(d.%I collate "C")' else 'd.%I collate "C"' end;
  for pat in select distinct replace(replace(replace(x, '\', '\\'), '%', '\%'), '_', '\_') from unnest(array[k, normalize(k, NFD)]) x loop
    starts := starts || format(' when ' || col || ' like %L then 0', 'name', pat || '%');
    has := has || format(' when ' || col || ' like %L then 1', 'name', '%' || pat || '%');
  end loop;

  foreach w in array words loop
    in_name := ''; in_path := '';
    col := case when w ~ '[a-z]' then 'lower(d.%I collate "C")' else 'd.%I collate "C"' end;
    for pat in select distinct '%' || replace(replace(replace(x, '\', '\\'), '%', '\%'), '_', '\_') || '%' from unnest(array[w, normalize(w, NFD)]) x loop
      in_name := in_name || format(' or ' || col || ' like %L', 'name', pat);
      in_path := in_path || format(' or ' || col || ' like %L', 'path', pat);
    end loop;
    in_name := substr(in_name, 5);
    every_name := every_name || ' and (' || in_name || ')';
    -- 한 낱말은 지금까지처럼 파일 이름에서만. 둘 이상이면 폴더 경로 · 프로젝트 이름 · 거래처 이름까지 함께 봄
    if cardinality(words) > 1 then
      own := own || ' or ' || in_name || in_path;
      select array_agg(p.id) into proj from public.projects p left join public.clients c on c.id = p.client_id
        where strpos(lower(normalize(concat_ws(' ', p.name, p.code, c.name), NFC)), w) > 0;
      loose := loose and proj is not null;
      cond := cond || ' and (' || in_name || in_path || case when proj is null then '' else format(' or d.project_id = any(%L::uuid[])', proj) end || ')';
    end if;
  end loop;
  -- 프로젝트 · 거래처 이름만으로는 고르지 않음: 적어도 한 낱말은 파일 이름 · 경로에
  cond := case when cardinality(words) = 1 then every_name when loose then cond || ' and (' || substr(own, 5) || ')' else cond end;
  -- 참고 자료는 목록에서 빼는 규칙 그대로 (lib/gdrive.ts isReferencePath) · 느린 견주기라 낱말이 맞은 줄에서만(case)
  w := '참고|레퍼런스';
  cond := format(' and case when %s then concat_ws(''/'', d.path, d.name) !~* %L else false end', substr(cond, 6), '(' || w || '|' || normalize(w, NFD) || '|reference)');

  execute 'select coalesce(jsonb_agg(to_jsonb(x) - ''rank'' order by x.rank, x.modified_at desc nulls last, x.id), ''[]''::jsonb) from (
    select d.id, d.project_id, d.name, d.mime_type, d.parent_id, d.path, d.url, d.icon_url, d.size, d.modified_at, d.modified_by,
      case' || starts || has || ' when true' || every_name || ' then 2 else 3 end as rank
    from public.drive_index d
    where d.url is not null and d.mime_type is distinct from ''application/vnd.google-apps.folder'' and d.name not like ''.%'''
    || cond || '
    order by rank, d.modified_at desc nulls last, d.id limit $1) x'
  into r using least(greatest(coalesce(p_limit, 20), 1), 100);
  return r;
end $$;
revoke all on function public.drive_search(text, integer) from public, anon;
grant execute on function public.drive_search(text, integer) to authenticated;

-- 위클리 보드 찾기도 낱말마다: 보드 이름 · 보드 안의 글, 노트 이름 · 노트 글 어디든 모두 있으면 찾음 (한 낱말일 때는 그대로)
create or replace function public.board_search(p_q text) returns table (kind text, id uuid, board_id uuid, title text, sub text, snippet text, updated_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  with w as (
    select array_agg(x) ws from regexp_split_to_table(lower(normalize(btrim(left(p_q, 60)), NFC)), '\s+') x where x <> '' and length(btrim(coalesce(p_q, ''))) >= 2),
  q as (select ws, (select array_agg('%' || replace(replace(replace(x, '\', '\\'), '%', '\%'), '_', '\_') || '%') from unnest(ws) x) ks from w where ws is not null),
  b as (
    select b.id, b.title, b.project_id, b.is_template, b.updated_at, t.txt, t.hit, q.ks
      from q, public.project_boards b
      cross join lateral (
        select string_agg(normalize(e->>'text', NFC), chr(10)) txt, (array_agg(e->>'text') filter (where normalize(e->>'text', NFC) ilike any (q.ks)))[1] hit
          from jsonb_array_elements(case when jsonb_typeof(b.scene->'elements') = 'array' then b.scene->'elements' else '[]'::jsonb end) e
          where e->>'type' = 'text' and coalesce(e->>'isDeleted', 'false') <> 'true') t),
  n as (
    select n.id, n.board_id, n.title, n.kind, n.updated_at, x.txt, q.ks,
      (select min(nullif(strpos(lower(x.txt), y), 0)) from unnest(q.ws) y) pos, b.title as board
      from q, public.board_notes n join public.project_boards b on b.id = n.board_id
      cross join lateral (select normalize(string_agg(t #>> '{}', ' '), NFC) txt from jsonb_path_query(n.doc, 'strict $.**.text ? (@.type() == "string")') t) x)
  select * from (
    select '보드', b.id, b.id, b.title, coalesce((select p.name from public.projects p where p.id = b.project_id), case when b.is_template then '템플릿' else '공통 보드' end), left(regexp_replace(coalesce(b.hit, ''), '\s+', ' ', 'g'), 90), b.updated_at
      from b where concat_ws(chr(10), normalize(b.title, NFC), b.txt) ilike all (b.ks)
    union all
    select '노트', n.id, n.board_id, n.title, n.kind || ' · ' || n.board, case when n.pos > 0 then btrim(substr(n.txt, greatest(1, n.pos - 20), 90)) else '' end, n.updated_at
      from n where concat_ws(chr(10), normalize(n.title, NFC), n.txt) ilike all (n.ks)
  ) r order by 7 desc limit 30
$$;
revoke all on function public.board_search(text) from public, anon;
grant execute on function public.board_search(text) to authenticated;
notify pgrst, 'reload schema';
