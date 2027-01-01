// 연 결산 · 새해 시작 (2027-01-01) — 지어낸 숫자만 씀
import test from 'node:test'
import assert from 'node:assert/strict'
import { carryOver, countedTwice, withMirror, yearReport, yearSheets } from '../src/lib/acctYear.ts'
import { buildJournal, trialBalance } from '../src/lib/acctJournal.ts'
import { classify, datedRows, detectKind, dropRepeated, learnFrom, parseBank, setLearned } from '../src/lib/ledgerImport.ts'
import { runSettlement } from '../src/lib/invoiceSettle.ts'
import { bizRate, insRate, laborCalc, laborOf } from '../src/lib/laborPay.ts'
import { contractLabel } from '../src/lib/types.ts'
import { salesRefunds, taxKinds } from '../src/lib/taxKind.ts'
import type { LedgerEntry, Payment, TaxInvoice } from '../src/lib/types.ts'

let seq = 1
const L = (over: Partial<LedgerEntry>): LedgerEntry => ({
  id: seq++, company: 'AR', entry_date: '2026-10-05', direction: '출금', amount: 11000, category: '외주 · 협력사', counterparty: '가게', method: '계좌', memo: null, project_id: null,
  account: '기업', source: '은행', source_ref: `r${seq}`, supply: null, vat: null, evidence: null, balance_after: null, is_transfer: false, needs_review: false, file_id: null,
  created_by: 'u', created_at: '2026-10-06T00:00:00Z', updated_at: '2026-10-06T00:00:00Z', ...over,
})
const AR = { our_biz_no: '302-88-02334', our_name: '주식회사 아트리어디자인스튜디오' }
const T = (over: Partial<TaxInvoice>): TaxInvoice => ({
  id: `t${seq++}`, approval_no: `A${seq}`, direction: '매출', write_date: '2026-10-10', issue_date: null, ...AR, partner_biz_no: '1', partner_name: '거래처', partner_email: null,
  total: 1_100_000, supply: 1_000_000, vat: 100_000, receipt_kind: null, invoice_kind: '일반', item: '디자인', note: null, project_id: null, payment_id: null, memo: null,
  settled: 0, ledger_ids: [], settle_how: null, settled_at: null, created_at: '2026-10-10T00:00:00Z', ...over,
})
const sheet = [
  ['우리은행 거래내역조회'],
  ['거래일시', '적요', '기재내용', '지급(원)', '입금(원)', '거래후 잔액(원)', '취급점'],
  ['2026.05.02 10:00', '인터넷', '(시험)목공소', '300,000', '0', '700,000', '성수'],
  ['2026.05.03 11:00', '타행이체', '(시험)고객사', '0', '500,000', '1,200,000', '성수'],
  ['2026.05.04 12:00', 'CMS', '우리카드결제대금', '200,000', '0', '1,000,000', '성수'],
]

test("우리은행: '지급(원)' 칸의 나간 돈도 읽음", async () => {
  setLearned(new Map())
  const k = detectKind([sheet], '우리은행.xlsx')
  assert.equal(k.kind, '은행')
  const rows = await parseBank(k.grid, k.hi, '우리은행.xlsx', 'f', [])
  assert.deepEqual(rows.map(r => [r.direction, r.amount]).sort(), [['입금', 500000], ['출금', 200000], ['출금', 300000]])
  assert.equal(datedRows(k.grid), 3)
})

test('카드대금은 같은 이름의 리스료를 외웠어도 카드대금 · 잘린 우리 이름은 내 통장 이체', () => {
  setLearned(learnFrom([L({ counterparty: '우리카드', category: '임대료' }), L({ counterparty: '주식회사 아트리', category: '외주 · 협력사' })]))
  assert.equal(classify('우리카드 · 우리카드결제대금', '출금', 100, '2026-10-26', []).category, '카드대금')
  assert.equal(classify('주식회사 아트리', '출금', 1_000_000, '2026-10-26', []).category, '내 통장 이체')
  setLearned(new Map())
})

test('더위클리 통장: 아트리어에 준 돈은 외주비 · 더위클리끼리는 이체 · 세금이 먼저', () => {
  const c = (d: string, dir: '입금' | '출금') => classify(d, dir, 1_000_000, '2026-10-26', [], 'TW')
  assert.equal(c('주식회사 아트리어디자인', '출금').category, '외주 · 협력사')
  assert.equal(c('아트리어디자인', '입금').category, '돌려받은 외주비')
  assert.equal(c('아트리어디자인', '입금').needs_review, true)
  assert.equal(c('더위클리컴퍼니', '출금').is_transfer, true)
  assert.equal(c('국고_더위클리컴', '출금').category, '세금 · 공과금')
})

test('이미 있는 은행 줄은 통장 이름이 달라도 넣지 않음 · 같은 잔액이 두 번이면 개수까지 봄', () => {
  const a = L({ amount: 5000, balance_after: 100, source_ref: 'new1' })
  const b = L({ amount: 5000, balance_after: 100, source_ref: 'new2' })
  const old = L({ amount: 5000, balance_after: 100, source_ref: 'old', account: '기업 대출' })
  assert.deepEqual(dropRepeated([a, b], [old]).map(r => r.source_ref), ['new2'])
  assert.equal(dropRepeated([a], [{ ...a }]).length, 1) // 같은 번호는 DB 가 막음
})

test('카드 명세서와 홈택스 사업용 카드가 같은 달에 많이 겹칠 때만 한쪽을 뺌', () => {
  const mk = (account: string, n: number, from = 0) => Array.from({ length: n }, (_, i) => L({ method: '카드', account, entry_date: '2026-07-10', amount: 1000 + from + i }))
  const many = [...mk('우리카드', 8), ...mk('사업용 카드', 8)]
  assert.equal(countedTwice(many).size, 8)
  assert.ok(many.filter(r => countedTwice(many).has(r.id)).every(r => r.account === '우리카드'))
  assert.equal(countedTwice([...mk('우리카드', 20), ...mk('사업용 카드', 20, 18)]).size, 0) // 우연히 둘만 같음
})

test('우리 회사끼리 계산서는 상대 회사에서 매입으로 보이고 통장 순액으로 갚음', () => {
  const inv = [T({ partner_name: '더위클리컴퍼니 주식회사', total: 2_200_000, supply: 2_000_000, vat: 200_000 })]
  const tw = [L({ company: 'TW', counterparty: '아트리어디자인', amount: 4_000_000, entry_date: '2026-10-11' }), L({ company: 'TW', counterparty: '아트리어디자인', amount: 1_800_000, direction: '입금', category: '돌려받은 외주비', entry_date: '2026-10-11' })]
  const m = withMirror(inv, 'TW', tw)
  assert.equal(m.length, 1)
  assert.equal(m[0].direction, '매입')
  assert.equal(m[0].settled, 2_200_000)
  const r = yearReport({ year: 2026, company: 'TW', today: '2027-01-01', ledger: tw, invoices: inv, payments: [] })
  assert.equal(r.expenseTotal, 2_000_000) // 낸 돈을 비용으로 또 세지 않음
  assert.equal(r.payable, 0)
  assert.equal(yearReport({ year: 2026, company: 'AR', today: '2027-01-01', ledger: [], invoices: inv, payments: [] }).revenueTotal, 2_000_000)
})

test('대출로 들어온 돈은 수익이 아니라 차입금 · 차변과 대변은 늘 같음', () => {
  const rows = [L({ direction: '입금', category: '기타 입금', counterparty: '대출입금', is_transfer: true, amount: 9_000_000 }), L({ direction: '입금', category: '매출 · 용역', amount: 1_000_000, source_ref: 'manual:20260327-x-net' })]
  const t = trialBalance(buildJournal({ from: '2026-01-01', to: '2026-12-31', ledger: rows, invoices: [], company: 'AR' }))
  assert.equal(t.debit, t.credit)
  assert.equal(t.rows.find(r => r.account === '차입금')?.balance, -9_000_000)
  assert.equal(t.rows.find(r => r.account === '차입금')?.group, '부채')
  assert.equal(t.revenue, 909_091) // 짝 없는 매출 입금은 부가세를 뺀 금액
  assert.equal(t.rows.find(r => /보통예금/.test(r.account))?.debit, 9_000_000) // 차액 줄은 통장을 건드리지 않음
})

test('빠진 달을 알려 주고, 12월 중순 뒤까지 있는 통장만 새해로 넘김', () => {
  const ledger = [L({ entry_date: '2026-01-05', amount: 200_000, balance_after: 800_000 }), L({ entry_date: '2026-12-20', amount: 200_000, direction: '입금', balance_after: 1_000_000 }), L({ account: '우리', entry_date: '2026-11-11', amount: 200_000, balance_after: 50_000 })]
  const r = yearReport({ year: 2026, company: 'AR', today: '2027-01-01', ledger, invoices: [], payments: [] })
  assert.ok(r.todos.some(t => t.title === '우리 12월 자료'))
  assert.deepEqual(carryOver(r).map(c => [c.account, c.ready, c.amount]), [['기업', true, 1_000_000], ['우리', false, 50_000]])
  assert.equal(r.complete, false)
  const s = yearSheets(r, '검토용', '2027-01-01')
  assert.equal(s.length, 9)
  assert.ok(s.every(x => x.rows[0][0] === '검토용'))
})

const tax = (entry_date: string, counterparty: string, amount: number, over: Partial<LedgerEntry> = {}) => L({ entry_date, counterparty, amount, category: '세금 · 공과금', ...over })
test('통장에 국세로만 찍힌 세금을 날짜와 금액으로 나눔', () => {
  const rows = [
    tax('2026-06-08', '국세_회사', 300_000), tax('2026-06-08', '국세_회사', 100_000), tax('2026-06-08', '서울특징회사', 40_000),
    tax('2026-10-12', '국세_회사', 200_000),
    tax('2026-04-24', '국세_회사', 5_000_400), tax('2026-05-19', '국세_회사', 5_000_000), tax('2026-06-22', '국세_회사', 5_000_000),
    tax('2026-08-31', '국세_회사', 7_000_000), tax('2026-07-21', '서울세외회사', 600_000),
    tax('2026-03-31', '국세_회사', 900_000, { memo: '법인세 납부' }),
    tax('2026-05-20', '국세_회사', 5_000_000, { company: 'TW' }),
  ]
  const k = taxKinds(rows)
  assert.deepEqual(rows.map(r => [k.get(r.id)?.kind, k.get(r.id)?.sure]), [
    ['원천세', true], ['원천세', true], ['원천세', true], ['원천세', false],
    ['부가세', false], ['부가세', false], ['부가세', false],
    [null, false], ['세외수입', true], ['법인세', true], [null, false],
  ])
  const r = yearReport({ year: 2026, company: 'AR', today: '2027-01-01', ledger: rows, invoices: [], payments: [] })
  // 부가세 · 법인세 미확인분 가운데 부가세만 비용에서 빠짐
  assert.ok(!r.expense.some(x => x.amount >= 15_000_000))
  assert.equal(r.todos.find(t => t.key === 'tax')?.count, 1)
  assert.match(r.todos.find(t => t.key === 'taxguess')?.detail ?? '', /15,000,400/)
  const t = trialBalance(r.journal)
  assert.equal(t.debit, t.credit)
})

test('받은 매출을 돌려준 돈은 비용이 아니라 매출에서 뺌 · 사람이 정한 분류는 그대로', () => {
  const came = L({ entry_date: '2026-03-26', direction: '입금', category: '매출 · 용역', counterparty: '(주)고객', amount: 44_000_000 })
  const back = L({ entry_date: '2026-03-30', counterparty: '주식회사 고객', amount: 22_000_000, needs_review: true })
  const year = (ledger: LedgerEntry[], invoices: TaxInvoice[] = []) => yearReport({ year: 2026, company: 'AR', today: '2027-01-01', ledger, invoices, payments: [] })
  const r = year([came, back])
  assert.deepEqual([r.revenueTotal, r.expenseTotal, r.noEvidence.length], [20_000_000, 0, 0])
  assert.equal(trialBalance(r.journal).debit, trialBalance(r.journal).credit)
  assert.equal(year([came, { ...back, needs_review: false }]).expenseTotal, 22_000_000)
  assert.equal(year([came, { ...back, needs_review: false, category: '돌려준 매출' }]).revenueTotal, 20_000_000)
  // 그곳에서 산 계산서가 있거나, 받은 것보다 많이 나갔거나, 두 달이 지났으면 짐작하지 않음
  assert.equal(salesRefunds([came, back], ['고객']).size, 0)
  assert.equal(salesRefunds([came, { ...back, amount: 50_000_000 }], []).size, 0)
  assert.equal(salesRefunds([came, { ...back, entry_date: '2026-06-30' }], []).size, 0)
})

test('다른 회사 자료는 섞이지 않음', () => {
  const r = yearReport({ year: 2026, company: 'AR', today: '2027-01-01', ledger: [L({ company: 'TW', direction: '입금', category: '매출 · 용역', amount: 5_500_000 })], invoices: [], payments: [] })
  assert.equal(r.revenueTotal, 0)
  assert.equal(r.accounts.length, 0)
})

test('계산서 대사는 회사마다 그 회사 장부만 읽음', async () => {
  const asked: string[] = []
  const inv = [T({}), T({ our_name: '더위클리컴퍼니 주식회사', our_biz_no: null })]
  await runSettlement({ listTaxInvoices: async () => inv, listProfiles: async () => [], listLedger: async (_a: string, _b: string, c: string) => (asked.push(c), []), saveTaxSettlement: async () => undefined } as never)
  assert.ok(asked.length >= 1 && asked.every(c => c === 'AR' || c === 'TW'))
})

test('사업소득 원천징수는 준 날로: 2026년 3.3% · 2027년 2.2%', () => {
  assert.equal(bizRate('2026-12-31'), 3)
  assert.equal(bizRate('2027-01-01'), 2)
  const i = { kind: '사업' as const, days: 1, rate: 1_000_000, other: 0, misc: 0 }
  const net = (d: string) => laborCalc(i, d).net
  assert.equal(net('2026-12-31'), 967_000)
  assert.equal(net('2027-01-01'), 978_000)
  assert.ok(insRate('2027-02-05', '12/30') < insRate('2027-02-05', '1/10')) // 고용보험은 일한 달로
  assert.equal(contractLabel('사업소득(3.3%)'), '사업소득')
  // 이미 준 돈은 지급일을 나중에 고쳐도 그때 뗀 세율 그대로
  const paid = { status: '완료', paid_date: '2027-01-02', amount: 967_000, labor: { ...i, dates: '', job: '', agency: '' } } as unknown as Payment
  assert.equal(laborOf(paid)?.net, 967_000)
})
