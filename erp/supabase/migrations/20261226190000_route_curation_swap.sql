-- ROUTE 와 CURATION 의 이름을 맞바꿈 (2026-12-26 대표 '루트와 큐레이션 이름교체하고 루트에는 성수와 홍대 팝업 순례를 하는 코스로 수정해 그리고 순례중간에 맛집 한곳에서 음식 먹고 소개하는 기획을 넣어')
--  ① ROUTE = 성수나 홍대 한 동네를 걷는 순례 코스 캐러셀(가운데에 맛집 한 곳) ② CURATION = 우리가 고른 팝업 한 곳을 소개하는 릴스
--  앞의 이름으로 만든 콘텐츠와 템플릿은 없음(적용 전에 세어 봄). 있으면 제약이 거절하고 아무것도 바뀌지 않는다
alter table public.studio_items drop constraint studio_items_series_check;
alter table public.studio_items add constraint studio_items_series_check check (series in ('interview', 'tour', 'brand', 'items', 'venue', 'trend', 'route', 'howto', 'free'));
alter table public.studio_templates drop constraint studio_templates_series_check;
alter table public.studio_templates add constraint studio_templates_series_check check (series in ('interview', 'venue', 'tour', 'trend', 'route', 'howto', 'free'));

create or replace function private.reel_plan_problem(p jsonb, p_full boolean)
returns text language plpgsql immutable set search_path = '' as $$
declare b jsonb; s jsonb; v_role text; v_rank int; v_last int := 0; v_open int := 0; v_brand int := 0; v_space int := 0; v_close int := 0;
begin
  if coalesce(jsonb_typeof(p), '') <> 'object' or length(p::text) > 60000 or coalesce(jsonb_typeof(p -> 'blocks'), '') <> 'array' or jsonb_array_length(p -> 'blocks') not between 4 and 14
    or coalesce(jsonb_typeof(p -> 'cover'), '') <> 'object' or coalesce(jsonb_typeof(p -> 'cover' -> 'tags'), '') <> 'array' or coalesce(jsonb_typeof(p -> 'cover' -> 'lines'), '') <> 'array'
    or jsonb_array_length(p -> 'cover' -> 'tags') > 6 or jsonb_array_length(p -> 'cover' -> 'lines') > 3 or octet_length(coalesce(p -> 'look', '{}'::jsonb)::text) > 2000 then return '릴스 형식이 맞지 않습니다.'; end if;
  -- 질문으로 여는 릴스: 고를 수 있는 커버와 네 칸 사진
  if (p ? 'covers' and (jsonb_typeof(p -> 'covers') <> 'array' or jsonb_array_length(p -> 'covers') > 8)) or (p -> 'cover' ? 'more' and (jsonb_typeof(p -> 'cover' -> 'more') <> 'array' or jsonb_array_length(p -> 'cover' -> 'more') > 3))
    or coalesce(p -> 'cover' ->> 'style', 'item') not in ('ask', 'number', 'grid', 'lens', 'band', 'item', 'curation', 'tips', 'spot') then return '커버 형식이 맞지 않습니다.'; end if;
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

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-reel-series', '마케팅', '컴퓨터', '모두', '릴스를 CURATION, TIPS, SPOT 모양으로 만들 수 있는지',
   E'콘텐츠 제작실 › 제작 › 릴스에서 시리즈 ''SPOT''을 고르고 촬영 폴더를 골라 ''편집 요청''을 누릅니다.\n멘트가 준비되면 편집 화면을 열어 ''자리 표시''를 바닥의 맞는 자리로 끌어 옮깁니다.\n''이대로 만들기''를 누르고 끝났다는 알림을 기다립니다.',
   '완성본에 두 줄 제목, 자막, 여기 서세요 표시가 편집 화면과 같은 자리에 나오고, 끝 화면에 THE WEEKLY 로고와 주소가 가운데로 나옵니다.', '/review?m=video', '2026-12-26', 1290)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
