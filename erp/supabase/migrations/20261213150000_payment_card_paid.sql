-- 카드결제 표시 (2026-12-13 대표 '카드결제 항목도 만들어' — 업체별 결제 표의 견적서 · 세금계산서 옆 칸)
--  결제 한 건을 카드로 냈는지(받았는지) 표시. 계약 형태(세금계산서 등)와 별개 — 계산서 계약인 업체도 한 단계만 카드로 낼 수 있음.
alter table public.payments add column if not exists card_paid boolean not null default false;
