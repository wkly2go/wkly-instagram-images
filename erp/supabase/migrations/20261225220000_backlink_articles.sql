-- 백링크 기사 (2026-12-25 대표 '백링크 기사 작성에 대한 자세한 정보를 학습하고 … 백링크 기사작성 페이지만들어 … 완전 자동화로 운영 가능하도록' · '가장 효과있는 8개 매채만 운영한다' · '무료로 운영하는 것은 규칙이야')
--  서버 함수 backlink-writer 가 낮에 한 시간마다 차례가 된 매체의 글을 쓰고 검사해 확인 대기로 둔다. 매체에 올리는 일은 검수자가 승인한 뒤 사람이 한다
--  처음에는 꺼져 있다. 관리자가 콘텐츠 제작실 › 제작 › 백링크 기사에서 켜야 저절로 쓴다
create table if not exists public.backlink_outlets (
  -- 8곳 고정. 늘리려면 이 줄과 rules.ts HOSTS 를 함께 고친다
  key text primary key check (key in ('ditoday', 'mobiinside', 'openads', 'iboss', 'tenmag', 'vocus', 'naver', 'nugamag')),
  sort int not null,
  name text not null,
  region text not null check (region in ('국내', '해외')),
  lang text not null check (lang in ('ko', 'en', 'ja', 'zh-tw')),
  topic text not null check (topic in ('trend', 'area')),
  apply_url text not null check (apply_url ~ '^https://'),
  apply_note text not null,
  form text not null,
  structure text not null,
  before_post text not null,
  min_len int not null,
  max_len int not null check (max_len > min_len),
  cadence_days int not null check (cadence_days between 7 and 120),
  -- 돈을 요구하면 '유료라 멈춤' 하나뿐. 비용을 내고 싣는 상태는 두지 않는다
  state text not null default '신청 전' check (state in ('신청 전', '신청함', '활동', '쉼', '유료라 멈춤')),
  state_at timestamptz not null default now(),
  state_by uuid references public.profiles (id)
);
create index if not exists backlink_outlets_state_by_idx on public.backlink_outlets (state_by);

create table if not exists public.backlink_rules (
  id uuid primary key default gen_random_uuid(),
  key text unique,
  sort int not null default 1000,
  part text not null check (part in ('링크', '글', '자료', '매체', '운영', '배운 것')),
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 600),
  -- 글쓰기 지침: 쓸 때마다 AI 에게 준다 · 자동 검사: rules.ts inspect 가 잰다 · 사람 확인: 승인하기 전에 사람이 본다
  how text not null check (how in ('글쓰기 지침', '자동 검사', '사람 확인')),
  source_name text not null default '',
  source_url text not null default '' check (source_url = '' or source_url ~ '^https://'),
  checked_on date not null default current_date,
  active boolean not null default true,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index if not exists backlink_rules_created_by_idx on public.backlink_rules (created_by);

create table if not exists public.backlink_articles (
  id uuid primary key default gen_random_uuid(),
  outlet text not null references public.backlink_outlets (key),
  status text not null default '쓰는 중' check (status in ('쓰는 중', '확인 대기', '고칠 것', '승인', '게시함', '내림', '실패')),
  lang text not null,
  area text not null default '',
  -- [{url, title, text, end}] 쓸 때 읽은 홈페이지 글. 고친 뒤 숫자를 다시 맞춰 볼 때 쓴다
  sources jsonb not null default '[]' check (jsonb_typeof(sources) = 'array'),
  link_url text not null default '' check (link_url = '' or link_url ~ '^https://www\.thewklyn\.com/'),
  title text not null default '' check (char_length(title) <= 300),
  body text not null default '' check (char_length(body) <= 20000),
  korean text not null default '' check (char_length(korean) <= 20000),
  checks jsonb not null default '[]',
  request text not null default '' check (char_length(request) <= 1000),
  error text,
  rounds int not null default 0,
  usd numeric(10, 4) not null default 0,
  -- 비어 있으면 저절로 쓴 것
  created_by uuid references public.profiles (id),
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  posted_url text check (posted_url ~ '^https://'),
  posted_at timestamptz,
  link_state text check (link_state in ('정상', 'nofollow', '없음', '색인 막힘', '확인 못 함')),
  link_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> '게시함' or posted_url is not null)
);
create index if not exists backlink_articles_outlet_idx on public.backlink_articles (outlet, created_at desc);
create index if not exists backlink_articles_created_by_idx on public.backlink_articles (created_by);
create index if not exists backlink_articles_approved_by_idx on public.backlink_articles (approved_by);

alter table public.backlink_outlets enable row level security;
alter table public.backlink_rules enable row level security;
alter table public.backlink_articles enable row level security;
revoke all on table public.backlink_outlets, public.backlink_rules, public.backlink_articles from public, anon, authenticated;
grant select on table public.backlink_outlets, public.backlink_rules, public.backlink_articles to authenticated;
grant all on table public.backlink_outlets, public.backlink_rules, public.backlink_articles to service_role;
drop policy if exists backlink_outlets_read on public.backlink_outlets;
create policy backlink_outlets_read on public.backlink_outlets for select to authenticated using ((select public.is_active_member()));
drop policy if exists backlink_rules_read on public.backlink_rules;
create policy backlink_rules_read on public.backlink_rules for select to authenticated using ((select public.is_active_member()));
drop policy if exists backlink_articles_read on public.backlink_articles;
create policy backlink_articles_read on public.backlink_articles for select to authenticated using ((select public.is_active_member()));

create or replace function public.backlink_on()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (value ->> 'on')::boolean from public.app_settings where key = 'backlink_writer'), false)
$$;
create or replace function public.backlink_info(p_info jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.app_settings (key, value, updated_at) values ('backlink_writer_info', p_info, now())
  on conflict (key) do update set value = excluded.value, updated_at = now()
$$;

-- 새 글 한 편의 자리를 잡는다. 못 쓰는 까닭이 있으면 글로 돌려준다. 하루 2편 · 한 달 14편 · 매체마다 확인 전 글은 한 편 (rules.ts DAY_MAX · MONTH_MAX 와 같게)
create or replace function public.backlink_begin(p_outlet text, p_by uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.backlink_outlets; v_id uuid; v_day timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
begin
  perform pg_advisory_xact_lock(hashtext('backlink_begin'));
  if p_by is null and not public.backlink_on() then return jsonb_build_object('why', '자동 쓰기가 꺼져 있습니다.'); end if;
  if p_by is not null and not private.review_is_reviewer(p_by) then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  update public.backlink_articles set status = '실패', error = '쓰다가 멈췄습니다. 다시 눌러 주세요.', updated_at = now() where status = '쓰는 중' and updated_at < now() - interval '15 minutes';
  select * into o from public.backlink_outlets where key = p_outlet;
  if o.key is null then return jsonb_build_object('why', '운영하는 매체가 아닙니다.'); end if;
  if o.state in ('쉼', '유료라 멈춤') then return jsonb_build_object('why', '멈춘 매체입니다.'); end if;
  if exists (select 1 from public.backlink_articles where status = '쓰는 중') then return jsonb_build_object('why', '다른 글을 쓰는 중입니다. 끝난 뒤 다시 눌러 주세요.'); end if;
  if exists (select 1 from public.backlink_articles where outlet = p_outlet and status in ('확인 대기', '고칠 것', '승인')) then return jsonb_build_object('why', '이 매체에 아직 확인하거나 올리지 않은 글이 있습니다.'); end if;
  if p_by is null and (select count(*) from public.backlink_articles where status <> '실패' and created_at >= v_day) >= 2 then return jsonb_build_object('why', '오늘 쓸 편수를 다 썼습니다.'); end if;
  if (select count(*) from public.backlink_articles where status <> '실패' and created_at >= date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') >= 14 then return jsonb_build_object('why', '이번 달 14편을 다 썼습니다.'); end if;
  insert into public.backlink_articles (outlet, lang, created_by) values (p_outlet, o.lang, p_by) returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

-- 확인할 글이 생기거나 올린 링크가 달라지면 검수자에게 한 번 알린다
create or replace function private.backlink_told()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_name text; v_title text;
begin
  select name into v_name from public.backlink_outlets where key = new.outlet;
  if old.status = '쓰는 중' and new.status in ('확인 대기', '고칠 것') then v_title := v_name || '에 낼 백링크 기사를 확인해 주세요';
  elsif new.status = '게시함' and new.link_state in ('없음', 'nofollow', '색인 막힘') and new.link_state is distinct from old.link_state then v_title := v_name || '에 올린 글의 링크를 확인해 주세요';
  else return null; end if;
  perform public.notify(p.id, '승인', v_title, left(new.title, 120), '/review?m=backlink&a=' || new.id)
    from public.profiles p, public.content_review_roles r
   where p.active and not p.is_agent
     and case when exists (select 1 from public.profiles y where y.active and y.id = any (r.reviewers)) then p.id = any (r.reviewers) else p.role = 'admin' end;
  return null;
end $$;
drop trigger if exists backlink_told on public.backlink_articles;
create trigger backlink_told after update of status, link_state on public.backlink_articles for each row execute function private.backlink_told();

-- ── 화면이 부르는 것
create or replace function public.backlink_desk()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select public.is_active_member()) then jsonb_build_object('on', public.backlink_on(), 'may', private.review_is_reviewer(auth.uid()), 'info', (select value from public.app_settings where key = 'backlink_writer_info')) end
$$;
create or replace function public.backlink_switch(p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select public.is_admin()), false) then raise exception '관리자만 켜고 끌 수 있습니다.' using errcode = '42501'; end if;
  insert into public.app_settings (key, value, updated_at) values ('backlink_writer', jsonb_build_object('on', coalesce(p_on, false), 'by', auth.uid(), 'at', now()), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
create or replace function public.backlink_outlet_state(p_key text, p_state text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_is_reviewer(auth.uid()) then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  update public.backlink_outlets set state = p_state, state_at = now(), state_by = auth.uid() where key = p_key;
  if not found then raise exception '운영하는 매체가 아닙니다.' using errcode = '22023'; end if;
end $$;
create or replace function public.backlink_rule_add(p_title text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_is_reviewer(auth.uid()) then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  if (select count(*) from public.backlink_rules where part = '배운 것' and active) >= 30 then raise exception '배운 규칙이 30개입니다. 쓰지 않는 것을 끄고 다시 넣어 주세요.' using errcode = '22023'; end if;
  insert into public.backlink_rules (part, title, body, how, source_name, created_by) values ('배운 것', btrim(p_title), btrim(p_body), '글쓰기 지침', '검수 의견', auth.uid());
end $$;
create or replace function public.backlink_rule_active(p_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_is_reviewer(auth.uid()) then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  update public.backlink_rules set active = p_active where id = p_id and part = '배운 것';
  if not found then raise exception '기본 규칙은 끌 수 없습니다.' using errcode = '22023'; end if;
end $$;

create or replace function private.backlink_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  -- 꺼져 있어도 올린 글의 링크는 본다. 둘 다 할 일이 없으면 부르지 않는다
  if not public.backlink_on() and not exists (select 1 from public.backlink_articles where status = '게시함' and (link_checked_at is null or link_checked_at < now() - interval '7 days')) then return null; end if;
  if not private.db_calm() then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/backlink-writer',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key), body := '{"action":"tick"}'::jsonb, timeout_milliseconds := 60000);
end $$;

revoke all on function public.backlink_on(), public.backlink_info(jsonb), public.backlink_begin(text, uuid), private.backlink_told(), private.backlink_tick(),
  public.backlink_desk(), public.backlink_switch(boolean), public.backlink_outlet_state(text, text), public.backlink_rule_add(text, text), public.backlink_rule_active(uuid, boolean) from public, anon, authenticated;
grant execute on function public.backlink_on(), public.backlink_info(jsonb), public.backlink_begin(text, uuid) to service_role;
grant execute on function public.backlink_desk(), public.backlink_switch(boolean), public.backlink_outlet_state(text, text), public.backlink_rule_add(text, text), public.backlink_rule_active(uuid, boolean) to authenticated;
-- 한국 시간 9~20시 23분
select cron.schedule('backlink_writer', '23 0-11 * * *', 'select private.backlink_tick()');

insert into public.backlink_outlets (key, sort, name, region, lang, topic, apply_url, apply_note, form, structure, before_post, min_len, max_len, cadence_days) values
  ('ditoday', 1, '디지털 인사이트', '국내', 'ko', 'trend', 'https://ditoday.com/become-insighter', '필진 신청. 2주 안에 답이 옵니다.', '트렌드 리포트', '현상을 두세 문장으로 요약 → 사례 세 가지 → 공간에 적용된 방식 → 기획자가 볼 점 → 참고할 공간', '다른 곳에 실은 글도 받는지 신청할 때 확인합니다.', 2500, 3500, 30),
  ('mobiinside', 2, '모비인사이드', '국내', 'ko', 'trend', 'https://www.mobiinside.co.kr/editor_apply', '에디터 신청.', '브랜드 사례 분석', '브랜드가 풀려던 과제 → 공간과 체험의 구성 → 공개된 방문객 반응 → 다른 브랜드가 쓸 점 → 참고할 공간', '사진 출처를 사진 아래에 적습니다.', 2000, 3000, 30),
  ('openads', 3, '오픈애즈', '국내', 'ko', 'trend', 'https://www.openads.co.kr/insighter/insighterCMS/insighterApply', '인사이터 신청. 결과 3일, 글 검수 1~3일.', '실무 안내', '자주 생기는 문제 → 준비 다섯 단계 → 점검표 → 참고할 공간', '사진마다 출처를 적습니다. 홍보성 글은 되돌아옵니다.', 1500, 2500, 30),
  ('iboss', 4, '아이보스', '국내', 'ko', 'trend', 'https://i-boss.co.kr/ab-6473', '에디터 신청. 마케팅과 직무 정보만 받습니다.', '질문과 답', '실무자가 하는 질문 → 짧은 답 → 현장 사례 두 가지 → 주의할 점 → 참고할 공간', '글 맨 아래에 회사 이름이 보여야 합니다. 링크로 끌어들이는 말은 쓰지 않습니다.', 1500, 2000, 30),
  ('tenmag', 5, '10 Magazine', '해외', 'en', 'area', 'https://10mag.com/write-for-us', '영어 기고 신청.', '한국에 있는 외국인을 위한 동네 안내', '한 문단 소개 → 장소 네다섯 곳 → 기간, 가는 법, 예약 → 함께 볼 공간', '한국어 번역으로 뜻을 확인합니다.', 800, 1000, 60),
  ('vocus', 6, 'vocus 方格子', '해외', 'zh-tw', 'area', 'https://vocus.cc/', '가입하면 바로 쓸 수 있습니다.', '대만 여행자를 위한 반나절 동선', '결론 → 역과 출구 → 팝업과 상설 공간 → 반나절 동선 → 함께 볼 공간', 'AI로 쓴 글임을 알리는 ''AI 應用內容'' 표시를 켭니다.', 1500, 2000, 15),
  ('naver', 7, '네이버 블로그', '국내', 'ko', 'area', 'https://section.blog.naver.com/', '회사 블로그를 만들면 바로 쓸 수 있습니다.', '팝업 방문 안내', '기간과 장소 → 볼거리 세 가지 → 예약과 대기 → 주변 공간', '회사가 쓴 글임이 보여야 합니다. 같은 글을 되풀이해 올리지 않습니다.', 1000, 1500, 7),
  ('nugamag', 8, 'NUGAMAG', '해외', 'ja', 'area', 'https://nugamag.com/editor-application/', '에디터 신청. 회사로 신청할 수 있는지 안내가 없습니다.', '일본 여행자를 위한 동네 안내', '이 동네를 고른 까닭 → 공간과 볼거리 → 예약, 가는 법, 결제 → 근처 공간', '한국어 번역으로 뜻을 확인합니다. 다녀온 글처럼 고치지 않습니다.', 1500, 2000, 30)
on conflict (key) do nothing;

insert into public.backlink_rules (key, sort, part, title, body, how, source_name, source_url, checked_on) values
  ('one-link', 10, '링크', '우리 글 링크는 하나', '글 한 편에 우리 홈페이지 링크는 정해진 주소로 한 번만 넣고, 다른 링크는 넣지 않는다.', '자동 검사', '구글 스팸 정책', 'https://developers.google.com/search/docs/essentials/spam-policies', '2026-12-25'),
  ('anchor', 20, '링크', '링크 글은 짧은 설명', '링크 글만 읽어도 무엇이 열리는지 알게 쓴다. ''여기'', ''더 보기''처럼 쓰거나 검색어를 이어 붙이지 않는다.', '자동 검사', '구글 링크 권장 사항', 'https://developers.google.com/search/docs/crawling-indexing/links-crawlable', '2026-12-25'),
  ('anchor-vary', 30, '링크', '링크 글을 되풀이하지 않기', '여러 매체에 같은 링크 글을 쓰면 기사형 링크 묶음으로 보인다. 글마다 문맥에 맞게 새로 쓴다.', '자동 검사', '구글 검색 블로그 2017-05-25', 'https://developers.google.com/search/blog/2017/05/a-reminder-about-links-in-large-scale', '2026-12-25'),
  ('link-place', 40, '링크', '링크는 근거가 필요한 자리에', '첫 문단과 소제목에는 넣지 않는다. 독자가 원자료를 더 보고 싶을 문장에 붙인다.', '자동 검사', '구글 링크 권장 사항', 'https://developers.google.com/search/docs/crawling-indexing/links-crawlable', '2026-12-25'),
  ('no-buy', 50, '링크', '링크를 사지 않기', '돈이나 물건을 주고 링크를 받지 않는다. 무료로만 운영하고, 돈을 요구하는 매체는 멈춘다.', '사람 확인', '구글 스팸 정책', 'https://developers.google.com/search/docs/essentials/spam-policies', '2026-12-25'),
  ('no-auto-post', 60, '운영', '매체에 올리는 일은 사람이', '구글은 자동 프로그램으로 링크를 만드는 일을 링크 스팸으로 정했다. 글과 검사까지 자동으로 하고, 승인과 올리기는 사람이 한다.', '사람 확인', '구글 스팸 정책', 'https://developers.google.com/search/docs/essentials/spam-policies', '2026-12-25'),
  ('home-first', 70, '운영', '홈페이지에 먼저', '홈페이지에 올린 지 3일이 지났거나 색인된 글만 자료로 쓴다.', '자동 검사', '구글 표준 주소 안내', 'https://developers.google.com/search/docs/crawling-indexing/canonicalization-troubleshooting', '2026-12-25'),
  ('new-text', 80, '글', '문장을 새로 쓰기', '홈페이지 글이나 앞서 낸 기고를 옮기지 않는다. 구성과 문장과 보는 각도를 매체 독자에게 맞춰 새로 쓴다.', '글쓰기 지침', '구글 검색 블로그 2017-05-25', 'https://developers.google.com/search/blog/2017/05/a-reminder-about-links-in-large-scale', '2026-12-25'),
  ('stands-alone', 90, '글', '그 글만으로 끝나게', '링크를 누르지 않아도 독자가 답을 얻게 쓴다. 뒤를 보려면 홈페이지로 오라는 식으로 쓰지 않는다.', '글쓰기 지침', '아이보스 글쓰기 기준', 'https://www.i-boss.co.kr/ab-74540-1102', '2026-12-25'),
  ('for-people', 100, '글', '독자에게 먼저 쓸모 있게', '검색에 걸리려고 쓰지 않는다. 읽은 사람이 바로 쓸 정보(날짜, 자리, 순서, 이유)를 앞에 둔다.', '글쓰기 지침', '구글 도움이 되는 콘텐츠', 'https://developers.google.com/search/docs/fundamentals/creating-helpful-content', '2026-12-25'),
  ('repeat', 110, '글', '낱말을 되풀이하지 않기', '같은 검색어를 지나치게 되풀이하면 네이버 블로그 검색에서 빠질 수 있다.', '자동 검사', '네이버 고객센터', 'https://help.naver.com/service/5626/contents/22928', '2026-12-25'),
  ('facts-only', 120, '자료', '자료에 있는 사실만', '날짜, 장소, 숫자, 이름은 주어진 자료에 있는 것만 쓴다. 자료에 없으면 쓰지 않는다. 짐작한 반응이나 평판을 적지 않는다.', '글쓰기 지침', '더위클리 편집 기준', '', '2026-12-25'),
  ('numbers', 130, '자료', '숫자는 자료와 맞춰 보기', '10보다 큰 숫자가 자료에 없으면 막는다. 작은 숫자는 확인하는 사람이 본다.', '자동 검사', '더위클리 편집 기준', '', '2026-12-25'),
  ('not-visited', 140, '자료', '다녀온 척하지 않기', '취재하지 않은 곳을 다녀온 것처럼 쓰지 않는다. 공개된 정보로 쓴 안내 글로 쓴다.', '글쓰기 지침', '더위클리 편집 기준', '', '2026-12-25'),
  ('space-end', 150, '글', '마지막은 공간 소개', '어떤 주제든 마지막 소제목에서 자료에 나온 실제 공간 하나를 자리와 특징으로 소개하고 끝낸다. 교훈이나 전망으로 맺지 않는다.', '글쓰기 지침', '더위클리 편집 원칙', '', '2026-12-25'),
  ('dry', 160, '글', '건조한 문장', '한국어 글은 ''~다''로 끝낸다. 묻고 스스로 답하기, 대조 꾸밈, 구호, 감탄, 초대하는 맺음을 쓰지 않는다. 한 문장에 사실 하나를 담는다.', '글쓰기 지침', '더위클리 편집 기준', '', '2026-12-25'),
  ('names', 170, '글', '외국어 이름', '외국어 글에서 브랜드와 행사 이름은 자료의 ''외국어 표기''를 그대로 쓰고, 장소는 외국인이 찾을 수 있게 역이나 동 이름을 함께 적는다. 표기가 없으면 로마자로 적는다.', '글쓰기 지침', '더위클리 외국어 기준', '', '2026-12-25'),
  ('no-sales', 180, '매체', '홍보 문구 금지', '문의, 상담, 견적, 업계 최고 같은 말을 쓰지 않는다. 오픈애즈와 아이보스는 홍보성 글을 되돌려 보낸다.', '자동 검사', '오픈애즈 자주 묻는 질문', 'https://www.openads.co.kr/content/contentDetail?contsId=12143', '2026-12-25'),
  ('who', 190, '매체', '누가 썼는지 밝히기', '글 끝에 더위클리 소속임과 링크가 우리 홈페이지임을 적는다. 시스템이 저절로 붙인다.', '자동 검사', '네이버 고객센터', 'https://help.naver.com/service/5626/contents/22928', '2026-12-25'),
  ('photo', 200, '매체', '사진은 쓸 수 있는 것만', '직접 찍었거나 브랜드가 허락한 사진만 쓰고 출처를 적는다. 인터뷰 사진과 답변은 브랜드의 동의를 받은 뒤에만 쓴다.', '사람 확인', '오픈애즈 자주 묻는 질문', 'https://www.openads.co.kr/content/contentDetail?contsId=12143', '2026-12-25'),
  ('pace', 210, '운영', '적게, 고르게', '하루 2편, 한 달 14편을 넘기지 않는다. 신청 전인 매체에는 신청에 쓸 견본 한 편만 만든다.', '자동 검사', '네이버 서치어드바이저', 'https://searchadvisor.naver.com/guide/content-abusing', '2026-12-25'),
  ('ended', 220, '자료', '끝난 팝업을 싣지 않기', '끝나는 날이 10일 넘게 남은 팝업만 고르고, 승인할 때 3일 안에 끝나는 곳이 있으면 막는다.', '자동 검사', '더위클리 편집 기준', '', '2026-12-25'),
  ('after', 230, '운영', '올린 뒤 링크 확인', '올린 글을 한 주에 한 번 열어 링크가 남아 있는지, nofollow나 색인 막힘이 붙었는지 보고 달라지면 알린다.', '자동 검사', '구글 외부 링크 표시', 'https://developers.google.com/search/docs/crawling-indexing/qualify-outbound-links', '2026-12-25')
on conflict (key) do nothing;
notify pgrst, 'reload schema';

-- 실제 계정으로 사람이 해 볼 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('backlink-first', '콘텐츠 제작실', 'PC', '관리자', '백링크 기사가 저절로 써지는지',
   E'콘텐츠 제작실 › 제작 › ''백링크 기사''에서 ''매체 8곳''을 엽니다.\n디지털 인사이트 줄의 ''지금 쓰기''를 누릅니다.\n2분쯤 뒤 ''글''에서 새 글을 열어 읽습니다.',
   '글과 검사 결과가 보이고, 우리 홈페이지 링크가 하나 있습니다.', '/review?m=backlink', '2026-12-25', 1300),
  ('backlink-paste', '콘텐츠 제작실', 'PC', '검수자', '복사한 글이 매체 편집기에 잘 붙는지',
   E'승인한 글에서 ''글 복사''를 누릅니다.\n매체 편집기에 붙여 넣습니다.\n올린 뒤 글 주소를 화면에 적습니다.',
   '소제목과 링크가 그대로 붙고, 주소를 적으면 링크 상태가 나옵니다.', '/review?m=backlink', '2026-12-25', 1301)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
