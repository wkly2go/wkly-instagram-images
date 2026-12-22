// 예산 대비 실적 — 공사 구분별 계약 · 예산 · 약정 · 실지급 · 남은 금액 · 예상 최종 원가 · 차액
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { budgetActual, costAmount, payeeLabel } from '../src/lib/budgetActual.ts'
import { agencyPatch, makeWorker } from '../src/lib/laborPay.ts'
import type { BudgetLine, Payment } from '../src/lib/types.ts'

let n = 0
const line = (o: Partial<BudgetLine>): BudgetLine => ({ id: `l${++n}`, project_id: 'p', category: '목공', item: null, payee: null, budget_amount: 0, contract_amount: null, sort_order: n, memo: null, created_by: null, created_at: '', updated_at: '', ...o })
const pay = (o: Partial<Payment>): Payment => ({ id: `y${++n}`, direction: '지급', project_id: 'p', client_id: null, budget_line_id: null, approval_id: null, category: '목공', title: '', payee: null, contract_type: null, stage: null, amount: 0, vat: 0, tax_invoice: '해당 없음', tax_invoice_date: null, status: '예정', is_estimate: false, requested_date: null, due_date: null, paid_date: null, advance_by: null, bank_name: null, account_no: null, account_holder: null, memo: null, created_by: null, created_at: '2026-12-01T00:00:00Z', updated_at: '', ...o } as Payment)

test('공사 구분별 — 공급가로 계약 · 예산 · 약정 · 실지급 · 남은 금액 · 예상 최종 원가 · 차액', () => {
  const l = line({ category: '목공', payee: '가나목공', budget_amount: 10_000_000, contract_amount: 9_000_000 })
  const r = budgetActual([l], [
    pay({ budget_line_id: l.id, category: '아무거나', payee: '가나목공', amount: 3_300_000, vat: 300_000, status: '완료' }),
    pay({ payee: '가나 목공', amount: 2_200_000, vat: 200_000, status: '예정' }),
    pay({ amount: 1_100_000, vat: 100_000, is_estimate: true }),
    pay({ amount: 5_500_000, vat: 500_000, status: '취소' }),
    pay({ direction: '수금', amount: 99_000_000, status: '완료' }),
  ])
  assert.equal(r.rows.length, 1)
  const x = r.rows[0]
  assert.deepEqual([x.contract, x.budget, x.committed, x.actual], [9_000_000, 10_000_000, 3_000_000, 3_000_000])
  // 결제가 계약보다 적게 잡혀 있어도 계약한 금액은 나갈 돈
  assert.deepEqual([x.forecast, x.remain, x.variance, x.over], [9_000_000, 6_000_000, 1_000_000, false])
  assert.deepEqual(x.payees, ['가나목공', '가나 목공'])
  assert.deepEqual(r.total, { contract: 9_000_000, budget: 10_000_000, committed: 3_000_000, actual: 3_000_000, remain: 6_000_000, forecast: 9_000_000, variance: 1_000_000, over: false })
})

test('예산 초과 — 결제가 예산을 넘으면 차액이 음수 · 예산에 없는 공사 구분은 전부 초과', () => {
  const r = budgetActual([line({ category: '전 기', budget_amount: 2_000_000 })], [
    pay({ category: '전기', amount: 2_750_000, vat: 250_000, status: '완료' }),
    pay({ category: '철거', amount: 550_000, vat: 50_000, status: '완료' }),
  ])
  const [e, d] = r.rows
  assert.deepEqual([e.category, e.forecast, e.variance, e.over], ['전 기', 2_500_000, -500_000, true])
  assert.deepEqual([d.category, d.budget, d.variance, d.over], ['철거', null, -500_000, true])
  assert.deepEqual([r.total.budget, r.total.forecast, r.total.variance, r.total.over], [2_000_000, 3_000_000, -1_000_000, true])
})

test('예산 줄이 없는 프로젝트 — 차액은 비움(초과 표시 없음)', () => {
  const r = budgetActual([], [pay({ category: null, amount: 110_000, vat: 10_000, status: '완료' })])
  assert.equal(r.hasBudget, false)
  assert.deepEqual([r.rows[0].category, r.rows[0].actual, r.rows[0].variance, r.rows[0].over], ['미분류', 100_000, null, false])
  assert.deepEqual([r.total.budget, r.total.contract, r.total.variance], [null, null, null])
})

test('인력사무소 대행 노무비 — 결제 한 건을 한 번만 셈 (사람들 입금액 합 = 결제 금액)', () => {
  const ws = [makeWorker('김', { kind: '일용', dates: '12/1', job: '철거', days: 2, rate: 150_000, other: 0, misc: 0, agency: '' }), makeWorker('이', { kind: '일용', dates: '12/1', job: '철거', days: 1, rate: 150_000, other: 0, misc: 10_000, agency: '' })]
  const p = pay({ category: '노무비', status: '완료', ...agencyPatch('일가인력', ws) })
  assert.equal(costAmount(p), p.amount)
  const direct = pay({ category: '노무비', payee: '박', amount: 148_650, status: '예정' })
  const r = budgetActual([], [p, direct])
  assert.deepEqual([r.rows.length, r.rows[0].actual, r.rows[0].committed], [1, p.amount, 148_650])
  // 명세가 비어 있는 대행 결제는 결제 금액 그대로
  assert.equal(costAmount(pay({ amount: 500_000, labor: { mode: 'agency', agency: '일가인력', workers: [] } })), 500_000)
})

test('빈 줄은 빼고 · 업체 이름 줄임', () => {
  assert.equal(budgetActual([], []).rows.length, 0)
  assert.equal(budgetActual([line({ budget_amount: 0 })], []).rows.length, 1)
  assert.equal(payeeLabel(['가', '나', '다', '라']), '가, 나 외 2')
  assert.equal(payeeLabel(['가']), '가')
})
