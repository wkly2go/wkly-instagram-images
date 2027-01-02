-- 프로젝트 연번 하나로 (2027-01-02 대표 '더위클리와 아트리어가 모두 팝업관련 문의를 받아 … 하나도 만들어' · '연번 작성도 아트리어와 더위클리 통합해')
--  - 새 프로젝트는 회사와 상관없이 PJ + 연월 - 순번. 순번은 두 회사의 예전 연번(AR · TW)까지 이어서 세어 숫자만 불러도 겹치지 않음
--  - 공통 회사운영업무(RS)는 그대로 RS. 회사를 바꿔도 연번은 그대로
--  - 2027년 폴더에 있는 아트리어 · 더위클리 프로젝트는 PJ2701 로 새로 매김(대표 'PJ 를 사용하고 27년 부터 적용해 현제 폴더의 프로젝트에 모두 적용해줘'). 지난 해에 끝난 것은 그대로
--  - 새로 매긴 프로젝트는 처음 번호를 old_code 에 남김: 그 번호가 적힌 메일 · 파일 · 글이 계속 이어지고, 메일의 '시작 전' 판단도 처음 번호의 연월로
--  - 회사는 연번 앞 글자가 아니라 projects.division 한 칸으로만 정함
--  - 문의로 만드는 프로젝트의 회사는 문의 내용으로(대표 '광고와 인터뷰 관련 문의는 더위클리 폴더에 넣고 나머지 실행 관련 프로젝트는 아트리어 폴더에'). 어느 홈페이지로 왔는지는 보지 않음
-- 통째로 바꾸는 두 함수는 운영 본문이 알던 것과 같을 때만 (앞 = 2027-01-02 운영 · 이미 이 파일을 적용했으면 지나감)
do $$
declare v text;
begin
  select string_agg(md5(p.prosrc), ' ' order by p.proname) into v from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname in ('project_code_assign', 'project_code_next');
  if v is distinct from 'ccb4a4d5e38572d9b7dcae8d756ecc5c bfb2e42ca56fe30020b4f1ab08d30f4d' and to_regprocedure('private.inquiry_division(text,text)') is null then
    raise exception '연번 함수의 본문이 알던 것과 다릅니다(%). 바뀐 내용을 먼저 옮겨 주세요.', v;
  end if;
end $$;

alter table public.projects add column if not exists old_code text;
comment on column public.projects.old_code is '번호를 새로 매기기 전의 처음 연번 — 연번을 찾는 곳은 code 와 함께 볼 것';
create index if not exists projects_old_code on public.projects (old_code) where old_code is not null;

create or replace function private.project_code_next(p_division text, p_day date) returns text language sql stable security definer set search_path = '' as $$
  select case when p_division = 'RS' then 'RS' else 'PJ' end || to_char(p_day, 'YYMM') || '-' || lpad((coalesce(max(split_part(code, '-', 2)::int), 0) + 1)::text, 2, '0')
  from public.projects
  where code ~ ('^(' || case when p_division = 'RS' then 'RS' else 'PJ|AR|TW' end || ')' || to_char(p_day, 'YYMM') || '-[0-9]{1,4}$')
$$;

create or replace function private.project_code_assign() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.code is null or btrim(new.code) = '' then
    -- 두 사람이 한꺼번에 만들어도 같은 번호가 나오지 않게 차례를 기다림
    perform pg_advisory_xact_lock(hashtextextended('project_code', 0));
    new.code := private.project_code_next(new.division, coalesce(new.start_date, (now() at time zone 'Asia/Seoul')::date));
  end if;
  if tg_op = 'UPDATE' and new.code is distinct from old.code and new.old_code is null then new.old_code := old.code; end if;
  return new;
end $$;

-- 문의 종류 → 맡을 회사. 종류를 알 수 없을 때만 받은 홈페이지로
create or replace function private.inquiry_division(p_kind text, p_site text) returns text language sql immutable set search_path = '' as $$
  select case when nullif(btrim(p_kind), '') is null then case when p_site = 'AR' then 'AR' else 'TW' end
    when replace(p_kind, '홍보관', '') ~ '광고|인터뷰|홍보|마케팅|캠페인|콘텐츠|매거진|취재|협찬|스케줄' then 'TW' else 'AR' end
$$;
revoke all on function private.inquiry_division(text, text) from public, anon, authenticated;

-- 나머지 함수는 운영 본문에서 필요한 글자만 바꿈 (바꿀 곳의 수가 맞아야 함 · wkly_metrics 는 다른 저장소에서 만든 더위클리 현황판 함수)
do $$
declare r record; v text; n int;
begin
  for r in select * from (values
    ('project_doc_name_key', '(AR|TW|RS)', '(AR|TW|RS|PJ)', 2),
    ('inquiry_to_project', 'case when q.site = ''AR'' then ''AR'' else ''TW'' end', 'private.inquiry_division(v_kind, q.site)', 1),
    ('inquiry_people_link', 'array[case when q.site = ''AR'' then ''AR'' else ''TW'' end]', 'array[(select case when p.division = ''AR'' then ''AR'' else ''TW'' end from public.projects p where p.id = q.project_id)]', 1),
    ('wkly_metrics', 'upper(coalesce(nullif(left(p.code,2),''''),p.division))', 'p.division', 1),
    ('acct_paid_count', 'upper(left(coalesce(pr.code, ''''), 2)) in (', 'pr.division in (', 1),
    ('mail_one_open', 'private.mail_in_time(p.code, p_sent)', 'private.mail_in_time(coalesce(p.old_code, p.code), p_sent)', 1),
    ('mail_decide', 'from public.projects p where p.code ~ ''-[0-9]+$'' and position(lower(p.code) in v_text) > 0 and v_text ~ (''[^a-z0-9]'' || lower(p.code) || ''[^0-9]'')',
      'from public.projects p, unnest(array[p.code, p.old_code]) k(c) where k.c ~ ''-[0-9]+$'' and position(lower(k.c) in v_text) > 0 and v_text ~ (''[^a-z0-9]'' || lower(k.c) || ''[^0-9]'')', 1),
    ('match_projects', '(p.code is not null and length(p.code) >= 7 and p_text ilike ''%'' || p.code || ''%'')', '(p.code is not null and length(p.code) >= 7 and p_text ilike ''%'' || p.code || ''%'') or (length(p.old_code) >= 7 and p_text ilike ''%'' || p.old_code || ''%'')', 1),
    ('chat_message_auto_tag', 'and p.code in (select upper(m[1]) from regexp_matches(new.content, ''([A-Za-z]{2}\d{4}-\d{2})'', ''g'') m)', 'and exists (select 1 from regexp_matches(new.content, ''([A-Za-z]{2}\d{4}-\d{2})'', ''g'') m where upper(m[1]) in (p.code, p.old_code))', 1),
    ('task_guess_project', 'from public.projects where code = v_code;', 'from public.projects where v_code in (code, old_code);', 1),
    ('task_guess_project', 'from public.projects where code = r->>''code'';', 'from public.projects where r->>''code'' in (code, old_code);', 1),
    ('drive_search', 'concat_ws('' '', p.name, p.code, c.name)', 'concat_ws('' '', p.name, p.code, p.old_code, c.name)', 1),
    ('business_plan_context', 'from public.projects j where j.code ~', 'from public.projects j where coalesce(j.old_code, j.code) ~', 2),
    ('business_plan_context', 'substring(j.code from 3 for 4)', 'substring(coalesce(j.old_code, j.code) from 3 for 4)', 1)) x(name, was, now, times) loop
    select pg_get_functiondef(p.oid) into v from pg_proc p where p.pronamespace in ('private'::regnamespace, 'public'::regnamespace) and p.proname = r.name;
    if v is null then raise exception '% 함수가 없습니다.', r.name; end if;
    continue when strpos(v, r.now) > 0 and (strpos(v, r.was) = 0 or strpos(r.now, r.was) > 0);
    n := (length(v) - length(replace(v, r.was, ''))) / length(r.was);
    if n <> r.times then raise exception '% 에서 바꿀 곳이 %군데입니다(% 이어야 함)', r.name, n, r.times; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('one-project-code', '프로젝트', 'PC', '관리자', '새 프로젝트의 연번이 하나로 이어지고 폴더가 회사대로 가는지',
   E'프로젝트에서 더위클리와 아트리어에 시험 프로젝트를 하나씩 만듭니다.\n하나의 ''그룹''을 다른 회사로 바꿉니다.\n10분 뒤 그 프로젝트의 드라이브 폴더를 엽니다.\n시험 프로젝트를 지웁니다.',
   '두 연번이 PJ 로 시작하고 숫자가 이어집니다. 그룹을 바꿔도 연번은 그대로이고, 폴더는 아트리어면 #PROJECT, 더위클리면 #WKLY 의 올해 폴더 안에 있습니다.', '/projects', '2027-01-02', 1110)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
