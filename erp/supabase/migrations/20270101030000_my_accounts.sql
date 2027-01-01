-- 내 메일 · 일정 연결 (2027-01-01 대표 '개인 메일과 스케줄 연동시켜')
-- 네이버 캘린더가 로그인을 거절한 표시는 다시 연결할 때(personal_account_save)만 지움 — 비서가 메일을 읽고 지우면 틀린 비밀번호로 또 두드리게 됨
create or replace function public.personal_account_mark(p_id uuid, p_error text)
returns void language sql security definer set search_path = '' as $$
  update private.personal_accounts set last_used_at = now(),
         last_error = case when last_error like '네이버 캘린더가 로그인을 거절했습니다.%' then last_error else left(p_error, 300) end
   where id = p_id
$$;
revoke all on function public.personal_account_mark(uuid, text) from public, anon, authenticated;
grant execute on function public.personal_account_mark(uuid, text) to service_role;

-- 실제 계정으로만 확인할 수 있는 것: 개인 업무에서 내 메일 · 일정 연결 (2027-01-01)
-- 구글은 단추 이름과 자리가 바뀌어 글만 고치고(결과는 그대로), 네이버는 새로 넣음
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('my-google-calendar', '업무', 'PC', '대표', '개인 지메일 일정이 달력에 보이는지',
   E'개인 업무 › 달력 위 ''내 메일 · 일정''에서 ''구글 연결''을 누릅니다.\n개인 지메일을 고른 뒤 모두 체크하고 허용합니다.\n달력에서 개인 일정이 있는 날을 누릅니다.\n구글 창에 ''액세스 차단됨''이 나오면 ''안 됨''으로 적습니다.',
   '그날 목록에 🔒 표시로 개인 구글 일정이 보이고, 업무 일지에는 없습니다.', '/my', '2026-12-28', 1340),
  ('my-accounts-naver', '업무', 'PC', '대표', '내 네이버 일정이 달력에 보이는지',
   E'개인 업무 › 달력 위 ''내 메일 · 일정''에서 ''네이버 연결''을 누릅니다.\n창의 안내대로 만든 애플리케이션 비밀번호를 넣고 저장합니다.\n달력에서 네이버 일정이 있는 날을 누릅니다.\n빨간 글씨가 나오면 그 글을 적고 ''안 됨''으로 적습니다.',
   '그날 목록에 🔒 표시로 네이버 일정이 보이고, 매주 · 매년 되풀이되는 일정도 맞는 날에 있습니다.', '/my', '2027-01-01', 1341)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
