-- 2026-12-18 대표 지시 '관리자 이외에도 삭제할수 있게 만들어줘'
-- 협력업체 관리 '업체 삭제'가 계약 줄(project_budget_lines)도 지우므로
-- 지우기 권한을 넣기 · 고치기와 같게(활성 팀원) 맞춘다. 뜻만 바꾸고 DROP 없음.
alter policy project_budget_lines_delete on public.project_budget_lines
  using ((select public.is_active_member()));
