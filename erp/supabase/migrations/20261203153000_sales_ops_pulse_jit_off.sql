-- 영업 자동 점검(private.sales_ops_pulse): 매번 새 연결에서 도는 짧은 작업이라 JIT 준비 시간이 실제 일보다 김
-- (문의 메일 추적 첫 실행 2.4초 → JIT 끄면 0.75초 · 2026-12-03 측정) → 이 작업 안에서만 JIT 끔
alter function private.sales_ops_pulse() set jit = off;
