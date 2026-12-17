-- 회사 자료실 ↔ 구글 드라이브 연동 (2026-12-13 규칙 '구글 드라이브와 인트라넷은 무조건 연동')
--  - 팀원 모두가 보는 자료 · 양식은 드라이브 '회사 자료실 (인트라넷)/<회사>/<구분>/<분류>' 에 새 파일로도 저장
--  - 표에는 드라이브 파일 id · 주소만 (보관함 사본은 내려받기용으로 그대로)
--  - '관리자만 보기' 파일은 드라이브에 올리지 않음 (드라이브는 팀원 화면이 회사 계정으로 읽을 수 있음)
alter table public.company_docs add column if not exists drive_file_id text;
alter table public.company_docs add column if not exists drive_url text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'company_docs_drive_url_check') then
    alter table public.company_docs add constraint company_docs_drive_url_check
      check (drive_url is null or drive_url ~ '^https://(drive|docs)\.google\.com/');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'company_docs_drive_team_only') then
    alter table public.company_docs add constraint company_docs_drive_team_only
      check (not admin_only or (drive_file_id is null and drive_url is null));
  end if;
end $$;
