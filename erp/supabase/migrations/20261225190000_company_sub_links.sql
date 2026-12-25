-- 구독의 '계정 열기' 주소를 결제 화면으로 바꿈 (2026-12-25 대표 '구독에 계정으로 바로 연결되는 링크를 만들고 바로 계정 취소할 수 있게')
-- 첫 화면 주소로 적혀 있던 줄만 바꾼다 (사람이 따로 적은 주소는 그대로)
do $$
begin
  perform set_config('app.subs_sync', '1', true);  -- 사람이 고친 것으로 적히지 않게
  update public.company_subscriptions s set url = v.new_url, updated_at = now()
    from (values
      ('https://adminconsole.adobe.com', 'https://adminconsole.adobe.com/account'),
      ('https://claude.ai', 'https://claude.ai/settings/billing'),
      ('https://www.figma.com', 'https://www.figma.com/files'),
      ('https://www.trimble.com', 'https://accounts.trimble.com/'),
      ('https://supabase.com/dashboard', 'https://supabase.com/dashboard/org/_/billing'),
      ('https://admin.google.com', 'https://admin.google.com/ac/billing/subscriptions')
    ) v(old_url, new_url)
   where s.url = v.old_url and s.name not like '[계정]%';
  update public.company_subscriptions set url = 'https://ads.openai.com', updated_at = now() where url = '' and name like 'OpenAI 광고 관리자%';
  perform set_config('app.subs_sync', '', true);
end $$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('company-sub-links', '협업·자료', 'PC', '관리자', '구독에서 계정과 해지 화면이 바로 열리는지',
   E'회사 자료에서 ''프로그램 구독''을 엽니다.\n줄마다 ''계정 열기''를 눌러 봅니다.\n''해지하기''를 누르고 ''해지 화면 열기''를 누릅니다.\n해지하지 않을 구독이면 열린 화면만 보고 닫습니다.',
   '그 프로그램의 결제나 해지 화면이 새 탭으로 열립니다.', '/company?tab=subs', '2026-12-25', 1291)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
