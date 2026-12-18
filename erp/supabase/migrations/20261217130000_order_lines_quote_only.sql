-- 발주 리스트 '실행' 칸 삭제 (2026-12-17 대표 지시 '실행은 필요없어' · '현장발주가 아니라 발주리스트로 변경해')
--  화면은 견적 단가 · 견적 금액 · 조정 금액만 보임 (src/components/OrderList.tsx). 업체 줄에서 올린 업체 견적서로 들어와
--  실행 단가에만 금액이 있던 줄을 견적 단가 · 견적 금액으로 옮김(새로 올리는 업체 견적서도 같음 — lib/orderList.ts asVendorRows).
--  실행 단가 값은 지우지 않고 그대로 둠. DROP 없음.
update public.project_order_lines
   set est_price = cost_price, est_amount = round(coalesce(qty, 1) * cost_price)
 where est_price is null and est_amount is null and cost_price is not null;
