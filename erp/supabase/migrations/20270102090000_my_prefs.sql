-- 어느 PC 에서나 같은 화면 (2027-01-02 대표 '모든 pc에서 동일한 환경으로 작업되도록 만들어' · '위클리 보드 사용은 모든 pc에서 동일한 환경에서')
-- 접기 · 펼치기 · 보기 모양 같은 화면 설정을 계정에 둠. 본인 것만 읽고 쓰고, 이름과 짧은 값만 받음 (업무 내용 · 비밀 값은 넣지 않음)
create table if not exists private.user_prefs (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
alter table private.user_prefs enable row level security;
revoke all on private.user_prefs from public, anon, authenticated;

/** 내 화면 설정 읽기 · p_put 을 주면 그 이름만 바꾸고(나머지는 그대로) 합친 것을 돌려줌 */
create or replace function public.my_prefs(p_put jsonb default null) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_me uuid := auth.uid(); v jsonb;
begin
  if not public.is_active_member() then raise exception '로그인이 필요합니다.' using errcode = '42501'; end if;
  if p_put is not null and p_put <> '{}'::jsonb then
    if jsonb_typeof(p_put) <> 'object' or exists (select 1 from jsonb_each(p_put) e
      where e.key !~ '^wkly-[a-z0-9-]{1,40}$' or jsonb_typeof(e.value) <> 'string' or length(e.value #>> '{}') > 16000) then
      raise exception '저장할 수 없는 설정입니다.' using errcode = '22023';
    end if;
    insert into private.user_prefs as u (user_id, data) values (v_me, p_put)
      on conflict (user_id) do update set data = u.data || excluded.data, updated_at = now() returning u.data into v;
    if (select count(*) from jsonb_object_keys(v)) > 80 or octet_length(v::text) > 200000 then raise exception '설정이 너무 많습니다.' using errcode = '22023'; end if;
    return v;
  end if;
  return coalesce((select data from private.user_prefs where user_id = v_me), '{}'::jsonb);
end $$;
revoke all on function public.my_prefs(jsonb) from public, anon;
grant execute on function public.my_prefs(jsonb) to authenticated;
