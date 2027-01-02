import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cashLines, goalUntil, itemProblem, moneyRows, quartersOf, type PlanItem, type PlanMoney } from '../src/lib/planMoney.ts'
import { forDiv, planChecks, planEvents, type PlanData } from '../src/lib/planBoard.ts'

const goals = { wkly_revenue_krw: 1200, arterior_revenue_krw: 2400, inner_revenue_krw: 600 }
const money: PlanMoney = {
  year: 2027,
  sales: [{ co: 'AR', m: 1, sum: 300, inner: 100 }, { co: 'AR', m: 4, sum: 100, inner: 0 }, { co: 'TW', m: 2, sum: 200, inner: 0 }],
  files: [{ co: 'AR', n: 3, last: '2027-04-02', put: '2027-04-03' }, { co: 'TW', n: 1, last: '2027-02-02', put: '2027-02-03' }],
  paid: [{ co: 'AR', m: 1, sum: 50, n: 1 }, { co: null, m: 1, sum: 9, n: 1 }], deals: [{ co: 'TW', m: 1, n: 2, sum: 70, blank: 1 }],
  open: [{ co: 'AR', dir: '수금', due: '2027-01-05', n: 1, sum: 10 }, { co: 'AR', dir: '수금', due: '2027-01-06', n: 1, sum: 20 }, { co: 'TW', dir: '수금', due: null, n: 2, sum: 30 }, { co: 'AR', dir: '지급', due: '2027-02-01', n: 1, sum: 40 }],
}

test('분기 목표: 적은 합계가 맞을 때만 쓰고, 달은 분기 안에서 똑같이', () => {
  assert.deepEqual(quartersOf(1200, undefined), [300, 300, 300, 300])
  assert.deepEqual(quartersOf(1200, [100, 200, 300, 600]), [100, 200, 300, 600])
  assert.deepEqual(quartersOf(1200, [1, 2, 3, 4]), [300, 300, 300, 300])
  assert.equal(quartersOf(undefined, undefined), null)
  assert.equal(goalUntil([300, 600, 0, 0], 4), 500)
  assert.equal(goalUntil([300, 600, 0, 0], 12), 900)
})

test('합산은 두 회사 사이 거래를 한 번 뺌', () => {
  const [tw, ar, all] = moneyRows(money, goals, 1, 12)
  assert.deepEqual([tw.sales, ar.sales, all.sales], [200, 400, 500])
  assert.deepEqual([tw.goal, ar.goal, all.goal], [1200, 2400, 3000])
  assert.equal(all.rate, 500 / 3000)
  assert.deepEqual([tw.dealN, tw.dealBlank, ar.paid], [2, 1, 50])
  assert.deepEqual(all.quarters.map(q => q.sales), [400, 100, 0, 0])
  assert.deepEqual(moneyRows(money, goals, 1, 1).map(r => [Math.round(r.goal!), r.sales]), [[100, 0], [200, 300], [250, 200]])
})

test('그해 계산서가 없는 회사와 그 합산은 0 이 아니라 모름', () => {
  const [tw, ar, all] = moneyRows({ ...money, files: [money.files[0], { co: 'TW', n: 0, last: '2026-12-01', put: null }] }, goals, 1, 12)
  assert.deepEqual([tw.sales, tw.rate, ar.sales, all.sales, all.rate], [null, null, 400, null, null])
  assert.equal(moneyRows(money, { ...goals, inner_revenue_krw: undefined }, 1, 12)[2].goal, null) // 하도급을 안 적었으면 합산 목표도 모름
})

test('수금 예정: 오늘은 지난 것이 아니고 날짜 없는 것은 따로', () => {
  const by = Object.fromEntries(cashLines(money, null, '2027-01-01', '2027-01-31', '2027-01-06').map(l => [l.key, [l.n, l.sum]]))
  assert.deepEqual(by, { late: [1, 10], span: [1, 20], nodate: [2, 30], paylate: [0, 0], pay: [0, 0] })
  assert.equal(cashLines(money, 'TW', '2027-01-01', '2027-12-31', '2027-01-06').find(l => l.key === 'span')!.n, 0)
})

const item = (id: string, o: Partial<PlanItem>): PlanItem => ({ id, kind: '아이템', company: null, title: id, stage: '구상', start_on: null, due_on: '2027-01-05', owner_id: null, project_id: null, blocked: null, note: null, amount: null, admin_only: false, updated_at: '', ...o })
test('계획 항목: 멈춘 것은 달력에서 빼고, 지난 것과 막힌 것은 확인할 것에', () => {
  const d: PlanData = { projects: [], tasks: [], gov: null, tax: null, items: [item('a', { company: 'TW', blocked: '이유' }), item('b', { stage: '멈춤' }), item('c', { stage: '판매' }), item('d', { due_on: null })] }
  const ev = planEvents(d, '2027-01-01', '2027-01-31', '2027-01-06')
  assert.deepEqual(ev.map(e => [e.title, e.late, e.done]), [['a', true, false], ['c', false, true]])
  assert.deepEqual(planChecks(d, '2027-01-06').map(c => [c.key, c.n]), [['item', 1], ['blocked', 1]])
  assert.equal(forDiv(d, 'TW').items!.length, 1)
})
test('항목 저장 전 확인', () => {
  const { id: _i, updated_at: _u, ...d } = item('a', {})
  assert.equal(itemProblem(d), null)
  assert.ok(itemProblem({ ...d, title: ' ' }))
  assert.ok(itemProblem({ ...d, stage: '납입' }))
  assert.ok(itemProblem({ ...d, amount: 1 }))
  assert.ok(itemProblem({ ...d, start_on: '2027-02-01' }))
})
