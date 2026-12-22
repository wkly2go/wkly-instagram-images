-- 투표 화면에 캐릭터 가족 모두 보이기 (2026-12-22 대표 '팀원들에게 보이게하고 케릭터들 모두 보이게 해줘')
-- 이름 투표 대상은 핑크 핀 하나(voting) — '콕이'는 후보 이름이라 그림에는 쓰지 않음(표가 치우치지 않게). 나머지 이름은 가칭.
alter table public.polls add column if not exists cast_members jsonb not null default '[]'::jsonb
  check (jsonb_typeof(cast_members) = 'array' and jsonb_array_length(cast_members) <= 12);

-- 앞의 것(20261222120000)과 같고 'cast' 한 줄만 더함. 권한은 그대로 이어짐
create or replace function public.poll_current(p_light boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_admin boolean := public.is_admin();
  p public.polls;
  v_status text;
  v_mine jsonb;
  v_show boolean;
begin
  if not public.is_active_member() then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  select * into p from public.polls x where x.status <> '준비' or v_admin order by x.created_at desc limit 1;
  if not found then return null; end if;
  v_status := case when p.status = '진행' and p.closes_at <= now() then '마감' else p.status end;
  select coalesce(jsonb_agg(v.option_id), '[]'::jsonb) into v_mine
    from public.poll_votes v join public.poll_options o on o.id = v.option_id and not o.hidden
   where v.poll_id = p.id and v.user_id = v_me;
  v_show := v_status = '마감' or jsonb_array_length(v_mine) > 0;
  return jsonb_build_object(
    'id', p.id, 'title', p.title, 'description', p.description,
    'image', case when p_light then null else p.image end,
    'cast', case when p_light then '[]'::jsonb else p.cast_members end,
    'status', v_status, 'closes_at', p.closes_at, 'max_choices', p.max_choices, 'max_adds', p.max_adds,
    'voters', (select count(distinct v.user_id) from public.poll_votes v join public.poll_options o on o.id = v.option_id and not o.hidden where v.poll_id = p.id),
    'eligible', (select count(*) from public.profiles x where x.active and not x.is_agent),
    'my_votes', v_mine,
    'options', case when p_light then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'name', o.name, 'name_en', o.name_en, 'note', o.note, 'image', o.image,
        'mine', o.created_by is not distinct from v_me, 'hidden', o.hidden,
        'votes', case when v_show then (select count(*) from public.poll_votes v where v.poll_id = p.id and v.option_id = o.id) end
      ) order by o.sort, o.created_at)
      from public.poll_options o where o.poll_id = p.id and (v_admin or not o.hidden)), '[]'::jsonb) end
  );
end $$;

update public.polls set
  title = '핑크 핀 이름 정하기',
  description = '더위클리 캐릭터 가족의 주인공, 핑크 핀에게 어울리는 이름을 골라 주세요.',
  image = '/poll/cast-1.webp',
  cast_members = '[
    {"name": "핑크 핀", "motif": "지도 핀", "note": "갈 곳을 짚어 주는 길잡이", "image": "/poll/cast-1.webp", "voting": true},
    {"name": "담이", "motif": "쇼핑백", "note": "뭐든 담아 오는 수집가", "image": "/poll/cast-2.webp"},
    {"name": "톡이", "motif": "말풍선", "note": "소문을 톡 터뜨리는 소식통", "image": "/poll/cast-3.webp"},
    {"name": "뿅이", "motif": "팝업 상자", "note": "뿅 나타나는 분위기 메이커", "image": "/poll/cast-4.webp"},
    {"name": "착이", "motif": "차양 가게", "note": "공간을 착 펼치는 사장님", "image": "/poll/cast-5.webp"},
    {"name": "척이", "motif": "대기표", "note": "표를 척 꺼내는 눈치왕", "image": "/poll/cast-6.webp"}
  ]'::jsonb
where key = 'mascot-name-2026';
