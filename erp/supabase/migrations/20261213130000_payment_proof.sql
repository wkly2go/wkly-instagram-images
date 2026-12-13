-- 결제마다 증빙 파일 (세금계산서 · 영수증) 주소 — 파일은 드라이브에만 두고 주소 · 이름만 적음
--  2026-12-13 대표 지시 '견적서 계산서는 체크박스로 만들고 아직 자료를 올리기 전이면 올리는 버튼을 달아'
--  · '쿠팡 및 운영비 등은 영수증 첨부하면 자동으로 기입되도록'
alter table public.payments
  add column if not exists proof_url text,
  add column if not exists proof_name text;
comment on column public.payments.proof_url is '증빙 파일(세금계산서 · 영수증)의 구글 드라이브 주소';
