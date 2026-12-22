-- 팀 투표 (2026-12-22 대표 '팀원들과 투표할 수 있게 인트라넷에 투표환경을 만들어' · 첫 투표 = 캐릭터 이름)
-- 표 셋은 화면에서 직접 읽거나 쓰지 못하고(정책 없음 · 권한 없음) 아래 함수로만 다룬다 — 누가 무엇을 골랐는지 아무에게도 보내지 않으려고.
-- 결과(표 수)는 투표한 뒤나 마감 뒤에만. '준비' 동안에는 관리자에게만 보이고, 관리자가 화면에서 '투표 열기'를 눌러야 팀원에게 보인다.

create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  title text not null,
  description text,
  image text,
  status text not null default '준비',
  closes_at timestamptz,
  max_choices integer not null default 3,
  max_adds integer not null default 2,
  created_at timestamptz not null default now(),
  constraint polls_status_check check (status in ('준비', '진행', '마감')),
  constraint polls_close_check check (status = '준비' or closes_at is not null),
  constraint polls_choices_check check (max_choices between 1 and 10 and max_adds between 0 and 10),
  constraint polls_text_check check (char_length(title) between 1 and 60 and char_length(coalesce(description, '')) <= 300),
  constraint polls_image_check check (image is null or (char_length(image) <= 400000 and image ~ '^(/[a-z0-9]|data:image/(png|jpeg|webp);base64,)'))
);

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id) on delete cascade,
  name text not null,
  name_en text,
  note text,
  image text,
  sort integer not null default 0,
  hidden boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint poll_options_text_check check (char_length(name) between 1 and 20 and char_length(coalesce(name_en, '')) <= 20 and char_length(coalesce(note, '')) <= 80),
  constraint poll_options_image_check check (image is null or (char_length(image) <= 400000 and image ~ '^(/[a-z0-9]|data:image/(png|jpeg|webp);base64,)')),
  unique (poll_id, id)
);
create unique index if not exists poll_options_name_key on public.poll_options (poll_id, lower(name)) where not hidden;
create index if not exists poll_options_created_by_idx on public.poll_options (created_by);

create table if not exists public.poll_votes (
  poll_id uuid not null,
  option_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id, option_id),
  foreign key (poll_id, option_id) references public.poll_options (poll_id, id) on delete cascade
);
create index if not exists poll_votes_option_idx on public.poll_votes (poll_id, option_id);
create index if not exists poll_votes_user_idx on public.poll_votes (user_id);

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
revoke all on table public.polls, public.poll_options, public.poll_votes from anon, authenticated;

-- 지금 투표 하나 (가장 최근 것). p_light = 홈 한 줄용 (후보 · 그림 없이)
create or replace function public.poll_current(p_light boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_admin boolean := public.is_admin();
  p public.polls;
  v_status text;
  v_mine jsonb;
  v_show boolean;
begin
  if not public.is_active_member() then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  select * into p from public.polls x where x.status <> '준비' or v_admin order by x.created_at desc limit 1;
  if not found then return null; end if;
  v_status := case when p.status = '진행' and p.closes_at <= now() then '마감' else p.status end;
  select coalesce(jsonb_agg(v.option_id), '[]'::jsonb) into v_mine
    from public.poll_votes v join public.poll_options o on o.id = v.option_id and not o.hidden
   where v.poll_id = p.id and v.user_id = v_me;
  v_show := v_status = '마감' or jsonb_array_length(v_mine) > 0;
  return jsonb_build_object(
    'id', p.id, 'title', p.title, 'description', p.description,
    'image', case when p_light then null else p.image end,
    'status', v_status, 'closes_at', p.closes_at, 'max_choices', p.max_choices, 'max_adds', p.max_adds,
    'voters', (select count(distinct v.user_id) from public.poll_votes v join public.poll_options o on o.id = v.option_id and not o.hidden where v.poll_id = p.id),
    'eligible', (select count(*) from public.profiles x where x.active and not x.is_agent),
    'my_votes', v_mine,
    'options', case when p_light then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'name', o.name, 'name_en', o.name_en, 'note', o.note, 'image', o.image,
        'mine', o.created_by is not distinct from v_me, 'hidden', o.hidden,
        'votes', case when v_show then (select count(*) from public.poll_votes v where v.poll_id = p.id and v.option_id = o.id) end
      ) order by o.sort, o.created_at)
      from public.poll_options o where o.poll_id = p.id and (v_admin or not o.hidden)), '[]'::jsonb) end
  );
end $$;

-- 투표 (다시 부르면 앞서 고른 것을 바꿈)
create or replace function public.poll_vote(p_poll uuid, p_options uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  p public.polls;
  v_ids uuid[] := array(select distinct x from unnest(p_options) x where x is not null);
begin
  if not exists (select 1 from public.profiles x where x.id = v_me and x.active and not x.is_agent) then
    raise exception '투표할 수 없는 계정입니다.' using errcode = '42501';
  end if;
  -- 같은 사람이 두 기기에서 동시에 눌러도 표 수를 넘지 않게 잠금
  select * into p from public.polls where id = p_poll for update;
  if not found or p.status <> '진행' or p.closes_at <= now() then
    raise exception '지금은 투표할 수 없습니다. 투표가 끝났는지 확인해 주세요.' using errcode = '22023';
  end if;
  if cardinality(v_ids) < 1 or cardinality(v_ids) > p.max_choices then
    raise exception '1개부터 %개까지 고를 수 있습니다.', p.max_choices using errcode = '22023';
  end if;
  if (select count(*) from public.poll_options o where o.poll_id = p_poll and not o.hidden and o.id = any (v_ids)) <> cardinality(v_ids) then
    raise exception '고른 후보 중에 빠진 것이 있습니다. 화면을 다시 열어 골라 주세요.' using errcode = '22023';
  end if;
  delete from public.poll_votes where poll_id = p_poll and user_id = v_me;
  insert into public.poll_votes (poll_id, option_id, user_id) select p_poll, x, v_me from unnest(v_ids) x;
end $$;

-- 후보 더하기 · 고치기. 팀원은 진행 중에 max_adds 개까지 더하기만, 관리자는 마감 전 더하기 + '준비' 동안 고치기(표가 들어온 뒤에는 이름을 못 바꿈)
create or replace function public.poll_option_save(p_poll uuid, p_id uuid, p_name text, p_name_en text, p_note text, p_image text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_admin boolean := public.is_admin();
  p public.polls;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if not exists (select 1 from public.profiles x where x.id = v_me and x.active and not x.is_agent) then
    raise exception '후보를 낼 수 없는 계정입니다.' using errcode = '42501';
  end if;
  select * into p from public.polls where id = p_poll for update;
  if not found or p.status = '마감' or (p.status = '진행' and p.closes_at <= now()) or (p.status = '준비' and not v_admin) then
    raise exception '지금은 후보를 바꿀 수 없습니다.' using errcode = '22023';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 20 then
    raise exception '이름은 1자부터 20자까지 적어 주세요.' using errcode = '22023';
  end if;
  if exists (select 1 from public.poll_options o where o.poll_id = p_poll and not o.hidden and lower(o.name) = lower(v_name) and o.id is distinct from p_id) then
    raise exception '이미 있는 이름입니다.' using errcode = '23505';
  end if;
  if p_id is not null then
    if not v_admin or p.status <> '준비' then
      raise exception '투표를 연 뒤에는 후보를 고칠 수 없습니다.' using errcode = '42501';
    end if;
    update public.poll_options set name = v_name, name_en = nullif(btrim(coalesce(p_name_en, '')), ''), note = nullif(btrim(coalesce(p_note, '')), ''), image = p_image
     where id = p_id and poll_id = p_poll;
    return;
  end if;
  if not v_admin and (select count(*) from public.poll_options o where o.poll_id = p_poll and o.created_by = v_me) >= p.max_adds then
    raise exception '후보는 한 사람이 %개까지 낼 수 있습니다.', p.max_adds using errcode = '22023';
  end if;
  insert into public.poll_options (poll_id, name, name_en, note, image, sort, created_by)
  values (p_poll, v_name, nullif(btrim(coalesce(p_name_en, '')), ''), nullif(btrim(coalesce(p_note, '')), ''), case when v_admin then p_image end,
          (select coalesce(max(o.sort), 0) + 10 from public.poll_options o where o.poll_id = p_poll), v_me);
end $$;

-- 후보 빼기 · 되살리기 (관리자 · 지우지 않고 숨김)
create or replace function public.poll_option_hide(p_id uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 할 수 있습니다.' using errcode = '42501';
  end if;
  update public.poll_options set hidden = coalesce(p_hidden, true) where id = p_id;
exception when unique_violation then
  raise exception '같은 이름의 후보가 이미 있습니다.' using errcode = '23505';
end $$;

-- 제목 · 설명 · 그림 · 고를 수 있는 수 (관리자)
create or replace function public.poll_save(p_poll uuid, p_title text, p_description text, p_image text, p_max integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 할 수 있습니다.' using errcode = '42501';
  end if;
  update public.polls set title = btrim(p_title), description = nullif(btrim(coalesce(p_description, '')), ''), image = p_image,
         -- 고를 수 있는 수는 표가 들어오기 전에만
         max_choices = case when status = '준비' then p_max else max_choices end
   where id = p_poll;
end $$;

-- 열기 · 마감일 바꾸기 (관리자 · 그날 18시까지). 처음 열 때만, 관리자가 고르면 팀원에게 알림 한 통
create or replace function public.poll_open(p_poll uuid, p_close date, p_notify boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  p public.polls;
  v_at timestamptz := (p_close + time '18:00') at time zone 'Asia/Seoul';
  v_user uuid;
begin
  if not public.is_admin() then
    raise exception '관리자만 할 수 있습니다.' using errcode = '42501';
  end if;
  if v_at is null or v_at <= now() then
    raise exception '마감일은 앞으로 올 날짜로 골라 주세요.' using errcode = '22023';
  end if;
  select * into p from public.polls where id = p_poll for update;
  if not found then
    raise exception '투표를 찾지 못했습니다.' using errcode = 'P0002';
  end if;
  if (select count(*) from public.poll_options o where o.poll_id = p_poll and not o.hidden) < 2 then
    raise exception '후보가 2개 이상 있어야 열 수 있습니다.' using errcode = '22023';
  end if;
  update public.polls set status = '진행', closes_at = v_at where id = p_poll;
  if p.status = '준비' and p_notify then
    for v_user in select x.id from public.profiles x where x.active and not x.is_agent and x.id is distinct from (select auth.uid()) loop
      perform public.notify(v_user, '시스템', '투표 · ' || p.title, to_char(p_close, 'FMMM"월 "FMDD"일"') || ' 18시까지 골라 주세요. 누가 골랐는지는 보이지 않습니다.', '/vote');
    end loop;
  end if;
end $$;

-- 지금 마감 (관리자)
create or replace function public.poll_close(p_poll uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 할 수 있습니다.' using errcode = '42501';
  end if;
  update public.polls set status = '마감', closes_at = least(closes_at, now()) where id = p_poll and status = '진행';
end $$;

revoke all on function public.poll_current(boolean), public.poll_vote(uuid, uuid[]), public.poll_option_save(uuid, uuid, text, text, text, text), public.poll_option_hide(uuid, boolean),
  public.poll_save(uuid, text, text, text, integer), public.poll_open(uuid, date, boolean), public.poll_close(uuid) from public, anon;
grant execute on function public.poll_current(boolean), public.poll_vote(uuid, uuid[]), public.poll_option_save(uuid, uuid, text, text, text, text), public.poll_option_hide(uuid, boolean),
  public.poll_save(uuid, text, text, text, integer), public.poll_open(uuid, date, boolean), public.poll_close(uuid) to authenticated;

-- 첫 투표: 캐릭터 이름 ('준비' — 대표가 그림 · 후보를 확인하고 직접 엶). 다시 돌려도 이미 있는 것은 건드리지 않음
with p as (
  insert into public.polls (key, title, description, image)
  values ('mascot-name-2026', '캐릭터 이름 정하기', '더위클리 캐릭터에게 어울리는 이름을 골라 주세요.', '/poll/mascot.webp')
  on conflict (key) do nothing returning id
)
insert into public.poll_options (poll_id, name, name_en, note, sort)
select p.id, o.name, o.name_en, o.note, o.sort from p, (values
  ('콕이', 'KOKI', '핀을 콕 찍고, 갈 만한 팝업을 콕 집어 주는 친구', 10),
  ('두리', 'DURI', '큰 눈으로 새로운 곳을 두리번거리는 친구', 20),
  ('위콕', 'WEKOK', '위클리와 콕을 합친 이름', 30),
  ('눈콕', 'NUNKOK', '큰 눈으로 보고 눈도장을 콕 찍는 친구', 40),
  ('쏙이', 'SSOKI', '마음에 쏙 드는 팝업을 찾아 주는 친구', 50),
  ('마실이', 'MASIL', '동네 마실 가듯 팝업을 보러 다니는 친구', 60),
  ('나들', 'NADEUL', '나들이에서 따온 이름', 70),
  ('주말이', 'JUMARI', '이번 주말 갈 곳을 알려 주는 친구', 80),
  ('금토리', 'GEUMTORI', '금요일과 토요일을 기다리는 친구', 90),
  ('핑핀', 'PINGPIN', '핑크와 핀을 합친 이름', 100),
  ('팝이', 'POPI', '팝업에서 태어난 친구', 110)
) as o (name, name_en, note, sort);

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('team-poll', '알림 · 자동', '휴대폰', '두 사람', '팀 투표를 휴대폰에서 하고 결과가 맞게 세어지는지', E'관리자가 홈의 투표 줄에서 ''투표 열기''를 누릅니다.\n두 사람이 각자 휴대폰 홈에서 ''투표하기''를 눌러 이름을 고르고 투표합니다.\n결과의 참여 인원과 표 수를 봅니다.', '투표하기 전에는 표 수가 안 보이고, 투표한 뒤에는 두 사람의 표가 맞게 세어지며 누가 골랐는지는 안 보입니다.', '/vote', '2026-12-22', 1090)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
