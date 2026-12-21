-- 노무비 공제 계산 (2026-12-21 대표 지시 '근로자사업소득 엑셀처럼 입력하면 공제 · 입금액 자동 계산')
--  payments.labor = { kind 일용|사업, dates, job, days, rate, other, misc, agency, gross, ins, tax, local, deduct, net, total }
--  amount 는 그대로 '실제 입금액'(= total). 계산 규칙은 화면 erp/src/lib/laborPay.ts (회사 엑셀 수식과 같음)
--  주민등록번호는 넣지 않음(대화 규칙 · 주민번호 저장 금지) — 그런 글이 들어오면 저장을 거절
alter table public.payments add column if not exists labor jsonb;

alter table public.payments add constraint payments_labor_object
  check (labor is null or jsonb_typeof(labor) = 'object');

alter table public.payments add constraint payments_labor_no_rrn
  check (labor is null or labor::text !~ '[0-9]{6}[[:space:]]*-?[[:space:]]*[1-8][0-9]{6}');

comment on column public.payments.labor is '노무비 공제 계산 (근무일자 · 일수 · 단가 · 공제 · 입금액) — 주민번호 넣지 않음';
