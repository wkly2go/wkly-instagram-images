-- 팝업 아이템은 금요일과 토요일 오전 10시부터 (2026-12-31 대표 '팝업아이템 홈페이지는 금요일과 토요일로 배포 일정 잡아' · '팝업 아이템 배포에 관한것은 인트라넷에 만들어')
-- 확인한 글만 올라가는 것은 그대로. 하루 65건까지, 먼저 끝나는 팝업부터. 같은 규칙을 화면은 lib/studio/itemPlan.ts 로 보여 줌(함께 고칠 것)

-- 개발실에서 손으로 올리는 아이템: { 아이템 번호: 올리는 날 }. 여기 있는 것은 올리는 PC 로 보내지 않음(두 번 올라가지 않게)
alter table public.popups add column if not exists item_hand jsonb not null default '{}'::jsonb;

create or replace function private.item_slot(p_from timestamptz)
returns timestamptz language sql immutable set search_path = '' as $$
  select greatest(p_from, (d.day + time '10:00') at time zone 'Asia/Seoul')
    from (select (p_from at time zone 'Asia/Seoul')::date + n as day, n from generate_series(0, 7) n) d
   where extract(isodow from d.day) in (5, 6) and (d.n > 0 or extract(hour from p_from at time zone 'Asia/Seoul') < 21)
   order by d.day limit 1
$$;
create or replace function private.item_open(p_now timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select extract(isodow from p_now at time zone 'Asia/Seoul') in (5, 6)
     and (select count(*) from public.home_posts h where h.source = 'item' and h.status = '올림' and (h.posted_at at time zone 'Asia/Seoul')::date = (p_now at time zone 'Asia/Seoul')::date)
       + (select count(*) from public.popups p, jsonb_each_text(p.item_hand) x where p.removed_at is null and x.value = to_char(p_now at time zone 'Asia/Seoul', 'YYYY-MM-DD')) < 65
$$;

create or replace function public.home_post_add(p_review uuid, p_posts jsonb, p_at timestamptz default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); r public.content_reviews; x jsonb; v_photos uuid[]; n integer := 0; p public.popups; v_item boolean;
begin
  if not private.review_is_reviewer(v_me) then raise exception '검수자만 홈페이지에 배포할 수 있습니다.' using errcode = '42501'; end if;
  if jsonb_typeof(p_posts) is distinct from 'array' or jsonb_array_length(p_posts) not between 1 and 20 then raise exception '올릴 글을 확인해 주세요.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_review and removed_at is null for update;
  if not found or r.kind <> '홈페이지' or r.status <> '승인' then raise exception '승인된 홈페이지 글만 배포할 수 있습니다.' using errcode = '22023'; end if;
  for x in select value from jsonb_array_elements(p_posts) loop
    v_item := x ->> 'source' = 'item';
    if v_item then
      select * into p from public.popups where id = (x ->> 'source_id')::uuid for update;
      if p.links ? (x ->> 'key') or exists (select 1 from public.home_posts h where h.source = 'item' and h.source_id = p.id and h.key = x ->> 'key' and h.status <> '취소') then continue; end if;
      if p.item_hand ? (x ->> 'key') then raise exception '개발실에서 직접 올리는 아이템이 들어 있습니다. 올린 뒤 주소가 적힙니다.' using errcode = '22023'; end if;
    end if;
    select coalesce(array_agg(value::uuid order by ordinality), '{}') into v_photos from jsonb_array_elements_text(x -> 'photos') with ordinality;
    if cardinality(v_photos) = 0 or exists (select 1 from unnest(v_photos) f0 where not exists (
      select 1 from public.content_review_files f where f.id = f0 and f.review_id = r.id and f.version = r.version and f.mime like 'image/%')) then
      raise exception '검수에 올린 사진만 쓸 수 있습니다.' using errcode = '22023';
    end if;
    insert into public.home_posts (review_id, key, source, source_id, board, category, title, html, photos, pop, publish_at, approved_by)
    values (r.id, coalesce(x ->> 'key', 'home'), x ->> 'source', (x ->> 'source_id')::uuid, x ->> 'board', x ->> 'category', btrim(x ->> 'title'), x ->> 'html', v_photos,
      nullif(x -> 'pop', 'null'::jsonb), case when v_item then private.item_slot(now()) else greatest(coalesce(p_at, now()), now()) end, v_me)
    on conflict (review_id, key) where status <> '취소' do nothing;
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- 하나 꺼내기: 앞과 같고, 팝업 아이템은 금 · 토에 하루 65건까지, 먼저 끝나는 팝업부터
create or replace function public.home_post_claim(p_version text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare h public.home_posts; v_hour integer := extract(hour from now() at time zone 'Asia/Seoul'); v_item boolean;
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '검수자 계정으로 열어 주세요.' using errcode = '42501'; end if;
  insert into public.home_runner (one, seen_at, version) values (true, now(), left(p_version, 20))
    on conflict (one) do update set seen_at = now(), version = excluded.version;
  update public.home_posts set status = '확인 필요', error = '올리는 중에 멈췄습니다. 홈페이지에 올라갔는지 확인해 주세요.', updated_at = now()
   where status = '올리는 중' and claimed_at < now() - interval '10 minutes';
  if v_hour not between 10 and 20 or btrim(p_version) = '' or exists (select 1 from public.home_posts where status = '올리는 중') then return null; end if;
  v_item := private.item_open(now());
  update public.home_posts set status = '올리는 중', claimed_at = now(), tries = tries + 1, error = null, updated_at = now()
   where id = (select q.id from public.home_posts q join public.content_reviews r on r.id = q.review_id and r.removed_at is null and r.status in ('승인', '게시함')
                left join public.popups p on q.source = 'item' and p.id = q.source_id
                where q.status = '승인' and q.publish_at <= now() and (q.source <> 'item' or v_item)
                order by q.publish_at, p.ends nulls first, q.approved_at, q.key limit 1 for update of q skip locked)
  returning * into h;
  if h.id is null then return null; end if;
  return jsonb_build_object('id', h.id, 'board', h.board, 'category', h.category, 'title', h.title, 'html', h.html,
    'photos', (select jsonb_agg(f.path order by t.n) from unnest(h.photos) with ordinality t (id, n) join public.content_review_files f on f.id = t.id));
end $$;

-- 앞 묶음이 금요일을 기다리는 동안에도 다음 20건을 확인할 수 있게: 이미 줄에 선 검수는 새 검수로 이을 수 있음
create or replace function public.popup_sent(p_id uuid, p_part text, p_review uuid, p_doc jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); t public.popups; r public.content_reviews; v_old uuid;
begin
  if not private.review_person(v_me) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_part is null or p_part not in ('home', 'item') or p_doc is null or jsonb_typeof(p_doc) <> 'object' then raise exception '보낼 글이 없습니다.' using errcode = '22023'; end if;
  select * into t from public.popups where id = p_id and removed_at is null for update;
  if not found then raise exception '팝업을 찾지 못했습니다.' using errcode = '22023'; end if;
  v_old := case p_part when 'home' then t.home_review_id else t.item_review_id end;
  select * into r from public.content_reviews where id = p_review for share;
  if r.id is null or r.status <> '검수 대기' or r.kind <> '홈페이지'
     or p_review is not distinct from (case p_part when 'home' then t.item_review_id else t.home_review_id end)
     or not (v_old is not distinct from p_review
       or r.created_by = v_me and (v_old is null or exists (select 1 from public.content_reviews o where o.id = v_old and (o.status = '내림'
         or p_part = 'item' and (o.status = '게시함' or o.status = '승인' and exists (select 1 from public.home_posts h where h.review_id = o.id and h.status <> '취소')))))) then
    raise exception '검수함과 잇지 못했습니다.' using errcode = '22023';
  end if;
  if p_part = 'home' then update public.popups set home_review_id = p_review, home_doc = p_doc where id = p_id;
  else update public.popups set item_review_id = p_review, item_doc = p_doc where id = p_id; end if;
end $$;

-- 개발실에서 손으로 올릴 아이템과 날짜 적기. p_day 를 비우면 아직 안 올린 것을 되돌림. 화면에서는 부르지 않음
create or replace function private.popup_items_by_hand(p_id uuid, p_day date, p_ids text[] default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare t public.popups; v_ids text[];
begin
  if p_day is not null and extract(isodow from p_day) not in (5, 6) then raise exception '팝업 아이템은 금요일과 토요일에만 올립니다.' using errcode = '22023'; end if;
  select * into t from public.popups where id = p_id and removed_at is null for update;
  if not found then raise exception '팝업을 찾지 못했습니다.' using errcode = '22023'; end if;
  select coalesce(array_agg(i ->> 'id'), '{}') into v_ids from jsonb_array_elements(t.doc -> 'items') i
   where (p_ids is null or i ->> 'id' = any (p_ids)) and not t.links ? (i ->> 'id')
     and not exists (select 1 from public.home_posts h where h.source = 'item' and h.source_id = p_id and h.key = i ->> 'id' and h.status <> '취소');
  update public.popups set item_hand = case when p_day is null then item_hand - v_ids
    else item_hand || coalesce((select jsonb_object_agg(k, to_char(p_day, 'YYYY-MM-DD')) from unnest(v_ids) k), '{}'::jsonb) end where id = p_id;
  return cardinality(v_ids);
end $$;
-- 손으로 올린 뒤 주소 적기: { 아이템 번호: 글 주소 }. 이 팝업에 있는 번호와 더위클리 홈페이지 글 주소만
create or replace function private.popup_items_posted(p_id uuid, p_links jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare t public.popups; n integer;
begin
  select * into t from public.popups where id = p_id and removed_at is null for update;
  if not found then raise exception '팝업을 찾지 못했습니다.' using errcode = '22023'; end if;
  if jsonb_typeof(p_links) is distinct from 'object' or exists (select 1 from jsonb_each_text(p_links) x where x.value !~ '^https://(www\.)?thewklyn\.com/[^[:space:]]*[?&]idx=[0-9]+' or length(x.value) > 400
     or not exists (select 1 from jsonb_array_elements(t.doc -> 'items') i where i ->> 'id' = x.key)) then
    raise exception '아이템 번호와 글 주소를 확인해 주세요.' using errcode = '22023';
  end if;
  if (select count(distinct value) <> count(*) from jsonb_each_text(p_links)) then raise exception '같은 주소가 두 번 들어 있습니다.' using errcode = '22023'; end if;
  update public.popups set links = links || p_links,
    item_hand = (select coalesce(jsonb_object_agg(k, to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD')), '{}'::jsonb) from jsonb_object_keys(p_links) k) || item_hand where id = p_id;
  select count(*) into n from jsonb_object_keys(p_links);
  return n;
end $$;
revoke all on function private.item_slot(timestamptz), private.item_open(timestamptz), private.popup_items_by_hand(uuid, date, text[]), private.popup_items_posted(uuid, jsonb) from public, anon, authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-item-days', '제작실', 'PC', '관리자', '''확인하고 배포''를 누른 팝업 아이템이 금요일이나 토요일에 올라가는지',
   E'제작 › 홈페이지에서 팝업 아이템 한 묶음을 열어 ''확인하고 배포''를 누릅니다.\n제작 › 팝업 아이템의 ''배포 일정''에서 그 팝업이 ''대기''로 보이는지 봅니다.\n그 금요일이나 토요일 오전 10시 뒤에 올리는 PC를 켜 두고 다시 봅니다.',
   '정한 날에만 ''올림''으로 바뀌고, ''글 열기''를 누르면 홈페이지 글이 열립니다.', '/review?m=item', '2026-12-31', 1259)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';
