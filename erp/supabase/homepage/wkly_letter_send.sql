-- 홈페이지 DB (qtfxdqvrqtwuswjriosj) · 확인한 레터를 한 사람에게 한 번만 보낸 기록 (2026-12-31)
--  - 함수 wkly-letter 만 쓴다. 주소는 이 DB 밖으로 나가지 않고, 인트라넷에는 사람 수만 돌려준다
create table if not exists public.wkly_letter_sends (
  issue date not null,
  subscriber_id bigint not null references public.wkly_subscribers (id) on delete cascade,
  status text not null default '대기' check (status in ('대기', '보냄', '실패')),
  tries integer not null default 1,
  claimed_at timestamptz not null default now(),
  sent_at timestamptz,
  resend_id text,
  error text,
  primary key (issue, subscriber_id)
);
create index if not exists wkly_letter_sends_subscriber_idx on public.wkly_letter_sends (subscriber_id);
alter table public.wkly_letter_sends enable row level security;
revoke all on table public.wkly_letter_sends from public, anon, authenticated;
grant all on table public.wkly_letter_sends to service_role;

-- 지금도 구독 중이고 광고 메일에 동의한 사람 가운데 아직 안 보낸 사람. 답을 못 받은 것은 2분 뒤 같은 번호로 다시(보내는 곳이 두 번 보내지 않음)
create or replace function public.wkly_letter_claim(p_issue date, p_limit integer)
returns table (id bigint, email text, token uuid, consent_at timestamptz, notice boolean)
language sql security definer set search_path = '' as $$
  with pick as (
    select s.id from public.wkly_subscribers s left join public.wkly_letter_sends l on l.issue = p_issue and l.subscriber_id = s.id
     where s.status = '구독' and s.ad_consent and (l.issue is null or l.status = '대기' and l.tries < 8 and l.claimed_at < now() - interval '2 minutes')
     order by s.id limit least(greatest(p_limit, 0), 50)
  ), took as (
    insert into public.wkly_letter_sends as l (issue, subscriber_id) select p_issue, pick.id from pick
    on conflict (issue, subscriber_id) do update set tries = l.tries + 1, claimed_at = now()
      where l.status = '대기' and l.claimed_at < now() - interval '2 minutes'
    returning l.subscriber_id
  )
  select s.id, s.email, s.unsub_token, s.ad_consent_at, s.ad_notice_at is null and s.ad_consent_at is not null from took join public.wkly_subscribers s on s.id = took.subscriber_id
$$;

create or replace function public.wkly_letter_mark(p_issue date, p_id bigint, p_status text, p_resend text, p_error text, p_notice boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.wkly_letter_sends set status = p_status, resend_id = coalesce(p_resend, resend_id), error = left(p_error, 200), sent_at = case when p_status = '보냄' then now() end
   where issue = p_issue and subscriber_id = p_id and status <> '보냄';
  -- 광고 수신 동의 처리 결과를 함께 알렸으면 그 날을 적음
  if p_status = '보냄' and p_notice then update public.wkly_subscribers set ad_notice_at = now() where id = p_id and ad_notice_at is null; end if;
end $$;

create or replace function public.wkly_letter_count(p_issue date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'readers', count(*) filter (where s.status = '구독' and s.ad_consent),
    'notice', count(*) filter (where s.status = '구독' and s.ad_consent and s.ad_notice_at is null and s.ad_consent_at is not null),
    'sent', count(*) filter (where l.status = '보냄'),
    'failed', count(*) filter (where l.status = '실패' or l.status = '대기' and l.tries >= 8),
    'left', count(*) filter (where s.status = '구독' and s.ad_consent and (l.issue is null or l.status = '대기' and l.tries < 8)))
  from public.wkly_subscribers s left join public.wkly_letter_sends l on l.issue = p_issue and l.subscriber_id = s.id
$$;
revoke all on function public.wkly_letter_claim(date, integer), public.wkly_letter_mark(date, bigint, text, text, text, boolean), public.wkly_letter_count(date) from public, anon, authenticated;
grant execute on function public.wkly_letter_claim(date, integer), public.wkly_letter_mark(date, bigint, text, text, text, boolean), public.wkly_letter_count(date) to service_role;
-- 메일 앱의 '구독 취소' 단추(wkly-letter ?u=)가 해지 함수를 부를 수 있게
do $$ begin if to_regprocedure('public.wkly_unsubscribe(uuid)') is not null then grant execute on function public.wkly_unsubscribe(uuid) to service_role; end if; end $$;
