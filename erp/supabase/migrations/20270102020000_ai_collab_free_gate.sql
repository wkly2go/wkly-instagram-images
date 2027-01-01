-- AI 협업은 무료로 쓸 수 있는지 확인될 때까지 서버에서 멈춘다 (2027-01-02 대표 '둘 다 운영에 진행' · 최종 기획서 7장)
--  - 제작실 'AI 협업': 초안과 검토가 모두 wkly_editor_hold 를 지나므로 여기서 멈춘다. 일감도 비용도 생기지 않는다
--  - 함께 묻기: 시작은 20270101132538 이 이미 막음. 여기는 두 번째 잠금 — Claude 의 열쇠는 서버 환경 값이라 use 를 꺼서 돌려줘야 막힌다
--  - 이름, 인자, 돌려주는 모양, 권한은 그대로. 정책 줄, 저장된 열쇠, 지난 기록, 공용 한도와 예비 AI 함수는 건드리지 않는다
--  - 유료가 다시 열리니 이 두 함수를 예전 본문으로 되돌리거나 20270101060000 을 다시 실행하지 말 것
create or replace function public.wkly_editor_hold(p_provider text, p_model text, p_source text, p_signature text) returns jsonb
language sql security definer set search_path to '' as $$
  select jsonb_build_object('stop', 'free_only', 'say', '무료로 쓸 수 있는지 확인될 때까지 새 초안과 검토를 멈췄습니다.')
$$;
create or replace function public.ai_team_key_get(p_provider text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('key', null, 'shared', false, 'model', m.model,
    'use', m.provider = 'meta' and m.use and not m.shared and not exists (select 1 from vault.secrets s where s.name = private.ai_team_secret('meta')),
    'in_usd', m.in_usd, 'out_usd', m.out_usd)
  from private.ai_team_members m where m.provider = p_provider
$$;
revoke all on function public.wkly_editor_hold(text, text, text, text), public.ai_team_key_get(text) from public, anon, authenticated;
grant execute on function public.wkly_editor_hold(text, text, text, text), public.ai_team_key_get(text) to service_role;

-- 열쇠를 넣어 함께 답하게 하는 확인은 이제 할 수 없어, 멈춘 것을 보는 확인으로 바꾼다
update public.usage_checks set title = 'AI 협업의 유료 호출이 멈췄는지',
  steps = E'제작실의 ''AI 협업''을 엽니다.\n''가상 예제 불러오기''를 누릅니다.\nAI 팀·비용의 ''함께 묻기''를 엽니다.',
  expect = '제작실에는 초안 만들기 단추 대신 멈춘 까닭이 보입니다. 함께 묻기에는 AI마다 쉬는 까닭이 보이고 질문을 보낼 수 없습니다.',
  path = '/review?s=pair', since = '2027-01-02'
where key = 'ai-team-keys';
