-- ROUTE 자리를 촬영한 지역만큼 (2026-12-31 대표 '루트 제작할때 성수 뿐만아니라 홍대 여의 잠실등을 취재분이 있으면 제작하고')
--  - 성수와 홍대로 정해 두던 자리를 없애고, 금요일에 팝업 세 곳 이상 찍은 지역이 생기면 auto-make 가 이 함수로 자리를 만든다
--  - 촬영분이 없는 지역의 빈 자리는 치운다. 맛집을 적었거나 릴스를 맡긴 자리, 사람이 쉬게 한 지역은 그대로 둔다
--  - 시각: 토 15시, 토 18시, 일 12시, 일 15시 차례(네 편까지). 이미 자리가 있는 지역은 시각을 옮기지 않는다

create or replace function public.auto_routes_sync(p_sat date, p_regions text[])
returns int language plpgsql security definer set search_path = '' as $$
declare v_now timestamp := now() at time zone 'Asia/Seoul'; v_area text; v_day date; v_hm text; n int := 0;
begin
  if p_sat is null or extract(isodow from p_sat) <> 6 then raise exception '토요일을 넣어 주세요.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('auto_routes_sync'));
  delete from public.auto_slots where line = 'route' and day between greatest(p_sat, v_now::date) and p_sat + 1 and status in ('자료 기다림', '쉼')
    and studio_id is null and job_id is null and review_id is null and meal is null and not (form = any (coalesce(p_regions, '{}')));
  foreach v_area in array coalesce(p_regions, '{}') loop
    continue when btrim(v_area) = '' or exists (select 1 from public.auto_slots where line = 'route' and form = v_area and day between p_sat and p_sat + 1);
    -- 만들고 확인할 한 시간은 남긴다
    select x.d, x.h into v_day, v_hm from (values (1, p_sat, '15:00'), (2, p_sat, '18:00'), (3, p_sat + 1, '12:00'), (4, p_sat + 1, '15:00')) x(o, d, h)
     where x.d + x.h::time > v_now + interval '1 hour' and not exists (select 1 from public.auto_slots s where s.line = 'route' and s.day = x.d and s.hm = x.h) order by x.o limit 1;
    exit when v_day is null;
    insert into public.auto_slots (day, hm, line, form) values (v_day, v_hm, 'route', v_area);
    n := n + 1; v_day := null;
  end loop;
  return n;
end $$;
revoke all on function public.auto_routes_sync(date, text[]) from public, anon, authenticated;
grant execute on function public.auto_routes_sync(date, text[]) to service_role;

-- 촬영 할 일의 폴더 안내: ROUTE 는 지역을 정해 두지 않고 찍은 곳의 이름을 붙인다. 나머지는 20261230130000 과 같음
create or replace function private.studio_request_text(p_week date, p_from date, p_kind text)
returns table (slots uuid[], due date, title text, memo text)
language sql stable security definer set search_path = '' as $$
  with o as (select * from private.studio_request_open(greatest(p_week, p_from), p_week + 6) x where x.kind = p_kind)
  select array_agg(o.slot_id order by o.day, o.hm, o.form), greatest(min(o.due), p_from),
    case p_kind when '촬영' then '콘텐츠 촬영' when '맛집 정보' then 'ROUTE 맛집 정보 적기' when '원고 · 사진' then '콘텐츠 원고 · 사진 채우기' else '브랜드 이미지 허락 확인' end
      || ' (' || to_char(p_week, 'FMMM"월" FMDD"일"') || ' ~ ' || to_char(p_week + 6, 'FMMM"월" FMDD"일"') || ')',
    concat_ws(E'\n',
      '이 주에 올릴 콘텐츠에서 아직 비어 있는 것입니다. 채우면 저절로 만들어지고, 다 채우면 이 할 일도 저절로 끝납니다.', '',
      string_agg('- ' || private.studio_day(o.day) || ' ' || o.name || ': ' || o.say || ' · ' || private.studio_day(greatest(o.due, p_from)) || '까지', E'\n' order by o.day, o.hm, o.form), '',
      case p_kind
        when '촬영' then concat_ws(E'\n', '드라이브 폴더 이름 (팝업 아이템 / 그달 폴더 아래)',
          case when bool_or(o.line <> 'route') then '- 릴스: 찍은 날짜 여덟 자리 / 팝업 이름 / 영상 (예: ' || to_char(greatest(min(o.due) filter (where o.line <> 'route'), p_from), 'YYYYMMDD') || ' / 팝업 이름 / 영상)' end,
          '- ROUTE: ' || to_char(p_week + 4, 'YYYYMMDD') || '_지역 / 팝업 이름 / 영상 (지역은 성수, 홍대, 여의도, 잠실처럼 찍은 곳)',
          '- ROUTE 맛집: ' || to_char(p_week + 4, 'YYYYMMDD') || '_지역 / 맛집 가게이름 / 영상, 3개 이상',
          '- ROUTE 는 금요일에 한 지역에서 팝업 3곳 이상, 팝업마다 5개 이상 찍으면 만들어집니다')
        when '맛집 정보' then '다녀온 사람만 적습니다. 가격은 적지 않습니다. 한 주 화면에서 ROUTE 를 눌러 적어 주세요.'
        when '브랜드 허락' then '허락한 사진만 씁니다. 한 주 화면에서 그 인터뷰를 눌러 확인해 주세요.'
        else '한 주 화면에서 그 편을 눌러 넣어 주세요.' end,
      '', '[한 주 화면 열기](https://wkly-erp.pages.dev/review?s=make&of=' || p_week || ')')
  from o having count(*) > 0
$$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('auto-route-reel', '마케팅', '컴퓨터', '모두', '촬영한 지역의 ROUTE 릴스가 만들어지는지',
   E'금요일에 찍은 것을 날짜 뒤에 지역을 붙인 폴더에 넣습니다(예: 20270108_잠실). 팝업은 3곳 이상, 맛집 폴더 이름은 ''맛집''으로 시작합니다.\n콘텐츠 제작실 › 제작의 한 주 편성에서 ''WHAT’S ROUTE'' 아래 그 지역 카드를 누릅니다.\n가게 이름, 먹은 음식, 맛 한마디를 적고 ''맛집 저장''을 누릅니다.\n''확인 대기''가 되면 릴스를 봅니다.',
   '찍은 지역만 카드가 생기고, 팝업 서너 곳과 맛집이 걷는 순서대로 나오며 번호와 이름이 맞습니다.', '/review?s=make', '2026-12-31', 1321)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';
