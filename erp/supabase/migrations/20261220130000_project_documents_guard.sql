-- 견적 · 계약 차수 기록(project_documents · 12/2 지시로 만든 표)을 화면에 보이게 하면서 표 권한 · 고친 시각을 맞춤 (2026-12-20 · 제안 6번)
-- ① 로그인 없는(anon) 표 권한을 거둠 — 정책(RLS)이 이미 활성 팀원만 읽고 쓰게 막지만, 표 권한 자체도 다른 표와 같게 (11/17 보안 점검 규칙)
-- ② 화면에서 상태(초안 · 제출 · 협의중 · 확정 · 폐기)를 바꾸면 고친 시각이 따라가게
revoke all on table public.project_documents from anon;

create or replace trigger set_updated_at
  before update on public.project_documents
  for each row execute function public.set_updated_at();
