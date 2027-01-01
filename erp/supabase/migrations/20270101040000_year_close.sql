-- 연 결산 · 새해 시작 (2027-01-01 대표 지시 '26년 결산과 27년 새로 시작하게 만들어')
-- ① 기초 잔액을 회사별로 따로: 두 회사가 같은 은행을 쓰면 (해, 통장) 만으로는 한쪽이 다른 쪽을 덮음
alter table public.cash_ledger_opening drop constraint if exists cash_ledger_opening_pkey;
alter table public.cash_ledger_opening add constraint cash_ledger_opening_pkey primary key (year, company, account);

-- ② 세무 일정 글: 사업소득 원천징수가 지급일에 따라 3.3%(2026년까지) · 2.2%(2027년부터 · 소득세법 제129조) → 이름에서 세율을 뺌.
--    고용 · 산재 보수총액 신고는 2026년분이 마지막 (2027-03-15). 결제 대장의 계약형태 값 '사업소득(3.3%)' 은 저장된 값이라 그대로 둠
do $do$
declare
  d text := pg_get_functiondef('private.acct_tax_events(date, date)'::regprocedure);
  k constant text := '#biz#';
begin
  if position('3.3%' in d) = 0 then return; end if;
  d := replace(d, '''사업소득(3.3%)''', k);
  d := replace(d, '급여 · 3.3% 사업소득 · 일용 지급 내역으로', '급여 · 사업소득(2026년 지급 3.3% · 2027년 지급부터 2.2%) · 일용 지급 내역으로');
  d := replace(d, '급여 · 3.3% · 일용', '급여 · 사업소득 · 일용');
  d := replace(d, '(3.3% 사업 · 인적용역 기타소득)', '(사업소득 · 인적용역 기타소득)');
  d := replace(d, '등 3.3% · 8.8% 지급', '등 사업소득 · 기타소득 지급');
  d := replace(d, '이 달 3.3% 지급', '이 달 사업소득 지급');
  d := replace(d, '결제 대장 3.3% 지급', '결제 대장 사업소득 지급');
  d := replace(d, '퇴직 · 3.3% 사업소득 연간', '퇴직 · 사업소득 연간');
  d := replace(d, '''보험료징수법 제16조의10 — 다음 해 3월 15일'', null
      from s cross join months mm where extract(month from mm.m) = 12 and s.has_payroll',
                  '''보험료징수법 제16조의10 — 다음 해 3월 15일 (2026년분이 마지막 · 2027년부터는 매달 내는 간이지급명세서로 대신)'', null
      from s cross join months mm where extract(month from mm.m) = 12 and mm.m < date ''2027-01-01'' and s.has_payroll');
  d := replace(d, k, '''사업소득(3.3%)''');
  if position('2026년분이 마지막' in d) = 0 then raise exception '보수총액 신고 줄을 찾지 못했습니다'; end if;
  execute d;
end
$do$;

-- ③ 사람이 해 볼 확인
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('year-close-upload', '회계', 'PC', '대표', '빠진 통장 · 카드 · 홈택스 자료를 올리면 결산이 바뀌는지',
   E'입출금 장부 › 세무 · 결산 › ''연 결산 · 새해 시작''에서 회사를 고릅니다.\n''자료 올리기'' 칸에 적힌 통장의 거래내역 엑셀을 은행에서 받습니다.\n장부 › ''회계 자료''에서 올립니다.\n다시 연 결산을 엽니다.',
   '올린 통장의 빨간 달이 사라지고, 있던 거래가 두 번 들어가지 않습니다.', '/ledger?tab=acct', '2027-01-01', 1342),
  ('year-close-excel', '회계', 'PC', '대표', '결산 준비 엑셀을 세무대리인이 받아 볼 수 있는지',
   E'입출금 장부 › 세무 · 결산 › ''연 결산 · 새해 시작''을 엽니다.\n''세무대리인용 엑셀''을 누릅니다.\n받은 파일을 엑셀로 열어 봅니다.',
   '요약 · 손익 · 월별 · 시산표 · 분개장 등 아홉 장이 깨지지 않고 열립니다.', '/ledger?tab=acct', '2027-01-01', 1343)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
