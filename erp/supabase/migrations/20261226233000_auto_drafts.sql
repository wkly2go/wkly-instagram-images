-- 원고 자동 작성 (2026-12-26 대표 '제작소 원고작성 자동화도 만들어' · 화면 components/studio/DraftDesk · 함수 auto-writer · 규칙 auto-writer/rules.ts)
--  트렌드 나우: 조사 · 근거 대조 · 쓰기 · 카드 글까지 저절로 하고 trend_articles 에 넣으면 auto-make 가 캐러셀을 만든다
--  홈페이지 글: 저절로 만든 한 주 콘텐츠마다 더 자세한 글 한 건을 쓴다
--  쓰는 데까지만. 인스타그램은 검수자가 완성본을 보고 누른 것만, 홈페이지는 사람이 올린다. 켜고 끄기는 '자동 만들기'(auto_week)를 함께 따른다
--  글 제목과 내용은 운영 DB 에만 두고 이 저장소에 적지 말 것
create table if not exists public.auto_drafts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('trend', 'post')),
  day date not null,
  line text not null default 'trend',
  form text not null default '',
  slot_id uuid unique references public.auto_slots (id) on delete cascade,
  status text not null default '대기' check (status in ('대기', '쓰는 중', '고칠 것', '확인 대기', '확인함', '게시함', '내림')),
  stage text not null default '조사' check (stage in ('조사', '확인', '쓰기', '카드', '끝')),
  title text not null default '' check (char_length(title) <= 200),
  -- 조사한 주제와 근거 문장. 사실을 되짚어 볼 때만 씀
  topic jsonb,
  doc jsonb check (doc is null or (jsonb_typeof(doc) = 'object' and pg_column_size(doc) < 200000)),
  -- 고칠 것 (화면에 그대로 보임)
  checks text[] not null default '{}',
  -- 사람이 적은 고칠 점. 다시 쓸 때 AI 에게 줌
  note text not null default '' check (char_length(note) <= 600),
  error text not null default '' check (char_length(error) <= 300),
  tries integer not null default 0,
  tried_at timestamptz,
  article_id uuid references public.trend_articles (id) on delete set null,
  url text check (url is null or url like 'https://www.thewklyn.com/%'),
  revision integer not null default 1,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind = 'post' or slot_id is null)
);
-- 트렌드 원고는 하루 한 편. '내림'도 그 날짜를 차지해 저절로 다시 쓰지 않는다
create unique index if not exists auto_drafts_trend_day on public.auto_drafts (day) where kind = 'trend';
create index if not exists auto_drafts_day_idx on public.auto_drafts (day);
create index if not exists auto_drafts_article_idx on public.auto_drafts (article_id);
create index if not exists auto_drafts_updated_by_idx on public.auto_drafts (updated_by);
alter table public.auto_drafts enable row level security;
revoke all on table public.auto_drafts from public, anon, authenticated;
grant select on table public.auto_drafts to authenticated;
grant all on table public.auto_drafts to service_role;
drop policy if exists auto_drafts_read on public.auto_drafts;
create policy auto_drafts_read on public.auto_drafts for select to authenticated using ((select public.is_active_member()));

-- 서버가 이번에 쓸 것을 가져간다: 트렌드 한 편과 홈페이지 글 한 편. 세 번 실패하면 멈추고 '고칠 것'으로
create or replace function public.auto_drafts_take()
returns setof public.auto_drafts language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date; v_from date := date '2027-01-04';
begin
  update public.auto_drafts set status = case when tries >= 3 then '고칠 것' else '대기' end, error = '쓰다가 멈췄습니다.', updated_at = now()
    where status = '쓰는 중' and tried_at < now() - interval '12 minutes';
  -- 나흘 앞까지. 그날 사람이 넣은 원고가 있으면 쓰지 않는다
  insert into public.auto_drafts (kind, day)
    select 'trend', d::date from generate_series(greatest(v_today + 1, v_from), v_today + 4, interval '1 day') d
    where not exists (select 1 from public.trend_articles a where a.publish_on = d::date and a.removed_at is null)
    on conflict do nothing;
  insert into public.auto_drafts (kind, day, line, form, slot_id, stage)
    select 'post', s.day, s.line, s.form, s.id, '쓰기' from public.auto_slots s
    where s.day >= greatest(v_from, v_today - 3) and s.status in ('확인 대기', '승인', '올리는 중', '올림') and s.line not in ('trend', 'interview')
    on conflict (slot_id) do nothing;
  return query with t as (
    select id from public.auto_drafts where kind = 'trend' and status = '대기' and day > v_today and (tries = 0 or tried_at is null or tried_at < now() - interval '40 minutes') order by day limit 1 for update skip locked),
  p as (
    select id from public.auto_drafts where kind = 'post' and status = '대기' and (tries = 0 or tried_at is null or tried_at < now() - interval '40 minutes') order by day, created_at limit 1 for update skip locked)
  update public.auto_drafts a set status = '쓰는 중', tried_at = now(), tries = a.tries + 1, updated_at = now()
    where a.id in (select id from t union all select id from p) returning a.*;
end $$;

-- 다 쓴 트렌드 원고를 넣는다. 그사이 사람이 그 날짜 원고를 만들었으면 넣지 않는다
create or replace function public.auto_draft_article(p_id uuid, p_doc jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.auto_drafts; v_id uuid;
begin
  select * into r from public.auto_drafts where id = p_id and kind = 'trend' and status = '쓰는 중' for update;
  if not found then return null; end if;
  perform pg_advisory_xact_lock(hashtext('trend_articles:' || r.day));
  if exists (select 1 from public.trend_articles a where a.publish_on = r.day and a.removed_at is null) then
    update public.auto_drafts set status = '내림', stage = '끝', error = '그날 원고를 사람이 넣어 쓰지 않았습니다.', updated_at = now() where id = p_id;
    return null;
  end if;
  insert into public.trend_articles (id, doc, publish_on) values (gen_random_uuid(), p_doc, r.day) returning id into v_id;
  update public.auto_drafts set status = '확인 대기', stage = '끝', article_id = v_id, title = left(coalesce(p_doc ->> 'title', ''), 200), checks = '{}', error = '', note = '', tries = 0, updated_at = now() where id = p_id;
  update public.auto_slots set tried_at = null, updated_at = now() where day = r.day and line = 'trend' and status = '자료 기다림';
  return v_id;
end $$;

-- 사람이 하는 일: 고치기 · 확인함 · 다시 쓰기 · 게시함 · 내림
create or replace function public.auto_draft_save(p_id uuid, p_revision integer, p_doc jsonb, p_checks text[])
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_person((select auth.uid())) then raise exception '고칠 수 없는 계정입니다.' using errcode = '42501'; end if;
  if coalesce(btrim(p_doc ->> 'title'), '') = '' or coalesce(btrim(p_doc ->> 'body'), '') = '' then raise exception '제목과 본문을 적어 주세요.' using errcode = '22023'; end if;
  update public.auto_drafts set doc = p_doc, title = left(p_doc ->> 'title', 200), checks = coalesce(p_checks, '{}'), error = '', revision = revision + 1,
    status = case when coalesce(cardinality(p_checks), 0) > 0 then '고칠 것' else '확인 대기' end, updated_by = (select auth.uid()), updated_at = now()
    where id = p_id and kind = 'post' and revision = p_revision and status in ('확인 대기', '고칠 것', '확인함');
  if not found then raise exception '그사이 바뀌었습니다. 새로 불러온 뒤 이어서 고쳐 주세요.' using errcode = '40001'; end if;
  return p_revision + 1;
end $$;
create or replace function public.auto_draft_set(p_id uuid, p_to text, p_note text default '', p_url text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.auto_drafts;
begin
  if not private.review_person((select auth.uid())) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  select * into r from public.auto_drafts where id = p_id for update;
  if not found then raise exception '없는 글입니다.' using errcode = '22023'; end if;
  if r.status = '쓰는 중' then raise exception '쓰는 중입니다. 끝난 뒤에 다시 눌러 주세요.' using errcode = '55000'; end if;
  if p_to = '다시 쓰기' then
    if r.status = '게시함' then raise exception '이미 올린 글입니다.' using errcode = '55000'; end if;
    if r.article_id is not null and exists (select 1 from public.trend_articles a where a.id = r.article_id and a.removed_at is null) then raise exception '이미 트렌드 원고로 넣었습니다. 트렌드 원고에서 고쳐 주세요.' using errcode = '55000'; end if;
    update public.auto_drafts set status = '대기', stage = case when kind = 'trend' then '조사' else '쓰기' end, topic = null, doc = case when kind = 'trend' then null else doc end, article_id = null,
      note = left(coalesce(p_note, ''), 600), error = '', checks = '{}', tries = 0, tried_at = null, updated_by = (select auth.uid()), updated_at = now() where id = p_id;
  elsif p_to = '확인함' then
    if r.status <> '확인 대기' then raise exception '고칠 것이 남았거나 이미 확인한 글입니다.' using errcode = '55000'; end if;
    update public.auto_drafts set status = '확인함', updated_by = (select auth.uid()), updated_at = now() where id = p_id;
  elsif p_to = '게시함' then
    if r.kind <> 'post' or r.status not in ('확인함', '게시함') then raise exception '확인한 글만 올린 것으로 적을 수 있습니다.' using errcode = '55000'; end if;
    if coalesce(p_url, '') !~ '^https://www\.thewklyn\.com/\S+$' then raise exception '홈페이지 글 주소를 적어 주세요.' using errcode = '22023'; end if;
    update public.auto_drafts set status = '게시함', url = left(p_url, 500), updated_by = (select auth.uid()), updated_at = now() where id = p_id;
  elsif p_to = '내림' then
    update public.auto_drafts set status = '내림', updated_by = (select auth.uid()), updated_at = now() where id = p_id;
  else raise exception '없는 상태입니다.' using errcode = '22023';
  end if;
end $$;

create or replace function private.auto_draft_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
begin
  if not public.auto_week_on('make') or not private.db_calm() then return null; end if;
  return private.auto_week_call('auto-writer', 'tick');
end $$;
revoke all on function public.auto_drafts_take(), public.auto_draft_article(uuid, jsonb), public.auto_draft_save(uuid, integer, jsonb, text[]), public.auto_draft_set(uuid, text, text, text), private.auto_draft_tick() from public, anon, authenticated;
grant execute on function public.auto_drafts_take(), public.auto_draft_article(uuid, jsonb) to service_role;
grant execute on function public.auto_draft_save(uuid, integer, jsonb, text[]), public.auto_draft_set(uuid, text, text, text) to authenticated;
-- auto-make(7 · 22 · 37 · 52분)와 겹치지 않는 분에
select cron.schedule('auto_drafts', '2,17,32,47 0-12,22,23 * * *', 'select private.auto_draft_tick()');
notify pgrst, 'reload schema';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('auto-drafts', '마케팅', 'PC', '이보아 · 대표', '저절로 쓴 원고를 읽고 확인하기',
   E'콘텐츠 제작실 › 제작의 ''저절로 쓴 원고''를 엽니다.\n글 하나를 골라 끝까지 읽습니다.\n맞으면 ''확인함'', 아니면 고칠 점을 적고 ''다시 쓰기''를 누릅니다.\n''본문 복사''를 눌러 홈페이지 글쓰기에 붙여 봅니다.',
   '사실이 자료와 맞고, 붙인 글의 소제목과 문단이 그대로입니다.', '/review?m=draft', '2026-12-27', 1330)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
