-- 섭외 자동화 (2026-12-27 대표 '이미지 사용허락은 이메일과 디엠을 확인해서 인트라넷이 자동으로 설정하고 팝업스케줄 자료수집과 이미지사용허락, 인터뷰 요청, 현장 취재 요청을 인트라넷이 자동으로 수행하도록 만들고 제작소에 행당 공간을 만들어')
--  함수 outreach 가 15분마다: 팝업 찾기 → 공식 메일 주소 찾기 → 요청 메일 쓰기 → 메일 · DM 답 읽기 → popups.permit '허락'
--  - 발송은 검수자가 글과 받는 주소를 보고 '배포하기'를 누른 것만(outreach_approve · 09:51 대표 '모두 최종 컨펌 후 배포하기 누르면 발송하도록 만들어'). 확인 없이 나가는 길을 만들지 말 것
--  - 나가는 때는 평일 10시대(12/25 대표 '허락메일은 평일 10시에 발송한다'). 그 밖의 때에 누르면 다음 평일 10시
--  - 답의 본문은 저장하지 않고 근거 문장만. 사람 이름 · 전화번호는 넣지 말 것
create table if not exists public.popup_outreach (
  popup_id uuid primary key references public.popups (id) on delete cascade,
  stage text not null default '주소 찾기' check (stage in ('주소 찾기', '보낼 준비', '보낼 차례', '보내는 중', '답 기다림', '답 옴', '주소 없음', '확인 필요', '보류')),
  email text not null default '' check (length(email) <= 254),
  email_url text not null default '' check (length(email_url) <= 500),
  asks text[] not null default '{}' check (asks <@ array['image', 'interview', 'visit']),
  visit_on date,
  subject text not null default '' check (length(subject) <= 200),
  body text not null default '' check (length(body) <= 6000),
  image text not null default '' check (image in ('', '허락', '조건', '거절')),
  interview text not null default '' check (interview in ('', '허락', '조건', '거절')),
  visit text not null default '' check (visit in ('', '허락', '조건', '거절')),
  quotes jsonb not null default '{}' check (jsonb_typeof(quotes) = 'object'),
  credit text not null default '',
  reply_from text not null default '' check (reply_from in ('', '메일', 'DM')),
  needs text not null default '' check (length(needs) <= 300), -- 사람이 볼 까닭
  note text not null default '' check (length(note) <= 300),
  stopped boolean not null default false, -- 앞으로 연락하지 말라고 함
  hold_until date,
  approved_by uuid references public.profiles (id) on delete set null, approved_at timestamptz, send_at timestamptz, -- '배포하기'를 누른 사람과 나갈 때
  thread_id text, message_id text,
  seen text[] not null default '{}', -- 이미 읽은 답
  tries integer not null default 0,
  tried_at timestamptz, checked_at timestamptz, sent_at timestamptz, replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- 12/27 09:5x 에 먼저 넣은 첫 판(자동 발송 스위치가 있던 것) 위에도 그대로 얹힘
alter table public.popup_outreach add column if not exists approved_by uuid references public.profiles (id) on delete set null, add column if not exists approved_at timestamptz, add column if not exists send_at timestamptz;
alter table public.popup_outreach drop constraint if exists popup_outreach_stage_check;
alter table public.popup_outreach add constraint popup_outreach_stage_check check (stage in ('주소 찾기', '보낼 준비', '보낼 차례', '보내는 중', '답 기다림', '답 옴', '주소 없음', '확인 필요', '보류'));
drop function if exists public.outreach_switch(boolean, boolean);
create index if not exists popup_outreach_stage on public.popup_outreach (stage, tried_at);
create index if not exists popup_outreach_email on public.popup_outreach (email) where email <> '';
alter table public.popup_outreach enable row level security;
revoke all on table public.popup_outreach from public, anon, authenticated;
grant select on table public.popup_outreach to authenticated;
grant all on table public.popup_outreach to service_role;
drop policy if exists popup_outreach_read on public.popup_outreach;
create policy popup_outreach_read on public.popup_outreach for select to authenticated using ((select public.is_active_member()));

insert into public.app_settings (key, value, updated_at) values ('auto_outreach', '{"read": true}', now()) on conflict (key) do nothing;
update public.app_settings set value = value - 'send' where key = 'auto_outreach' and value ? 'send';

create or replace function public.outreach_on(p_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (value ->> p_kind)::boolean from public.app_settings where key = 'auto_outreach'), false)
$$;
create or replace function public.outreach_switch(p_read boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and active and not coalesce(is_agent, false)) then raise exception '관리자만 켜고 끌 수 있습니다.' using errcode = '42501'; end if;
  insert into public.app_settings (key, value, updated_at) values ('auto_outreach', jsonb_build_object('read', coalesce(p_read, false), 'by', (select auth.uid()), 'at', now()), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
-- 지금 누르면 나갈 때: 평일(쉬는 날 빼고) 10:00~11:59 안이면 바로, 아니면 다음 평일 10시
create or replace function private.outreach_slot(p_at timestamptz, p_hold date default null)
returns timestamptz language plpgsql stable set search_path = '' as $$
declare v timestamp := p_at at time zone 'Asia/Seoul'; d date := v::date;
begin
  for i in 0..40 loop
    if extract(isodow from d) < 6 and (p_hold is null or d >= p_hold) and not exists (select 1 from public.acct_holidays h where h.day = d) and v < d + time '12:00' then
      return greatest(v, d + time '10:00') at time zone 'Asia/Seoul';
    end if;
    d := d + 1;
  end loop;
  return null;
end $$;
-- 화면 머리: 켜짐 · 오늘 보낸 수 · 지금 누르면 나갈 때 · 마지막으로 돈 때
create or replace function public.outreach_desk()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when private.review_person((select auth.uid())) then jsonb_build_object('read', public.outreach_on('read'), 'next', private.outreach_slot(now()), 'can', private.review_is_reviewer((select auth.uid())),
    'admin', exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and active),
    'today', (select count(*) from public.popup_outreach where email <> '' and sent_at >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'),
    'last', (select value from public.app_settings where key = 'auto_outreach_last')) end
$$;

-- ── 사람이 하는 일
-- 배포하기: 검수자가 본 그대로일 때만 받음. p_seen = [{popup_id, email, subject, body}]. 나가는 때를 돌려줌
create or replace function public.outreach_approve(p_seen jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e jsonb; o public.popup_outreach; v_at timestamptz; v_first timestamptz; v_n integer := 0;
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '검수자만 배포할 수 있습니다.' using errcode = '42501'; end if;
  if jsonb_typeof(p_seen) is distinct from 'array' or jsonb_array_length(p_seen) not between 1 and 30 then raise exception '한 번에 30통까지 배포할 수 있습니다.' using errcode = '22023'; end if;
  for e in select value from jsonb_array_elements(p_seen) loop
    select * into o from public.popup_outreach where popup_id = (e ->> 'popup_id')::uuid for update;
    if not found or o.stage <> '보낼 준비' or o.subject = '' or o.body = '' or o.email = '' or o.stopped or o.sent_at is not null
       or (o.email, o.subject, o.body) is distinct from (e ->> 'email', e ->> 'subject', e ->> 'body') then
      raise exception '확인하는 사이에 내용이 바뀐 메일이 있습니다. 다시 읽고 눌러 주세요.' using errcode = '22023';
    end if;
    v_at := private.outreach_slot(now(), o.hold_until);
    if v_at is null then raise exception '보낼 수 있는 날을 찾지 못했습니다.' using errcode = '22023'; end if;
    update public.popup_outreach set stage = '보낼 차례', approved_by = (select auth.uid()), approved_at = now(), send_at = v_at, updated_at = now() where popup_id = o.popup_id;
    v_n := v_n + 1; v_first := least(v_first, v_at);
  end loop;
  if v_first <= now() then perform private.auto_week_call('outreach', 'send'); end if; -- 보내도 되는 때면 기다리지 않고 바로
  return jsonb_build_object('n', v_n, 'at', v_first);
end $$;
create or replace function public.outreach_set(p_popup uuid, p_do text, p_value text default '', p_ask text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare r public.popup_outreach; v_mail text := lower(btrim(coalesce(p_value, '')));
begin
  if not private.review_person((select auth.uid())) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  select * into r from public.popup_outreach where popup_id = p_popup for update;
  if not found then raise exception '섭외할 팝업을 찾지 못했습니다.' using errcode = '22023'; end if;
  if r.stage = '보내는 중' then raise exception '지금 보내는 중입니다. 잠시 뒤 다시 해 주세요.' using errcode = '22023'; end if;
  if p_do = 'email' then
    if r.sent_at is not null then raise exception '이미 보낸 요청입니다.' using errcode = '22023'; end if;
    if v_mail !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' then raise exception '메일 주소를 다시 확인해 주세요.' using errcode = '22023'; end if;
    update public.popup_outreach set email = v_mail, email_url = '', stage = case when (select p.permit from public.popups p where p.id = p_popup) = '요청함' then '답 기다림' else '보낼 준비' end, subject = '', body = '', needs = '', tries = 0, tried_at = null, updated_at = now() where popup_id = p_popup;
    update public.popups set doc = jsonb_set(doc, '{contact}', to_jsonb(v_mail)), revision = revision + 1, updated_at = now() where id = p_popup;
  elsif p_do = 'back' then -- 배포 취소: 나가기 전이면 되돌림
    if r.stage <> '보낼 차례' then raise exception '되돌릴 수 없는 상태입니다.' using errcode = '22023'; end if;
    update public.popup_outreach set stage = '보낼 준비', updated_at = now() where popup_id = p_popup;
  elsif p_do = 'hold' then
    if r.sent_at is not null then raise exception '이미 보낸 요청입니다.' using errcode = '22023'; end if;
    update public.popup_outreach set stage = '보류', updated_at = now() where popup_id = p_popup;
  elsif p_do = 'again' then -- 보류를 풀거나 주소를 다시 찾음. 보냈는지 모르는 것은 여기서 다시 보내지 않음
    if r.stage not in ('보류', '주소 없음') or r.stopped then raise exception '다시 할 수 없는 상태입니다.' using errcode = '22023'; end if;
    update public.popup_outreach set stage = case when email = '' then '주소 찾기' else '보낼 준비' end, subject = '', body = '', needs = '', hold_until = null, tries = 0, tried_at = null, updated_at = now() where popup_id = p_popup;
  elsif p_do = 'dm' then -- 메일 주소가 없는 곳: 사람이 인스타그램에서 보낸 DM 을 적음 (첫 DM 은 인스타그램 규정으로 서버가 보낼 수 없음)
    if r.stage not in ('주소 찾기', '주소 없음') or r.sent_at is not null or r.stopped or btrim(coalesce(p_value, '')) = ''
      or not exists (select 1 from public.popups p where p.id = p_popup and p.permit = '요청 전' and p.doc ->> 'instagram' ~ 'instagram\.com/') then raise exception 'DM 으로 적을 수 없는 상태입니다.' using errcode = '22023'; end if;
    update public.popup_outreach set stage = '답 기다림', sent_at = now(), subject = '', body = left(p_value, 1000), asks = array['image', 'interview', 'visit'], needs = '', updated_at = now() where popup_id = p_popup;
    update public.popups set permit = '요청함', permit_at = now(), permit_note = to_char(now() at time zone 'Asia/Seoul', 'FMMM"월" FMDD"일"') || ' 요청 DM 보냄' where id = p_popup;
  elsif p_do = 'sent' then -- '보냈는지 모름'을 사람이 메일함에서 보고 정함
    if r.stage <> '확인 필요' or r.replied_at is not null or p_value not in ('보냄', '안 보냄') then raise exception '정할 수 없는 상태입니다.' using errcode = '22023'; end if;
    update public.popup_outreach set stage = case when p_value = '보냄' then '답 기다림' else '보낼 준비' end, sent_at = case when p_value = '보냄' then coalesce(sent_at, now()) end, subject = case when p_value = '보냄' then subject else '' end,
      needs = '', tries = 0, tried_at = null, updated_at = now() where popup_id = p_popup;
  elsif p_do = 'answer' then -- 답을 사람이 정함
    if p_ask not in ('image', 'interview', 'visit') or p_value not in ('', '허락', '조건', '거절') then raise exception '답을 다시 골라 주세요.' using errcode = '22023'; end if;
    perform private.outreach_apply(p_popup, jsonb_build_object(p_ask, p_value), '사람이 확인함');
    update public.popup_outreach set stage = '답 옴', needs = '', replied_at = coalesce(replied_at, now()), updated_at = now() where popup_id = p_popup;
  elsif p_do = 'ok' then
    update public.popup_outreach set stage = case when replied_at is not null then '답 옴' else stage end, needs = '', updated_at = now() where popup_id = p_popup;
  else raise exception '할 일을 확인해 주세요.' using errcode = '22023';
  end if;
end $$;

-- 답을 적고 이어지는 자리에 넣음: 이미지 → popups.permit(→ 팝업순례), 인터뷰 → 인터뷰 목록
create or replace function private.outreach_apply(p_popup uuid, p_given jsonb, p_why text)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.popup_outreach; u public.popups; v_title text;
begin
  update public.popup_outreach set image = coalesce(p_given ->> 'image', image), interview = coalesce(p_given ->> 'interview', interview), visit = coalesce(p_given ->> 'visit', visit), updated_at = now()
    where popup_id = p_popup returning * into o;
  select * into u from public.popups where id = p_popup and removed_at is null for update;
  if not found then return; end if;
  v_title := left(btrim(regexp_replace(u.doc ->> 'title', '\s*@.*$', '')), 200);
  -- 사람이 이미 정한 것(필요 없음 · 거절 · 허락)은 뒤집지 않음. 조건이 붙은 답은 허락으로 치지 않음
  if p_given ->> 'image' in ('허락', '거절') and u.permit in ('요청 전', '요청함') then
    update public.popups set permit = p_given ->> 'image', permit_at = now(), permit_note = left(p_why, 300), updated_at = now() where id = p_popup;
  end if;
  if p_given ->> 'interview' = '허락' and v_title <> '' and not exists (select 1 from public.sales_interviews s where s.event_name = v_title or s.brand = v_title) then
    insert into public.sales_interviews (brand, event_name, venue, stage, send_channel, sent_on, contact, reply_channel, replied_at, image_use, interview_ok, mail_threads, source, created_by)
      values (v_title, v_title, u.doc ->> 'venue', '답변', '메일', (o.sent_at at time zone 'Asia/Seoul')::date, nullif(o.email, ''), nullif(o.reply_from, ''), coalesce(o.replied_at, now()),
        case o.image when '허락' then '가능' when '거절' then '불가' when '조건' then '확인 필요' end, '가능', case when o.thread_id is null then '{}'::text[] else array[o.thread_id] end, '섭외 자동화', null);
  end if;
end $$;

-- ── 서버만
-- 섭외할 팝업을 줄로 만듦. 이미지가 '필요 없음 · 허락 · 거절'로 정해진 것은 사람이 맡던 것이라 넣지 않음
create or replace function public.outreach_seed()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date; v_n integer;
begin
  insert into public.popup_outreach (popup_id, stage, email, hold_until, note)
    select p.id, case when p.permit = '요청함' then '답 기다림' when m.v = '' then '주소 찾기' else '보낼 준비' end, m.v,
      -- 12월 28일 10시에 사람이 승인한 메일이 따로 나가는 것과 겹치지 않게
      case when p.permit_note like '%12월 28일%' then date '2026-12-29' end,
      case when p.permit_note like '%12월 28일%' then '12월 28일 10시에 보내는 메일이 따로 있습니다' else '' end
    from public.popups p cross join lateral (select case when lower(btrim(p.doc ->> 'contact')) ~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' then lower(btrim(p.doc ->> 'contact')) else '' end v) m
    where p.removed_at is null and p.permit in ('요청 전', '요청함') and p.ends >= v_today + 5
  on conflict (popup_id) do nothing;
  get diagnostics v_n = row_count;
  -- 그사이 사람이 직접 요청했으면 답만 읽고, 이미 정했으면 보내지 않음
  update public.popup_outreach o set stage = case when p.permit = '요청함' then '답 기다림' else '보류' end, email = case when o.email = '' then left(lower(btrim(p.doc ->> 'contact')), 254) else o.email end,
      note = case when p.permit = '요청함' then '' else '팝업 스케줄에서 이미 정했습니다' end, updated_at = now()
    from public.popups p where p.id = o.popup_id and o.sent_at is null and o.stage in ('주소 찾기', '보낼 준비', '보낼 차례', '주소 없음') and p.permit <> '요청 전';
  -- 확인받은 뒤 방문 희망일이 사흘 안으로 다가왔으면 날짜를 고쳐 다시 확인받음
  update public.popup_outreach set stage = '보낼 준비', subject = '', body = '', note = '방문 희망일이 가까워져 날짜를 다시 잡습니다. 다시 확인해 주세요', updated_at = now() where stage = '보낼 차례' and visit_on < v_today + 3;
  -- 보내다가 멈춘 것은 보냈는지 모름. 다시 보내지 않음
  update public.popup_outreach set stage = '확인 필요', needs = '메일을 보냈는지 확인하지 못했습니다. 보낸 메일함을 보고 정해 주세요', updated_at = now() where stage = '보내는 중' and tried_at < now() - interval '10 minutes';
  return v_n;
end $$;
-- 보낼 것 하나. '배포하기'를 누른 것만, 평일 10:00~11:59, 하루 30통, 같은 주소는 2주에 한 번
create or replace function public.outreach_send_take()
returns setof public.popup_outreach language plpgsql security definer set search_path = '' as $$
declare v_now timestamp := now() at time zone 'Asia/Seoul'; v_day date := v_now::date;
begin
  perform pg_advisory_xact_lock(hashtextextended('outreach_send', 11));
  if extract(isodow from v_now) > 5 or extract(hour from v_now) not in (10, 11) or exists (select 1 from public.acct_holidays h where h.day = v_day)
     or (select count(*) from public.popup_outreach where stage = '보내는 중' or email <> '' and sent_at >= v_day::timestamp at time zone 'Asia/Seoul') >= 30 then return; end if;
  return query update public.popup_outreach a set stage = '보내는 중', tried_at = now(), updated_at = now() where a.popup_id = (
    select o.popup_id from public.popup_outreach o join public.popups p on p.id = o.popup_id
     where o.stage = '보낼 차례' and o.approved_at is not null and o.send_at <= now() and o.subject <> '' and o.body <> '' and o.email <> '' and o.sent_at is null and not o.stopped and p.removed_at is null and p.permit = '요청 전' and p.ends >= v_day + 5
       and (o.hold_until is null or o.hold_until <= v_day)
       and not exists (select 1 from public.popup_outreach x where x.email = o.email and x.popup_id <> o.popup_id and (x.stopped or x.stage = '보내는 중' or x.sent_at > now() - interval '14 days'))
       and not exists (select 1 from private.sales_contact_suppressions s where s.recipient = o.email)
       and not exists (select 1 from public.brand_contacts b where b.opt_out and lower(btrim(b.email)) = o.email)
     order by p.ends, o.created_at limit 1 for update of o skip locked) returning a.*;
end $$;
create or replace function public.outreach_sent(p_popup uuid, p_message text, p_thread text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.popup_outreach set stage = '답 기다림', sent_at = now(), message_id = p_message, thread_id = p_thread, needs = '', updated_at = now() where popup_id = p_popup and stage = '보내는 중';
  if not found then return; end if;
  update public.popups set permit = '요청함', permit_at = now(), permit_note = to_char(now() at time zone 'Asia/Seoul', 'FMMM"월" FMDD"일"') || ' 요청 메일 보냄' where id = p_popup and permit = '요청 전' and removed_at is null;
end $$;
-- 주소가 틀려 되돌아온 메일: 주소를 고치면 다시 보낼 수 있게
create or replace function public.outreach_bounced(p_popup uuid, p_seen text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.popup_outreach set stage = '주소 없음', note = '메일이 되돌아왔습니다. 주소를 확인해 주세요', email_url = '', sent_at = null, thread_id = null, message_id = null, seen = seen || p_seen, updated_at = now() where popup_id = p_popup and sent_at is not null and replied_at is null;
  if found then update public.popups set permit = '요청 전', permit_at = now(), permit_note = '메일이 되돌아옴' where id = p_popup and permit = '요청함' and removed_at is null; end if;
end $$;
-- 읽은 답을 적음. p_seen 이 이미 읽은 것이면 아무것도 하지 않음
create or replace function public.outreach_reply(p_popup uuid, p_seen text[], p_from text, p_given jsonb, p_quotes jsonb, p_credit text, p_needs text, p_note text, p_stop boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_title text; v_why text;
begin
  update public.popup_outreach set seen = seen || p_seen, reply_from = p_from, replied_at = now(), stage = case when p_needs = '' then '답 옴' else '확인 필요' end, quotes = quotes || p_quotes,
    credit = case when p_credit = '' then credit else left(p_credit, 120) end, needs = left(p_needs, 300), note = left(p_note, 300), stopped = stopped or p_stop, updated_at = now()
    where popup_id = p_popup and not (seen && p_seen);
  if not found then return; end if;
  v_why := p_from || ' 답: ' || coalesce(nullif(p_quotes ->> 'image', ''), p_note);
  perform private.outreach_apply(p_popup, p_given, v_why);
  select left(regexp_replace(doc ->> 'title', '\s*@.*$', ''), 60) into v_title from public.popups where id = p_popup;
  perform public.notify(u.id, '승인', '섭외 답: ' || v_title, case when p_needs <> '' then p_needs else p_note end, '/review?m=outreach')
    from public.profiles u where u.active and not coalesce(u.is_agent, false) and u.id in (select unnest(r.reviewers) from public.content_review_roles r);
end $$;
-- 저절로 찾은 팝업을 '요청 전'으로 넣음
create or replace function public.outreach_popup_add(p_doc jsonb, p_links jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := gen_random_uuid(); v_start date := (p_doc ->> 'start')::date;
begin
  perform pg_advisory_xact_lock(hashtextextended('outreach_popup_add', 11));
  if exists (select 1 from public.popups p where private.popup_same(p.doc ->> 'title') = private.popup_same(p_doc ->> 'title') and p.starts between v_start - 3 and v_start + 3) then return null; end if; -- 사람이 지운 것도 다시 넣지 않음
  insert into public.popups (id, doc, starts, ends, links) values (v_id, p_doc, v_start, (p_doc ->> 'end')::date, p_links);
  return v_id;
end $$;
-- 받은 DM. 요청한 뒤에 온 것만
create or replace function public.outreach_dms(p_since timestamptz)
returns table (mid text, username text, body text, received_at timestamptz) language sql stable security definer set search_path = '' as $$
  select d.mid, lower(d.username), left(d.body, 4000), d.received_at from private.sales_dm_inbound d where d.received_at > p_since and coalesce(d.username, '') <> '' and coalesce(d.body, '') <> '' order by d.received_at limit 200
$$;
create or replace function private.outreach_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
begin
  if not private.db_calm() or not (public.outreach_on('read') or exists (select 1 from public.popup_outreach where stage = '보낼 차례' and send_at <= now())) then return null; end if;
  return private.auto_week_call('outreach', 'tick');
end $$;

revoke all on function public.outreach_on(text), public.outreach_switch(boolean), public.outreach_desk(), public.outreach_set(uuid, text, text, text), public.outreach_approve(jsonb), private.outreach_slot(timestamptz, date), private.outreach_apply(uuid, jsonb, text), public.outreach_seed(), public.outreach_send_take(),
  public.outreach_sent(uuid, text, text), public.outreach_bounced(uuid, text[]), public.outreach_reply(uuid, text[], text, jsonb, jsonb, text, text, text, boolean), public.outreach_popup_add(jsonb, jsonb), public.outreach_dms(timestamptz), private.outreach_tick() from public, anon, authenticated;
grant execute on function public.outreach_switch(boolean), public.outreach_desk(), public.outreach_set(uuid, text, text, text), public.outreach_approve(jsonb) to authenticated;
grant execute on function public.outreach_on(text), public.outreach_seed(), public.outreach_send_take(), public.outreach_sent(uuid, text, text), public.outreach_bounced(uuid, text[]), public.outreach_reply(uuid, text[], text, jsonb, jsonb, text, text, text, boolean),
  public.outreach_popup_add(jsonb, jsonb), public.outreach_dms(timestamptz) to service_role;
-- 다른 자동 작업(2 · 7분)과 겹치지 않는 분에
select cron.schedule('popup_outreach', '11,26,41,56 0-11,23 * * *', 'select private.outreach_tick()');
notify pgrst, 'reload schema';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('popup-outreach', '마케팅', 'PC', '대표', '섭외 메일을 읽고 배포하기',
   E'콘텐츠 제작실 › 제작의 ''섭외''를 엽니다.\n위의 ''확인하고 배포하기''를 눌러 메일 글과 받는 주소를 읽습니다.\n보내지 않을 곳은 체크를 풀고 ''배포하기''를 누릅니다.\n적힌 시각이 지난 뒤 다시 엽니다.',
   '그 줄이 ''답 기다림''으로 바뀌고, 답이 오면 이미지 · 인터뷰 · 현장 취재 칸이 저절로 채워집니다.', '/review?m=outreach', '2026-12-27', 1340)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
