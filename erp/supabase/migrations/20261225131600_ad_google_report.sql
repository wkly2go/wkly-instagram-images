-- 아트리어 구글 광고 계정의 비용 · 성과를 매시간 받기 (2026-12-25 대표 '너가하고 우리 인트라넷에 연결해')
-- 구글 애즈 스크립트(src/lib/googleAdsReport.js) → 함수 ad-google-report → ad_daily (캠페인 이름 앞에 '[아트리어] ')
-- 열쇠는 한도 지키기 스크립트(AD_GOOGLE_SCRIPT_KEY)와 따로: 이 열쇠로는 수치를 넣기만 하고 광고를 켜거나 끌 수 없음
create or replace function public.ad_report_key_new()
returns text language plpgsql volatile security definer set search_path = '' as $$
declare v_id uuid; v_key text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not coalesce((select public.is_admin()), false) then raise exception '관리자만 만들 수 있습니다.' using errcode = '42501'; end if;
  select id into v_id from vault.secrets where name = 'AD_GOOGLE_REPORT_KEY';
  if v_id is null then perform vault.create_secret(v_key, 'AD_GOOGLE_REPORT_KEY', '아트리어 구글 애즈 스크립트가 비용을 보낼 때 쓰는 열쇠 (ad-google-report · 넣기만)'); else perform vault.update_secret(v_id, v_key); end if;
  return v_key;
end $$;
create or replace function public.ad_report_key_get()
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'AD_GOOGLE_REPORT_KEY' limit 1
$$;
revoke all on function public.ad_report_key_new(), public.ad_report_key_get() from public, anon, authenticated;
grant execute on function public.ad_report_key_get() to service_role;
grant execute on function public.ad_report_key_new() to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('ad-google-report', '마케팅', 'PC', '관리자', '아트리어 구글 광고 비용이 들어오는지',
   E'콘텐츠 제작실 › 광고 › 자동 운영 › ''구글 광고 성과 받기 · 아트리어 계정''에서 스크립트 복사를 누릅니다.\n아트리어 구글 애즈 › 도구 › 일괄 작업 › 스크립트에 새로 붙여 넣습니다.\n권한을 허용하고 빈도를 매시간으로 정한 뒤 한 번 실행합니다.',
   '같은 칸에 ''마지막으로 받은 때''가 보이고, 대시보드 광고 칸에 ''아트리어 Google'' 줄이 나옵니다.', '/review?s=ads&tab=autopilot', '2026-12-25', 1300)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';
