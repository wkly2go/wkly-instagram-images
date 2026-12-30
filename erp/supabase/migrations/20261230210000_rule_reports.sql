-- 정해진 시각의 AI 일을 규칙(SQL)으로 (2026-12-30 대표 지시 '인트라넷의 ai 사용을 최소한으로 만들어 인트라넷 자체로 운영 되도록 성능을 올려').
-- 앞 파일(20261230200000)이 끈 비서의 예약과, 여기서 끄는 API 에이전트가 하던 일 가운데 표의 숫자만으로 정직하게 말할 수 있는 것만 만든다.
--  · 아침 정리   평일 08:30 비서 방에 한 통 (일정 · 마감 · 지연 · 결재 · 새 메일 · 확인할 것) — 이것을 받은 사람은 09:00 '오늘 확인할 할 일' 알림을 따로 받지 않는다
--  · 메일 확인   평일 09:26 ~ 18:26 새로 온 프로젝트 메일이 있을 때만 관리자에게 (제목과 본문은 옮기지 않고 어느 프로젝트에 누가 보냈는지만)
--  · 저녁 정리   기다리는 결재와 팀원의 오늘 마감 남은 것을 관리자의 글에 한 줄씩
--  · 보고 셋     인터뷰 진행 점검 · 경영 브리핑 · 광고 운영 일지(더위클리와 아트리어를 따로) — 앞 보고와 같으면 새로 쓰지 않는다
-- 어느 것도 AI 를 부르지 않고, 광고 · 게시 · 메일 발송 · 결재를 바꾸지 않는다. 새 소식 조사(트렌드 · 인테리어 · 거래처 · 인기 영상)는 규칙으로 할 수 없어 사람이 '지금 실행'을 누를 때만 한다.
-- 되돌리기(끈 에이전트): update public.api_agents a set enabled = (b.value -> 'agents' ->> a.code)::boolean from public.app_settings b where b.key = 'ai_schedules_before' and b.value -> 'agents' ? a.code;

-- ---------------------------------------------------------------------
-- 글 다듬기
-- ---------------------------------------------------------------------
-- 제목 하나: 한 줄로, 금액은 가리고, 길면 줄인다
create or replace function private.rule_title(p text, p_len int default 20) returns text language sql immutable set search_path to '' as $$
  select case when char_length(t) > p_len then rtrim(left(t, p_len - 1)) || '…' else t end
    from (select btrim(regexp_replace(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'), '[0-9]{1,3}(,[0-9]{3})+|[0-9]{5,}(?= ?원)', '○', 'g')) as t) x
$$;
-- 이름: 내용 한 줄 (90자까지)
create or replace function private.rule_line(p_name text, p_text text) returns text language sql immutable set search_path to '' as $$
  select case when coalesce(p_text, '') = '' then null when char_length(p_name || ': ' || p_text) > 90 then left(p_name || ': ' || p_text, 89) || '…' else p_name || ': ' || p_text end
$$;
-- 쉬는 날: 주말 · 공휴일
create or replace function private.rule_day_off(p_day date) returns boolean language sql stable security definer set search_path to '' as $$
  select extract(isodow from p_day) > 5 or exists (select 1 from public.acct_holidays h where h.day = p_day)
$$;
-- 바로 앞 근무일 (연휴는 두 주까지)
create or replace function private.rule_last_workday(p_day date) returns date language plpgsql stable security definer set search_path to '' as $$
declare v date := p_day - 1;
begin
  while private.rule_day_off(v) and v > p_day - 14 loop v := v - 1; end loop;
  return v;
end $$;
-- 오늘 아침 정리를 받았는지 (비서 방의 글로 봄)
create or replace function private.rule_brief_sent(p_user uuid, p_day date) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.ai_agents a
    join public.chat_rooms r on r.dm_key = least(p_user::text, a.profile_id::text) || ':' || greatest(p_user::text, a.profile_id::text)
    join public.chat_messages m on m.room_id = r.id and m.user_id = a.profile_id and m.content like '[아침 정리]%' and m.created_at >= (p_day::timestamp at time zone 'Asia/Seoul') and m.created_at < ((p_day + 1)::timestamp at time zone 'Asia/Seoul')
    where a.owner_id = p_user and a.private)
$$;

-- ---------------------------------------------------------------------
-- 아침 정리
-- ---------------------------------------------------------------------
create or replace function private.rule_morning_brief(p_dry boolean default false) returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_prev date := private.rule_last_workday(v_today);
  v_since timestamptz;
  p record; v_agent uuid; v_key text; v_room uuid; v_admin boolean;
  v_n int; v_m int; v_t text; v_x text; v_old date; v_lines text[]; v_body text;
  n_sent int := 0; n_skip int := 0; n_most int := 0;
begin
  if private.rule_day_off(v_today) then return jsonb_build_object('sent', 0, 'skipped', 0, 'dry', p_dry, 'skip', '쉬는 날'); end if;
  -- 새 메일은 지난 근무일 저녁부터 (관리자의 낮 메일은 rule_mail_watch 가 그때 알림)

  for p in
    select pr.id, pr.role = 'admin' as admin from public.profiles pr
     where pr.active and not pr.is_agent and exists (select 1 from public.ai_agents a where a.owner_id = pr.id and a.private)
  loop
    if exists (select 1 from public.leave_records l where l.profile_id = p.id and l.status = '승인' and v_today between l.start_date and l.end_date)
       or private.rule_brief_sent(p.id, v_today) then
      n_skip := n_skip + 1; continue;
    end if;
    v_admin := p.admin; v_lines := '{}';
    v_since := (v_prev + case when v_admin then time '18:30' else time '08:30' end) at time zone 'Asia/Seoul';

    -- 오늘 일정: 승인된 외근 · 현장 직출 + 오늘 시작하는 일
    select count(*), string_agg(x.t, ', ' order by x.o) filter (where x.o <= 3) into v_n, v_t from (
      select y.t, row_number() over (order by y.k, y.t) as o from (
        select 1 as k, private.rule_title(w.kind || coalesce(' ' || nullif(btrim(w.place), ''), '')) as t from public.work_plans w where w.user_id = p.id and w.day = v_today and w.status = '승인'
        union all
        select 2, private.rule_title(t.title) || ' (시작)' from public.tasks t where coalesce(t.assignee_id, t.created_by) = p.id and t.status <> '완료' and t.start_date = v_today and t.due_date is distinct from v_today) y) x;
    v_lines := v_lines || private.rule_line('오늘 일정', case when v_n > 0 then v_n || '건 · ' || v_t end);

    select count(*), string_agg(private.rule_title(x.title), ', ' order by x.o) filter (where x.o <= 3) into v_n, v_t
      from (select t.title, row_number() over (order by t.created_at, t.id) as o from public.tasks t
             where coalesce(t.assignee_id, t.created_by) = p.id and t.status <> '완료' and t.due_date = v_today) x;
    v_lines := v_lines || private.rule_line('마감', case when v_n > 0 then '오늘 ' || v_n || '건 · ' || v_t end);

    select count(*), min(x.due_date), string_agg(private.rule_title(x.title), ', ' order by x.o) filter (where x.o <= 2) into v_n, v_old, v_t
      from (select t.title, t.due_date, row_number() over (order by t.due_date, t.created_at, t.id) as o from public.tasks t
             where coalesce(t.assignee_id, t.created_by) = p.id and t.status <> '완료' and t.due_date < v_today) x;
    v_lines := v_lines || private.rule_line('지연', case when v_n > 0 then v_n || '건 (가장 오래된 기한 ' || to_char(v_old, 'MM.DD') || ') · ' || v_t end);

    -- 결재: 결재자가 나인 것, 결재자가 없으면 관리자 · 휴가와 외근 신청은 관리자
    select count(*), string_agg(private.rule_title(x.t), ', ' order by x.o) filter (where x.o <= 3) into v_n, v_t from (
      select y.t, row_number() over (order by y.at, y.t) as o from (
        select a.title as t, a.created_at as at from public.approvals a
         where a.status = '대기' and (a.approver_id = p.id or (v_admin and not exists (select 1 from public.profiles ap where ap.id = a.approver_id and ap.active and not ap.is_agent)))
        union all select pr.name || ' ' || l.kind || ' 신청', l.created_at from public.leave_records l join public.profiles pr on pr.id = l.profile_id where v_admin and l.status = '신청'
        union all select pr.name || ' ' || w.kind || ' 신청', w.created_at from public.work_plans w join public.profiles pr on pr.id = w.user_id where v_admin and w.status = '대기' and w.day >= v_today) y) x;
    v_lines := v_lines || private.rule_line('결재', case when v_n > 0 then '기다리는 것 ' || v_n || '건 · ' || v_t end);

    -- 새 메일: 진행 중인 프로젝트에 붙은 것만 (관리자는 모두, 팀원은 내가 담당인 프로젝트)
    with q as (
      select pj.id, pj.name, count(distinct m.id) as c from public.mail_index m join public.projects pj on pj.id = any (m.project_ids)
       where m.sent_at >= v_since and not (m.labels && array['SENT', 'DRAFT']) and split_part(lower(coalesce(m.from_addr, '')), '@', 2) <> 'thewklyn.com'
         and pj.status in ('문의', '제안 · 견적', '견적 제출', '진행') and (v_admin or pj.owner_id = p.id)
       group by pj.id, pj.name)
    select coalesce(sum(q.c), 0), count(*), (select string_agg(private.rule_title(z.name) || ' ' || z.c || '통', ', ' order by z.c desc, z.name) from (select * from q order by q.c desc, q.name limit 3) z) into v_n, v_m, v_t from q;
    v_lines := v_lines || private.rule_line('새 메일', case when v_n > 0 then v_t || case when v_m > 3 then ' 외 ' || (v_m - 3) || '곳' else '' end end);

    -- 확인할 것: 내가 맡긴 일 가운데 늦은 것 · (관리자) 아직 답하지 않은 홈페이지 문의를 회사마다 따로
    select count(*) into v_n from public.tasks t join public.profiles a on a.id = t.assignee_id and not a.is_agent
     where t.created_by = p.id and t.assignee_id <> p.id and t.status <> '완료' and t.due_date < v_today;
    v_x := case when v_n > 0 then '맡긴 일 가운데 늦은 것 ' || v_n || '건' end;
    if v_admin then
      select string_agg(case y.site when 'AR' then '아트리어' else '더위클리' end || ' 새 문의 ' || y.c || '건', ' · ' order by y.site desc) into v_t
        from (select w.site, count(*) as c from public.web_inquiries w where w.kind = '문의' and w.status = '신규' and not w.is_test and w.site in ('TW', 'AR') group by w.site) y;
      v_x := concat_ws(' · ', v_x, v_t);
    end if;
    v_lines := v_lines || private.rule_line('확인할 것', v_x);

    v_lines := array_remove(v_lines, null);
    if cardinality(v_lines) = 0 then n_skip := n_skip + 1; continue; end if;
    n_sent := n_sent + 1; n_most := greatest(n_most, cardinality(v_lines));
    if p_dry then continue; end if;

    select a.profile_id into v_agent from public.ai_agents a where a.owner_id = p.id and a.private order by a.created_at limit 1;
    v_key := least(p.id::text, v_agent::text) || ':' || greatest(p.id::text, v_agent::text);
    v_room := null;
    select r.id into v_room from public.chat_rooms r where r.dm_key = v_key;
    if v_room is null then
      insert into public.chat_rooms (name, description, members, dm_key, created_by) values ('dm:' || v_key, null, array[p.id, v_agent], v_key, p.id)
      on conflict (dm_key) do nothing returning id into v_room;
      if v_room is null then select r.id into v_room from public.chat_rooms r where r.dm_key = v_key; end if;
    end if;
    v_body := '[아침 정리] ' || to_char(v_today, 'MM.DD') || E'\n' || array_to_string(v_lines, E'\n');
    insert into public.chat_messages (room_id, user_id, content) values (v_room, v_agent, v_body);
  end loop;
  return jsonb_build_object('sent', n_sent, 'skipped', n_skip, 'lines', n_most, 'dry', p_dry);
end $$;

-- ---------------------------------------------------------------------
-- 메일 확인: 새로 온 것이 있을 때만
-- ---------------------------------------------------------------------
create or replace function private.rule_mail_watch(p_dry boolean default false) returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_now timestamp := now() at time zone 'Asia/Seoul';
  v_today date := v_now::date;
  v_from timestamptz := (private.rule_last_workday(v_today) + time '18:30') at time zone 'Asia/Seoul';
  v_old jsonb; v_seen text[]; v_ids text[]; v_fresh text[]; r record; a record; n_sent int := 0;
begin
  if private.rule_day_off(v_today) or extract(hour from v_now) not between 9 and 18 then return jsonb_build_object('sent', 0, 'skip', '쉬는 때'); end if;
  perform pg_advisory_xact_lock(hashtext('rule_mail_watch'));
  select value into v_old from public.app_settings where key = 'rule_mail_watch';
  v_seen := coalesce((select array_agg(e) from jsonb_array_elements_text(v_old -> 'ids') e), '{}');
  -- 최근 이레(연휴 다음 날까지) 받은 메일 가운데 볼 것. 늦게 프로젝트에 붙은 메일도 잡으려고 시각이 아니라 번호로 견준다. 사람이 직접 붙인 것은 이미 본 것
  create temp table if not exists rule_mail_tmp (id text primary key, k text, ref uuid, name text, who text, at timestamptz) on commit drop;
  truncate pg_temp.rule_mail_tmp;
  insert into pg_temp.rule_mail_tmp
  select distinct on (m.id) m.id, x.k, x.ref, x.name, coalesce(nullif(btrim(m.from_name), ''), split_part(m.from_addr, '@', 1)), m.sent_at
    from public.mail_index m
    cross join lateral (
      select 1 as o, 'project' as k, pj.id as ref, pj.name from public.projects pj where pj.id = any (m.project_ids) and pj.status in ('문의', '제안 · 견적', '견적 제출', '진행') and coalesce(m.link_how, '') <> 'person'
      -- 담당자가 있는 인터뷰는 sales_interview_mail_tick 이 알린다
      union all select 2, 'interview', i.id, i.brand from public.sales_interviews i where i.owner_id is null and i.stage not in ('업로드 완료', '불가', '보류') and lower(coalesce(m.from_addr, '')) = any (i.emails)
      -- 읽고 정리한 섭외 답은 섭외 화면이 알린다
      union all select 3, 'outreach', null::uuid, '섭외 답' from public.popup_outreach u where u.thread_id = m.thread_id and u.replied_at is null and not u.stopped) x
   where m.sent_at > now() - interval '7 days' and not (m.labels && array['SENT', 'DRAFT', 'SPAM', 'TRASH'])
     and split_part(lower(coalesce(m.from_addr, '')), '@', 2) <> 'thewklyn.com'
     and coalesce(m.from_addr, '') !~* '^(no-?reply|donotreply|notifications?|mailer-daemon|postmaster)@'
     -- 문의 답장은 '고객 답장 · 회신 필요'가 이미 알린다
     and not exists (select 1 from private.sales_inquiry_threads q where q.thread_id = m.thread_id)
   order by m.id, x.o;
  select coalesce(array_agg(t.id), '{}'), coalesce(array_agg(t.id) filter (where t.id <> all (v_seen)), '{}') into v_ids, v_fresh from pg_temp.rule_mail_tmp t;

  -- 처음 도는 때는 기준만 적는다
  if v_old is not null and cardinality(v_fresh) > 0 then
    for a in select p.id from public.profiles p where p.role = 'admin' and p.active and not p.is_agent loop
      for r in
        select z.k, count(*) as names, min(z.ref::text) as ref, (array_agg(z.name order by z.at desc))[1] as first,
               string_agg('· ' || private.rule_title(z.name, 30) || ' — ' || z.who || case when z.c > 1 then ' ' || z.c || '통' else '' end, E'\n' order by z.at desc) filter (where z.o <= 5) as lines
          from (select y.*, row_number() over (partition by y.k order by y.at desc) as o from (
                  select t.k, t.ref, t.name, private.rule_title(string_agg(distinct t.who, ', '), 30) as who, count(*) as c, max(t.at) as at from pg_temp.rule_mail_tmp t
                   where t.id = any (v_fresh)
                     -- 아침 정리에서 이미 말한 밤사이 프로젝트 메일은 빼고. 그 앞에 와서 늦게 붙은 것과, 아침 정리 때 아직 못 받았을 수 있는 것(메일은 10분마다 받음)은 여기서 말한다
                     and not (t.k = 'project' and t.at >= v_from and t.at < (v_today + time '08:15') at time zone 'Asia/Seoul' and private.rule_brief_sent(a.id, v_today))
                   group by t.k, t.ref, t.name) y) z
         group by z.k
      loop
        n_sent := n_sent + 1;
        if p_dry then continue; end if;
        perform public.notify(a.id, '알람', '새 메일 · ' || private.rule_title(r.first, 30) || case when r.names > 1 then ' 외 ' || (r.names - 1) || '곳' else '' end, r.lines,
          case r.k when 'project' then case when r.names = 1 then '/projects?id=' || r.ref else '/projects' end
                   when 'interview' then case when r.names = 1 then '/sales?interview=' || r.ref else '/sales' end else '/review?m=outreach' end);
      end loop;
    end loop;
  end if;
  if not p_dry then
    insert into public.app_settings (key, value) values ('rule_mail_watch', jsonb_build_object('at', now(), 'ids', to_jsonb(v_ids)))
      on conflict (key) do update set value = excluded.value;
  end if;
  return jsonb_build_object('sent', n_sent, 'new', case when v_old is null then 0 else cardinality(v_fresh) end, 'dry', p_dry);
end $$;

-- ---------------------------------------------------------------------
-- 보고 셋
-- ---------------------------------------------------------------------
-- 저장: 날짜를 뺀 제목이 같은 앞 보고와 내용이 같으면 새로 쓰지 않는다
create or replace function private.rule_report_put(p_job text, p_title text, p_summary text[], p_body text) returns text language plpgsql security definer set search_path to '' as $$
declare v_day date := (now() at time zone 'Asia/Seoul')::date; v_sum text := array_to_string((array_remove(p_summary, null))[1:6], E'\n'); v_was record;
begin
  select r.summary, r.body into v_was from public.agent_reports r
   where r.job_name = p_job and r.report_date < v_day and r.title ~ ('^' || p_title || ' · [0-9]{4}-[0-9]{2}-[0-9]{2}$') and r.verdict = '완료'
   order by r.report_date desc, r.run_at desc nulls last limit 1;
  if v_was.body = p_body and v_was.summary = v_sum then return 'same'; end if;
  insert into public.agent_reports as r (job_name, report_date, run_at, verdict, title, summary, body)
  values (p_job, v_day, now(), '완료', p_title || ' · ' || to_char(v_day, 'YYYY-MM-DD'), v_sum, left(p_body, 30000))
  on conflict (job_name, report_date, title) do update set run_at = excluded.run_at, verdict = excluded.verdict, summary = excluded.summary, body = excluded.body;
  return 'saved';
end $$;

-- 인터뷰 진행 점검
create or replace function private.rule_report_iv() returns text language plpgsql security definer set search_path to '' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date; v_all int; v_done int; v_stage text; v_body text; x record; v_n jsonb := '{}';
begin
  select count(*), count(*) filter (where stage = '업로드 완료') into v_all, v_done from public.sales_interviews;
  if v_all = 0 then return 'none'; end if;
  select string_agg('- ' || s.stage || ' ' || s.c || '건', E'\n' order by s.c desc, s.stage) into v_stage from (select stage, count(*) as c from public.sales_interviews group by stage) s;
  v_body := E'■ 단계마다\n' || v_stage;
  for x in
    select q.o, q.head, count(q.brand) as n, string_agg('- ' || private.rule_title(q.brand, 40) || ' (' || q.note || ')', E'\n' order by q.d, q.brand) filter (where q.no <= 20) as lines from (
      select h.o, h.head, i.brand, i.d, i.note, row_number() over (partition by h.o order by i.d, i.brand) as no
        from (values (1, '인터뷰지를 보낸 지 7일이 넘었는데 답이 없는 곳'), (2, '자료 받을 날이 지난 곳'), (3, '올릴 날이 지났는데 끝나지 않은 곳'), (4, '7일 안에 올릴 곳'), (5, '질문지를 열어 보고 아직 내지 않은 곳')) h(o, head)
        left join (
          select 1 as o, s.brand, (s.form_sent_at at time zone 'Asia/Seoul')::date as d, to_char(s.form_sent_at at time zone 'Asia/Seoul', 'MM.DD') || ' 보냄' as note from public.sales_interviews s where s.stage = '인터뷰지 발송' and s.form_sent_at < now() - interval '7 days'
          union all select 2, s.brand, s.material_due, to_char(s.material_due, 'MM.DD') || '까지' from public.sales_interviews s where s.material_due < v_today and s.stage in ('답변', '인터뷰지 발송')
          union all select 3, s.brand, s.upload_on, to_char(s.upload_on, 'MM.DD') || ' 예정 · 지금 ' || s.stage from public.sales_interviews s where s.upload_on < v_today and s.stage not in ('업로드 완료', '불가', '보류')
          union all select 4, s.brand, s.upload_on, to_char(s.upload_on, 'MM.DD') || ' 예정 · 지금 ' || s.stage from public.sales_interviews s where s.upload_on between v_today and v_today + 7 and s.stage not in ('업로드 완료', '불가', '보류')
          union all select 5, s.brand, (f.first_seen_at at time zone 'Asia/Seoul')::date, to_char(f.first_seen_at at time zone 'Asia/Seoul', 'MM.DD') || ' 처음 엶' from public.sales_interview_forms f join public.sales_interviews s on s.id = f.interview_id
            where f.status = '열림' and f.first_seen_at is not null and f.submitted_at is null and s.stage not in ('업로드 완료', '불가', '보류')) i on i.o = h.o) q
     group by q.o, q.head order by q.o
  loop
    v_n := v_n || jsonb_build_object(x.o::text, x.n);
    if x.n > 0 then v_body := v_body || E'\n\n■ ' || x.head || ' ' || x.n || E'곳\n' || x.lines || case when x.n > 20 then E'\n- 그 밖 ' || (x.n - 20) || '곳' else '' end; end if;
  end loop;
  return private.rule_report_put('IV 인터뷰 진행 점검', '인터뷰 진행 점검', array[
    private.rule_line('결과', '인터뷰 ' || v_all || '건 가운데 업로드 완료 ' || v_done || '건'),
    case when (v_n ->> '1')::int + (v_n ->> '2')::int + (v_n ->> '3')::int = 0 then '문제: 늦은 곳이 없습니다' end,
    case when (v_n ->> '1')::int > 0 then '문제: 인터뷰지를 보내고 7일 넘게 답이 없는 곳 ' || (v_n ->> '1') || '곳' end,
    case when (v_n ->> '2')::int > 0 then '문제: 자료 받을 날이 지난 곳 ' || (v_n ->> '2') || '곳' end,
    case when (v_n ->> '3')::int > 0 then '문제: 올릴 날이 지났는데 끝나지 않은 곳 ' || (v_n ->> '3') || '곳' end,
    case when (v_n ->> '4')::int > 0 then '남은 일: 7일 안에 올릴 인터뷰 ' || (v_n ->> '4') || '건' end], v_body);
end $$;

-- 경영 브리핑: 팀 전체의 할 일 · 프로젝트 · 결재 · 문의
create or replace function private.rule_report_hq() returns text language plpgsql security definer set search_path to '' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date; v_late int; v_soon int; v_open int; v_noown int; v_wait int; v_who text; v_old text; v_own text; v_inq text;
begin
  with t as (select t.*, coalesce(p.name, '담당 없음') as who from public.tasks t left join public.profiles p on p.id = coalesce(t.assignee_id, t.created_by) where t.status <> '완료' and t.due_date <= v_today + 7)
  select count(*) filter (where t.due_date < v_today), count(*) filter (where t.due_date >= v_today),
         (select string_agg('- ' || w.who || ': 늦은 일 ' || w.l || '건 · 7일 안 마감 ' || w.s || '건', E'\n' order by w.l desc, w.s desc, w.who) from (select who, count(*) filter (where due_date < v_today) as l, count(*) filter (where due_date >= v_today) as s from t group by who) w),
         (select string_agg('- ' || to_char(o.due_date, 'MM.DD') || ' ' || private.rule_title(o.title, 40) || ' (' || o.who || ')', E'\n' order by o.due_date, o.title) from (select * from t where due_date < v_today order by due_date, title limit 10) o)
    into v_late, v_soon, v_who, v_old from t;
  select count(*), count(*) filter (where owner_id is null), string_agg('- ' || private.rule_title(name, 40) || ' (' || status || ')', E'\n' order by status, name) filter (where owner_id is null)
    into v_open, v_noown, v_own from public.projects where status in ('문의', '제안 · 견적', '견적 제출', '진행');
  select count(*) into v_wait from public.approvals where status = '대기';
  select string_agg('- ' || case s.site when 'AR' then '아트리어' else '더위클리' end || ': 지난 7일 ' || s.w || '건 · 그 앞 7일 ' || s.p || '건 · 아직 답하지 않은 것 ' || s.n || '건', E'\n' order by s.site desc) into v_inq
    from (select x.site, count(w.id) filter (where (w.submitted_at at time zone 'Asia/Seoul')::date between v_today - 7 and v_today - 1) as w,
                 count(w.id) filter (where (w.submitted_at at time zone 'Asia/Seoul')::date between v_today - 14 and v_today - 8) as p, count(w.id) filter (where w.status = '신규') as n
            from (values ('TW'), ('AR')) x(site) left join public.web_inquiries w on w.site = x.site and w.kind = '문의' and not w.is_test group by x.site) s;
  return private.rule_report_put('경영 브리핑 AI', '경영 브리핑', array[
    '결과: 열린 프로젝트 ' || v_open || '건 · 7일 안 마감 할 일 ' || v_soon || '건',
    '문제: ' || case when v_late > 0 then '기한이 지난 할 일 ' || v_late || '건' else '기한이 지난 할 일이 없습니다' end,
    case when v_noown > 0 then '문제: 담당이 없는 열린 프로젝트 ' || v_noown || '건' end,
    case when v_wait > 0 then '결정: 기다리는 결재 ' || v_wait || '건' end],
    concat_ws(E'\n\n', '■ 사람마다' || E'\n' || coalesce(v_who, '- 7일 안에 마감인 할 일이 없습니다.'), '■ 가장 오래 늦은 일' || E'\n' || v_old, '■ 담당이 없는 프로젝트' || E'\n' || v_own, '■ 홈페이지 문의' || E'\n' || v_inq));
end $$;

-- 광고 운영 일지: 회사마다 따로 한 편. 받지 못한 값은 0 이 아니라 '확인 안 됨'
create or replace function private.rule_report_ad() returns text language plpgsql security definer set search_path to '' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date; c record; m record; v_body text; v_sum text[]; v_miss text; v_dead int; v_now int; v_was int; v_ask int; v_auto text; v_got int; v_out text[] := '{}';
begin
  for c in select * from (values ('더위클리', 'TW'), ('아트리어', 'AR')) x(name, site) loop
    v_body := null; v_miss := null; v_got := 0;
    for m in
      -- 회사 나누기는 화면(src/lib/adWorkspace.ts adCompany)과 같은 규칙
      with d as (select a.*, a.date >= v_today - 7 as cur from public.ad_daily a where a.date between v_today - 30 and v_today - 1 and (a.campaign ~ '^(\[아트리어\]|AR_|ARTERIOR_)') = (c.name = '아트리어')),
      s as (
        select d.platform, case when grouping(d.campaign) = 0 then regexp_replace(d.campaign, '^\[아트리어\]\s*', '') end as campaign, max(d.date) as last,
               count(distinct d.date) filter (where d.cur) as days, count(distinct d.date) filter (where not d.cur and d.date >= v_today - 14) as days_was,
               sum(d.impressions) filter (where d.cur) as imp, sum(d.clicks) filter (where d.cur) as clk, sum(d.conversions) filter (where d.cur) as conv,
               case when count(*) filter (where d.cur and d.cost is null) = 0 then sum(d.cost) filter (where d.cur) end as cost,
               case when count(*) filter (where not d.cur and d.date >= v_today - 14 and d.cost is null) = 0 then sum(d.cost) filter (where not d.cur and d.date >= v_today - 14) end as cost_was
          from d group by grouping sets ((d.platform), (d.platform, d.campaign)))
      select t.platform, case t.platform when 'Google' then '구글' when 'Meta' then '메타' when 'Naver' then '네이버' else t.platform end as name, case when t.platform = 'Google' then '전환' else '문의' end as res,
             t.last, t.days, t.days_was, t.imp, t.clk, t.conv, t.cost, t.cost_was,
             (select string_agg('- ' || left(k.campaign, 60) || ': 비용 ' || coalesce(to_char(k.cost, 'FM999,999,999,990'), '확인 안 됨') || ' · 클릭 ' || coalesce(to_char(k.clk, 'FM999,999,990'), '확인 안 됨') || ' · ' || case when t.platform = 'Google' then '전환 ' else '문의 ' end || coalesce(trim_scale(round(k.conv, 1))::text, '확인 안 됨'), E'\n' order by k.o)
                from (select s.*, row_number() over (order by s.cost desc nulls last, s.clk desc nulls last, s.campaign) as o from s where s.platform = t.platform and s.campaign is not null and s.days > 0 and (s.cost is null or s.cost > 0 or s.clk > 0)) k where k.o <= 12) as lines,
             (select count(*) from s where s.platform = t.platform and s.campaign is not null and s.days > 0 and (s.cost is null or s.cost > 0 or s.clk > 0)) as many,
             (select count(*) from s where s.platform = t.platform and s.campaign is not null and s.cost > 0 and s.conv = 0) as dead
        from s t where t.campaign is null order by t.platform
    loop
      if v_got = 0 then v_dead := 0; end if;
      v_got := v_got + 1;
      if m.days = 0 then
        v_miss := concat_ws(', ', v_miss, m.name);
        v_body := concat_ws(E'\n\n', v_body, '■ ' || m.name || E'\n- 지난 7일 숫자: 확인 안 됨 (마지막으로 받은 날 ' || to_char(m.last, 'MM.DD') || ')');
      else
        v_dead := v_dead + m.dead;
        v_body := concat_ws(E'\n\n', v_body, '■ ' || m.name || ' (지난 7일 가운데 ' || m.days || '일치)'
          || E'\n- 비용 ' || coalesce(to_char(m.cost, 'FM999,999,999,990'), '확인 안 됨')
          || case when m.cost is not null and m.cost_was > 0 and m.days = m.days_was then ' (그 앞 7일보다 ' || abs(round((m.cost - m.cost_was) * 100.0 / m.cost_was)) || '% ' || case when m.cost >= m.cost_was then '많음' else '적음' end || ')' else ' (그 앞 7일과 견줄 자료가 모자람)' end
          || E'\n- 노출 ' || coalesce(to_char(m.imp, 'FM999,999,999,990'), '확인 안 됨') || ' · 클릭 ' || coalesce(to_char(m.clk, 'FM999,999,990'), '확인 안 됨') || ' · ' || m.res || ' ' || coalesce(trim_scale(round(m.conv, 1))::text, '확인 안 됨')
          || coalesce(E'\n' || m.lines, '') || case when m.many > 12 then E'\n- 그 밖 캠페인 ' || (m.many - 12) || '개' else '' end);
      end if;
    end loop;
    if v_got = 0 then continue; end if; -- 한 달 동안 광고 자료가 없는 회사는 쓰지 않는다
    select count(*) filter (where d between v_today - 7 and v_today - 1), count(*) filter (where d between v_today - 14 and v_today - 8), count(*) filter (where status = '신규') into v_now, v_was, v_ask
      from (select (submitted_at at time zone 'Asia/Seoul')::date as d, status from public.web_inquiries where site = c.site and kind = '문의' and not is_test) q;
    v_body := v_body || E'\n\n■ 홈페이지 문의\n- 지난 7일 ' || v_now || '건 · 그 앞 7일 ' || v_was || '건 · 아직 답하지 않은 것 ' || v_ask || '건';
    v_auto := null;
    if c.name = '더위클리' then
      select case when s.kill_switch then '모두 멈춤' when s.mode = 'off' then '꺼짐' when s.mode = 'suggest' then '제안만' when s.mode = 'approve' then '승인한 것만' when s.mode = 'auto' then '자동' else s.mode end into v_auto from public.ad_autopilot_settings s limit 1;
      v_body := v_body || coalesce(E'\n\n■ 자동 운영\n- 지금 상태: ' || v_auto, '');
    end if;
    v_sum := array[
      '결과: 지난 7일 홈페이지 문의 ' || v_now || '건 (그 앞 7일 ' || v_was || '건)',
      private.rule_line('문제', case when v_miss is not null then v_miss || ' 숫자를 받지 못했습니다 (확인 안 됨)' end),
      private.rule_line('문제', case when v_dead > 0 then '돈을 썼는데 7일 동안 문의나 전환이 없는 캠페인 ' || v_dead || '개' end),
      private.rule_line('남은 일', case when v_ask > 0 then '아직 답하지 않은 문의 ' || v_ask || '건' end)];
    v_out := v_out || (c.name || ' ' || private.rule_report_put('AD 광고 자동화', '광고 운영 일지 · ' || c.name, v_sum, v_body));
  end loop;
  return coalesce(nullif(array_to_string(v_out, ', '), ''), 'none');
end $$;

-- 하나가 틀려도 나머지는 남기고, 틀린 것은 '실패' 보고 한 줄로 (보고가 실패면 관리자에게 알림이 감). AI 로 대신하지 않는다
create or replace function private.rule_reports() returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_day date := (now() at time zone 'Asia/Seoul')::date; v_out jsonb := '{}'; x record; v_did text;
begin
  for x in select * from (values ('iv', 'IV 인터뷰 진행 점검', '인터뷰 진행 점검', true), ('hq', '경영 브리핑 AI', '경영 브리핑', true), ('ad', 'AD 광고 자동화', '광고 운영 일지', false)) v(k, job, title, work) loop
    continue when x.work and private.rule_day_off(v_day);
    begin
      v_did := case x.k when 'iv' then private.rule_report_iv() when 'hq' then private.rule_report_hq() else private.rule_report_ad() end;
    exception when others then
      v_did := 'fail: ' || sqlerrm;
      insert into public.agent_reports (job_name, report_date, run_at, verdict, title, summary) values (x.job, v_day, now(), '실패', x.title || ' · 만들지 못함 · ' || to_char(v_day, 'YYYY-MM-DD'), left('문제: 규칙으로 보고를 만들지 못했습니다 (' || sqlerrm || ')', 200))
        on conflict (job_name, report_date, title) do nothing;
    end;
    v_out := v_out || jsonb_build_object(x.k, v_did);
  end loop;
  return v_out;
end $$;

-- ---------------------------------------------------------------------
-- 이미 있던 두 함수: 겹치지 않게
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.daily_digest()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today     date    := (now() at time zone 'Asia/Seoul')::date;
  v_count     integer := 0;
  v_pay_n     bigint;
  v_pay_sum   bigint;
  v_recv_n    bigint;
  v_recv_sum  bigint;
  r           record;
begin
  if extract(isodow from v_today) > 5 then
    return 0;
  end if;

  for r in
    select coalesce(t.assignee_id, t.created_by) as user_id,
           count(*) filter (where t.due_date = v_today) as due_today,
           count(*) filter (where t.due_date < v_today) as overdue
    from public.tasks t
    where t.status <> '완료'
      and t.due_date <= v_today
      and coalesce(t.assignee_id, t.created_by) is not null
      -- 08:30 '아침 정리'를 받은 사람에게는 같은 말을 또 하지 않는다 (2026-12-30)
      and not private.rule_brief_sent(coalesce(t.assignee_id, t.created_by), v_today)
    group by 1
  loop
    if public.notify(
         r.user_id, '할 일',
         format('오늘 확인할 할 일 %s건', r.due_today + r.overdue),
         format('오늘 마감 %s건 · 기한 지남 %s건', r.due_today, r.overdue),
         '/projects?view=mine'
       ) is not null
    then
      v_count := v_count + 1;
    end if;
  end loop;

  select count(*), coalesce(sum(p.amount), 0)
    into v_pay_n, v_pay_sum
  from public.payments p
  where p.direction = '지급'
    and not p.is_estimate
    and p.status in ('예정', '대기')
    and p.due_date <= v_today;

  select count(*), coalesce(sum(p.amount), 0)
    into v_recv_n, v_recv_sum
  from public.payments p
  where p.direction = '수금'
    and not p.is_estimate
    and p.status in ('예정', '청구', '대기', '보류')
    and p.due_date < v_today;

  for r in
    select a.id
    from public.profiles a
    where a.role = 'admin'
      and a.active
      and not a.is_agent
  loop
    if v_pay_n > 0 then
      if public.notify(
           r.id, '결제',
           format('지급 예정 %s건', v_pay_n),
           format('합계 %s원 · 지급예정일이 오늘이거나 지났어요', to_char(v_pay_sum, 'FM999,999,999,999,999,990')),
           '/finance'
         ) is not null
      then
        v_count := v_count + 1;
      end if;
    end if;
  end loop;

  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION private.assistant_evening_digest(p_dry boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_tomorrow date := (now() at time zone 'Asia/Seoul')::date + case extract(isodow from (now() at time zone 'Asia/Seoul')::date)::int when 5 then 3 else 1 end;
  p record; v_agent uuid; v_key text; v_room uuid; v_body text;
  v_done text; v_late text; v_next text; v_logs int; v_unread int; v_late_n int; v_next_n int; v_done_n int;
  n_sent int := 0; n_skip int := 0;
  v_wait int; v_team_n int; v_team text; -- 관리자: 기다리는 결재 · 팀원의 오늘 마감 가운데 남은 것 (2026-12-30)
begin
  for p in
    select pr.id, pr.name, pr.role = 'admin' as admin from public.profiles pr
     where pr.active and not pr.is_agent
       and exists (select 1 from public.ai_agents a where a.owner_id = pr.id and a.private)
  loop
    if exists (select 1 from public.leave_records l where l.profile_id = p.id and l.status = '승인' and v_today between l.start_date and l.end_date) then
      n_skip := n_skip + 1; continue;
    end if;
    select a.profile_id into v_agent from public.ai_agents a where a.owner_id = p.id and a.private order by a.created_at limit 1;
    v_key := least(p.id::text, v_agent::text) || ':' || greatest(p.id::text, v_agent::text);
    select r.id into v_room from public.chat_rooms r where r.dm_key = v_key;
    if v_room is not null and exists (select 1 from public.chat_messages m where m.room_id = v_room and m.user_id = v_agent
        and m.content like '[오늘 정리]%' and (m.created_at at time zone 'Asia/Seoul')::date = v_today) then
      n_skip := n_skip + 1; continue;
    end if;

    select count(*), string_agg('- ' || t.title, E'\n' order by t.completed_at) filter (where rn <= 5) into v_done_n, v_done
      from (select t.*, row_number() over (order by t.completed_at) rn from public.tasks t
             where coalesce(t.assignee_id, t.created_by) = p.id and t.status = '완료'
               and (t.completed_at at time zone 'Asia/Seoul')::date = v_today) t;
    select count(*), string_agg('- ' || t.title || ' (' || to_char(t.due_date, 'MM.DD') || ')', E'\n' order by t.due_date) filter (where rn <= 5) into v_late_n, v_late
      from (select t.*, row_number() over (order by t.due_date) rn from public.tasks t
             where coalesce(t.assignee_id, t.created_by) = p.id and t.status <> '완료' and t.due_date < v_today) t;
    select count(*), string_agg('- ' || t.title, E'\n' order by t.due_date) filter (where rn <= 5) into v_next_n, v_next
      from (select t.*, row_number() over (order by t.due_date) rn from public.tasks t
             where coalesce(t.assignee_id, t.created_by) = p.id and t.status <> '완료'
               and (t.due_date = v_tomorrow or t.start_date = v_tomorrow)) t;
    select count(*) into v_logs from public.work_logs w where w.user_id = p.id and w.log_date = v_today;
    select count(*) into v_unread from public.notifications nn where nn.user_id = p.id and nn.read_at is null and nn.created_at > now() - interval '7 days';

    select count(*) into v_wait from public.approvals ap where ap.status = '대기' and (ap.approver_id = p.id or (p.admin and ap.approver_id is null));
    v_team_n := 0; v_team := null;
    if p.admin then
      select coalesce(sum(x.c), 0), string_agg(x.name || ' ' || x.c || '건', ', ' order by x.c desc, x.name) into v_team_n, v_team
        from (select w.name, count(*) as c from public.tasks t join public.profiles w on w.id = t.assignee_id and w.active and not w.is_agent
               where t.status <> '완료' and t.due_date = v_today and w.id <> p.id group by w.name) x;
    end if;

    if v_done_n = 0 and v_late_n = 0 and v_next_n = 0 and v_logs > 0 and v_unread = 0 and v_wait = 0 and v_team_n = 0 then
      n_skip := n_skip + 1; continue;
    end if;

    v_body := '[오늘 정리] ' || to_char(v_today, 'MM.DD') || ' · ' || p.name || '님' || E'\n'
      || case when v_done_n > 0 then E'\n오늘 끝낸 일 ' || v_done_n || '건' || E'\n' || v_done || case when v_done_n > 5 then E'\n- 외 ' || (v_done_n - 5) || '건' else '' end || E'\n' else '' end
      || case when v_late_n > 0 then E'\n기한 지난 일 ' || v_late_n || '건' || E'\n' || v_late || case when v_late_n > 5 then E'\n- 외 ' || (v_late_n - 5) || '건' else '' end || E'\n' else '' end
      || case when v_next_n > 0 then E'\n' || case when v_tomorrow - v_today = 3 then '다음 월요일' else '내일' end || ' 할 일 ' || v_next_n || '건' || E'\n' || v_next || case when v_next_n > 5 then E'\n- 외 ' || (v_next_n - 5) || '건' else '' end || E'\n' else '' end
      || case when v_team_n > 0 then E'\n팀원의 오늘 마감 가운데 남은 일 ' || v_team_n || '건 (' || v_team || ')' || E'\n' else '' end
      || case when v_wait > 0 then E'\n기다리는 결재 ' || v_wait || '건' || E'\n' else '' end
      || case when v_logs = 0 then E'\n오늘 업무 일지가 아직 없습니다. 한 일을 말씀해 주시면 일지에 적어 드릴게요.' else '' end
      || case when v_unread > 0 then E'\n안 읽은 알림 ' || v_unread || '건이 있습니다.' else '' end
      || E'\n\n기한을 옮기거나 일지를 적을 일이 있으면 이 방에 말씀해 주세요.';

    if p_dry then n_sent := n_sent + 1; continue; end if;
    if v_room is null then
      insert into public.chat_rooms (name, description, members, dm_key, created_by)
      values ('dm:' || v_key, null, array[p.id, v_agent], v_key, p.id)
      on conflict (dm_key) do nothing returning id into v_room;
      if v_room is null then select r.id into v_room from public.chat_rooms r where r.dm_key = v_key; end if;
    end if;
    insert into public.chat_messages (room_id, user_id, content) values (v_room, v_agent, left(v_body, 3500));
    n_sent := n_sent + 1;
  end loop;
  return jsonb_build_object('sent', n_sent, 'skipped', n_skip, 'dry', p_dry);
end $function$;

revoke all on function private.rule_title(text, int), private.rule_line(text, text), private.rule_day_off(date), private.rule_last_workday(date), private.rule_brief_sent(uuid, date), private.rule_morning_brief(boolean), private.rule_mail_watch(boolean),
  private.rule_report_put(text, text, text[], text), private.rule_report_iv(), private.rule_report_hq(), private.rule_report_ad(), private.rule_reports(), private.assistant_evening_digest(boolean) from public, anon, authenticated;
revoke all on function public.daily_digest() from public, anon, authenticated;
grant execute on function public.daily_digest() to service_role;

select cron.schedule('rule_morning_brief', '30 23 * * 0-4', 'select private.rule_morning_brief()');
select cron.schedule('rule_mail_watch', '26 0-9 * * 1-5', 'select private.rule_mail_watch()');
select cron.schedule('rule_reports', '43 23 * * *', 'select private.rule_reports()');

-- 정해진 시간에 돌던 AI 끄기 (검색 노출 SEO 는 규칙이 대신하는 것을 확인할 때까지 그대로 · 지우지 않음 · '지금 실행'은 그대로 됨)
do $$
declare v_codes text[] := array['IV', 'HQ', 'AD', 'SNS', 'INT-RES', 'CLIENT', 'TREND']; v_was jsonb;
begin
  if exists (select 1 from public.app_settings where key = 'ai_schedules_before' and value ? 'agents') then return; end if;
  select jsonb_object_agg(code, enabled) into v_was from public.api_agents where code = any (v_codes);
  if v_was is null then return; end if;
  insert into public.app_settings (key, value) values ('ai_schedules_before', jsonb_build_object('agents', v_was))
    on conflict (key) do update set value = public.app_settings.value || excluded.value;
  update public.api_agents set enabled = false where code = any (v_codes) and enabled;
end $$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('rule-morning-brief', '알림 · 자동', '휴대폰', '누구나', '평일 아침 8시 30분 비서의 아침 정리가 오늘 일과 맞는지',
   E'평일 8시 30분이 지나 내 비서 방을 엽니다.\n''[아침 정리]'' 글의 마감 · 지연 · 결재 수를 내 할 일 · 결재 화면과 견줍니다.\n9시에 ''오늘 확인할 할 일'' 알림이 따로 오지 않는지 봅니다.',
   '여섯 줄 안의 글 한 통이 오고 숫자가 화면과 같습니다. 할 일이 없는 날에는 오지 않습니다.', '/chat', '2026-12-30', 1296)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
