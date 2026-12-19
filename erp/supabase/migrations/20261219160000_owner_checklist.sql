-- 2026-12-19 대표 지시 '내가 할 일은 링크와 자세한 설명 · 마지막만 내가' — 관리 화면 '대표 확인 목록'.
-- 대표가 직접 해야 하는 설정(외부 사이트 로그인 · 신청 · 열쇠 넣기)마다 지금 끝났는지만 알려 줌. 읽기만 · 비밀 값은 이름만 봄.
create or replace function public.admin_owner_checklist()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_drive timestamptz;
  v_figma int;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select nullif(value->>'connected_at', '')::timestamptz into v_drive from public.app_settings where key = 'google_drive_account';
  select count(*) into v_figma from public.project_boards where jsonb_array_length(coalesce(figma_links, '[]'::jsonb)) > 0;
  return jsonb_build_object(
    'kma', exists (select 1 from public.app_settings where key = 'kma_weather'),
    'holiday', exists (select 1 from public.acct_holidays where source = 'KASI 특일정보 API'),
    'calendar', coalesce(v_drive >= timestamptz '2026-12-17 00:00+09', false),
    'drive_connected_at', v_drive,
    'anthropic_admin', exists (select 1 from vault.secrets where name = 'ANTHROPIC_ADMIN_KEY'),
    'naver_mail', exists (select 1 from vault.secrets where name = 'NAVER_MAIL_APP_PASSWORD'),
    'figma_boards', v_figma,
    'photos_no_project', (select count(*) from public.field_uploads where project_id is null and memo in ('휴대폰 카메라', '휴대폰 앨범'))
  );
end $$;
revoke all on function public.admin_owner_checklist() from public, anon;
grant execute on function public.admin_owner_checklist() to authenticated;
