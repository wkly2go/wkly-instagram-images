-- 2026-11-21 대표 지시 "오류 수정": mail_index 저장 시 'permission denied for schema private' 로 메일 동기화가 멈춤.
-- 원인: 20261121010000_mail_project_manual 이 private.mail_link() 안에서 private.mail_apply_overrides 를 부르게 했는데,
-- 트리거 함수가 호출자(service_role) 권한으로 돌아 private 스키마 사용 권한이 없음.
-- 조치: 같은 마이그레이션의 mail_link_threads 와 같은 방식(security definer, search_path '')으로 맞춤.
-- 되돌리기: alter function private.mail_link() security invoker;
alter function private.mail_link() security definer;
alter function private.mail_link() set search_path = '';;

