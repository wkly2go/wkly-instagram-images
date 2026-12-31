-- 더위클리 레터: 대표가 확인한 호만 월요일 오전 10시에 저절로 보냄 (2026-12-31 대표가 카드에서 '확인하면 10시에 자동 발송'을 고름)
--  - 예약은 서버 함수 letter-send 가 관리자가 화면에서 누른 것만 넣는다. 본 글 그대로 굳혀 두고(subject · html · body), 글이나 검수 상태가 바뀌면 저절로 거둔다
--  - 월요일 10:00~10:55 에 5분마다 본다. 그 시간을 넘기면 늦게라도 저절로 보내지 않는다
--  - 구독자 주소는 여기 오지 않는다(홈페이지 함수 wkly-letter 가 고르고 보냄). 사람 수만 적는다
create table if not exists public.letter_sends (
  issue date primary key references public.newsletters (id) on delete cascade check (extract(isodow from issue) = 1),
  review_id uuid not null references public.content_reviews (id) on delete cascade,
  version integer not null,
  subject text not null check (subject like '(광고) %' and char_length(subject) <= 200),
  html text not null check (char_length(html) < 400000 and html like '%{{unsubscribe_url}}%'),
  body text not null check (body like '%{{unsubscribe_url}}%'),
  status text not null default '예약' check (status in ('예약', '보내는 중', '보냄', '일부 보냄', '못 보냄', '취소')),
  run_at timestamptz not null,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz not null default now(),
  taken_at timestamptz,
  sent integer not null default 0,
  failed integer not null default 0,
  note text,
  updated_at timestamptz not null default now()
);
create index if not exists letter_sends_review_idx on public.letter_sends (review_id);
create index if not exists letter_sends_approved_by_idx on public.letter_sends (approved_by);
alter table public.letter_sends enable row level security;
revoke all on table public.letter_sends from anon, authenticated;
grant select (issue, review_id, version, status, run_at, approved_by, approved_at, sent, failed, note) on table public.letter_sends to authenticated;
grant all on table public.letter_sends to service_role;
drop policy if exists letter_sends_read on public.letter_sends;
create policy letter_sends_read on public.letter_sends for select to authenticated using ((select public.is_active_member()));

-- 확인하고 예약: 화면에서 본 글(p_doc) · 버전이 지금 것과 같을 때만. 검수 승인도 함께 적는다
create or replace function public.letter_send_put(p_user uuid, p_issue date, p_review uuid, p_version integer, p_doc jsonb, p_subject text, p_html text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.content_reviews;
  n public.newsletters;
  v_run timestamptz := (p_issue + time '10:00') at time zone 'Asia/Seoul';
begin
  if not exists (select 1 from public.profiles p where p.id = p_user and p.active and not p.is_agent and p.role = 'admin') then
    raise exception '레터 발송은 관리자만 확인할 수 있습니다.' using errcode = '42501';
  end if;
  if extract(isodow from p_issue) <> 1 then raise exception '레터는 월요일에만 보냅니다.' using errcode = '22023'; end if;
  if now() >= v_run then raise exception '보낼 시각(월요일 오전 10시)이 지났습니다. 다음 호로 보내 주세요.' using errcode = '22023'; end if;
  select * into n from public.newsletters where id = p_issue for update;
  select * into r from public.content_reviews where id = p_review for update;
  if n.id is null or r.id is null or n.review_id is distinct from p_review or r.kind <> '뉴스레터' or r.version <> p_version
     or r.status not in ('검수 대기', '승인') or n.sent_doc is distinct from p_doc then
    raise exception '그사이 내용이 바뀌었습니다. 화면을 새로 고쳐 다시 확인해 주세요.' using errcode = '40001';
  end if;
  if exists (select 1 from public.letter_sends s where s.issue = p_issue and s.status not in ('예약', '취소')) then
    raise exception '이미 보냈거나 보내는 중인 호입니다.' using errcode = '22023';
  end if;
  if r.status = '검수 대기' then
    update public.content_reviews set status = '승인', decided_by = p_user, decided_at = now(), updated_at = now() where id = p_review;
    insert into public.content_review_notes (review_id, version, user_id, kind, body) values (p_review, p_version, p_user, '승인', '월요일 오전 10시 발송 예약');
  end if;
  insert into public.letter_sends (issue, review_id, version, subject, html, body, run_at, approved_by)
  values (p_issue, p_review, p_version, p_subject, p_html, p_body, v_run, p_user)
  on conflict (issue) do update set review_id = excluded.review_id, version = excluded.version, subject = excluded.subject, html = excluded.html, body = excluded.body,
    run_at = excluded.run_at, approved_by = excluded.approved_by, approved_at = now(), status = '예약', taken_at = null, note = null, updated_at = now();
end $$;

create or replace function public.letter_send_cancel(p_issue date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 할 수 있습니다.' using errcode = '42501'; end if;
  update public.letter_sends set status = '취소', note = '예약을 취소했습니다.', updated_at = now() where issue = p_issue and status = '예약';
  if not found then raise exception '취소할 예약이 없습니다.' using errcode = '22023'; end if;
end $$;

-- 확인한 뒤 글 · 버전 · 검수 상태가 바뀌면 예약을 거둔다
create or replace function private.letter_send_stale()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'content_reviews' then
    if new.status <> '승인' or new.version <> old.version then
      update public.letter_sends set status = '취소', note = '확인한 뒤 내용이나 검수 상태가 바뀌어 예약을 거뒀습니다. 다시 확인해 주세요.', updated_at = now() where review_id = new.id and status = '예약';
    end if;
  else
    update public.letter_sends set status = '취소', note = '확인한 뒤 내용이 바뀌어 예약을 거뒀습니다. 다시 확인해 주세요.', updated_at = now() where issue = new.id and status = '예약';
  end if;
  return null;
end $$;
drop trigger if exists letter_send_stale on public.content_reviews;
create trigger letter_send_stale after update of status, version on public.content_reviews for each row when (new.kind = '뉴스레터') execute function private.letter_send_stale();
drop trigger if exists letter_send_stale on public.newsletters;
create trigger letter_send_stale after update of sent_doc, review_id on public.newsletters for each row
  when (new.sent_doc is distinct from old.sent_doc or new.review_id is distinct from old.review_id) execute function private.letter_send_stale();

-- 보낼 것 하나를 가져감. 제시간(10:00~10:55)에 승인 상태 그대로인 예약만
create or replace function public.letter_send_take()
returns table (issue date, subject text, html text, body text) language sql security definer set search_path = '' as $$
  update public.letter_sends s set status = '보내는 중', taken_at = now(), updated_at = now()
   where s.issue = (now() at time zone 'Asia/Seoul')::date and now() >= s.run_at and now() < s.run_at + interval '55 minutes'
     and (s.status = '예약' or s.status = '보내는 중' and s.taken_at < now() - interval '4 minutes')
     and exists (select 1 from public.content_reviews r where r.id = s.review_id and r.status = '승인' and r.version = s.version)
  returning s.issue, s.subject, s.html, s.body
$$;

create or replace function public.letter_send_done(p_issue date, p_sent integer, p_failed integer, p_left integer, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.letter_sends;
begin
  update public.letter_sends set sent = greatest(sent, coalesce(p_sent, 0)), failed = coalesce(p_failed, failed), note = p_note, updated_at = now(),
    status = case when p_left is distinct from 0 then status when p_sent > 0 and p_failed = 0 then '보냄' when p_sent > 0 then '일부 보냄' else '못 보냄' end
   where issue = p_issue and status = '보내는 중' returning * into s;
  if s.status in ('보냄', '일부 보냄') then
    update public.content_reviews set status = '게시함', posted_at = coalesce(posted_at, now()), updated_at = now() where id = s.review_id and status = '승인';
    insert into public.content_review_notes (review_id, version, user_id, kind, body) values (s.review_id, s.version, s.approved_by, '게시', '메일 ' || s.sent || '명에게 보냄');
  end if;
end $$;

create or replace function private.letter_send_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
begin
  -- 시간을 넘긴 것은 늦게 보내지 않고 남겨 둔다
  update public.letter_sends set status = case when sent > 0 then '일부 보냄' else '못 보냄' end, updated_at = now(),
    note = coalesce(note, '월요일 오전 10시대에 보내지 못했습니다. 저절로 늦게 보내지 않습니다.')
   where status in ('예약', '보내는 중') and now() >= run_at + interval '55 minutes';
  if not exists (select 1 from public.letter_sends where status in ('예약', '보내는 중') and now() >= run_at) then return null; end if;
  return private.auto_week_call('letter-send', 'run');
end $$;

revoke all on function public.letter_send_put(uuid, date, uuid, integer, jsonb, text, text, text), public.letter_send_take(), public.letter_send_done(date, integer, integer, integer, text), public.letter_send_cancel(date) from public, anon, authenticated;
grant execute on function public.letter_send_put(uuid, date, uuid, integer, jsonb, text, text, text), public.letter_send_take(), public.letter_send_done(date, integer, integer, integer, text) to service_role;
grant execute on function public.letter_send_cancel(date) to authenticated;
revoke all on function private.letter_send_tick(), private.letter_send_stale() from public, anon, authenticated;

create or replace function public.traffic_secret_get(p_name text)
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_name
    and p_name in ('GOOGLE_CLIENT_SECRET', 'GOOGLE_ANALYTICS_REFRESH_TOKEN', 'YOUTUBE_REFRESH_TOKEN', 'BING_WEBMASTER_KEY', 'META_ADS_TOKEN', 'CHATGPT_ADS_KEY', 'HOME_TRAFFIC_KEY', 'HOME_LETTER_KEY', 'GDRIVE_SYNC_KEY') limit 1
$$;
revoke all on function public.traffic_secret_get(text) from public, anon, authenticated;
grant execute on function public.traffic_secret_get(text) to service_role;

-- 한국 월요일 10:00~10:55 (UTC 월요일 01시)
select cron.schedule('letter-send', '*/5 1 * * 1', 'select private.letter_send_tick()');

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-letter-mail', '제작실', 'PC', '관리자', '월요일 10시에 받은 레터가 지메일과 네이버 메일에서 깨지지 않는지',
   E'월요일 오전 10시가 지난 뒤 레터를 받은 메일함을 엽니다.\n지메일과 네이버 메일에서 같은 레터를 엽니다.\n맨 아래 ''수신 거부''를 누르면 열리는 화면을 봅니다.',
   '사진과 노란 제목 칸이 보이고 글자가 잘리지 않습니다. 수신 거부 화면이 열립니다.', '/review?m=letter', '2026-12-31', 1260)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
