-- 인용 관리 (2026-12-26 대표 '이용방법을 찾아서 인트라넷 제작소에 홈페이지 관리 도구를 만들어' · '최대한 많은 매체에 인용될 수 있도록 만들어')
--  콘텐츠 제작실 › 리서치 › 매체 인용 늘리기. 서버 함수 cite-sync 가 매일 09:35 에 ① 홈페이지 합계(AI 에서 온 방문 · 매체에 줄 숫자 · 글 점검)를 받고
--  ② 네이버 기사 검색과 방문 기록에서 더위클리를 적은 듯한 곳을 찾아 '확인 필요'로 넣고 ③ 적어 둔 인용이 아직 살아 있는지 본다
--  매체에 연락 · 메일 · 가입 · 게시하는 길은 없다(사람이 문장을 복사해 직접 보냄)
create table if not exists public.cite_days (
  day date primary key,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  measured_at timestamptz not null default now()
);
create table if not exists public.cite_mentions (
  id uuid primary key default gen_random_uuid(),
  url text not null unique check (url ~ '^https?://' and char_length(url) <= 1000),
  media text not null check (char_length(btrim(media)) between 1 and 80),
  title text check (char_length(title) <= 300),
  abroad boolean not null default false,
  how text check (how in ('링크', '이름만')),
  status text not null default '확인 필요' check (status in ('확인 필요', '인용', '아님')),
  found_by text not null default '직접' check (found_by in ('직접', '기사 검색', '방문 기록')),
  seen_on date,
  alive boolean,
  checked_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists cite_mentions_recheck on public.cite_mentions (checked_at nulls first) where status = '인용';
create table if not exists public.cite_outlets (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 80),
  abroad boolean not null default false,
  lang text not null default 'ko' check (lang in ('ko', 'en', 'ja', 'zh-tw')),
  why text not null default '' check (char_length(why) <= 300),
  proof_url text check (proof_url ~ '^https?://' and char_length(proof_url) <= 1000),
  contact_url text check (contact_url ~ '^https?://' and char_length(contact_url) <= 1000),
  rank smallint not null default 3 check (rank between 1 and 9),
  status text not null default '후보' check (status in ('후보', '보냄', '실림', '보류')),
  sent_on date,
  followed_on date,
  note text check (char_length(note) <= 1000),
  updated_at timestamptz not null default now()
);
comment on table public.cite_mentions is '더위클리를 출처로 적은 바깥 페이지 (서버 함수 cite-sync · 화면에서 직접)';
comment on table public.cite_outlets is '더위클리 숫자를 알릴 매체와 연락 상태 (보내는 것은 사람이)';

alter table public.cite_days enable row level security;
alter table public.cite_mentions enable row level security;
alter table public.cite_outlets enable row level security;
drop policy if exists cite_days_read on public.cite_days;
create policy cite_days_read on public.cite_days for select to authenticated using ((select public.is_active_member()));
do $$
declare t text;
begin
  foreach t in array array['cite_mentions', 'cite_outlets'] loop
    execute format('drop policy if exists %1$s_read on public.%1$s', t);
    execute format('create policy %1$s_read on public.%1$s for select to authenticated using ((select public.is_active_member()))', t);
    execute format('drop policy if exists %1$s_add on public.%1$s', t);
    execute format('create policy %1$s_add on public.%1$s for insert to authenticated with check ((select public.is_active_member()))', t);
    execute format('drop policy if exists %1$s_edit on public.%1$s', t);
    execute format('create policy %1$s_edit on public.%1$s for update to authenticated using ((select public.is_active_member())) with check ((select public.is_active_member()))', t);
  end loop;
end $$;
revoke all on public.cite_days, public.cite_mentions, public.cite_outlets from public, anon, authenticated;
grant select on public.cite_days, public.cite_mentions, public.cite_outlets to authenticated;
grant insert (url, media, title, abroad, how, status, seen_on), update (media, title, abroad, how, status) on public.cite_mentions to authenticated;
grant insert (name, abroad, lang, why, proof_url, contact_url, rank), update (why, contact_url, rank, status, sent_on, followed_on, note, updated_at) on public.cite_outlets to authenticated;
grant select, insert, update on public.cite_days, public.cite_mentions to service_role;

-- 문장에 쓰는 이름 · 자료 페이지 주소 · 설치물 분류 검토를 마쳤는지
create or replace function public.cite_setup(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if not coalesce((select public.is_active_member()), false) then raise exception '팀원만 할 수 있습니다.' using errcode = '42501'; end if;
  if jsonb_typeof(p) <> 'object' or (p - 'name_en' - 'page_url' - 'scenes_ok') <> '{}'::jsonb then raise exception '요청 형식을 확인해 주세요.' using errcode = '22023'; end if;
  if p ? 'name_en' and char_length(btrim(coalesce(p ->> 'name_en', ''))) not between 2 and 40 then raise exception '영문 이름은 2자에서 40자로 적어 주세요.' using errcode = '22023'; end if;
  if coalesce(p ->> 'page_url', '') <> '' and p ->> 'page_url' !~ '^https://www\.thewklyn\.com/' then raise exception '더위클리 홈페이지 주소만 넣을 수 있습니다.' using errcode = '22023'; end if;
  if p ? 'scenes_ok' and jsonb_typeof(p -> 'scenes_ok') <> 'boolean' then raise exception '요청 형식을 확인해 주세요.' using errcode = '22023'; end if;
  insert into public.app_settings as s (key, value) values ('cite_setup', p) on conflict (key) do update set value = s.value || excluded.value returning value into v;
  return v;
end $$;
create or replace function public.cite_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select public.is_active_member()) then jsonb_build_object(
    'setup', coalesce((select value from public.app_settings where key = 'cite_setup'), '{}'::jsonb),
    'info', (select value from public.app_settings where key = 'cite_sync_info')) end
$$;

create or replace function private.cite_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if not private.db_calm() then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/cite-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{"action":"tick"}'::jsonb, timeout_milliseconds := 120000);
end $$;
revoke all on function public.cite_setup(jsonb), public.cite_status() from public, anon, authenticated;
revoke all on function private.cite_tick() from public, anon, authenticated, service_role;
grant execute on function public.cite_setup(jsonb), public.cite_status() to authenticated;
select cron.schedule('cite_sync', '35 0 * * *', 'select private.cite_tick()');

-- 12/26 조사에서 직접 열어 확인한 것
insert into public.cite_mentions (url, media, title, abroad, how, status, seen_on) values
  ('https://www.now-pop.com/en/popups/52f8ec0e-37be-4741-8fd2-31dcb6f14806', 'NOWPOP', '헬로 자두 팝업', true, '링크', '인용', '2026-12-26')
on conflict (url) do nothing;
insert into public.cite_outlets (name, abroad, lang, why, proof_url, contact_url, rank) values
  ('NOWPOP', true, 'en', '이미 더위클리 링크를 출처로 쓰는 4개 언어 팝업 사이트. 이름을 The Weekly 로 적고 있어 바로잡을 것', 'https://www.now-pop.com/en/popups/52f8ec0e-37be-4741-8fd2-31dcb6f14806', null, 1),
  ('Creatrip', true, 'en', '외국인에게 팝업 계정을 추천하는 글이 있으나 더위클리는 없음', 'https://creatrip.com/en/blog/14026', null, 1),
  ('Korea Unlocked', true, 'en', '성수 안내 글에서 팝업 사이트를 추천', 'https://koreaunlocked.com/seongsu-dong-seoul-guide/', null, 1),
  ('CheckmateKorea', true, 'en', '성수 팝업 안내 글에서 팝플리 · 성수야를 추천', 'https://checkmatekorea.com/blog/seongsu-popup-stores-guide/', null, 1),
  ('Travel Trend Hub', true, 'en', '성수 팝업 글에 출처를 여럿 적으나 더위클리는 없음', 'https://traveltrendhub.com/seongsu-popup-stores/', null, 1),
  ('한국경제', false, 'ko', '팝업 리포트 숫자를 기사로 씀', 'https://www.hankyung.com/article/202607070493i', null, 2),
  ('한경비즈니스', false, 'ko', '성수 대관료를 출처 없이 적음. 공간 숫자가 필요한 곳', 'https://magazine.hankyung.com/business/article/202607278449b', null, 2),
  ('아시아경제', false, 'ko', '지역별 팝업 수와 운영 기간을 출처와 함께 씀', 'https://view.asiae.co.kr/article/2025110709204981914', null, 2),
  ('벤처스퀘어', false, 'ko', '팝업 리포트를 기사로 씀', 'https://www.venturesquare.net/1096678', null, 2),
  ('뉴스탭', false, 'ko', '연말 팝업 결산을 기사로 씀', 'https://www.newstap.co.kr/news/articleView.html?idxno=340231', null, 2),
  ('KORIT 일본', true, 'ja', '국내 팝업 리포트를 일본어 기사로 옮김', 'https://www.korit.jp/news/trend/platum-popup-store-sweet-spot-seoul-260709/', null, 2),
  ('KPOP JOURNAL', true, 'ja', '성수 팝업 수와 기간을 직접 셈. 같은 숫자를 줄 수 있음', 'https://www.kpopjournal.tokyo/seongsu-area-guide/', null, 2),
  ('Korea JoongAng Daily', true, 'en', '영어로 서울 문화와 공간을 다룸. 문화부 연락처 공개', null, 'https://www.koreajoongangdaily.com/contact-us', 3)
on conflict (name) do nothing;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('cite-first', '마케팅', 'PC', '관리자', '매체 인용 늘리기에서 주소를 붙여 넣어 기록하기',
   E'콘텐츠 제작실의 리서치에서 ''매체 인용 늘리기''를 엽니다.\n''더위클리를 인용한 매체'' 칸에 더위클리를 적은 기사나 페이지 주소를 붙여 넣고 ''확인하기''를 누릅니다.\n찾은 결과를 보고 ''기록하기''를 누릅니다.',
   '제목과 매체 이름이 저절로 채워지고, 링크가 있는지 이름만 있는지가 나옵니다.', '/review?s=research&tab=cite', '2026-12-26', 1290)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';
