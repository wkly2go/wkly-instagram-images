-- 아티스트 일정 모으기 (2027-01-02 대표 '제작실에 각 엔터테인먼트 회사의 아티스트 스케줄과 펜클럽의 아트스트 스케줄을 취합해서 취제 일정 짜는 기능을 추가해줘'
--   · '아트스트 종류에 따라 구분해주고 스포츠 스타일정도 추가해서 구분해줘 소속사도 구분하고')
--  star_sources 모으는 곳 · star_people 인물(종류와 소속사) · star_events 모은 일정. 읽기 규칙은 함수 artist-schedule/rules.ts
--  취재 일정(news_events)은 사람이 골라 넣을 때만 생긴다. 같은 번호(id)를 써서 두 번 들어가지 않는다 — 저절로 넣는 길을 만들지 말 것
--  모으지 못한 날에도 앞서 모은 일정은 그대로 두고, 그곳에 까닭(note)만 적는다. AI 를 쓰지 않는다
create table if not exists public.star_sources (
  id text primary key default gen_random_uuid()::text,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  url text not null unique check (url ~ '^https://' and char_length(url) <= 500),
  link text not null default '' check (link = '' or link ~ '^https://'),
  about text not null default '' check (char_length(about) <= 300),
  parser text not null check (parser in ('kpopcal', 'yg', 'bighit', 'ics')),
  owner text not null check (owner in ('공식', '모음', '팬')),
  kind text not null default '아이돌' check (kind in ('아이돌', '솔로 가수', '배우', '스포츠 스타', '내한 아티스트', '그 밖')),
  who text not null default '' check (char_length(who) <= 80),
  agency text not null default '' check (char_length(agency) <= 80),
  sport text not null default '' check (char_length(sport) <= 40),
  enabled boolean not null default true,
  checked_at timestamptz, ok_at timestamptz, count int, note text not null default '',
  created_by uuid, created_at timestamptz not null default now()
);
create table if not exists public.star_people (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  alt text not null default '' check (char_length(alt) <= 120),
  kind text not null check (kind in ('아이돌', '솔로 가수', '배우', '스포츠 스타', '내한 아티스트', '그 밖')),
  agency text not null default '' check (char_length(agency) <= 80),
  sport text not null default '' check (char_length(sport) <= 40),
  active boolean not null default true,
  by_hand boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (name, sport)
);
create table if not exists public.star_events (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references public.star_sources(id) on delete cascade,
  uid text not null, who text not null default '', kind text not null, agency text not null default '', sport text not null default '',
  cat text not null, title text not null, starts_on date not null, ends_on date not null check (ends_on >= starts_on), time text not null default '',
  place text not null default '', home boolean, detail text not null default '', url text not null default '',
  hidden boolean not null default false, changed_at timestamptz, gone_at timestamptz, seen_at timestamptz not null default now(),
  unique (source_id, uid)
);
create index if not exists star_events_day on public.star_events (starts_on);

do $$ declare t text; begin
  foreach t in array array['star_sources', 'star_people', 'star_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated, service_role', t);
    execute format('drop policy if exists star_read on public.%I', t);
    execute format('create policy star_read on public.%I for select to authenticated using ((select public.news_member()))', t);
  end loop;
end $$;

-- ── 화면에서 더하고 빼기
create or replace function public.star_source_save(p jsonb)
returns public.star_sources language plpgsql security definer set search_path = '' as $$
declare r public.star_sources;
begin
  if not public.news_member() then raise exception '제작 담당자와 검수자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  if p ? 'id' then
    update public.star_sources set enabled = (p ->> 'enabled')::boolean where id = p ->> 'id' returning * into r;
    if not found then raise exception '모으는 곳을 찾지 못했습니다. 새로 불러와 주세요.'; end if;
    return r;
  end if;
  if (select count(*) from public.star_sources) >= 60 then raise exception '모으는 곳은 60곳까지 둘 수 있습니다.'; end if;
  insert into public.star_sources (name, url, parser, owner, kind, who, agency, sport, about, created_by)
  values (btrim(p ->> 'name'), btrim(p ->> 'url'), 'ics', p ->> 'owner', p ->> 'kind', btrim(coalesce(p ->> 'who', '')), btrim(coalesce(p ->> 'agency', '')), btrim(coalesce(p ->> 'sport', '')), '화면에서 더한 곳', auth.uid())
  on conflict (url) do nothing returning * into r;
  if not found then raise exception '이미 모으고 있는 주소입니다.'; end if;
  return r;
end $$;

create or replace function public.star_person_save(p jsonb)
returns public.star_people language plpgsql security definer set search_path = '' as $$
declare r public.star_people; v_id uuid := nullif(p ->> 'id', '')::uuid;
begin
  if not public.news_member() then raise exception '제작 담당자와 검수자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  if v_id is null and (select count(*) from public.star_people) >= 1000 then raise exception '인물은 1,000명까지 둘 수 있습니다.'; end if;
  insert into public.star_people as q (id, name, alt, kind, agency, sport, active, by_hand)
  values (coalesce(v_id, gen_random_uuid()), btrim(p ->> 'name'), btrim(coalesce(p ->> 'alt', '')), p ->> 'kind', btrim(coalesce(p ->> 'agency', '')), btrim(coalesce(p ->> 'sport', '')), coalesce((p ->> 'active')::boolean, true), true)
  on conflict (id) do update set name = excluded.name, alt = excluded.alt, kind = excluded.kind, agency = excluded.agency, sport = excluded.sport, active = excluded.active, by_hand = true, updated_at = now()
  returning * into r;
  return r;
exception when unique_violation then raise exception '이미 있는 이름입니다.';
end $$;

create or replace function public.star_event_hide(p_ids uuid[], p_hidden boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.news_member() then raise exception '제작 담당자와 검수자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  update public.star_events set hidden = p_hidden where id = any (p_ids);
end $$;

-- ── 서버 함수가 쓰는 것
/** 이번에 읽을 곳. 8분 안에 본 곳은 다시 두드리지 않는다 */
create or replace function public.star_take()
returns setof public.star_sources language sql security definer set search_path = '' as $$
  update public.star_sources set checked_at = now() where enabled and (checked_at is null or checked_at < now() - interval '8 minutes') returning *
$$;
create or replace function public.star_fail(p_id text, p_note text)
returns void language sql security definer set search_path = '' as $$
  update public.star_sources set note = left(p_note, 200) where id = p_id
$$;
create or replace function public.star_put(p_id text, p_events jsonb, p_people jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date; v_n int := jsonb_array_length(p_events); v_last date;
begin
  -- 여러 건 있던 곳이 갑자기 비면 사이트가 바뀐 것으로 보고 지우지 않는다
  if v_n = 0 and (select count(*) from public.star_events where source_id = p_id and gone_at is null and ends_on >= v_today) >= 3 then
    update public.star_sources set note = '갑자기 일정이 하나도 보이지 않아 앞서 모은 것을 그대로 두었습니다.' where id = p_id; return 0;
  end if;
  insert into public.star_events as q (source_id, uid, who, kind, agency, sport, cat, title, starts_on, ends_on, time, place, home, detail, url)
  select p_id, e.uid, e.who, e.kind, e.agency, e.sport, e.cat, e.title, e.starts_on, e.ends_on, e.time, e.place, e.home, e.detail, e.url
    from jsonb_populate_recordset(null::public.star_events, p_events) e
  on conflict (source_id, uid) do update set who = excluded.who, kind = excluded.kind, agency = excluded.agency, sport = excluded.sport, cat = excluded.cat, title = excluded.title,
    starts_on = excluded.starts_on, ends_on = excluded.ends_on, time = excluded.time, place = excluded.place, home = excluded.home, detail = excluded.detail, url = excluded.url, gone_at = null, seen_at = now(),
    changed_at = case when (q.starts_on, q.ends_on, q.time) is distinct from (excluded.starts_on, excluded.ends_on, excluded.time) then now() else q.changed_at end;
  select max(starts_on) into v_last from jsonb_populate_recordset(null::public.star_events, p_events);
  update public.star_events q set gone_at = now() where q.source_id = p_id and q.gone_at is null and q.ends_on >= v_today and q.starts_on <= coalesce(v_last, q.starts_on)
    and not exists (select from jsonb_array_elements(p_events) e where e ->> 'uid' = q.uid);
  -- 지난 것은 두 달 뒤 정리한다. 취재 일정에 넣은 것은 남긴다
  delete from public.star_events q where q.source_id = p_id and q.ends_on < v_today - 60 and not exists (select from public.news_events n where n.id = q.id);
  insert into public.star_people as q (name, alt, kind, agency, sport)
  select distinct on (x.name, x.sport) x.name, x.alt, x.kind, x.agency, x.sport from jsonb_populate_recordset(null::public.star_people, p_people) x
  on conflict (name, sport) do update set alt = excluded.alt, kind = excluded.kind, agency = excluded.agency, updated_at = now()
    where not q.by_hand and (q.alt, q.kind, q.agency) is distinct from (excluded.alt, excluded.kind, excluded.agency);
  update public.star_sources set ok_at = now(), count = v_n, note = '' where id = p_id;
  return v_n;
end $$;

create or replace function private.star_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
begin
  if not private.db_calm() then return null; end if;
  return private.auto_week_call('artist-schedule', 'tick');
end $$;

revoke all on function public.star_source_save(jsonb), public.star_person_save(jsonb), public.star_event_hide(uuid[], boolean), public.star_take(), public.star_fail(text, text), public.star_put(text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function private.star_tick() from public, anon, authenticated;
grant execute on function public.star_source_save(jsonb), public.star_person_save(jsonb), public.star_event_hide(uuid[], boolean) to authenticated;
grant execute on function public.star_take(), public.star_fail(text, text), public.star_put(text, jsonb, jsonb) to service_role;

-- ── 처음 모으는 곳. 2027-01-02 에 주소 · 이용 조건 · robots.txt 를 직접 확인한 곳만
insert into public.star_sources (id, name, url, link, about, parser, owner, kind, who, agency, sport) values
  ('kpopcal', 'K-pop Calendar', 'https://kpopcal.com/api/events.json', 'https://kpopcal.com', '소속사 발표와 기사를 모은 공개 자료 (CC BY 4.0, 출처를 적고 씀). 가수 56팀과 드라마, 영화', 'kpopcal', '모음', '아이돌', '', '', ''),
  ('yg-babymonster', 'YG 공식, 베이비몬스터', 'https://ygfamily.com/ko/artists/babymonster/schedule', 'https://ygfamily.com/ko/artists/babymonster/schedule', '소속사 홈페이지의 이달 일정', 'yg', '공식', '아이돌', '베이비몬스터', 'YG엔터테인먼트', ''),
  ('yg-winner', 'YG 공식, 위너', 'https://ygfamily.com/ko/artists/winner/schedule', 'https://ygfamily.com/ko/artists/winner/schedule', '소속사 홈페이지의 이달 일정', 'yg', '공식', '아이돌', '위너', 'YG엔터테인먼트', ''),
  ('yg-akmu', 'YG 공식, 악뮤', 'https://ygfamily.com/ko/artists/akmu/schedule', 'https://ygfamily.com/ko/artists/akmu/schedule', '소속사 홈페이지의 이달 일정', 'yg', '공식', '아이돌', '악뮤', 'YG엔터테인먼트', ''),
  ('yg-eunjiwon', 'YG 공식, 은지원', 'https://ygfamily.com/ko/artists/eun-jiwon/schedule', 'https://ygfamily.com/ko/artists/eun-jiwon/schedule', '소속사 홈페이지의 이달 일정', 'yg', '공식', '솔로 가수', '은지원', 'YG엔터테인먼트', ''),
  ('bh-bts', '빅히트 공식, 방탄소년단', 'https://ibighit.com/ko/bts/tour/', 'https://ibighit.com/ko/bts/tour/', '소속사 홈페이지의 투어 일정', 'bighit', '공식', '아이돌', '방탄소년단', '빅히트 뮤직 (하이브)', ''),
  ('bh-txt', '빅히트 공식, 투모로우바이투게더', 'https://ibighit.com/ko/txt/tour/', 'https://ibighit.com/ko/txt/tour/', '소속사 홈페이지의 투어 일정', 'bighit', '공식', '아이돌', '투모로우바이투게더', '빅히트 뮤직 (하이브)', ''),
  ('bh-cortis', '빅히트 공식, 코르티스', 'https://ibighit.com/ko/cortis/tour/', 'https://ibighit.com/ko/cortis/tour/', '소속사 홈페이지의 투어 일정', 'bighit', '공식', '아이돌', '코르티스', '빅히트 뮤직 (하이브)', ''),
  ('fan-rescene', '리센느 팬 캘린더', 'https://rescene.love/api/schedule.ics', 'https://rescene.love', '팬이 만든 일정. 공식 공지와 함께 확인', 'ics', '팬', '아이돌', '리센느', '', ''),
  ('fan-visit', '내한 공연 팬 캘린더', 'https://usagipalette.com/api/calendar/feed', 'https://usagipalette.com/calendar', '일본 가수와 성우의 내한 공연을 팬이 모은 일정', 'ics', '팬', '내한 아티스트', '', '', ''),
  ('kbo', '프로야구 전 경기', 'https://kbo.elezy.com/schedule/ALL', 'https://www.koreabaseball.com/Schedule/Schedule.aspx', '개인이 만든 구독 캘린더. 우천 취소와 변경은 KBO에서 확인', 'ics', '팬', '스포츠 스타', '', '', '야구'),
  ('kleague1', 'K리그1 전 경기', 'https://kleague.lazydesk.studio/k1.ics', 'https://www.kleague.com/schedule.do', '개인이 만든 구독 캘린더. 새 시즌은 발표 뒤에 올라옴', 'ics', '팬', '스포츠 스타', '', '', '축구'),
  ('vleague-men', 'V리그 남자부', 'https://2627-vleague-calenda-web-bytr.netlify.app/men-all.ics', 'https://www.kovo.co.kr', '팬이 만든 캘린더. 지금은 OK저축은행과 우리카드의 경기만 있음', 'ics', '팬', '스포츠 스타', '', '', '배구'),
  ('lck', 'LCK (리그 오브 레전드)', 'https://hh-io.github.io/lol-esports-calendar/dist/ko/lck.ics', 'https://lolesports.com/ko-KR/leagues/lck', '팬이 만든 구독 캘린더. 새 시즌은 발표 뒤에 올라옴', 'ics', '팬', '스포츠 스타', '', '', 'e스포츠')
on conflict do nothing;

-- 처음 인물. 2026년 12월 보도로 지금 소속을 확인한 사람만 (가수는 모을 때 저절로 들어옴)
insert into public.star_people (name, alt, kind, agency, sport) values
  ('김도영', '', '스포츠 스타', 'KIA', '야구'), ('홍창기', '', '스포츠 스타', 'KIA', '야구'), ('구자욱', '', '스포츠 스타', 'SSG', '야구'), ('김호령', '', '스포츠 스타', '키움', '야구'),
  ('페이커', 'Faker', '스포츠 스타', 'T1', 'e스포츠'), ('제우스', 'Zeus', '스포츠 스타', 'T1', 'e스포츠'), ('오너', 'Oner', '스포츠 스타', 'T1', 'e스포츠'), ('페이즈', 'Peyz', '스포츠 스타', 'T1', 'e스포츠'), ('케리아', 'Keria', '스포츠 스타', 'T1', 'e스포츠'),
  ('기인', 'Kiin', '스포츠 스타', '한화생명', 'e스포츠'), ('캐니언', 'Canyon', '스포츠 스타', '한화생명', 'e스포츠'), ('제카', 'Zeka', '스포츠 스타', '한화생명', 'e스포츠'), ('구마유시', 'Gumayusi', '스포츠 스타', '한화생명', 'e스포츠'),
  ('쵸비', 'Chovy', '스포츠 스타', '젠지', 'e스포츠'), ('룰러', 'Ruler', '스포츠 스타', '젠지', 'e스포츠'), ('쇼메이커', 'ShowMaker', '스포츠 스타', 'DK', 'e스포츠'), ('바이퍼', 'Viper', '스포츠 스타', 'DRX', 'e스포츠'),
  ('김선호', '', '배우', '판타지오', ''), ('수지', '', '배우', '매니지먼트 숲', ''), ('이준혁', '', '배우', '에이스팩토리', ''), ('김혜윤', '', '배우', '아티스트컴퍼니', '')
on conflict do nothing;

-- 매일 06:40(한국)
select cron.schedule('artist_schedule', '40 21 * * *', 'select private.star_tick()');
notify pgrst, 'reload schema';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('artist-schedule-plan', '마케팅', 'PC', '제작 담당자', '아티스트 일정을 골라 취재 일정에 넣기',
   E'콘텐츠 제작실 › 취재·기사 › ''아티스트 일정''을 엽니다.\n일정 두 건에서 ''고르기''를 누릅니다.\n오른쪽에서 날짜와 시각을 보고 ''취재 일정에 넣기''를 누릅니다.\n''취재 일정'' 탭을 엽니다.',
   '고른 두 건이 취재 일정에 ''미확정''으로 보이고, 아티스트 일정에는 ''넣음''으로 표시됩니다.', '/review?s=news&view=artists', '2027-01-02', 1420)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
