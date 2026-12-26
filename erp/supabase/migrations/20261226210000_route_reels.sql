-- ROUTE 를 성수 한 편 · 홍대 한 편, 매주 릴스 두 편으로 (2026-12-26 대표 '루트는 홍대와 성수 두군데 촬영을 하면 2개로 만들 수 있어' · 카드에서 '릴스 두 편')
--  ① 가운데에 들르는 맛집은 다녀온 팀원이 적은 것만(auto_slots.meal) ② 릴스 커버 모양에 route ③ 키비주얼은 이제 팝업순례만 써서, 허락 표시가 다시 부르는 자리도 순례만
alter table public.auto_slots add column if not exists meal jsonb;
alter table public.auto_slots drop constraint if exists auto_slots_meal_check;
alter table public.auto_slots add constraint auto_slots_meal_check check (meal is null or (line = 'route' and jsonb_typeof(meal) = 'object' and octet_length(meal::text) <= 1000));

create or replace function public.auto_meal_save(p_id uuid, p_name text, p_dish text, p_taste text, p_ad boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_name text := btrim(coalesce(p_name, '')); v_dish text := btrim(coalesce(p_dish, '')); v_taste text := btrim(coalesce(p_taste, ''));
begin
  if not (select public.is_active_member()) or exists (select 1 from public.profiles where id = (select auth.uid()) and coalesce(is_agent, false)) then raise exception '다녀온 팀원만 적을 수 있습니다.' using errcode = '42501'; end if;
  if char_length(v_name) not between 1 and 20 or char_length(v_dish) not between 1 and 30 or char_length(v_taste) not between 1 and 60 then raise exception '가게 이름 20자, 음식 30자, 맛 60자까지 모두 적어 주세요.'; end if;
  update public.auto_slots set meal = jsonb_build_object('name', v_name, 'dish', v_dish, 'taste', v_taste, 'ad', coalesce(p_ad, false), 'by', (select auth.uid()), 'at', now()),
    status = '자료 기다림', job_id = null, tried_at = null, updated_at = now()
    where id = p_id and line = 'route' and status in ('자료 기다림', '실패');
  if not found then raise exception '이미 만들고 있거나 만든 릴스입니다. 화면을 새로고침해 주세요.'; end if;
end $$;
revoke all on function public.auto_meal_save(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.auto_meal_save(uuid, text, text, text, boolean) to authenticated;

create or replace function public.auto_permit_set(p_slug text, p_title text, p_ok boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.is_active_member()) or exists (select 1 from public.profiles where id = (select auth.uid()) and coalesce(is_agent, false)) then raise exception '팀원만 표시할 수 있습니다.' using errcode = '42501'; end if;
  insert into public.auto_permits (slug, title, ok, by_id, at) values (p_slug, left(coalesce(p_title, ''), 200), coalesce(p_ok, false), (select auth.uid()), now())
  on conflict (slug) do update set ok = excluded.ok, title = excluded.title, by_id = excluded.by_id, at = now();
  -- 이 팝업을 기다리던 자리는 다음 차례에 바로 다시 만든다
  update public.auto_slots set tried_at = null where line = 'tour' and status = '자료 기다림';
end $$;

create or replace function private.reel_plan_problem(p jsonb, p_full boolean)
returns text language plpgsql immutable set search_path = '' as $$
declare b jsonb; s jsonb; v_role text; v_rank int; v_last int := 0; v_open int := 0; v_brand int := 0; v_space int := 0; v_close int := 0;
begin
  if coalesce(jsonb_typeof(p), '') <> 'object' or length(p::text) > 60000 or coalesce(jsonb_typeof(p -> 'blocks'), '') <> 'array' or jsonb_array_length(p -> 'blocks') not between 4 and 14
    or coalesce(jsonb_typeof(p -> 'cover'), '') <> 'object' or coalesce(jsonb_typeof(p -> 'cover' -> 'tags'), '') <> 'array' or coalesce(jsonb_typeof(p -> 'cover' -> 'lines'), '') <> 'array'
    or jsonb_array_length(p -> 'cover' -> 'tags') > 6 or jsonb_array_length(p -> 'cover' -> 'lines') > 3 or octet_length(coalesce(p -> 'look', '{}'::jsonb)::text) > 2000 then return '릴스 형식이 맞지 않습니다.'; end if;
  -- 질문으로 여는 릴스: 고를 수 있는 커버와 네 칸 사진
  if (p ? 'covers' and (jsonb_typeof(p -> 'covers') <> 'array' or jsonb_array_length(p -> 'covers') > 8)) or (p -> 'cover' ? 'more' and (jsonb_typeof(p -> 'cover' -> 'more') <> 'array' or jsonb_array_length(p -> 'cover' -> 'more') > 3))
    or coalesce(p -> 'cover' ->> 'style', 'item') not in ('ask', 'number', 'grid', 'lens', 'band', 'item', 'curation', 'route', 'tips', 'spot') then return '커버 형식이 맞지 않습니다.'; end if;
  if char_length(btrim(coalesce(p ->> 'title', ''))) not between p_full::int and 18 then return '제목은 18자까지 적어 주세요.'; end if;
  if char_length(btrim(coalesce(p -> 'cover' ->> 'name', ''))) not between p_full::int and 14 then return '표지 이름은 14자까지 적어 주세요.'; end if;
  for b in select x from jsonb_array_elements(p -> 'blocks') x loop
    v_role := b ->> 'role';
    v_rank := case v_role when 'open' then 1 when 'brand' then 2 when 'space' then 3 when 'close' then 4 end;
    if v_rank is null or v_rank < v_last then return '장면 순서가 맞지 않습니다.'; end if;
    v_last := v_rank;
    if v_rank = 1 then v_open := v_open + 1; elsif v_rank = 2 then v_brand := v_brand + 1; elsif v_rank = 3 then v_space := v_space + 1; else v_close := v_close + 1; end if;
    if char_length(btrim(coalesce(b ->> 'say', ''))) not between p_full::int and 90 then return '멘트는 한 칸에 1자부터 90자까지입니다.'; end if;
    if coalesce(jsonb_typeof(b -> 'shots'), '') <> 'array' or jsonb_array_length(b -> 'shots') not between 1 and 8 then return '장면마다 컷이 1개부터 8개까지 있어야 합니다.'; end if;
    for s in select x from jsonb_array_elements(b -> 'shots') x loop
      if coalesce(jsonb_typeof(s -> 'clip'), '') <> 'number' or coalesce(jsonb_typeof(s -> 'start'), '') <> 'number' or coalesce(jsonb_typeof(s -> 'seconds'), '') <> 'number' then return '컷 형식이 맞지 않습니다.'; end if;
    end loop;
  end loop;
  if v_open <> 1 or v_brand <> 1 or v_space = 0 or v_close <> 1 then return '시작 멘트, 브랜드 소개, 공간 소개, 마지막 멘트가 모두 있어야 합니다.'; end if;
  return null;
end $$;
revoke all on function private.reel_plan_problem(jsonb, boolean) from public, anon, authenticated;

notify pgrst, 'reload schema';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('auto-route-reel', '마케팅', '컴퓨터', '모두', '다녀온 맛집을 적으면 ROUTE 릴스가 만들어지는지',
   E'촬영 폴더 이름을 날짜 뒤에 동네를 붙여 만듭니다(예: 20270108_성수). 맛집 폴더 이름은 ''맛집''으로 시작합니다.\n콘텐츠 제작실 › 제작에서 ''WHAT’S ROUTE 성수'' 카드를 누릅니다.\n가게 이름, 먹은 음식, 맛 한마디를 적고 ''맛집 저장''을 누릅니다.\n끝난 릴스를 처음부터 끝까지 봅니다.',
   '팝업 서너 곳과 맛집이 걷는 순서대로 나오고, 번호와 가게 이름이 맞고, 음식을 제공받았다고 적었으면 자막 아래에 표시가 나옵니다.', '/review?s=make', '2026-12-26', 1321)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
