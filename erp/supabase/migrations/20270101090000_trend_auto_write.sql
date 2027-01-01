-- 트렌드 원고만 날마다 저절로 쓰기 (2027-01-01 대표 결정 '앞으로 계속 자동')
--  원고 묶음의 쓰는 방법은 '필요할 때만' 그대로 두고, ai_budget.self 에 적힌 이름만 예약에서도 쓸 수 있게 한다
--  백링크 글 · 카드 글 · HOW TO 는 여기에 들지 않는다. 저절로 쓰는 것은 그달의 원고 몫까지만이고, 전체가 남아도 넘지 않는다
--  되돌리기: update public.app_settings set value = value - 'self' where key = 'ai_budget';
update public.app_settings set value = value || '{"self": ["auto-writer"]}'::jsonb where key = 'ai_budget' and not value ? 'self';

create or replace function private.ai_self_on(p_source text) returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((select value -> 'self' ? p_source from public.app_settings where key = 'ai_budget'), false)
$$;

create or replace function public.ai_budget_state(p_source text, p_asked boolean default false) returns jsonb language sql stable security definer set search_path to '' as $$
  with b as (select private.ai_budget_now() as v),
  g as (select x, case when x ->> 'use' = 'ask' and private.ai_self_on(p_source) then 'auto' else x ->> 'use' end as how
          from b, jsonb_array_elements(b.v -> 'groups') x where x ->> 'key' = private.ai_budget_group(p_source)),
  w as (select case when g.how = 'off' then 'off' when g.how = 'ask' and not coalesce(p_asked, false) then 'ask'
                    when (g.x ->> 'ok')::boolean and g.how is distinct from g.x ->> 'use' and not coalesce(p_asked, false) and (g.x ->> 'spent')::numeric >= (g.x ->> 'share')::numeric then 'share'
                    when (g.x ->> 'ok')::boolean then '' when b.v ->> 'blocked_until' is not null then 'console'
                    when (b.v ->> 'spent')::numeric >= (b.v ->> 'cap')::numeric then 'total' else 'share' end as why from b, g)
  select jsonb_build_object('ok', (g.x ->> 'ok')::boolean and w.why = '', 'mode', case when w.why in ('off', 'ask') or ((g.x ->> 'ok')::boolean and w.why = 'share') then 'stop' else g.x ->> 'mode' end, 'use', g.how,
    'spent', b.v -> 'spent', 'cap', b.v -> 'cap', 'group', g.x ->> 'key', 'share', g.x -> 'share', 'group_spent', g.x -> 'spent',
    'why', w.why,
    'spare', w.why in ('total', 'share', 'console') and g.x ->> 'mode' = 'stop' and coalesce(p_asked, false) and private.ai_spare_allows(p_source) and (private.ai_spare_now() ->> 'ok')::boolean,
    'say', case w.why when '' then '' when 'off' then 'AI 없이 쓰도록 정해 두었습니다. 관리자가 AI 팀·비용에서 바꿀 수 있습니다.'
      when 'ask' then '필요할 때만 쓰도록 정해 두어 저절로는 쓰지 않습니다.'
      when 'share' then '이번 달 이 일에 쓸 AI 몫을 다 써 잠시 쉽니다. 며칠 지나거나 매달 1일 오전 9시에 다시 됩니다.'
      else '이번 달 AI 한도에 닿았습니다. 매달 1일 오전 9시에 다시 됩니다.' end)
  from b, g, w
$$;

-- 관리자 화면(AI 팀·비용 › 이번 달 AI 몫)의 켜기와 끄기
create or replace function public.ai_budget_overview() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  return private.ai_budget_now() || jsonb_build_object('spare', private.ai_spare_now(), 'trend_self', private.ai_self_on('auto-writer'));
end $$;

create or replace function public.ai_trend_self_set(p_on boolean) returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  update public.app_settings set value = value || jsonb_build_object('self', case when p_on then '["auto-writer"]'::jsonb else '[]'::jsonb end) where key = 'ai_budget';
  return public.ai_budget_overview();
end $$;

-- 제작 화면이 지금 저절로 쓰는지 알 수 있게 (금액은 넣지 않는다)
create or replace function public.auto_week_desk() returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select public.is_active_member()) then jsonb_build_object('make', public.auto_week_on('make'), 'publish', public.auto_week_on('publish'),
    'admin', (select public.is_admin()), 'reviewer', private.review_is_reviewer((select auth.uid())), 'trend', coalesce((public.ai_budget_state('auto-writer') ->> 'ok')::boolean, false)) end
$$;

revoke all on function private.ai_self_on(text) from public, anon, authenticated;
revoke all on function public.ai_trend_self_set(boolean) from public, anon;
grant execute on function public.ai_trend_self_set(boolean) to authenticated;
notify pgrst, 'reload schema';
