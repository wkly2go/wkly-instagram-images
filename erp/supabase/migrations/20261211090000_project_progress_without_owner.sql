-- 담당자 없이도 프로젝트를 '진행'으로 바꿀 수 있게 (2026-12-11 대표 지시 '담당자 지정없이도 진행으로 바꾸게 수정해')
-- 0025 의 projects_owner_guard 가 담당자 없는 프로젝트를 진행으로 바꾸는 저장을 거절했음 → 함수가 아무것도 막지 않게 바꿈 (트리거는 그대로 둠)
create or replace function private.project_owner_guard()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  return new;
end;
$function$;
