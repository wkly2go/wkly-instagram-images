-- 2026-11-21 대표 승인("전부"). mail_link 와 같은 구조의 오류 해결·예방.
-- 호출자 권한 트리거 함수가 private 스키마의 함수를 부르는데 authenticated · service_role 에는 private 사용 권한이 없다.
-- 확인된 증상: 결재 종류 '기타' 상신 시 'permission denied for schema private'.
-- 되돌리기: alter function private.<이름>() security invoker;
alter function private.approvals_classify() security definer;
alter function private.sales_brand_score() security definer;
alter function private.sales_mail_noise_gate() security definer;;

