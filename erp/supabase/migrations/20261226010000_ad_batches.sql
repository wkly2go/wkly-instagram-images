-- 이번 주 광고 소재 묶음 (2026-12-25 대표 카드 '시작, 주 1회 승인' · 함수 ad-creative-week · 규칙 rules.ts)
--  금요일에 다음 주에 쓸 소재 초안을 저절로 만들고, 대표가 묶음을 한 번 승인한다. 승인 전에는 어디에도 나가지 않는다
--  여기에 광고를 켜거나 예산을 바꾸는 길을 붙이지 말 것. 처음에는 꺼져 있고 관리자가 제작실 › 광고에서 켠다
create table if not exists public.ad_batches (
  id uuid primary key default gen_random_uuid(),
  -- 소재를 쓰기 시작하는 월요일. 한 주에 한 묶음
  week_on date not null unique check (extract(isodow from week_on) = 1),
  status text not null default '쓰는 중' check (status in ('쓰는 중', '승인 대기', '승인', '돌려보냄', '실패')),
  error text,
  usd numeric(10, 4) not null default 0,
  -- 비어 있으면 저절로 만든 것
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  decide_note text not null default '' check (char_length(decide_note) <= 1000)
);
create index if not exists ad_batches_created_by_idx on public.ad_batches (created_by);
create index if not exists ad_batches_decided_by_idx on public.ad_batches (decided_by);

create table if not exists public.ad_batch_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.ad_batches (id) on delete cascade,
  sort int not null,
  channel text not null check (channel in ('instagram', 'google', 'naver')),
  photo_id uuid not null references public.ad_photos (id),
  title text not null check (char_length(title) between 1 and 80),
  description text not null default '' check (char_length(description) <= 200),
  body text not null default '' check (char_length(body) <= 1000),
  -- 이미지에 얹는 글 (인스타그램만)
  lines text[] not null default '{}',
  landing text not null check (landing ~ '^https://www\.(thewklyn|instagram)\.com/'),
  -- 이렇게 만든 까닭 한 줄
  why text not null default '' check (char_length(why) <= 300),
  -- 승인할 때 고른 것만 true
  picked boolean not null default false,
  unique (batch_id, sort)
);
create index if not exists ad_batch_items_photo_idx on public.ad_batch_items (photo_id);

alter table public.ad_batches enable row level security;
alter table public.ad_batch_items enable row level security;
revoke all on table public.ad_batches, public.ad_batch_items from public, anon, authenticated;
grant select on table public.ad_batches, public.ad_batch_items to authenticated;
grant all on table public.ad_batches, public.ad_batch_items to service_role;
drop policy if exists ad_batches_read on public.ad_batches;
create policy ad_batches_read on public.ad_batches for select to authenticated using ((select public.is_active_member()));
drop policy if exists ad_batch_items_read on public.ad_batch_items;
create policy ad_batch_items_read on public.ad_batch_items for select to authenticated using ((select public.is_active_member()));

create or replace function private.ad_batch_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin' and active and not coalesce(is_agent, false))
$$;
create or replace function public.ad_batch_on()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (value ->> 'on')::boolean from public.app_settings where key = 'ad_creative_week'), false)
$$;
create or replace function public.ad_batch_desk()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select public.is_active_member()) then jsonb_build_object('on', public.ad_batch_on(), 'may', private.ad_batch_admin()) end
$$;
create or replace function public.ad_batch_switch(p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.ad_batch_admin() then raise exception '관리자만 켜고 끌 수 있습니다.' using errcode = '42501'; end if;
  insert into public.app_settings (key, value, updated_at) values ('ad_creative_week', jsonb_build_object('on', coalesce(p_on, false), 'by', (select auth.uid()), 'at', now()), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

-- 묶음 자리를 잡는다. 승인한 주는 다시 만들지 못하고, 돌려보냈거나 실패한 주는 사람이 누를 때만 다시 만든다
create or replace function public.ad_batch_begin(p_week date, p_by uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.ad_batches;
begin
  perform pg_advisory_xact_lock(hashtext('ad_batch_begin'));
  if p_by is null and not public.ad_batch_on() then return jsonb_build_object('why', '자동 만들기가 꺼져 있습니다.'); end if;
  if p_by is not null and not exists (select 1 from public.profiles where id = p_by and role = 'admin' and active and not coalesce(is_agent, false)) then raise exception '관리자만 만들 수 있습니다.' using errcode = '42501'; end if;
  update public.ad_batches set status = '실패', error = '만들다가 멈췄습니다. 다시 눌러 주세요.', updated_at = now() where status = '쓰는 중' and updated_at < now() - interval '15 minutes';
  select * into v from public.ad_batches where week_on = p_week for update;
  if v.id is null then
    insert into public.ad_batches (week_on, created_by) values (p_week, p_by) returning * into v;
    return jsonb_build_object('id', v.id);
  end if;
  if v.status = '쓰는 중' then return jsonb_build_object('why', '만드는 중입니다. 끝날 때까지 기다려 주세요.'); end if;
  if v.status = '승인' then return jsonb_build_object('why', '이미 승인한 주입니다.'); end if;
  if p_by is null and v.status <> '실패' then return jsonb_build_object('why', '이미 만든 주입니다.'); end if;
  delete from public.ad_batch_items where batch_id = v.id;
  update public.ad_batches set status = '쓰는 중', error = null, decided_by = null, decided_at = null, created_by = p_by, updated_at = now() where id = v.id;
  return jsonb_build_object('id', v.id);
end $$;

-- 대표가 한 번에 정한다. 본 소재(p_seen)가 지금 묶음과 같을 때만, 고른 것(p_picks)만 승인
create or replace function public.ad_batch_decide(p_id uuid, p_approve boolean, p_seen uuid[], p_picks uuid[], p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare v public.ad_batches; v_now uuid[];
begin
  if not private.ad_batch_admin() then raise exception '대표만 승인할 수 있습니다.' using errcode = '42501'; end if;
  if p_approve is null then raise exception '승인과 돌려보내기 가운데 하나를 골라 주세요.' using errcode = '22023'; end if;
  select * into v from public.ad_batches where id = p_id for update;
  if v.id is null or v.status <> '승인 대기' then raise exception '이미 정했거나 바뀐 묶음입니다. 새로고침해 주세요.' using errcode = '55000'; end if;
  select array_agg(id order by id) into v_now from public.ad_batch_items where batch_id = p_id;
  if v_now is distinct from (select array_agg(x order by x) from unnest(p_seen) x) then raise exception '보신 뒤에 소재가 바뀌었습니다. 새로고침해 주세요.' using errcode = '55000'; end if;
  if p_approve then
    if coalesce(cardinality(p_picks), 0) = 0 or not p_picks <@ v_now then raise exception '승인할 소재를 하나 넘게 골라 주세요.' using errcode = '22023'; end if;
    if exists (select 1 from public.ad_batch_items i join public.ad_photos p on p.id = i.photo_id where i.id = any (p_picks) and not p.active) then raise exception '쓰지 않기로 한 사진이 들어 있습니다. 그 소재를 빼고 승인해 주세요.' using errcode = '55000'; end if;
    update public.ad_batch_items set picked = id = any (p_picks) where batch_id = p_id;
  end if;
  update public.ad_batches set status = case when p_approve then '승인' else '돌려보냄' end, decided_by = (select auth.uid()), decided_at = now(), decide_note = left(btrim(coalesce(p_note, '')), 1000), updated_at = now() where id = p_id;
end $$;

-- 볼 것이 생기면 대표에게 한 번 알린다
create or replace function private.ad_batch_told()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status <> '쓰는 중' or new.status not in ('승인 대기', '실패') then return null; end if;
  perform public.notify(p.id, '승인', case when new.status = '실패' then '이번 주 광고 소재를 만들지 못했습니다' else '다음 주 광고 소재를 확인해 주세요' end, coalesce(new.error, '한 번 승인하면 됩니다.'), '/review?s=ads')
    from public.profiles p where p.active and not coalesce(p.is_agent, false) and p.role = 'admin' and p.title = '대표';
  return null;
end $$;
drop trigger if exists ad_batch_told on public.ad_batches;
create trigger ad_batch_told after update of status on public.ad_batches for each row execute function private.ad_batch_told();

create or replace function private.ad_batch_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text; v_week date := (date_trunc('week', now() at time zone 'Asia/Seoul') + interval '7 days')::date;
begin
  if not public.ad_batch_on() or exists (select 1 from public.ad_batches where week_on = v_week and status <> '실패') then return null; end if;
  if not private.db_calm() then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/ad-creative-week',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key), body := '{"action":"tick"}'::jsonb, timeout_milliseconds := 60000);
end $$;

revoke all on function private.ad_batch_admin(), public.ad_batch_on(), public.ad_batch_desk(), public.ad_batch_switch(boolean), public.ad_batch_begin(date, uuid),
  public.ad_batch_decide(uuid, boolean, uuid[], uuid[], text), private.ad_batch_told(), private.ad_batch_tick() from public, anon, authenticated;
grant execute on function public.ad_batch_begin(date, uuid) to service_role;
grant execute on function public.ad_batch_desk(), public.ad_batch_switch(boolean), public.ad_batch_decide(uuid, boolean, uuid[], uuid[], text) to authenticated;
-- 금요일 한국 시간 9 · 10 · 11시 10분 (앞에서 만들었으면 그냥 넘어감)
select cron.schedule('ad_creative_week', '10 0-2 * * 5', 'select private.ad_batch_tick()');
notify pgrst, 'reload schema';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('ad-batch', '마케팅', 'PC · 휴대폰', '대표', '이번 주 광고 소재 묶음을 한 번에 승인하기',
   E'콘텐츠 제작실 › 광고를 엽니다.\n''다음 주 광고 소재''에서 소재를 봅니다.\n쓰지 않을 것은 체크를 끕니다.\n''승인''을 누릅니다.',
   '고른 소재만 승인으로 남고, 광고는 저절로 켜지지 않습니다.', '/review?s=ads', '2026-12-26', 1310)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
