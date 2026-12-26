-- 한 주 콘텐츠 자동 생성 (2026-12-26 대표 '내가 원하는 제작소의 목적은 제작하는게 아니고 자동 생성이야' · '클릭한번에 제작하고 배포할 수 있도록 만들어' · 화면 components/studio/AutoWeek · 함수 auto-make)
--  편성표(weekPlan.ts) 자리마다 서버가 자료를 찾아 완성본까지 만들고, 검수자가 보고 한 번 누른 것만 정한 시각에 올라간다
--  만들기와 정한 시각에 올리기는 따로 켜고 끈다. 둘 다 꺼진 채 시작하고 관리자가 화면에서 켠다(마이그레이션으로 켜지 말 것)
create table if not exists public.auto_slots (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  hm text not null check (hm ~ '^(1[0-9]|2[01]):[0-5][0-9]$'),
  line text not null check (line in ('trend', 'tour', 'interview', 'venue', 'curation', 'howto', 'route', 'tips', 'spot')),
  form text not null default '',
  status text not null default '자료 기다림' check (status in ('자료 기다림', '만드는 중', '확인 대기', '승인', '올리는 중', '올림', '확인 필요', '실패', '쉼')),
  title text not null default '' check (char_length(title) <= 120),
  -- 무엇을 기다리는지 (화면에 그대로 보임)
  wait text[] not null default '{}',
  -- 쓴 자료의 번호. 다음에 되풀이하지 않는다
  used text[] not null default '{}',
  studio_id uuid references public.studio_items (id) on delete set null,
  job_id uuid references public.video_edit_jobs (id) on delete set null,
  review_id uuid references public.content_reviews (id) on delete set null,
  -- 서버가 마지막으로 쓴 판. 사람이 고쳤으면 달라지고, 그때부터 서버는 덮지 않는다
  made_rev integer,
  tried_at timestamptz,
  caption text not null default '' check (char_length(caption) <= 5000),
  yt_title text not null default '' check (char_length(yt_title) <= 100),
  services text[] not null default '{}',
  tries integer not null default 0,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (day, hm, line, form)
);
create index if not exists auto_slots_studio_idx on public.auto_slots (studio_id);
create index if not exists auto_slots_job_idx on public.auto_slots (job_id);
create index if not exists auto_slots_review_idx on public.auto_slots (review_id);
create index if not exists auto_slots_approved_by_idx on public.auto_slots (approved_by);
create index if not exists auto_slots_due_idx on public.auto_slots (day, hm) where status in ('승인', '올리는 중');

-- 팝업 키비주얼을 써도 된다는 답을 받은 곳. 연락처와 답장 내용은 적지 않는다
create table if not exists public.auto_permits (
  slug text primary key check (char_length(slug) <= 200),
  title text not null default '' check (char_length(title) <= 200),
  ok boolean not null,
  by_id uuid references public.profiles (id) on delete set null,
  at timestamptz not null default now()
);
create index if not exists auto_permits_by_idx on public.auto_permits (by_id);
-- 이번에 후보로 본 팝업 (허락 표시를 누를 목록)
create table if not exists public.auto_popups (
  slug text primary key,
  title text not null,
  region text not null default '',
  start_on date not null,
  end_on date not null,
  seen_at timestamptz not null default now()
);

alter table public.auto_slots enable row level security;
alter table public.auto_permits enable row level security;
alter table public.auto_popups enable row level security;
revoke all on table public.auto_slots, public.auto_permits, public.auto_popups from public, anon, authenticated;
grant select on table public.auto_slots, public.auto_permits, public.auto_popups to authenticated;
grant all on table public.auto_slots, public.auto_permits, public.auto_popups to service_role;
drop policy if exists auto_slots_read on public.auto_slots;
create policy auto_slots_read on public.auto_slots for select to authenticated using ((select public.is_active_member()));
drop policy if exists auto_permits_read on public.auto_permits;
create policy auto_permits_read on public.auto_permits for select to authenticated using ((select public.is_active_member()));
drop policy if exists auto_popups_read on public.auto_popups;
create policy auto_popups_read on public.auto_popups for select to authenticated using ((select public.is_active_member()));

create or replace function public.auto_week_on(p_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (value ->> p_kind)::boolean from public.app_settings where key = 'auto_week'), false)
$$;
create or replace function public.auto_week_desk()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select public.is_active_member()) then jsonb_build_object('make', public.auto_week_on('make'), 'publish', public.auto_week_on('publish'),
    'admin', (select public.is_admin()), 'reviewer', private.review_is_reviewer((select auth.uid()))) end
$$;
create or replace function public.auto_week_switch(p_make boolean, p_publish boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and active and not coalesce(is_agent, false)) then raise exception '관리자만 켜고 끌 수 있습니다.' using errcode = '42501'; end if;
  insert into public.app_settings (key, value, updated_at) values ('auto_week', jsonb_build_object('make', coalesce(p_make, false), 'publish', coalesce(p_publish, false), 'by', (select auth.uid()), 'at', now()), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
create or replace function public.auto_permit_set(p_slug text, p_title text, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.is_active_member()) or exists (select 1 from public.profiles where id = (select auth.uid()) and coalesce(is_agent, false)) then raise exception '팀원만 표시할 수 있습니다.' using errcode = '42501'; end if;
  insert into public.auto_permits (slug, title, ok, by_id, at) values (p_slug, left(coalesce(p_title, ''), 200), coalesce(p_ok, false), (select auth.uid()), now())
  on conflict (slug) do update set ok = excluded.ok, title = excluded.title, by_id = excluded.by_id, at = now();
  -- 이 팝업을 기다리던 자리는 다음 차례에 바로 다시 만든다
  update public.auto_slots set tried_at = null where line in ('tour', 'curation') and status = '자료 기다림';
end $$;

-- 서버가 이번에 채울 자리를 가져간다. 자료를 못 찾은 자리는 3시간마다, 순례는 올리는 날 아침에 혼잡도를 받으러 다시
create or replace function public.auto_slots_take(p_rows jsonb, p_n integer default 4)
returns setof public.auto_slots language plpgsql security definer set search_path = '' as $$
declare v_now timestamp := now() at time zone 'Asia/Seoul';
begin
  insert into public.auto_slots (day, hm, line, form)
    select (x ->> 'day')::date, x ->> 'hm', x ->> 'line', coalesce(x ->> 'form', '') from jsonb_array_elements(p_rows) x
    where (x ->> 'day')::date > v_now::date on conflict (day, hm, line, form) do nothing;
  -- 만들다 멈춘 것은 다시, 맥이 끝낸 릴스는 확인으로
  update public.auto_slots set status = '자료 기다림', updated_at = now() where status = '만드는 중' and job_id is null and tried_at < now() - interval '15 minutes';
  update public.auto_slots s set status = case when j.status = '완료' then '확인 대기' else '실패' end, wait = case when j.status = '완료' then '{}'::text[] else array['릴스를 만들지 못했습니다'] end, updated_at = now()
    from public.video_edit_jobs j where j.id = s.job_id and s.status = '만드는 중' and (j.status in ('완료', '실패', '취소') or j.removed_at is not null);
  return query with pick as (
    select id from public.auto_slots where status = '자료 기다림' and day between v_now::date and v_now::date + 13
      and (tried_at is null or tried_at < now() - interval '3 hours' or (line = 'tour' and day = v_now::date and extract(hour from v_now) >= 9 and tried_at < now() - interval '10 minutes'))
    order by day, hm, line, form limit least(greatest(p_n, 1), 8) for update skip locked)
  update public.auto_slots s set status = '만드는 중', tried_at = now(), updated_at = now() from pick where s.id = pick.id returning s.*;
end $$;

-- 검수자가 완성본을 보고 누른 것만. 검수함에서 승인된 그 콘텐츠여야 한다
create or replace function public.auto_slot_approve(p_id uuid, p_review uuid, p_caption text, p_title text, p_services text[])
returns void language plpgsql security definer set search_path = '' as $$
declare s public.auto_slots; r public.content_reviews; v_now timestamp := now() at time zone 'Asia/Seoul';
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '검수자만 배포할 수 있습니다.' using errcode = '42501'; end if;
  select * into s from public.auto_slots where id = p_id for update;
  if s.id is null or s.status not in ('확인 대기', '실패') then raise exception '이미 정했거나 아직 준비되지 않은 자리입니다. 새로고침해 주세요.' using errcode = '55000'; end if;
  if s.day < v_now::date then raise exception '날짜가 지난 자리입니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_review and removed_at is null;
  if r.id is null or r.status <> '승인' or not (r.reel_job_id is not distinct from s.job_id and s.job_id is not null
      or exists (select 1 from public.studio_items i where i.id = s.studio_id and i.review_id = r.id)) then raise exception '검수에서 승인된 이 콘텐츠만 배포할 수 있습니다.' using errcode = '22023'; end if;
  if exists (select 1 from public.reel_posts p where p.review_id = r.id and p.status <> '실패') then raise exception '이미 올렸거나 올리는 중인 콘텐츠입니다.' using errcode = '23505'; end if;
  if coalesce(cardinality(p_services), 0) = 0 or not p_services <@ array['instagram', 'youtube', 'tiktok'] or (r.kind = '피드' and p_services <> array['instagram']) then raise exception '올릴 채널을 확인해 주세요.' using errcode = '22023'; end if;
  update public.auto_slots set status = '승인', review_id = r.id, caption = left(coalesce(p_caption, ''), 5000), yt_title = left(coalesce(p_title, ''), 100), services = p_services, tries = 0, wait = '{}',
    approved_by = (select auth.uid()), approved_at = now(), updated_at = now() where id = p_id;
end $$;
-- 올라가기 전에는 언제든 멈춘다. 쉼은 그 자리를 비우는 것
create or replace function public.auto_slot_set(p_id uuid, p_to text)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.auto_slots;
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '검수자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  select * into s from public.auto_slots where id = p_id for update;
  if p_to = '멈춤' and s.status = '승인' then update public.auto_slots set status = '확인 대기', approved_by = null, approved_at = null, updated_at = now() where id = p_id;
  elsif p_to = '쉼' and s.status in ('자료 기다림', '확인 대기', '실패') then update public.auto_slots set status = '쉼', updated_at = now() where id = p_id;
  elsif p_to = '다시' and s.status in ('쉼', '실패') then update public.auto_slots set status = case when s.studio_id is null and s.job_id is null or s.wait <> '{}' then '자료 기다림' else '확인 대기' end, tried_at = null, updated_at = now() where id = p_id;
  else raise exception '지금은 바꿀 수 없습니다. 새로고침해 주세요.' using errcode = '55000'; end if;
end $$;

-- 시각이 된 승인 자리를 한 번만 가져간다. 그날 안, 10시부터 22시 전까지만
create or replace function public.auto_slots_due()
returns setof public.auto_slots language plpgsql security definer set search_path = '' as $$
declare v_now timestamp := now() at time zone 'Asia/Seoul';
begin
  -- 맡긴 것의 결과는 배포 기록(reel_posts)을 그대로 따른다. 기록조차 없이 멈췄으면 사람이 확인
  update public.auto_slots s set status = p.st, wait = p.why, updated_at = now() from (
    select a.id, case when bool_or(r.status = '확인 필요') then '확인 필요' when bool_or(r.status = '실패') then '실패' else '올림' end st,
      coalesce(array_agg(r.service || ': ' || left(coalesce(r.error, r.status), 200)) filter (where r.status in ('실패', '확인 필요')), '{}') why
      from public.auto_slots a join public.reel_posts r on r.review_id = a.review_id and r.created_at >= a.updated_at
      where a.status = '올리는 중' group by a.id having not bool_or(r.status in ('준비', '올리는 중', '예약'))) p where s.id = p.id;
  update public.auto_slots s set status = '확인 필요', wait = array['올라갔는지 알 수 없습니다. 채널에서 확인해 주세요'], updated_at = now()
    where s.status = '올리는 중' and s.updated_at < now() - interval '15 minutes' and not exists (select 1 from public.reel_posts r where r.review_id = s.review_id and r.created_at >= s.updated_at);
  if not public.auto_week_on('publish') or extract(hour from v_now) not between 10 and 21 then return; end if;
  return query with pick as (
    select id from public.auto_slots where status = '승인' and day = v_now::date and hm <= to_char(v_now, 'HH24:MI') and updated_at < now() - interval '1 minute' order by hm, form limit 1 for update skip locked)
  update public.auto_slots s set status = '올리는 중', tries = s.tries + 1, updated_at = now() from pick where s.id = pick.id returning s.*;
end $$;
-- 시작도 못 했을 때. 드라이브에 원본이 아직이면 다시 기다린다(그 밖의 실패는 사람이 봄)
create or replace function public.auto_slot_fail(p_id uuid, p_error text)
returns void language sql security definer set search_path = '' as $$
  update public.auto_slots set status = case when p_error like '%10분쯤 뒤%' and tries < 12 then '승인' else '실패' end,
    wait = array[left(p_error, 300)], updated_at = now() where id = p_id and status = '올리는 중'
$$;

create or replace function private.auto_week_call(p_fn text, p_action text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/' || p_fn,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key), body := jsonb_build_object('action', p_action), timeout_milliseconds := 60000);
end $$;
create or replace function private.auto_week_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
begin
  if not public.auto_week_on('make') or not private.db_calm() then return null; end if;
  return private.auto_week_call('auto-make', 'tick');
end $$;
create or replace function private.auto_publish_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_now timestamp := now() at time zone 'Asia/Seoul';
begin
  if not public.auto_week_on('publish') or not exists (select 1 from public.auto_slots where status = '올리는 중' or (status = '승인' and day = v_now::date and hm <= to_char(v_now, 'HH24:MI'))) then return null; end if;
  return private.auto_week_call('reel-publish', 'due');
end $$;
-- 하루 한 번, 오늘과 내일 올릴 것 가운데 아직 안 본 것이 있으면 검수자에게
create or replace function private.auto_week_tell()
returns void language sql security definer set search_path = '' as $$
  select public.notify(p.id, '승인', '내일까지 올릴 콘텐츠를 확인해 주세요', n || '편이 기다립니다. 보고 한 번 누르면 정한 시각에 올라갑니다.', '/review?s=make')
    from (select count(*) n from public.auto_slots where status = '확인 대기' and day between (now() at time zone 'Asia/Seoul')::date and (now() at time zone 'Asia/Seoul')::date + 1) c
    join public.profiles p on c.n > 0 and p.active and not coalesce(p.is_agent, false) and p.id = any (coalesce((select reviewers from public.content_review_roles limit 1), '{}'))
$$;

revoke all on function public.auto_week_on(text), public.auto_week_desk(), public.auto_week_switch(boolean, boolean), public.auto_permit_set(text, text, boolean), public.auto_slots_take(jsonb, integer),
  public.auto_slot_approve(uuid, uuid, text, text, text[]), public.auto_slot_set(uuid, text), public.auto_slots_due(), public.auto_slot_fail(uuid, text),
  private.auto_week_call(text, text), private.auto_week_tick(), private.auto_publish_tick(), private.auto_week_tell() from public, anon, authenticated;
grant execute on function public.auto_week_desk(), public.auto_week_switch(boolean, boolean), public.auto_permit_set(text, text, boolean), public.auto_slot_approve(uuid, uuid, text, text, text[]), public.auto_slot_set(uuid, text) to authenticated;
grant execute on function public.auto_week_on(text), public.auto_slots_take(jsonb, integer), public.auto_slots_due(), public.auto_slot_fail(uuid, text) to service_role;

select cron.schedule('auto_week_make', '7,22,37,52 0-12,22,23 * * *', 'select private.auto_week_tick()');
select cron.schedule('auto_week_publish', '*/5 1-12 * * *', 'select private.auto_publish_tick()');
select cron.schedule('auto_week_tell', '40 0 * * *', 'select private.auto_week_tell()');
notify pgrst, 'reload schema';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('auto-week', '마케팅', 'PC', '대표', '저절로 만든 콘텐츠를 한 번 눌러 배포하기',
   E'콘텐츠 제작실 › 제작을 엽니다.\n''확인 대기'' 카드를 눌러 모든 장을 봅니다.\n''확인하고 배포''를 누릅니다.\n적힌 시각이 지난 뒤 채널을 봅니다.',
   '정한 시각에 한 번만 올라가고 카드가 ''올림''으로 바뀝니다.', '/review?s=make', '2026-12-26', 1320)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
