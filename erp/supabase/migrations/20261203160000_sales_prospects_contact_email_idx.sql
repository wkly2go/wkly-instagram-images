-- 영업 자동 점검 '문의 메일 추적'(10분마다): 회사 · 팀원 주소의 영업 후보를 찾느라 후보 8천여 건(13MB)을 매번 처음부터 읽던 것을
-- 연락처 안 메일 주소 · 도메인 색인으로 바로 찾게 함 (쉬다가 돌 때 1.1초 → 수 ms · 결과 같음 · 함수는 그대로)
-- private.sales_inquiry_thread_tick 의 조건식과 글자까지 같아야 색인을 탄다.
create index if not exists sales_prospects_contact_email
  on public.sales_prospects (lower(substring(contact from '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+')));
create index if not exists sales_prospects_contact_domain
  on public.sales_prospects (split_part(lower(substring(contact from '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+')), '@', 2));
analyze public.sales_prospects;
