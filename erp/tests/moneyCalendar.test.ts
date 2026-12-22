// 돈 달력 (자금 계획) 계산 규칙 시험
import test from 'node:test'
import assert from 'node:assert/strict'
import { moneyItems, monthDays, monthGrid, next7, nextWeekday, undatedPayDay, taxDeadlines } from '../src/lib/moneyCalendar.ts'
import type { Payment, TaxInvoice } from '../src/lib/types.ts'

let seq = 1
const P = (over: Partial<Payment>): Payment => ({
  id: `p${seq++}`, direction: '수금', project_id: null, client_id: null, budget_line_id: null, approval_id: null, category: null, title: '잔금', payee: '고객사', contract_type: '세금계산서',
  stage: null, amount: 10_000_000, vat: 909_091, tax_invoice: '발행', tax_invoice_date: null, status: '청구', is_estimate: false, requested_date: null, due_date: '2026-12-24', paid_date: null,
  advance_by: null, bank_name: null, account_no: null, account_holder: null, memo: null, created_by: null, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z', ...over,
} as Payment)
const T = (over: Partial<TaxInvoice>): TaxInvoice => ({
  id: `t${seq++}`, approval_no: `A${seq}`, direction: '매출', write_date: '2026-12-01', issue_date: null, our_biz_no: null, our_name: null, partner_biz_no: null, partner_name: '고객사',
  partner_email: null, total: 5_500_000, supply: 5_000_000, vat: 500_000, receipt_kind: null, invoice_kind: null, item: null, note: null, project_id: null, payment_id: null, memo: null,
  created_at: '2026-12-01T00:00:00Z', ...over,
} as TaxInvoice)
const TODAY = '2026-12-22' // 화요일

test('주말 기한은 다음 평일로', () => {
  assert.equal(nextWeekday('2026-10-10'), '2026-10-12') // 토 → 월
  assert.equal(nextWeekday('2026-10-25'), '2026-10-26') // 일 → 월
  assert.equal(nextWeekday('2026-12-10'), '2026-12-10') // 목
})

test('세금 기한: 원천세 · 4대보험 매달 10일, 부가세는 1 · 4 · 7 · 10월 25일', () => {
  const dec = taxDeadlines('2026-12')
  assert.deepEqual(dec.map(t => [t.date, t.label, t.moved]), [['2026-12-10', '원천세', null], ['2026-12-10', '4대보험', null]])
  const oct = taxDeadlines('2026-10')
  assert.deepEqual(oct.map(t => [t.date, t.label, t.moved]), [['2026-10-12', '원천세', '2026-10-10'], ['2026-10-12', '4대보험', '2026-10-10'], ['2026-10-26', '부가세', '2026-10-25']])
  assert.ok(taxDeadlines('2027-01').some(t => t.label === '부가세' && t.date === '2027-01-25'))
  assert.ok(!taxDeadlines('2027-02').some(t => t.label === '부가세'))
})

test('예정일 없는 지급을 놓는 날: 다가오는 월요일, 오늘이 월요일이면 오늘', () => {
  assert.equal(undatedPayDay('2026-12-22'), '2026-12-28') // 화
  assert.equal(undatedPayDay('2026-12-28'), '2026-12-28') // 월요일이면 오늘 (다음 주로 밀면 7일 밖)
  assert.equal(undatedPayDay('2026-12-27'), '2026-12-28') // 일요일
})

test('예정일 없는 지급은 어느 요일에 봐도 앞으로 7일 순현금에 들어감 (월요일 포함)', () => {
  // 2026-12-21(월) ~ 12-27(일) 하루씩
  for (let d = 21; d <= 27; d++) {
    const today = `2026-12-${d}`
    const { items } = moneyItems({ today, invoices: [], payments: [P({ direction: '지급', status: '대기', title: '날짜 없는 지급', amount: 800_000, due_date: null, requested_date: null })] })
    const n = next7(items, today)
    assert.ok(items[0].date >= n.from && items[0].date <= n.to, `${today} → ${items[0].date}`)
    assert.equal(n.outSum, 800_000, today)
    assert.equal(items[0].overdue, false)
    assert.match(items[0].note ?? '', /예정일 없음/)
  }
  const mon = moneyItems({ today: '2026-12-21', invoices: [], payments: [P({ direction: '지급', status: '대기', due_date: null })] }).items[0]
  assert.equal(mon.date, '2026-12-21')
  assert.match(mon.note ?? '', /오늘\(월요일\)로 봄/)
})

test('미수 계산서: 이어진 결제가 넘겨받은 결제 대장에 없으면(다른 회사 결제) 안 이어진 것으로 셈', () => {
  const r = moneyItems({ today: TODAY, payments: [], invoices: [T({ payment_id: 'other-company-pay', total: 1_100_000 })] })
  assert.equal(r.items.length, 0)
  assert.deepEqual(r.undatedInvoices, { count: 1, amount: 1_100_000 })
})

test('결제 대장 → 입금 · 지급 · 노무비, 끝난 것 · 음수는 뺌', () => {
  const r = moneyItems({
    today: TODAY,
    invoices: [],
    payments: [
      P({ title: '잔금', due_date: '2026-12-24' }),
      P({ title: '선금', status: '완료' }),
      P({ title: '환불', amount: -1000 }),
      P({ direction: '지급', status: '예정', title: '목공', payee: '목수', amount: 3_000_000, due_date: '2026-12-23' }),
      P({ direction: '지급', status: '대기', title: '인부 2인', category: '노무비', amount: 600_000, due_date: '2026-12-26' }),
      P({ direction: '지급', status: '대기', title: '일당', labor: { days: 2 }, amount: 400_000, due_date: null }),
      P({ direction: '지급', status: '취소', title: '취소한 것' }),
    ],
  })
  assert.deepEqual(r.items.map(i => [i.date, i.kind, i.label, i.amount]), [
    ['2026-12-23', '지급', '목공', 3_000_000],
    ['2026-12-24', '입금', '잔금', 10_000_000],
    ['2026-12-26', '노무비', '인부 2인', 600_000],
    ['2026-12-28', '노무비', '일당', 400_000],
  ])
  assert.match(r.items[3].note ?? '', /예정일 없음/)
})

test('예정일 지난 것은 표시하고 7일 순현금에서 뺌', () => {
  const { items } = moneyItems({
    today: TODAY,
    invoices: [],
    payments: [
      P({ title: '지난 수금', due_date: '2026-12-15', amount: 7_000_000 }),
      P({ title: '오늘 수금', due_date: TODAY, amount: 1_000_000 }),
      P({ title: '6일 뒤 수금', due_date: '2026-12-28', amount: 2_000_000 }),
      P({ title: '7일 뒤 수금', due_date: '2026-12-29', amount: 9_000_000 }),
      P({ direction: '지급', status: '예정', title: '지급', due_date: '2026-12-24', amount: 4_500_000 }),
      P({ direction: '지급', status: '예정', title: '지난 지급', due_date: '2026-12-20', amount: 500_000 }),
    ],
  })
  const late = items.find(i => i.label === '지난 수금')
  assert.equal(late?.overdue, true)
  assert.match(late?.note ?? '', /7일 지남/)
  const n = next7(items, TODAY)
  assert.deepEqual([n.from, n.to, n.inSum, n.outSum, n.net], [TODAY, '2026-12-28', 3_000_000, 4_500_000, -1_500_000])
  assert.deepEqual(n.overdueIn, { count: 1, amount: 7_000_000 })
  assert.deepEqual(n.overdueOut, { count: 1, amount: 500_000 })
})

test('미수 계산서: 수금과 이어지면 그 날짜에 표시, 안 이어지면 날짜 없는 것으로 따로 (두 번 세지 않음)', () => {
  const pay = P({ id: 'pay-1', title: '중도금', due_date: '2026-12-30' })
  const noDate = P({ id: 'pay-2', title: '날짜 없는 수금', due_date: null, amount: 2_000_000 })
  const r = moneyItems({
    today: TODAY,
    payments: [pay, noDate, P({ id: 'pay-3', status: '완료' })],
    invoices: [
      T({ payment_id: 'pay-1' }),
      T({ payment_id: 'pay-2' }),
      T({ payment_id: 'pay-3' }),
      T({ payment_id: null, total: 3_300_000, settled: 300_000 }),
      T({ payment_id: null, done: true }),
      T({ direction: '매입' }),
    ],
  })
  assert.equal(r.items.length, 1)
  assert.match(r.items[0].note ?? '', /계산서 발행/)
  assert.deepEqual(r.undatedIn, { count: 1, amount: 2_000_000 })
  assert.deepEqual(r.undatedInvoices, { count: 1, amount: 3_000_000 })
})

test('한 달 날짜 묶음 · 격자', () => {
  const { items } = moneyItems({ today: TODAY, invoices: [], payments: [P({ due_date: '2026-12-10' }), P({ direction: '지급', status: '예정', amount: 1_000_000, due_date: '2026-12-10' }), P({ due_date: '2027-01-05' })] })
  const days = monthDays('2026-12', items)
  assert.equal(days.length, 31)
  const d10 = days[9]
  assert.deepEqual([d10.date, d10.inSum, d10.outSum, d10.tax.length], ['2026-12-10', 10_000_000, 1_000_000, 2])
  const grid = monthGrid(days)
  assert.ok(grid.every(w => w.length === 7))
  assert.equal(grid[0][2]?.date, '2026-12-01') // 12월 1일은 화요일
  assert.equal(grid[0][0], null)
  assert.equal(grid.flat().filter(Boolean).length, 31)
  assert.equal(monthDays('2027-02', []).length, 28)
})
