-- 제작실 글을 AI 없이 (2026-12-30 대표 지시 '인트라넷의 ai 사용을 최소한으로 만들어 인트라넷 자체로 운영 되도록 성능을 올려').
--  · 홈페이지 글은 자료를 옮겨 저절로 쓰고(함수 auto-writer template.ts), 트렌드 원고는 사람이 'AI로 원고 쓰기'를 누른 날만 쓴다 (글쓰기가 '예전처럼'이면 저절로)
--  · 예약은 사람이 누른 기록(asked_at)만 실행한다. 사람이 넣은 원고는 덮지 않는다
--  · 앞에 20261230200000_ai_use_switch.sql(ai_budget_state 의 p_asked)이 먼저 들어가 있어야 한다
set local lock_timeout = '3s';
alter table public.auto_drafts add column if not exists asked_by uuid references public.profiles(id) on delete set null, add column if not exists asked_at timestamptz;
create index if not exists auto_drafts_asked_by_idx on public.auto_drafts (asked_by);

-- 가져가기. p_trend: 저절로 써도 되는지, p_asked: 사람이 맡긴 것을 써도 되는지. 인자 없이 부르는 예전 함수는 예전 그대로 움직인다
drop function if exists public.auto_drafts_take();
create or replace function public.auto_drafts_take(p_trend boolean default true, p_asked boolean default true) returns setof public.auto_drafts language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date; v_from date := date '2027-01-04';
begin
  update public.auto_drafts set status = case when tries >= 3 then '고칠 것' else '대기' end, error = '쓰다가 멈췄습니다.', updated_at = now()
    where status = '쓰는 중' and tried_at < now() - interval '12 minutes';
  -- 나흘 앞까지. 그날 사람이 넣은 원고가 있으면 쓰지 않는다
  if p_trend then
    insert into public.auto_drafts (kind, day)
      select 'trend', d::date from generate_series(greatest(v_today + 1, v_from), v_today + 4, interval '1 day') d
      where not exists (select 1 from public.trend_articles a where a.publish_on = d::date and a.removed_at is null)
      on conflict do nothing;
  end if;
  insert into public.auto_drafts (kind, day, line, form, slot_id, stage)
    select 'post', s.day, s.line, s.form, s.id, '쓰기' from public.auto_slots s
    where s.day >= greatest(v_from, v_today - 3) and s.status in ('확인 대기', '승인', '올리는 중', '올림') and s.line not in ('trend', 'interview')
    on conflict (slot_id) do nothing;
  return query with t as (
    select id from public.auto_drafts where kind = 'trend' and status = '대기' and day > v_today and case when asked_at is null then p_trend else p_asked end
      and (tries = 0 or tried_at is null or tried_at < now() - interval '40 minutes') order by day limit 1 for update skip locked),
  p as (
    select id from public.auto_drafts where kind = 'post' and status = '대기' and (asked_at is null or p_asked)
      and (tries = 0 or tried_at is null or tried_at < now() - interval '40 minutes') order by day, created_at limit 1 for update skip locked)
  update public.auto_drafts a set status = '쓰는 중', tried_at = now(), tries = a.tries + 1, updated_at = now()
    where a.id in (select id from t union all select id from p) returning a.*;
end $$;

-- 한 주(월요일부터)에 맡길 수 있는 트렌드 원고는 세 편. 관리자는 넘길 수 있다
create or replace function private.auto_draft_room(p_day date, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_week timestamptz := date_trunc('week', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
begin
  perform pg_advisory_xact_lock(hashtext('auto_draft_room'));
  if p_day <= (now() at time zone 'Asia/Seoul')::date then raise exception '내일 이후에 올릴 원고만 맡길 수 있습니다.' using errcode = '22023'; end if;
  if exists (select 1 from public.trend_articles a where a.publish_on = p_day and a.removed_at is null) then raise exception '그날 원고가 이미 있습니다. 트렌드 원고에서 고쳐 주세요.' using errcode = '55000'; end if;
  -- 이번 주에 이미 맡긴 날을 다시 쓰는 것은 세지 않는다
  if exists (select 1 from public.auto_drafts d where d.id = p_id and d.asked_at >= v_week) then return; end if;
  if not public.is_admin() and (select count(*) from public.auto_drafts d where d.kind = 'trend' and d.asked_at >= v_week and d.id is distinct from p_id) >= 3 then
    raise exception '이번 주에 AI로 쓸 원고 세 편을 다 썼습니다. 직접 쓰거나 관리자에게 맡겨 주세요.' using errcode = '55000';
  end if;
end $$;

-- 사람이 그날 원고를 AI 에게 맡긴다. 다음 차례(15분 안)에 쓴다
create or replace function public.auto_draft_ask(p_day date) returns void language plpgsql security definer set search_path = '' as $$
declare r public.auto_drafts; v_ai jsonb; v_me uuid := (select auth.uid());
begin
  if not private.review_person(v_me) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_day is null or p_day > (now() at time zone 'Asia/Seoul')::date + 14 then raise exception '2주 안의 날짜를 골라 주세요.' using errcode = '22023'; end if;
  if not public.auto_week_on('make') then raise exception '자동 만들기가 꺼져 있습니다. 관리자가 한 주 콘텐츠에서 켤 수 있습니다.' using errcode = '55000'; end if;
  select * into r from public.auto_drafts where kind = 'trend' and day = p_day for update;
  if r.status = '쓰는 중' or (r.status = '대기' and r.asked_at is not null) then raise exception '이미 맡긴 날입니다.' using errcode = '55000'; end if;
  perform private.auto_draft_room(p_day, r.id);
  v_ai := public.ai_budget_state('auto-writer', true);
  if not (v_ai ->> 'ok')::boolean then raise exception '%', v_ai ->> 'say' using errcode = '55000'; end if;
  insert into public.auto_drafts (kind, day, asked_by, asked_at, updated_by) values ('trend', p_day, v_me, now(), v_me)
    on conflict (day) where kind = 'trend' do update set status = '대기', stage = '조사', topic = null, doc = null, article_id = null, title = '', note = '', error = '', checks = '{}', tries = 0, tried_at = null,
      asked_by = v_me, asked_at = now(), updated_by = v_me, updated_at = now();
  update public.auto_slots set wait = array['트렌드 원고를 저절로 쓰는 중입니다'], updated_at = now() where line = 'trend' and day = p_day and status = '자료 기다림';
end $$;

-- 앞의 정의(20261226233000)에서 '다시 쓰기'만: 누른 사람을 적고, AI 를 쓸 수 있을 때만 받는다
create or replace function public.auto_draft_set(p_id uuid, p_to text, p_note text default '', p_url text default null) returns void language plpgsql security definer set search_path = '' as $$
declare r public.auto_drafts; v_ai jsonb;
begin
  if not private.review_person((select auth.uid())) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  select * into r from public.auto_drafts where id = p_id for update;
  if not found then raise exception '없는 글입니다.' using errcode = '22023'; end if;
  if r.status = '쓰는 중' then raise exception '쓰는 중입니다. 끝난 뒤에 다시 눌러 주세요.' using errcode = '55000'; end if;
  if p_to = '다시 쓰기' then
    if r.status = '게시함' then raise exception '이미 올린 글입니다.' using errcode = '55000'; end if;
    if r.article_id is not null and exists (select 1 from public.trend_articles a where a.id = r.article_id and a.removed_at is null) then raise exception '이미 트렌드 원고로 넣었습니다. 트렌드 원고에서 고쳐 주세요.' using errcode = '55000'; end if;
    if r.kind = 'trend' then perform private.auto_draft_room(r.day, r.id); end if;
    v_ai := public.ai_budget_state('auto-writer', true);
    if not (v_ai ->> 'ok')::boolean then raise exception '%', v_ai ->> 'say' using errcode = '55000'; end if;
    update public.auto_drafts set status = '대기', stage = case when kind = 'trend' then '조사' else '쓰기' end, topic = null, doc = case when kind = 'trend' then null else doc end, article_id = null,
      note = left(coalesce(p_note, ''), 600), error = '', checks = '{}', tries = 0, tried_at = null, asked_by = (select auth.uid()), asked_at = now(), updated_by = (select auth.uid()), updated_at = now() where id = p_id;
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

-- 앞의 정의(20261230130000)에서: 저절로 쓰지 않는 동안의 트렌드 원고, HOW TO 사진의 번호 자리
create or replace function private.studio_request_open(p_from date, p_to date)
returns table (slot_id uuid, day date, hm text, line text, form text, due date, kind text, name text, say text)
language sql stable security definer set search_path = '' as $$
  with u as (
    -- 저절로 쓰지 않는 동안에는 트렌드 원고도 사람이 넣거나 맡겨야 한다
    select coalesce(public.ai_budget_state('auto-writer') ->> 'use', 'auto') <> 'auto' as by_hand
  ), s as (
    select a.*, array_to_string(a.wait, ' / ') as w,
      -- ROUTE 는 하루 전 금요일에 찍고, 나머지는 올리기 전 마지막 평일까지
      a.day - case when a.line = 'route' then 1 when extract(isodow from a.day) = 1 then 3 when extract(isodow from a.day) = 7 then 2 else 1 end as by_day,
      case a.line when 'trend' then 'TREND NOW' when 'howto' then btrim('HOW TO ' || a.form)
        else case when a.studio_id is not null and a.title <> '' then replace(a.title, 'WHAT’S ', '') else btrim(upper(a.line) || ' ' || a.form) end end as nm
      from public.auto_slots a
     where a.day between p_from and p_to and a.status in ('자료 기다림', '만드는 중') and a.job_id is null and a.line <> 'tour'
  ), k as (
    select s.id, '촬영' as kind, case
        when s.line = 'route' then nullif(concat_ws(', ',
          '팝업 3곳 이상 (지금 ' || substring(s.w from '찍은 팝업 (\d+)곳') || '곳)', case when s.w ~ '맛집 촬영 폴더' then '맛집 1곳' end), '')
        when s.line in ('curation', 'tips', 'spot') and s.w ~ '촬영 영상을 기다립니다' then '새로 찍은 팝업 1곳, 영상 ' || case s.line when 'curation' then '10' else '5' end || '개 이상'
      end as say from s
    union all
    select s.id, '맛집 정보', case when s.w ~ '맛집 글에서 금액' then '맛집 글에서 금액 빼기' when s.w ~ '다녀온 맛집의 이름' then '가게 이름, 먹은 음식, 맛 한마디' end
      from s where s.line = 'route'
    union all
    select s.id, '브랜드 허락', case when s.w ~ '이미지 사용 허락을 확인' then '이미지 사용 허락 확인' end
      from s where s.line = 'interview'
    union all
    select s.id, '원고 · 사진', nullif(concat_ws(', ',
        case when s.w ~ '원고에 고칠 것이 있습니다' then '저절로 쓴 원고 고치기' end,
        -- 사람이 그날 원고를 내렸으면 저절로 다시 쓰지 않는다
        case when s.w ~ '이 날짜의 트렌드 원고를 기다립니다' and (exists (select 1 from public.auto_drafts d where d.kind = 'trend' and d.day = s.day and d.status = '내림')
          or (select by_hand from u) and not exists (select 1 from public.trend_articles t where t.publish_on = s.day and t.removed_at is null)
             and not exists (select 1 from public.auto_drafts d where d.kind = 'trend' and d.day = s.day and d.asked_at is not null and d.status in ('대기', '쓰는 중'))) then '트렌드 원고 넣기' end,
        case when s.w ~ '카드 글을 기다립니다' then '원고의 카드 글 만들기' end,
        case when s.w ~ '새 공간 글을 기다립니다' then '정보와 사진을 갖춘 새 공간 글' end,
        case when s.w ~ '^사진이 있는 .+ \d+곳 \(\d+곳부터 만듦\)' then regexp_replace(s.w, '^사진이 있는 (.+) (\d+)곳 \((\d+)곳부터 만듦\).*$', '사진이 있는 \1 글 \3곳 이상 (지금 \2곳)') end,
        case when s.w ~ '표지 사진을 넣어 주세요' then '표지 사진 넣기' end,
        case when s.w ~ '번호 (자리|1, 2, 3 자리)' then '사진에서 번호 자리 누르기' end,
        '사진 ' || (select sum(m[1]::int) from regexp_matches(s.w, '사진 (\d+)장', 'g') m) || '장' || case when cardinality(s.wait) > 3 then ' 이상' else '' end || ' 넣기',
        case when s.w ~ '사진을 받지 못했습니다' then '빠진 사진 넣기' end,
        case when exists (select 1 from unnest(s.wait) x where x = '게시글 첫 문장' or (x ~ '^\d+장 ' and regexp_replace(x, '^\d+장 |사진 \d+장|번호 자리 [0-9, ]+|[, ]', '', 'g') <> '')) then '빈 글 칸 채우기' end), '')
      from s where s.line in ('trend', 'interview', 'venue', 'howto')
  )
  select s.id, s.day, s.hm, s.line, s.form, s.by_day, k.kind, s.nm, k.say from k join s on s.id = k.id where k.say is not null
$$;

revoke all on function public.auto_drafts_take(boolean, boolean), public.auto_draft_ask(date), private.auto_draft_room(date, uuid), public.auto_draft_set(uuid, text, text, text), private.studio_request_open(date, date) from public, anon, authenticated;
grant execute on function public.auto_drafts_take(boolean, boolean) to service_role;
grant execute on function public.auto_draft_ask(date), public.auto_draft_set(uuid, text, text, text) to authenticated;
-- 실제 계정으로만 볼 수 있는 확인
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('howto-rule', '콘텐츠 제작실', 'PC', '검수자', 'HOW TO 번호를 누르면 확인 대기가 되는지',
   E'제작 › 한 주 편성에서 HOW TO 편의 ''번호 누르기''를 누릅니다.\n사진마다 1, 2, 3 자리를 누르고 한 주 편성으로 돌아옵니다.\n글이 어색하면 ''AI로 다시 쓰기''를 눌러 봅니다.',
   '번호를 다 누른 편이 ''확인 대기''로 바뀝니다. ''AI로 다시 쓰기''는 한 번 물은 뒤 글을 새로 씁니다.', '/review?s=make', '2026-12-30', 1310)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';
