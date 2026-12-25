-- 제작실 › 광고 › A/B 테스트 (2026-12-25 대표 '광고 기획 제작 집행 배포 관리 테스트 분석 보고, 소재 제작까지 모두 관장하게 만들어')
--  무엇과 무엇을 견주는지와 사람이 정한 결과만 저장. 숫자는 post_metrics · ad_daily 에서 화면이 바로 읽음
--  광고를 켜거나 예산을 바꾸는 일은 넣지 말 것(집행안 승인만). 배운 것은 '개선할 것'에 제안으로만 올라가고 적용은 사람이 누름
create or replace function private.ab_side_ok(s jsonb) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(s) = 'object' and char_length(btrim(s ->> 'label')) between 1 and 60
    and jsonb_typeof(s -> 'refs') = 'array' and jsonb_array_length(s -> 'refs') between 1 and 10
    and not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(s -> 'refs') = 'array' then s -> 'refs' else '[]'::jsonb end) r where jsonb_typeof(r) <> 'string' or char_length(r #>> '{}') not between 1 and 300), false)
$$;
revoke all on function private.ab_side_ok(jsonb) from public, anon, authenticated;

create table if not exists public.ab_tests (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  what text not null default '' check (char_length(what) <= 500),
  kind text not null check (kind in ('게시물', '광고')),
  metric text not null,
  a jsonb not null,
  b jsonb not null,
  start_on date not null,
  end_on date not null,
  status text not null default '진행' check (status in ('진행', '끝', '그만둠')),
  winner text check (winner in ('A', 'B', '차이 없음')),
  learned text not null default '' check (char_length(learned) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check (end_on >= start_on),
  check ((status = '끝') = (winner is not null)),
  check ((kind = '게시물' and metric in ('조회', '저장률', '공유율', '시청 시간')) or (kind = '광고' and metric in ('클릭률', '클릭당 비용')))
);
create index if not exists ab_tests_new on public.ab_tests (created_at desc);
alter table public.ab_tests enable row level security;
revoke all on table public.ab_tests from anon, authenticated;
grant select on table public.ab_tests to authenticated;
grant all on table public.ab_tests to service_role;
create policy ab_tests_read on public.ab_tests for select to authenticated using ((select public.is_active_member()));

create or replace function private.ab_member() returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid := (select auth.uid());
begin
  if not exists (select 1 from public.profiles p where p.id = v and p.active and not coalesce(p.is_agent, false)) then raise exception '로그인한 팀원만 할 수 있습니다.' using errcode = '42501'; end if;
  return v;
end $$;
revoke all on function private.ab_member() from public, anon, authenticated;

create or replace function public.ab_test_start(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.ab_member(); v_id uuid;
begin
  if not private.ab_side_ok(p -> 'a') or not private.ab_side_ok(p -> 'b') then raise exception 'A안과 B안에 이름과 견줄 것을 넣어 주세요.' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements_text(p -> 'a' -> 'refs') x join jsonb_array_elements_text(p -> 'b' -> 'refs') y on x = y) then raise exception '같은 것을 두 안에 함께 넣을 수 없습니다.' using errcode = '22023'; end if;
  insert into public.ab_tests (title, what, kind, metric, a, b, start_on, end_on, created_by)
  values (btrim(p ->> 'title'), btrim(coalesce(p ->> 'what', '')), p ->> 'kind', p ->> 'metric',
    jsonb_build_object('label', btrim(p -> 'a' ->> 'label'), 'refs', p -> 'a' -> 'refs'), jsonb_build_object('label', btrim(p -> 'b' ->> 'label'), 'refs', p -> 'b' -> 'refs'),
    (p ->> 'start_on')::date, (p ->> 'end_on')::date, v_me)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.ab_test_decide(p_id uuid, p_winner text, p_learned text, p_rule boolean) returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.ab_member(); v public.ab_tests; v_learned text := btrim(coalesce(p_learned, ''));
begin
  if p_winner is null or p_winner not in ('A', 'B', '차이 없음') then raise exception '결과를 골라 주세요.' using errcode = '22023'; end if;
  update public.ab_tests set status = '끝', winner = p_winner, learned = v_learned, decided_by = v_me, decided_at = now() where id = p_id and status = '진행' returning * into v;
  if not found then raise exception '진행 중인 시험이 아닙니다.' using errcode = 'P0002'; end if;
  if coalesce(p_rule, false) and v.kind = '게시물' and v_learned <> '' then
    insert into public.content_improvements (day, title, why, action)
    values ((now() at time zone 'Asia/Seoul')::date, v_learned, left('A/B 테스트 ''' || v.title || ''' 결과: ' || case when p_winner = '차이 없음' then p_winner else (case p_winner when 'A' then v.a else v.b end) ->> 'label' end, 500), '제작 규칙')
    on conflict (day, title) do nothing;
  end if;
end $$;

create or replace function public.ab_test_drop(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.ab_member();
  update public.ab_tests set status = '그만둠' where id = p_id and status = '진행';
  if not found then raise exception '진행 중인 시험이 아닙니다.' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.ab_test_start(jsonb), public.ab_test_decide(uuid, text, text, boolean), public.ab_test_drop(uuid) from public, anon;
grant execute on function public.ab_test_start(jsonb), public.ab_test_decide(uuid, text, text, boolean), public.ab_test_drop(uuid) to authenticated;

insert into public.usage_checks (key, area, title, device, who, steps, expect, path, since, sort) values
('ab-test', '마케팅', 'A/B 테스트가 게시물 숫자로 견줘지는지', 'PC', '누구나', E'콘텐츠 제작실 › 광고 › A/B 테스트를 엽니다\n시험 만들기를 눌러 게시물을 A안과 B안에 고릅니다\n두 안의 숫자를 대시보드 게시물 숫자와 견줍니다', '두 안의 값과 모인 편수가 보이고, 자료가 모자라면 아직 모으는 중으로 보입니다', '/review?s=ads&tab=tests', '2026-12-25', 1284)
on conflict (key) do update set area = excluded.area, title = excluded.title, device = excluded.device, who = excluded.who, steps = excluded.steps, expect = excluded.expect, path = excluded.path, sort = excluded.sort;
notify pgrst, 'reload schema';
