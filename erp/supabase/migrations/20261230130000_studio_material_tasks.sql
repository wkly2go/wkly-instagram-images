-- 제작소 자료 요청을 할 일로 (2026-12-30 대표 '인트라넷 개선사항 제안해' · '7가지 모두 개발해')
--  한 주 콘텐츠(auto_slots)에서 '자료 기다림'인 자리 가운데 사람이 찍거나 채워야 하는 것만 모아, 제작 담당의 할 일로 만든다.
--  목요일 9시 30분에 다음 주(월 ~ 일) 것을 만들고, 월요일에는 그 주에 아직 빠진 것으로 고친다. 자료가 다 들어오면 할 일이 저절로 끝난다.
--  넣지 않는 것: 저절로 채워지는 혼잡도, AI 한도, 저절로 쓰는 원고, 답변을 기다리는 인터뷰 (auto-make 가 나중에 채움)
--  사람이 끝낸 것 · 지운 것 · 고친 것은 건드리지 않는다. 제작소 알림을 받지 않는 사람(content_review_roles.quiet)에게는 맡기지 않는다.

create table if not exists private.studio_requests (
  week date not null,
  kind text not null check (kind in ('촬영', '맛집 정보', '원고 · 사진', '브랜드 허락')),
  -- 사람이 할 일을 지우면 비고, 줄은 남아 다시 만들지 않는다
  task_id uuid references public.tasks (id) on delete set null,
  slots uuid[] not null default '{}',
  -- 마지막으로 적어 준 내용. 지금 할 일과 다르면 사람이 고친 것
  title text not null default '',
  memo text not null default '',
  due date,
  -- 저절로 끝낸 때. 할 일의 completed_at 과 같으면 사람이 아니라 이 함수가 끝낸 것
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (week, kind)
);
create index if not exists studio_requests_task_idx on private.studio_requests (task_id);
alter table private.studio_requests enable row level security;
revoke all on table private.studio_requests from public, anon, authenticated;

create or replace function private.studio_day(p_day date)
returns text language sql immutable set search_path = '' as $$
  select to_char(p_day, 'FMMM"월" FMDD"일"') || '(' || substr('월화수목금토일', extract(isodow from p_day)::int, 1) || ')'
$$;

-- 사람이 채워야 하는 것만. 글귀는 auto-make 가 적는 wait(src/lib/studio/autoMake.ts)와 같아야 한다 (시험 tests/studio-requests-db.test.mjs 가 견줌)
create or replace function private.studio_request_open(p_from date, p_to date)
returns table (slot_id uuid, day date, hm text, line text, form text, due date, kind text, name text, say text)
language sql stable security definer set search_path = '' as $$
  with s as (
    select a.*, array_to_string(a.wait, ' / ') as w,
      -- ROUTE 는 하루 전 금요일에 찍고, 나머지는 올리기 전 마지막 평일까지
      a.day - case when a.line = 'route' then 1 when extract(isodow from a.day) = 1 then 3 when extract(isodow from a.day) = 7 then 2 else 1 end as by_day,
      case a.line when 'trend' then 'TREND NOW' when 'howto' then btrim('HOW TO ' || a.form)
        else case when a.studio_id is not null and a.title <> '' then replace(a.title, 'WHAT’S ', '') else btrim(upper(a.line) || ' ' || a.form) end end as nm
      from public.auto_slots a
     where a.day between p_from and p_to and a.status in ('자료 기다림', '만드는 중') and a.job_id is null and a.line <> 'tour'
  ), k as (
    select s.id, '촬영' as kind, case
        when s.line = 'route' then nullif(concat_ws(', ',
          '팝업 3곳 이상 (지금 ' || substring(s.w from '찍은 팝업 (\d+)곳') || '곳)', case when s.w ~ '맛집 촬영 폴더' then '맛집 1곳' end), '')
        when s.line in ('curation', 'tips', 'spot') and s.w ~ '촬영 영상을 기다립니다' then '새로 찍은 팝업 1곳, 영상 ' || case s.line when 'curation' then '10' else '5' end || '개 이상'
      end as say from s
    union all
    select s.id, '맛집 정보', case when s.w ~ '맛집 글에서 금액' then '맛집 글에서 금액 빼기' when s.w ~ '다녀온 맛집의 이름' then '가게 이름, 먹은 음식, 맛 한마디' end
      from s where s.line = 'route'
    union all
    select s.id, '브랜드 허락', case when s.w ~ '이미지 사용 허락을 확인' then '이미지 사용 허락 확인' end
      from s where s.line = 'interview'
    union all
    select s.id, '원고 · 사진', nullif(concat_ws(', ',
        case when s.w ~ '원고에 고칠 것이 있습니다' then '저절로 쓴 원고 고치기' end,
        -- 사람이 그날 원고를 내렸으면 저절로 다시 쓰지 않는다
        case when s.w ~ '이 날짜의 트렌드 원고를 기다립니다' and exists (select 1 from public.auto_drafts d where d.kind = 'trend' and d.day = s.day and d.status = '내림') then '트렌드 원고 넣기' end,
        case when s.w ~ '카드 글을 기다립니다' then '원고의 카드 글 만들기' end,
        case when s.w ~ '새 공간 글을 기다립니다' then '정보와 사진을 갖춘 새 공간 글' end,
        case when s.w ~ '^사진이 있는 .+ \d+곳 \(\d+곳부터 만듦\)' then regexp_replace(s.w, '^사진이 있는 (.+) (\d+)곳 \((\d+)곳부터 만듦\).*$', '사진이 있는 \1 글 \3곳 이상 (지금 \2곳)') end,
        case when s.w ~ '표지 사진을 넣어 주세요' then '표지 사진 넣기' end,
        '사진 ' || (select sum(m[1]::int) from regexp_matches(s.w, '사진 (\d+)장', 'g') m) || '장' || case when cardinality(s.wait) > 3 then ' 이상' else '' end || ' 넣기',
        case when s.w ~ '사진을 받지 못했습니다' then '빠진 사진 넣기' end,
        case when exists (select 1 from unnest(s.wait) x where x = '게시글 첫 문장' or (x ~ '^\d+장 ' and regexp_replace(x, '^\d+장 |사진 \d+장|[, ]', '', 'g') <> '')) then '빈 글 칸 채우기' end), '')
      from s where s.line in ('trend', 'interview', 'venue', 'howto')
  )
  select s.id, s.day, s.hm, s.line, s.form, s.by_day, k.kind, s.nm, k.say from k join s on s.id = k.id where k.say is not null
$$;

-- 그 주 · 그 종류의 할 일 한 건에 적을 내용. 빠진 것이 없으면 줄이 없다
create or replace function private.studio_request_text(p_week date, p_from date, p_kind text)
returns table (slots uuid[], due date, title text, memo text)
language sql stable security definer set search_path = '' as $$
  with o as (select * from private.studio_request_open(greatest(p_week, p_from), p_week + 6) x where x.kind = p_kind)
  select array_agg(o.slot_id order by o.day, o.hm, o.form), greatest(min(o.due), p_from),
    case p_kind when '촬영' then '콘텐츠 촬영' when '맛집 정보' then 'ROUTE 맛집 정보 적기' when '원고 · 사진' then '콘텐츠 원고 · 사진 채우기' else '브랜드 이미지 허락 확인' end
      || ' (' || to_char(p_week, 'FMMM"월" FMDD"일"') || ' ~ ' || to_char(p_week + 6, 'FMMM"월" FMDD"일"') || ')',
    concat_ws(E'\n',
      '이 주에 올릴 콘텐츠에서 아직 비어 있는 것입니다. 채우면 저절로 만들어지고, 다 채우면 이 할 일도 저절로 끝납니다.', '',
      string_agg('- ' || private.studio_day(o.day) || ' ' || o.name || ': ' || o.say || ' · ' || private.studio_day(greatest(o.due, p_from)) || '까지', E'\n' order by o.day, o.hm, o.form), '',
      case p_kind
        when '촬영' then concat_ws(E'\n', '드라이브 폴더 이름 (팝업 아이템 / 그달 폴더 아래)',
          case when bool_or(o.line <> 'route') then '- 릴스: 찍은 날짜 여덟 자리 / 팝업 이름 / 영상 (예: ' || to_char(greatest(min(o.due) filter (where o.line <> 'route'), p_from), 'YYYYMMDD') || ' / 팝업 이름 / 영상)' end,
          (select string_agg(distinct '- ROUTE ' || r.form || ': ' || to_char(r.day - 1, 'YYYYMMDD') || '_' || r.form || ' / 팝업 이름 / 영상, 팝업마다 5개 이상' || E'\n'
             || '- ROUTE ' || r.form || ' 맛집: ' || to_char(r.day - 1, 'YYYYMMDD') || '_' || r.form || ' / 맛집 가게이름 / 영상, 3개 이상', E'\n') from o r where r.line = 'route'))
        when '맛집 정보' then '다녀온 사람만 적습니다. 가격은 적지 않습니다. 한 주 화면에서 ROUTE 를 눌러 적어 주세요.'
        when '브랜드 허락' then '허락한 사진만 씁니다. 한 주 화면에서 그 인터뷰를 눌러 확인해 주세요.'
        else '한 주 화면에서 그 편을 눌러 넣어 주세요.' end,
      '', '[한 주 화면 열기](https://wkly-erp.pages.dev/review?s=make&of=' || p_week || ')')
  from o having count(*) > 0
$$;

create or replace function private.studio_request_tick(p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamp := p_now at time zone 'Asia/Seoul'; v_today date := v_now::date; v_dow int := extract(isodow from v_now);
  v_week date; v_who uuid; v_project uuid; v_id uuid; v_kind text;
  r private.studio_requests; t public.tasks; x record; n_new int := 0; n_fix int := 0; n_done int := 0;
begin
  if not public.auto_week_on('make') then return null; end if;

  -- 다 채워진 것은 끝냄. 자리가 '자료 기다림'을 벗어났거나, 같은 자리가 이제 다른 자료만 기다릴 때만 채워진 것으로 본다
  -- (잠깐 난 오류로 wait 글귀가 바뀐 것을 채운 것으로 치지 않게)
  for r in select q.* from private.studio_requests q join public.tasks k on k.id = q.task_id where k.status <> '완료' and q.closed_at is null loop
    if not exists (
      select 1 from public.auto_slots s where s.id = any (r.slots) and s.status in ('자료 기다림', '만드는 중') and s.job_id is null
        and (exists (select 1 from private.studio_request_open(s.day, s.day) o where o.slot_id = s.id and o.kind = r.kind)
          or not exists (select 1 from private.studio_request_open(s.day, s.day) o where o.slot_id = s.id))) then
      update public.tasks set status = '완료' where id = r.task_id;
      update private.studio_requests q set closed_at = (select k.completed_at from public.tasks k where k.id = r.task_id) where q.week = r.week and q.kind = r.kind;
      n_done := n_done + 1;
    end if;
  end loop;

  -- 목요일에는 다음 주, 월요일에는 이번 주. 한 번 거르더라도 그날 다음 시각에 만든다
  if v_dow in (1, 4) and v_now::time >= time '09:30' and v_now::time < time '19:00' then
    v_week := v_today - (v_dow - 1) + case when v_dow = 4 then 7 else 0 end;
    select p.id into v_who from public.content_review_roles c cross join lateral unnest(c.makers || c.quiet_to) with ordinality u(id, n)
      join public.profiles p on p.id = u.id where p.active and not coalesce(p.is_agent, false) and not (p.id = any (c.quiet)) order by u.n limit 1;
    foreach v_kind in array array['촬영', '맛집 정보', '원고 · 사진', '브랜드 허락'] loop
      select * into x from private.studio_request_text(v_week, v_today, v_kind);
      continue when not found;
      select * into r from private.studio_requests q where q.week = v_week and q.kind = v_kind;
      if not found then
        -- 브랜드 이름을 보고 고객 프로젝트에 붙지 않게 프로젝트를 정해서 넣는다
        v_project := private.task_guess_project('콘텐츠 제작', null);
        insert into public.tasks (title, memo, due_date, assignee_id, project_id, status, created_by, origin_ref)
          values (x.title, x.memo, x.due, v_who, v_project, '할 일', null, 'studio:' || v_week || ':' || v_kind) returning id into v_id;
        insert into private.studio_requests (week, kind, task_id, slots, title, memo, due) values (v_week, v_kind, v_id, x.slots, x.title, x.memo, x.due);
        n_new := n_new + 1;
        continue;
      end if;
      select * into t from public.tasks where id = r.task_id;
      -- 사람이 지웠거나, 끝냈거나, 하고 있거나, 고친 것은 그대로 둔다. 이 함수가 끝낸 것은 새로 빠진 것이 있으면 다시 연다
      continue when not found or t.title is distinct from r.title or t.memo is distinct from r.memo or t.due_date is distinct from r.due or t.start_date is not null
        or not (t.status = '할 일' or (t.status = '완료' and r.closed_at is not null and t.completed_at = r.closed_at))
        or (t.status = '할 일' and t.memo = x.memo and t.due_date = x.due);
      update public.tasks set status = '할 일', title = x.title, memo = x.memo, due_date = x.due where id = t.id;
      update private.studio_requests q set slots = x.slots, title = x.title, memo = x.memo, due = x.due, closed_at = null where q.week = v_week and q.kind = v_kind;
      n_fix := n_fix + 1;
    end loop;
  end if;
  return jsonb_build_object('made', n_new, 'updated', n_fix, 'closed', n_done);
end $$;
revoke all on function private.studio_day(date), private.studio_request_open(date, date), private.studio_request_text(date, date, text), private.studio_request_tick(timestamptz) from public, anon, authenticated;

-- 이 할 일은 프로젝트 채팅방에 카드로 올리지 않는다. 방의 모두에게 휴대폰 알림이 가서 제작소 알림을 받지 않는 사람에게도 닿는다 (담당에게는 '새 할 일' 알림이 감)
create or replace trigger tasks_card after insert on public.tasks for each row
  when (new.project_id is not null and coalesce(new.origin_ref, '') not like 'studio:%') execute function private.task_card();

-- 9시 30분부터 저녁까지 한 시간마다: 채워진 것은 끝내고, 목요일과 월요일에는 만든다
select cron.schedule('studio_requests', '30 0-12 * * *', 'select private.studio_request_tick()');
