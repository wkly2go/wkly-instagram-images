-- '나를 기다리는 것' 한 칸 (2026-12-31 대표 '넣어서 개발 시작' 6번)
--  - 내가 처리해야 사라지는 것만 고름: 휴가 · 근무 신청 · 답장할 문의 · 답장할 메일 · 확인할 보낸 메일 · 고칠 문서 · 제출 마감 · 협업방 글 · 광고 승인 · 낼 돈
--    결재(approvals) · 할 일 · 콘텐츠 검수는 화면이 이미 받는 목록으로 더함 (규칙을 두 곳에 두지 않게 · lib/waiting.ts)
--  - 새 알림을 만들지 않음. 처리한 결재 · 신청의 알림은 읽음으로 바꿔 종의 숫자가 남지 않게 함
--  - 메일 · 협업방 글은 답할 것이 없을 때 '답할 것 없음'으로 넘김 (private.waiting_done · 새 메일이나 글이 오면 다시 올라옴)

create table if not exists private.waiting_done (
  k text not null check (k in ('mail', 'guest')),
  ref text not null check (length(ref) between 1 and 200),
  user_id uuid references public.profiles(id) on delete set null,
  at timestamptz not null default now(),
  primary key (k, ref)
);
alter table private.waiting_done enable row level security;
revoke all on private.waiting_done from public, anon, authenticated;

-- 이 사람을 기다리는 것. 담당이 없거나 그만둔 것은 관리자에게
create or replace function private.waiting_rows(p_user uuid)
returns table (k text, ref text, title text, who text, project text, at timestamptz, due timestamptz, link text, n integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_admin boolean;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_desk uuid;
begin
  select p.role = 'admin' into v_admin from public.profiles p where p.id = p_user and p.active and not p.is_agent;
  if v_admin is null then return; end if;

  if v_admin then
    return query
      select 'leave'::text, l.id::text,
             l.kind || ' ' || to_char(l.start_date, 'MM.DD') || case when l.end_date > l.start_date then ' ~ ' || to_char(l.end_date, 'MM.DD') else '' end,
             coalesce(p.name, '팀원'), null::text, l.created_at, (l.start_date + time '09:00') at time zone 'Asia/Seoul', '/team?tab=leave'::text, 1
        from public.leave_records l left join public.profiles p on p.id = l.profile_id
       where l.status = '신청' and l.profile_id is distinct from p_user;
    return query
      select 'plan'::text, w.id::text, w.kind || ' ' || to_char(w.day, 'MM.DD'), coalesce(p.name, '팀원'), nullif(btrim(w.place), ''),
             w.created_at, (w.day + time '09:00') at time zone 'Asia/Seoul', '/team?tab=attendance'::text, 1
        from public.work_plans w left join public.profiles p on p.id = w.user_id
       where w.status = '대기' and w.user_id is distinct from p_user and w.day >= v_today - 31;
    -- 돈이 나가는 광고는 대표만 승인. 지난 주 묶음은 더 볼 것이 없음
    return query
      select 'ad'::text, a.id::text, a.title, '광고'::text, null::text, a.created_at, null::timestamptz, '/review?s=ads'::text, 1
        from public.ad_plans a where a.status = '승인 대기'
      union all
      select 'ad', b.id::text, to_char(b.week_on, 'MM.DD') || ' 주 광고 소재', '광고', null, b.created_at, null, '/review?s=ads', 1
        from public.ad_batches b where b.status = '승인 대기' and b.week_on + 7 > v_today;
    return query
      select 'pay'::text, 'out'::text, '낼 돈'::text, null::text, null::text, min(y.created_at), (min(y.due_date) + time '18:00') at time zone 'Asia/Seoul',
             '/projects?view=payments&dir=지급&st=open'::text, count(*)::integer
        from public.payments y where y.direction = '지급' and not coalesce(y.is_estimate, false) and y.status in ('예정', '청구', '대기') and y.due_date <= v_today
      having count(*) > 0;
  end if;

  -- 홈페이지 문의: 웹 문의함의 '바로 응대'와 같은 규칙 (lib/inquiryThreads.ts inquiryGroup). 2주가 넘은 것은 한 줄로
  --  받는 사람은 문의 알림과 같음: 담당 → 고객 상담 담당(app_settings inquiry_owner) → 관리자
  select p.id into v_desk from public.app_settings s join public.profiles p on p.id::text = trim(both '"' from s.value::text)
   where s.key = 'inquiry_owner' and p.active and not coalesce(p.is_agent, false);
  return query
    with q as (
      select w.id, coalesce(nullif(btrim(w.brand), ''), nullif(btrim(w.title), ''), '홈페이지 문의') as name, w.category, w.site_name,
             case when t.state = '우리 답 필요' then coalesce(t.last_in_at, w.submitted_at, w.received_at) else coalesce(w.submitted_at, w.received_at) end as came
        from public.web_inquiries w
        left join private.sales_inquiry_threads t on t.inquiry_id = w.id
        left join public.profiles o on o.id = w.assignee and o.active and not o.is_agent
       where not coalesce(w.is_test, false) and coalesce(w.status, '신규') <> '제외'
         and (t.state = '우리 답 필요' or (w.kind = '문의' and case when t.state is null then coalesce(w.status, '신규') = '신규' else t.state = '미응대' and coalesce(w.status, '신규') in ('신규', '확인') end))
         and case when coalesce(o.id, v_desk) is null then v_admin else coalesce(o.id, v_desk) = p_user end
    )
    select 'inquiry'::text, q.id::text, q.name, nullif(btrim(q.category), ''), q.site_name, q.came, null::timestamptz, '/sales?inquiry=' || q.id, 1
      from q where q.came >= now() - interval '14 days'
    union all
    select 'inquiry_old', 'old', '2주 넘은 문의', null, null, min(q.came), null, '/sales', count(*)::integer
      from q where q.came < now() - interval '14 days' or q.came is null having count(*) > 0;

  -- 프로젝트 메일: 마지막 말이 상대인 대화 (최근 30일). 인트라넷에서 보낸 사람 → 프로젝트 담당 → 관리자
  return query
    with last as (
      select distinct on (m.thread_id) m.id, m.thread_id, m.from_name, m.from_addr, m.subject, m.snippet, m.sent_at, m.labels, m.project_ids
        from public.mail_index m
       where m.sent_at > now() - interval '30 days' and m.thread_id is not null and not (coalesce(m.labels, '{}') && array['DRAFT', 'SPAM', 'TRASH'])
       order by m.thread_id, m.sent_at desc, m.id desc
    )
    select 'mail'::text, l.id::text, coalesce(nullif(btrim(l.subject), ''), '(제목 없음)'),
           coalesce(nullif(btrim(l.from_name), ''), split_part(l.from_addr, '@', 1)), pj.name, l.sent_at, null::timestamptz, '/projects?id=' || pj.id, 1
      from last l
      cross join lateral (
        select x.id, x.name, x.owner_id from public.projects x
         where x.id = any (l.project_ids) and x.status in ('문의', '제안 · 견적', '견적 제출', '진행')
         order by (x.owner_id = p_user) desc nulls last, x.created_at desc limit 1) pj
      left join public.profiles s on s.id = private.mail_reply_owner(l.id) and s.active and not s.is_agent
      left join public.profiles o on o.id = pj.owner_id and o.active and not o.is_agent
     where not ('SENT' = any (coalesce(l.labels, '{}'))) and not private.mail_own(lower(btrim(coalesce(l.from_addr, ''))))
       and coalesce(l.from_addr, '') !~* '^(no-?reply|donotreply|notifications?|mailer-daemon|postmaster)@'
       and coalesce(l.snippet, '') !~ 'Gmail을 통해 반응했습니다'
       and case when coalesce(s.id, o.id) is null then v_admin else coalesce(s.id, o.id) = p_user end
       -- 문의 답장은 위에서 이미 셈 (응대 완료로 적은 뒤나 리포트 신청에서 이어진 대화는 위에 없으니 여기서)
       and not exists (select 1 from private.sales_inquiry_threads q left join public.web_inquiries w on w.id = q.inquiry_id
         where q.thread_id = l.thread_id and (q.state is distinct from '미응대' or (w.kind = '문의' and coalesce(w.status, '신규') in ('신규', '확인'))))
       -- 방금 인트라넷에서 답장한 것 (메일 목록에는 10분 안에 들어옴)
       and not exists (select 1 from public.mail_outbox r where r.status in ('보내는 중', '보냄', '확인 필요') and r.asked_at > l.sent_at and (r.reply_mail = l.id or r.gmail_thread = l.thread_id))
       and not exists (select 1 from private.waiting_done d where d.k = 'mail' and d.ref = l.id::text);

  -- 내가 보냈는데 갔는지 모르거나 못 간 메일 (못 간 뒤 고치다 만 것도 · asked_at 은 '보내기'를 누른 것에만 있음)
  return query
    select 'sent'::text, m.id::text, coalesce(nullif(btrim(m.subject), ''), '(제목 없음)'),
           case when m.status in ('보내지 못함', '작성 중') then '보내지 못함' else '확인 필요' end, pj.name, coalesce(m.asked_at, m.updated_at), null::timestamptz,
           case when m.project_id is not null then '/projects?id=' || m.project_id else '/my' end || case when m.project_id is null then '?' else '&' end || 'mail=' || m.id, 1
      from public.mail_outbox m left join public.projects pj on pj.id = m.project_id
     where m.author_id = p_user and (m.status in ('확인 필요', '보내지 못함') or (m.status = '작성 중' and m.asked_at is not null) or (m.status = '보내는 중' and m.asked_at < now() - interval '10 minutes'));

  -- 대표가 고칠 것을 적어 돌려준 문서
  return query
    select 'fix'::text, t.id::text, regexp_replace(t.title, '^\[고칠 것\] ', ''), c.name, pj.name, t.created_at, (t.due_date + time '18:00') at time zone 'Asia/Seoul',
           '/projects?view=tasks&task=' || t.id, 1
      from public.tasks t left join public.profiles c on c.id = t.created_by left join public.projects pj on pj.id = t.project_id
     where t.assignee_id = p_user and t.origin_ref like 'docfix:%' and t.status <> '완료';

  -- 제출 마감: 사흘 안이고 '제출' 할 일이 아직 안 끝난 것
  return query
    select 'bid'::text, b.project_id::text, '제출 마감'::text, nullif(btrim(b.place), ''), pj.name, b.created_at, b.due_at, '/projects?id=' || b.project_id, 1
      from public.project_bids b
      join public.projects pj on pj.id = b.project_id
      join public.tasks t on t.origin_ref = 'bid:' || b.project_id || ':submit' and t.status <> '완료'
      left join public.profiles ta on ta.id = t.assignee_id and ta.active and not ta.is_agent
      left join public.profiles bo on bo.id = b.owner_id and bo.active and not bo.is_agent
     where case when coalesce(ta.id, bo.id) is null then v_admin else coalesce(ta.id, bo.id) = p_user end and b.due_at < now() + interval '3 days' and b.due_at > now() - interval '7 days';

  -- 외부 협업방: 마지막 글이 손님 것. 마지막에 답한 팀원 → 방을 만든 사람 → 관리자
  return query
    select 'guest'::text, g.id::text, left(coalesce(nullif(btrim(regexp_replace(g.body, '\s+', ' ', 'g')), ''), '파일을 보냈습니다'), 80),
           coalesce(gu.name, '손님'), r.title, g.created_at, null::timestamptz, '/projects?id=' || r.project_id || '&collab=' || r.id, 1
      from public.collab_rooms r
      cross join lateral (select m.* from public.collab_messages m where m.room_id = r.id and m.deleted_at is null order by m.id desc limit 1) g
      left join public.collab_guests gu on gu.id = g.guest_id
      left join lateral (
        select p.id from public.collab_messages m join public.profiles p on p.id = m.user_id and p.active and not p.is_agent
         where m.room_id = r.id and m.deleted_at is null order by m.id desc limit 1) a on true
      left join public.profiles c on c.id = r.created_by and c.active and not c.is_agent
     where r.closed_at is null and g.guest_id is not null
       and case when coalesce(a.id, c.id) is null then v_admin else coalesce(a.id, c.id) = p_user end
       and not exists (select 1 from private.waiting_done d where d.k = 'guest' and d.ref = g.id::text);
end $$;
revoke all on function private.waiting_rows(uuid) from public, anon, authenticated;

create or replace function public.waiting_for_me()
returns table (k text, ref text, title text, who text, project text, at timestamptz, due timestamptz, link text, n integer)
language sql stable security definer set search_path = '' as $$
  select * from private.waiting_rows((select auth.uid()))
$$;
revoke all on function public.waiting_for_me() from public, anon;
grant execute on function public.waiting_for_me() to authenticated;

-- '답할 것 없음' (p_on) · 되돌리기. 지금 나를 기다리는 메일 · 협업방 글에만
create or replace function public.waiting_skip(p_k text, p_ref text, p_on boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if not (select public.is_active_member()) then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
  if p_k is null or p_k not in ('mail', 'guest') then raise exception '넘길 수 없는 항목입니다.' using errcode = '22023'; end if;
  if not coalesce(p_on, true) then
    delete from private.waiting_done where k = p_k and ref = p_ref and user_id = v_uid;
    return;
  end if;
  if not exists (select 1 from private.waiting_rows(v_uid) w where w.k = p_k and w.ref = p_ref) then
    raise exception '이미 처리했거나 다른 담당자의 항목입니다. 화면을 새로 고쳐 주세요.' using errcode = 'P0001';
  end if;
  insert into private.waiting_done (k, ref, user_id) values (p_k, p_ref, v_uid) on conflict (k, ref) do nothing;
end $$;
revoke all on function public.waiting_skip(text, text, boolean) from public, anon;
grant execute on function public.waiting_skip(text, text, boolean) to authenticated;

-- ── 처리하면 종에서도 사라지게 ──  새 알림은 만들지 않음
-- 결재: '제출 자료'만 하던 것을 모든 결재로 (운영에서 읽은 바탕 c7e000efd3977c47c441837d7323d394 · 읽음으로 바꾸는 문장만 다름)
create or replace function public.approvals_notify()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  v_kind   text := case when new.kind = '일일 보고' then '일일 보고' else '승인' end;
  v_title  text;
  v_name   text;
  v_doc    boolean := new.kind = '제출 자료';
  v_body   text;
  r        record;
begin
  if tg_op = 'INSERT' then
    if new.status <> '대기' then
      return null;
    end if;
    select coalesce(nullif(btrim(p.name), ''), '누군가') into v_name from public.profiles p where p.id = new.requested_by;
    v_title := new.title || case when v_doc then ' 확인 요청' else ' · ' || coalesce(nullif(new.kind, ''), '결재') end;
    v_body := coalesce(v_name, '누군가') || ' 요청' || case when v_doc then coalesce(' · 마감 ' || private.doc_due_text(new.payload), '') else '' end;
    if new.approver_id is not null then
      if new.approver_id is distinct from new.requested_by then
        perform public.notify(new.approver_id, v_kind, v_title, v_body, '/approvals?id=' || new.id);
      end if;
    else
      for r in
        select p.id from public.profiles p
        where p.role = 'admin' and p.active and not p.is_agent and p.id is distinct from new.requested_by
      loop
        perform public.notify(r.id, v_kind, v_title, v_body, '/approvals?id=' || new.id);
      end loop;
    end if;
    return null;
  end if;
  -- 처리했거나 거둔 결재의 알림은 읽음으로 (종의 숫자가 남지 않게 · 안 읽은 채 남으면 같은 제목의 다음 요청이 그 알림에 합쳐져 휴대폰이 울리지 않음)
  if old.status = '대기' and new.status <> '대기' then
    update public.notifications set read_at = now(), read_by_system = true where link = '/approvals?id=' || new.id and read_at is null
      -- 여러 건을 묶은 알림(approval_stale_tick)은 남은 결재가 있으니 그대로
      and (title not like '3일 넘게 기다리는 결재%' or title like '% 1건');
  end if;
  if old.status in ('대기', '승인')
        and new.status in ('승인', '반려')
        and new.status is distinct from old.status
        and new.requested_by is distinct from new.decided_by then
    select coalesce(nullif(btrim(p.name), ''), '누군가') into v_name from public.profiles p where p.id = new.decided_by;
    v_title := new.title || case when v_doc then ' ' else ' · ' end || case
                 when v_doc then case when new.status = '승인' then '확인됨' else '고칠 것 있음' end
                 when new.status = '반려' and old.status = '승인' then '승인 후 반려됨'
                 when new.status = '반려' then '반려됨'
                 when new.kind = '일일 보고' then '확인됨'
                 else '승인됨'
               end;
    perform public.notify(
      new.requested_by, '승인', v_title,
      coalesce(nullif(btrim(new.decision_comment), ''), coalesce(v_name, '누군가') || case when v_doc then '님이 확인했어요' else '님이 처리했어요' end),
      '/approvals?view=mine&id=' || new.id
    );
  end if;
  return null;
end;
$function$;

-- 휴가 · 근무 신청: 알림에 어느 신청인지가 없어, 그 관리자가 처리할 신청이 하나도 남지 않았을 때 읽음으로 (본인이 올린 신청은 세지 않음)
create or replace function private.request_notice_read() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'leave_records' then
    update public.notifications n set read_at = now(), read_by_system = true
     where n.read_at is null and n.kind = '승인' and n.title like '휴가 신청 · %' and n.user_id in (select p.id from public.profiles p where p.role = 'admin')
       and not exists (select 1 from public.leave_records x where x.status = '신청' and x.profile_id is distinct from n.user_id);
  else
    update public.notifications n set read_at = now(), read_by_system = true
     where n.read_at is null and n.kind = '승인' and n.title like '근무 신청 · %' and n.user_id in (select p.id from public.profiles p where p.role = 'admin')
       and not exists (select 1 from public.work_plans x where x.status = '대기' and x.user_id is distinct from n.user_id and x.day >= (now() at time zone 'Asia/Seoul')::date - 31);
  end if;
  return null;
exception when others then
  -- 알림 정리가 안 되어도 승인 · 반려는 그대로
  raise warning 'request_notice_read: %', sqlerrm;
  return null;
end $$;
revoke all on function private.request_notice_read() from public, anon, authenticated;
drop trigger if exists leave_notice_read on public.leave_records;
create trigger leave_notice_read after update of status or delete on public.leave_records
  for each row when (old.status = '신청') execute function private.request_notice_read();
drop trigger if exists work_plan_notice_read on public.work_plans;
create trigger work_plan_notice_read after update of status or delete on public.work_plans
  for each row when (old.status = '대기') execute function private.request_notice_read();

-- 사람이 실제로 해 볼 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('waiting-box', '홈', '휴대폰', '누구나', '홈 맨 위 ''나를 기다리는 것''에서 처리하면 줄이 사라지는지',
   E'휴대폰에서 홈을 열고 맨 위 ''나를 기다리는 것''을 봅니다.\n첫 줄의 제목을 눌러 그 화면이 열리는지 봅니다.\n답할 것이 없는 메일이 있으면 ''답할 것 없음''을 누릅니다.\n아래에 뜬 ''되돌리기''를 누릅니다.',
   '누른 줄이 바로 사라지고, 되돌리면 다시 보입니다. 글자나 단추가 잘리지 않습니다.', '/', '2026-12-31', 1440)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';
