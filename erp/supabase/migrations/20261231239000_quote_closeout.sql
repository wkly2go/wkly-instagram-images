-- 보낸 견적 챙기기 · 프로젝트 마감 간단히 (2026-12-31 대표 '남은 일 작업해' · 앞서 '넣어서 개발 시작'으로 승인한 일곱 가지 가운데 3번 · 7번)
--  - 보낸 견적: 견적서 · 제안서가 붙은 보낸 메일에서 저절로 앎(차수를 '제출'로 바꾸지 않아도). 닷새 동안 답이 없으면 '나를 기다리는 것'에 한 줄. 새 알림 · 저절로 보내는 메일은 없음
--  - 수주 · 실주: 프로젝트 상태를 바꾸면 저절로 적히고, 이유는 사람이 고름
--  - 마감: 드라이브 · 제출 자료 · 협업방 · 도면 핀을 한 번에 세어 화면이 빠진 것만 보이게. 마감하면 그 알림도 읽음
--  - 준공 사진이 있는데 홈페이지에 없는 현장을 포트폴리오 창에 보임 (이름 · 기간 · 장소만 · 금액과 거래처는 넣지 않음)

-- ── 보낸 날 ── 예전 줄은 비워 둠 (고친 때를 낸 날로 짐작하지 않음)
alter table public.project_documents add column if not exists submitted_at timestamptz;
create or replace function private.project_document_submitted() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = '제출' and (tg_op = 'INSERT' or old.status is distinct from '제출') then new.submitted_at := now(); end if;
  return new;
end $$;
revoke all on function private.project_document_submitted() from public, anon, authenticated;
drop trigger if exists project_documents_submitted on public.project_documents;
create trigger project_documents_submitted before insert or update of status on public.project_documents
  for each row when (new.kind in ('견적서', '제안서')) execute function private.project_document_submitted();

-- ── 수주 · 실주 ──
alter table public.projects
  add column if not exists deal_result text check (deal_result in ('수주', '실주')),
  add column if not exists deal_reason text check (length(deal_reason) <= 40),
  add column if not exists deal_note text check (length(deal_note) <= 500),
  add column if not exists deal_at timestamptz,
  add column if not exists deal_by uuid references public.profiles(id) on delete set null;

-- 결과는 project_deal_save 로만 적음: 프로젝트 수정 창은 줄 전체를 다시 보내 옛 값으로 덮으므로 여기서 막음
create or replace function private.project_deal_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_result text := case new.status when '진행' then '수주' when 'NIC' then '실주' end;
begin
  if coalesce(current_setting('app.deal_save', true), '') = '1' then return new; end if;
  new.deal_result := old.deal_result; new.deal_reason := old.deal_reason; new.deal_note := old.deal_note; new.deal_at := old.deal_at; new.deal_by := old.deal_by;
  if new.status is distinct from old.status then
    if new.status in ('문의', '제안 · 견적', '견적 제출') then
      new.deal_result := null; new.deal_reason := null; new.deal_note := null; new.deal_at := null; new.deal_by := null;
    -- 결과를 적은 뒤 진행 ↔ NIC 로 뒤집혀도 따라 바뀜 (되살린 일이 '실주'로 남지 않게)
    elsif v_result is distinct from old.deal_result and v_result is not null and (old.status in ('제안 · 견적', '견적 제출') or old.deal_result is not null) then
      new.deal_result := v_result;
      new.deal_reason := null; new.deal_note := null; new.deal_at := now();
      new.deal_by := (select p.id from public.profiles p where p.id = (select auth.uid()));
    end if;
  end if;
  return new;
end $$;
revoke all on function private.project_deal_guard() from public, anon, authenticated;
drop trigger if exists projects_zz_deal on public.projects;
create trigger projects_zz_deal before update on public.projects for each row execute function private.project_deal_guard();

create or replace function public.project_deal_save(p_project uuid, p_result text, p_reason text default null, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.is_active_member()) then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
  if p_result is null or p_result not in ('수주', '실주') then raise exception '수주나 실주를 골라 주세요.' using errcode = '22023'; end if;
  if not exists (select 1 from public.projects p where p.id = p_project) then raise exception '없는 프로젝트입니다.' using errcode = 'P0002'; end if;
  perform set_config('app.deal_save', '1', true);
  update public.projects p set
    deal_result = p_result, deal_reason = left(nullif(btrim(p_reason), ''), 40), deal_note = left(nullif(btrim(p_note), ''), 500),
    deal_at = case when p.deal_result is distinct from p_result then now() else coalesce(p.deal_at, now()) end, deal_by = (select auth.uid()),
    -- 이유만 고칠 때는 상태를 건드리지 않음 (끝난 일 · 보류한 일이 되돌아가지 않게)
    status = case when p.deal_result is distinct from p_result
                  then case when p_result = '실주' then 'NIC' when p.status = '완료' then p.status else '진행' end else p.status end
   where p.id = p_project;
  perform set_config('app.deal_save', '', true);
end $$;
revoke all on function public.project_deal_save(uuid, text, text, text) from public, anon;
grant execute on function public.project_deal_save(uuid, text, text, text) to authenticated;

-- ── 보낸 견적 · 제안서와 답 ──
--  보낸 근거: ① 견적서 · 제안서가 붙은 보낸 메일(인트라넷 · 지메일) ② 차수를 '제출'로 바꾼 것 — 프로젝트마다 가장 최근 하나
--  답: 같은 대화이거나 같은 상대에게서 온 메일(협력업체 메일은 답이 아님) · 고객 확인 링크의 응답
create or replace function private.quote_rows(p_project uuid default null)
returns table (project_id uuid, kind text, sent_at timestamptz, last_at timestamptz, mail_id text, who text, author uuid, answered boolean)
language sql stable security definer set search_path = '' as $$
  with pr as materialized (
    select p.id from public.projects p
     where (p_project is null or p.id = p_project) and p.status in ('문의', '제안 · 견적', '견적 제출') and coalesce(p.code, '') !~ '^[A-Z]{2}0000$'
       -- 입찰은 결과가 공고로 나와 메일 답을 기다리지 않음 (제출 마감 줄이 따로 있음)
       and not exists (select 1 from public.project_bids b where b.project_id = p.id)
  ), m0 as materialized (
    select pr.id as pid, x.id, x.thread_id, x.sent_at, x.attachments, x.from_addr, x.to_addr, x.subject,
           ('SENT' = any (coalesce(x.labels, '{}')) or x.from_addr ilike '%@thewklyn.com') as ours
      from pr join public.mail_index x on x.project_ids @> array[pr.id]
     where x.sent_at > now() - interval '180 days' and not (coalesce(x.labels, '{}') && array['DRAFT', 'SPAM', 'TRASH'])
  ), m1 as materialized (
    select m0.*, private.mail_other(case when m0.ours then '@thewklyn.com' else m0.from_addr end, m0.to_addr) as other from m0
  ), own as materialized (
    select o.other from (select distinct m1.other from m1) o where o.other = '' or private.mail_own(o.other)
  ), m as materialized (
    -- 반송 · 자동 발신은 답이 아님 (waiting_rows 의 메일 줄과 같은 목록)
    select m1.* from m1 where not exists (select 1 from own where own.other = m1.other) and m1.other !~ '^(no-?reply|donotreply|notifications?|mailer-daemon|postmaster)@'
       -- 협력사로 등록한 곳과 오간 메일은 고객 견적도 답도 아님 (그 협력사가 이 프로젝트의 거래처면 그대로 둠)
       and not exists (select 1 from public.clients k where k.category = '협력사' and k.id is distinct from (select p.client_id from public.projects p where p.id = m1.pid)
             and (lower(btrim(k.email)) = m1.other or exists (select 1 from public.contacts c where c.client_id = k.id and lower(btrim(c.email)) = m1.other)))
  ), mq as materialized (
    select m.pid, m.sent_at, m.id as mail_id, m.thread_id, m.other, o.author_id, case when n.quote or f.quote then '견적서' else '제안서' end as kind
      from m
      left join lateral (select b.author_id, b.files from public.mail_outbox b where b.gmail_id = m.id and b.status = '보냄' limit 1) o on true
      -- 파일 이름으로 (지메일에서 바로 보낸 것) · 붙인 차수로 (이름에 '견적'이 없어도) — 맞는 것이 없으면 null
      cross join lateral (select bool_or(x.name ~ '견적') as quote from (select normalize(a, NFC) as name from unnest(m.attachments) a) x
                           where x.name ~ '(견적|제안서|입찰)' and x.name !~ '(요청|공고|발주(?!처)|실행|원가|정산|내부\s*(검토|용)|업체|사업자)') n
      cross join lateral (select bool_or(d.kind = '견적서') as quote from jsonb_array_elements(case when jsonb_typeof(o.files) = 'array' then o.files else '[]'::jsonb end) e
                            join public.project_documents d on d.drive_id = e ->> 'id' and d.project_id = m.pid and d.kind in ('견적서', '제안서') and d.status <> '폐기') f
     where m.ours and (n.quote is not null or f.quote is not null)
  ), sent as (
    select * from mq
    union all
    select d.project_id, d.submitted_at, null, null, null, null, d.kind
      from public.project_documents d join pr on pr.id = d.project_id
     where d.submitted_at is not null and d.kind in ('견적서', '제안서') and d.status not in ('초안', '폐기') -- 잘못 눌러 '초안'으로 되돌린 것은 안 보낸 것
       -- 메일로 이미 보낸 차수를 나중에 '제출'로 바꾼 것은 새로 보낸 것이 아님
       and not exists (select 1 from mq where mq.pid = d.project_id and mq.sent_at < d.submitted_at and mq.sent_at >= least(d.created_at, d.doc_date::timestamp at time zone 'Asia/Seoul'))
  ), s as (
    -- 메일로 보내면 차수도 거의 같은 때 '제출'이 됨 → 하루 안이면 상대를 아는 메일 쪽을 씀
    select distinct on (y.pid) y.* from (
      select sent.*, max(sent.sent_at) over (partition by sent.pid) as top from sent) y
     where y.sent_at > y.top - interval '1 day'
     order by y.pid, (y.mail_id is null), y.sent_at desc, y.author_id nulls last
  )
  select s.pid, s.kind, s.sent_at, coalesce(l.sent_at, s.sent_at), s.mail_id,
         coalesce((select nullif(btrim(c.name), '') from public.contacts c where lower(btrim(c.email)) = s.other order by c.created_at desc limit 1), nullif(split_part(s.other, '@', 1), '')),
         s.author_id,
         coalesce(not l.ours, false) or exists (
           select 1 from public.estimate_shares h join design.estimates e on e.id = h.estimate_id where e.project_id = s.pid and h.responded_at > s.sent_at)
    from s
    left join lateral (
      select m.sent_at, m.ours from m
       where m.pid = s.pid and m.sent_at >= s.sent_at and (m.thread_id = s.thread_id or m.other = s.other or s.mail_id is null)
       -- 손으로 낸 것은 상대를 모름: 밖에서 온 메일이 있으면 답으로, 없으면 우리가 마지막에 쓴 때부터 다시 셈
       order by (s.mail_id is null and m.ours), m.sent_at desc, m.id desc limit 1) l on true
$$;
revoke all on function private.quote_rows(uuid) from public, anon, authenticated;

create or replace function public.project_quote_follow(p_project uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('kind', q.kind, 'sent_at', q.sent_at, 'last_at', q.last_at, 'mail_id', q.mail_id, 'who', q.who, 'answered', q.answered)
    from private.quote_rows(p_project) q where (select public.is_active_member()) limit 1
$$;
revoke all on function public.project_quote_follow(uuid) from public, anon;
grant execute on function public.project_quote_follow(uuid) to authenticated;

-- ── 나를 기다리는 것 ── 바탕: 20261231234000 (운영 abc697370141724b8fe229efcb0f8364) · 끝의 두 묶음만 더함
alter table private.waiting_done drop constraint if exists waiting_done_k_check;
alter table private.waiting_done add constraint waiting_done_k_check check (k in ('mail', 'guest', 'quote'));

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

  -- 보낸 견적 · 제안서: 닷새가 지나도 답이 없는 것 (private.quote_rows). 보낸 사람 → 프로젝트 담당 → 관리자 · 45일이 지나면 프로젝트 화면에만
  return query
    select 'quote'::text, q.project_id::text, '보낸 ' || q.kind, q.who, pj.name, q.last_at, null::timestamptz,
           '/projects?id=' || q.project_id || coalesce('&re=' || q.mail_id, ''), 1
      from private.quote_rows() q
      join public.projects pj on pj.id = q.project_id
      left join public.profiles s on s.id = q.author and s.active and not s.is_agent
      left join public.profiles o on o.id = pj.owner_id and o.active and not o.is_agent
     where not q.answered and pj.deal_result is null and q.last_at < now() - interval '5 days' and q.last_at > now() - interval '45 days'
       and case when coalesce(s.id, o.id) is null then v_admin else coalesce(s.id, o.id) = p_user end
       -- '기다리기'는 이레 뒤에 다시 올라옴
       and not exists (select 1 from private.waiting_done d where d.k = 'quote' and d.ref = q.project_id::text and d.at > now() - interval '7 days');

  -- 마감: 끝난 프로젝트의 마감 확인 (lib/closeout.ts closeoutDue 와 같은 규칙). 담당 → 관리자 · 완료는 한 줄로 묶음
  return query
    with c as (
      select j.id, j.name, j.status, j.end_date, j.created_at from public.projects j
        left join public.profiles o on o.id = j.owner_id and o.active and not o.is_agent
       where j.closeout_at is null and coalesce(j.code, '') !~ '^[A-Z]{2}0000$'
         and (j.status = '완료' or (j.status = '진행' and j.end_date < v_today))
         and case when o.id is null then v_admin else o.id = p_user end)
    select 'close'::text, 'done'::text, '마감할 프로젝트'::text, null::text, case when count(*) = 1 then min(c.name) end,
           min(coalesce((c.end_date + time '18:00') at time zone 'Asia/Seoul', c.created_at)), null::timestamptz,
           case when count(*) = 1 then '/projects?id=' || min(c.id::text) else '/projects?view=archive&open=1' end, count(*)::integer
      from c where c.status = '완료' having count(*) > 0
    union all
    select 'close', c.id::text, '종료일이 지났습니다', null, c.name, (c.end_date + time '18:00') at time zone 'Asia/Seoul', null, '/projects?id=' || c.id, 1
      from c where c.status = '진행';
end $$;
revoke all on function private.waiting_rows(uuid) from public, anon, authenticated;

create or replace function public.waiting_skip(p_k text, p_ref text, p_on boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if not (select public.is_active_member()) then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
  if p_k is null or p_k not in ('mail', 'guest', 'quote') then raise exception '넘길 수 없는 항목입니다.' using errcode = '22023'; end if;
  if not coalesce(p_on, true) then
    delete from private.waiting_done where k = p_k and ref = p_ref and user_id = v_uid;
    return;
  end if;
  if not exists (select 1 from private.waiting_rows(v_uid) w where w.k = p_k and w.ref = p_ref) then
    raise exception '이미 처리했거나 다른 담당자의 항목입니다. 화면을 새로 고쳐 주세요.' using errcode = 'P0001';
  end if;
  -- 메일 · 협업방 글은 영영 넘기고, 견적은 이레만 미룸 (다시 미루면 그때부터)
  insert into private.waiting_done (k, ref, user_id) values (p_k, p_ref, v_uid)
    on conflict (k, ref) do update set at = now(), user_id = excluded.user_id where private.waiting_done.k = 'quote';
end $$;
revoke all on function public.waiting_skip(text, text, boolean) from public, anon;
grant execute on function public.waiting_skip(text, text, boolean) to authenticated;

-- ── 마감 확인에 쓰는 사실 ── 팀원 읽기 규칙 그대로(security invoker) · 파일이 아주 많은 프로젝트도 목록을 받지 않고 셈
create or replace function public.project_closeout_facts(p_project uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with f as materialized (
    select normalize(d.path, NFC) as path, normalize(d.name, NFC) as name, coalesce(d.mime_type, '') as mime
      from public.drive_index d where d.project_id = p_project and d.path is not null and d.name not like '.%'
       and coalesce(d.mime_type, '') not in ('application/vnd.google-apps.folder', 'application/vnd.google-apps.shortcut')
  ), m as (
    select f.path from f where (f.mime like 'image/%' or f.mime like 'video/%') and f.path !~* '(참고|레퍼런스|reference)' and f.name !~* '(참고|레퍼런스|reference)'
  )
  select jsonb_build_object(
    'photos', (select count(*) from m where m.path like '%준공%'),
    'site', (select count(*) from m where m.path ~ '(현장|시공)'),
    'contract', exists (select 1 from public.projects p where p.id = p_project and p.contract_file_url is not null)
      or exists (select 1 from public.project_docs x where x.project_id = p_project and x.kind = '계약서')
      or exists (select 1 from public.project_documents x where x.project_id = p_project and x.kind = '계약서' and x.status <> '폐기')
      or exists (select 1 from f where f.path ~ '(^|/)04\.\s*계약서(/|$)' and (f.name ~ '계약' or f.name !~ '견적')),
    'pins', (select count(*) from public.drawing_pins x where x.project_id = p_project and x.status = '열림'),
    'rooms', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'title', r.title) order by r.created_at) from public.collab_rooms r where r.project_id = p_project and r.closed_at is null), '[]'::jsonb))
$$;
revoke all on function public.project_closeout_facts(uuid) from public, anon;
grant execute on function public.project_closeout_facts(uuid) to authenticated;

-- 마감을 확인하면 그 프로젝트의 '마감 점검' 알림도 읽음
create or replace function private.closeout_notice_read() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.notifications set read_at = now(), read_by_system = true
   where read_at is null and link = '/projects?id=' || new.id and title like '마감 점검 · %';
  return null;
exception when others then
  raise warning 'closeout_notice_read: %', sqlerrm;
  return null;
end $$;
revoke all on function private.closeout_notice_read() from public, anon, authenticated;
drop trigger if exists projects_closeout_notice on public.projects;
create trigger projects_closeout_notice after update of closeout_at on public.projects
  for each row when (old.closeout_at is null and new.closeout_at is not null) execute function private.closeout_notice_read();

-- ── 준공 사진 → 포트폴리오 ── '빼기'만 기억함
create table if not exists private.portfolio_sites_off (
  project_id uuid primary key references public.projects(id) on delete cascade,
  at timestamptz not null default now()
);
alter table private.portfolio_sites_off enable row level security;
revoke all on private.portfolio_sites_off from public, anon, authenticated;

-- 이름 견주기: 빈칸과 기호를 뺀 이름이 같거나, 짧은 쪽이 여섯 자 이상이고 긴 쪽에 들어 있음 (portfolio-update/rules.ts sameSite 와 같은 규칙)
create or replace function private.site_name_same(a text, b text) returns boolean language sql immutable set search_path = '' as $$
  with n as (select regexp_replace(lower(normalize(coalesce(a, ''), NFC)), '[^[:alnum:]가-힣]', '', 'g') as x, regexp_replace(lower(normalize(coalesce(b, ''), NFC)), '[^[:alnum:]가-힣]', '', 'g') as y)
  select n.x <> '' and n.y <> '' and (n.x = n.y or (least(length(n.x), length(n.y)) >= 6 and (strpos(n.x, n.y) > 0 or strpos(n.y, n.x) > 0))) from n
$$;
revoke all on function private.site_name_same(text, text) from public, anon, authenticated;

create or replace function public.portfolio_done_sites() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'category', p.category, 'scope', p.description, 'start', p.start_date, 'end', p.end_date, 'place', p.location, 'photos', g.n, 'folder', g.folder)
                     order by p.end_date desc nulls last, p.name)
      from public.projects p
      cross join lateral (
        select count(*) as n, mode() within group (order by d.parent_id) as folder
          from public.drive_index d
         where d.project_id = p.id and (d.mime_type like 'image/%' or d.mime_type like 'video/%') and d.name not like '.%'
           and normalize(d.path, NFC) like '%준공%' and normalize(d.path, NFC) !~* '(참고|레퍼런스|reference)' and normalize(d.name, NFC) !~* '(참고|레퍼런스|reference)') g
     where p.status = '완료' and coalesce(p.code, '') !~ '^[A-Z]{2}0000$' and g.n >= 3
       and not exists (select 1 from private.portfolio_sites_off x where x.project_id = p.id)
       -- 이미 홈페이지 포트폴리오에 있는 현장
       and not exists (select 1 from public.portfolio_posts t where private.site_name_same(t.title, p.name))), '[]'::jsonb);
end $$;
revoke all on function public.portfolio_done_sites() from public, anon;
grant execute on function public.portfolio_done_sites() to authenticated;

create or replace function public.portfolio_site_skip(p_project uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.is_admin()) then raise exception '관리자만 쓸 수 있습니다.' using errcode = '42501'; end if;
  if coalesce(p_on, true) then insert into private.portfolio_sites_off (project_id) values (p_project) on conflict do nothing;
  else delete from private.portfolio_sites_off where project_id = p_project; end if;
end $$;
revoke all on function public.portfolio_site_skip(uuid, boolean) from public, anon;
grant execute on function public.portfolio_site_skip(uuid, boolean) to authenticated;

-- 사람이 실제로 해 볼 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('quote-follow', '홈', 'PC · 휴대폰', '견적을 보낸 사람', '보낸 견적에 답이 없을 때 ''확인 메일''이 원래 받는 분으로 열리는지',
   E'홈 맨 위 ''나를 기다리는 것''에서 ''보낸 견적''이나 ''보낸 제안서'' 줄을 찾습니다.\n''확인 메일''을 누릅니다.\n받는 사람이 처음 보낸 분인지 봅니다.\n보내지 않으려면 창을 닫고 ''기다리기''를 누릅니다.',
   '받는 사람과 제목이 채워져 열립니다. ''기다리기''를 누르면 줄이 사라지고 일주일 뒤에 다시 보입니다.', '/', '2026-12-31', 1450),
  ('closeout', '프로젝트', 'PC · 휴대폰', '프로젝트 담당', '끝난 프로젝트의 마감 칸에 빠진 것만 보이는지',
   E'프로젝트에서 상태가 ''완료''이고 아직 마감하지 않은 것을 엽니다.\n맨 위 마감 칸에 남은 것이 실제와 맞는지 봅니다.\n남은 것을 처리하고 ''마감 확인''을 누릅니다.',
   '확인된 것은 한 줄로 접혀 있고 빠진 것만 펼쳐집니다. 마감하면 칸이 사라집니다.', '/projects?view=archive', '2026-12-31', 1451),
  ('client-report', '프로젝트', 'PC', '프로젝트 담당', '진행 보고 PDF 가 드라이브에 저장되고 메일에 붙는지',
   E'현장 사진이 있는 진행 중 프로젝트를 엽니다.\n위쪽 ''진행 보고''를 누르고 넣을 줄과 사진을 고릅니다.\n''PDF 만들고 메일 쓰기''를 누릅니다.\n메일 창에 붙은 PDF 를 열어 보고, 보내지 않으려면 창을 닫습니다.',
   '사진과 글이 바르게 들어간 PDF 가 프로젝트 드라이브의 발신 폴더에 저장되고, 메일 쓰기 창에 붙어 있습니다.', '/projects', '2026-12-31', 1453)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';
