-- 현장 발주 리스트 '조정 금액' (2026-12-04 대표 '조정금액')
--  견적 금액을 협의로 조정한 줄 합계. 비어 있으면 견적 금액 그대로, 있으면 이익 · 마진율을 이 금액 기준으로 계산.
alter table public.project_order_lines add column if not exists adj_amount numeric(14,0);
