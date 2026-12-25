-- 아트리어 구글 광고 수치 받기를 열쇠 없는 길로 바꿈 (2026-12-25 대표 '너가해' — 스크립트 붙여 넣기까지)
-- 구글 애즈 스크립트 → 회사 드라이브의 시트 → 함수 ad-google-report(30분마다 읽음) → ad_daily
-- 광고 계정에 인트라넷 열쇠를 넣지 않으므로 열쇠 함수 둘(한 번도 쓰지 않음)은 지움
drop function if exists public.ad_report_key_new();
drop function if exists public.ad_report_key_get();

insert into public.app_settings (key, value) values ('ad_google_report_sheet', to_jsonb('19hVGAJjKymKxWAg3aRV3SRaFiD-SWFbKUt6UEt_PNlg'::text))
on conflict (key) do update set value = excluded.value;

create or replace function private.ad_google_report_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/ad-google-report',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
end $$;
revoke all on function private.ad_google_report_tick() from public, anon, authenticated;
select cron.schedule('ad_google_report', '14,44 * * * *', 'select private.ad_google_report_tick()');

update public.usage_checks set
  steps = E'콘텐츠 제작실 › 광고 › 자동 운영을 엽니다.\n''구글 광고 성과 받기 · 아트리어 계정'' 칸의 ''마지막으로 받은 때''를 봅니다.',
  expect = '두 시간 안의 시각이 보이고, 대시보드 광고 칸에 ''아트리어 Google'' 줄이 나옵니다.'
where key = 'ad-google-report';
notify pgrst, 'reload schema';
