-- 개인 지메일은 일정 주소와 앱 비밀번호로 (2027-01-01 대표 화면 '액세스 차단됨: THE WKLY은(는) 조직 내에서만 사용할 수 있습니다' · '구글켈린더와 이메일 연결부터 해결해')
-- 회사 구글 로그인 연결은 회사 계정만 받도록 등록돼 있어, 개인 계정은 scopes 'app' 으로 따로 넣는다. 비서가 로그인 열쇠로 잘못 쓰지 않게 app 표시를 함께 준다
create or replace function public.personal_accounts_for(p_owner uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'provider', provider, 'email', email, 'label', label, 'app', provider = 'google' and scopes = 'app') order by provider, connected_at), '[]'::jsonb)
    from private.personal_accounts where owner_id = p_owner and removed_at is null
$$;
revoke all on function public.personal_accounts_for(uuid) from public, anon, authenticated;
grant execute on function public.personal_accounts_for(uuid) to service_role;

update public.usage_checks set status = '대기', title = '개인 지메일의 일정과 메일이 연결되는지',
  steps = E'개인 업무 › 달력 위 ''내 메일 · 일정''에서 ''구글 추가''를 누릅니다.\n창에 적힌 차례대로 일정 주소와 앱 비밀번호를 만들어 붙여 넣습니다.\n''개인 지메일 연결''을 누릅니다.\n달력에서 개인 일정이 있는 날을 보고, 내 비서에게 ''개인 지메일 최근 메일 보여 줘''라고 묻습니다.',
  expect = '그날 목록에 🔒 표시로 개인 구글 일정이 보이고, 비서가 최근 메일 목록을 답합니다.'
 where key = 'my-google-calendar';
notify pgrst, 'reload schema';
