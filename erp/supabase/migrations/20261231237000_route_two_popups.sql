-- ROUTE 는 한 동네에 한 편 (2026-12-31 대표 '홍대와 영등포를 구분할 수 있어 두편으로')
--  - 동네를 섞지 않는 대신 한 지역에서 팝업 두 곳부터 만든다 (앞은 세 곳). 자리를 만드는 것은 auto-make 의 routeAreas
--  - 아래 두 함수는 20261231210000 과 같고, 할 일에 적는 '3곳'만 '2곳'으로 바뀐다
create or replace function private.studio_request_open(p_from date, p_to date)
returns table (slot_id uuid, day date, hm text, line text, form text, due date, kind text, name text, say text)
language sql stable security definer set search_path = '' as $$
  with u as (
    -- 저절로 쓰지 않는 동안에는 트렌드 원고도 사람이 넣거나 맡겨야 한다
    select coalesce(public.ai_budget_state('auto-writer') ->> 'use', 'auto') <> 'auto' as by_hand
  ), s as (
    select a.*, array_to_string(a.wait, ' / ') as w,
      -- ROUTE 는 한 주 앞 금요일에 찍고, 나머지는 올리기 전 마지막 평일까지
      a.day - case when a.line = 'route' then 7 when extract(isodow from a.day) = 1 then 3 when extract(isodow from a.day) = 7 then 2 else 1 end as by_day,
      case a.line when 'trend' then 'TREND NOW' when 'howto' then btrim('HOW TO ' || a.form)
        else case when a.studio_id is not null and a.title <> '' then replace(a.title, 'WHAT’S ', '') else btrim(upper(a.line) || ' ' || a.form) end end as nm
      from public.auto_slots a
     where a.day between p_from and p_to and a.status in ('자료 기다림', '만드는 중') and a.job_id is null and a.line <> 'tour'
  ), k as (
    select s.id, '촬영' as kind, case
        when s.line = 'route' then nullif(concat_ws(', ',
          '팝업 2곳 이상 (지금 ' || substring(s.w from '찍은 팝업 (\d+)곳') || '곳)', case when s.w ~ '맛집 촬영 폴더' then '맛집 1곳' end), '')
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
          '- ROUTE: ' || to_char(p_week - 3, 'YYYYMMDD') || '_지역 / 팝업 이름 / 영상 (지역은 성수, 홍대, 여의도, 영등포, 잠실처럼 찍은 곳)',
          '- ROUTE 맛집: ' || to_char(p_week - 3, 'YYYYMMDD') || '_지역 / 맛집 가게이름 / 영상, 3개 이상',
          '- ROUTE 는 한 지역에서 팝업 2곳 이상, 팝업마다 5개 이상 찍으면 만들어져 다음 금요일 21시에 올라갑니다')
        when '맛집 정보' then '다녀온 사람만 적습니다. 가격은 적지 않습니다. 한 주 화면에서 ROUTE 를 눌러 적어 주세요.'
        when '브랜드 허락' then '허락한 사진만 씁니다. 한 주 화면에서 그 인터뷰를 눌러 확인해 주세요.'
        else '한 주 화면에서 그 편을 눌러 넣어 주세요.' end,
      '', '[한 주 화면 열기](https://wkly-erp.pages.dev/review?s=make&of=' || p_week || ')')
  from o having count(*) > 0
$$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('auto-route-reel', '마케팅', '컴퓨터', '모두', '촬영한 지역의 ROUTE 릴스가 만들어지는지',
   E'금요일에 찍은 것을 날짜 뒤에 지역을 붙인 폴더에 넣습니다(예: 20270108_잠실). 팝업은 2곳 이상, 맛집 폴더 이름은 ''맛집''으로 시작합니다.\n콘텐츠 제작실 › 제작의 한 주 편성에서 ''WHAT’S ROUTE'' 아래 그 지역 카드를 누릅니다.\n가게 이름, 먹은 음식, 맛 한마디를 적고 ''맛집 저장''을 누릅니다.\n''확인 대기''가 되면 릴스를 봅니다.',
   '찍은 지역만 다음 금요일 21시에 카드가 생기고, 팝업 두 곳에서 네 곳까지와 맛집이 걷는 순서대로 나오며 번호와 이름이 맞습니다. 표지에는 그 코스를 묶는 문구가 크게 나옵니다.', '/review?s=make', '2026-12-31', 1321)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';
