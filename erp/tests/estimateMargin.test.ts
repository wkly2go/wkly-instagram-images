import { test } from 'node:test'
import assert from 'node:assert/strict'
import { estimateMargins, lineMargin, marginTotals, pickCosts, rateText, type MarginCostIn, type MarginLineIn } from '../src/lib/estimateMargin.ts'

const line = (id: string, item: string, qty: number, unit_price: number | null, spec = '9.5T', unit = '㎡'): MarginLineIn =>
  ({ id, trade_code: 'IN', item, spec, unit, qty, unit_price, amount: unit_price == null ? null : Math.round(qty * unit_price) })
const cost = (item: string, cost_price: number, vendor_id: string | null, effective_date: string, approved = true, spec = '9.5T', unit = '㎡'): MarginCostIn =>
  ({ trade_code: 'IN', item, spec, unit, cost_price, vendor_id, effective_date, approved })

test('줄마다 원가 · 이윤 · 이윤율', () => {
  const r = estimateMargins([line('a', '석고보드 시공', 100, 30000)], [cost('석고보드 시공', 18000, 'v1', '2026-12-01')])
  assert.deepEqual(r.lines[0], { id: 'a', revenue: 3000000, cost_price: 18000, cost: 1800000, margin: 1200000, rate: 0.4, vendor_id: 'v1' })
  assert.deepEqual(r.totals, { revenue: 3000000, knownRevenue: 3000000, cost: 1800000, margin: 1200000, rate: 0.4, unknown: 0, negative: 0 })
})

test('실행 단가가 없으면 이윤은 모름 — 100% 가 아님', () => {
  const m = lineMargin(line('a', '도장', 10, 5000), undefined)
  assert.equal(m.cost, null)
  assert.equal(m.margin, null)
  assert.equal(m.rate, null)
  assert.equal(rateText(m.rate), '–')
})

test('합계의 이윤 · 이윤율은 원가를 아는 줄끼리만', () => {
  const r = estimateMargins(
    [line('a', '석고보드 시공', 10, 1000), line('b', '도장', 10, 9000)],
    [cost('석고보드 시공', 600, 'v1', '2026-12-01')])
  assert.equal(r.totals.revenue, 100000)
  assert.equal(r.totals.knownRevenue, 10000)
  assert.equal(r.totals.cost, 6000)
  assert.equal(r.totals.margin, 4000)
  assert.equal(r.totals.rate, 0.4)
  assert.equal(r.totals.unknown, 1)
})

test('원가를 아는 줄이 하나도 없으면 합계 이윤도 모름', () => {
  const t = estimateMargins([line('a', '도장', 10, 9000)], []).totals
  assert.equal(t.margin, null)
  assert.equal(t.rate, null)
  assert.equal(t.cost, 0)
  assert.equal(t.unknown, 1)
})

test('이윤이 0 보다 작은 줄을 센다', () => {
  const r = estimateMargins([line('a', '석고보드 시공', 10, 1000)], [cost('석고보드 시공', 1500, 'v1', '2026-12-01')])
  assert.equal(r.lines[0].margin, -5000)
  assert.equal(r.lines[0].rate, -0.5)
  assert.equal(r.totals.negative, 1)
  assert.equal(rateText(r.lines[0].rate), '−50.0%')
})

test('단가 없는 견적 줄은 매출 · 이윤 모두 모름', () => {
  const m = lineMargin(line('a', '도장', 10, null), { cost_price: 100, vendor_id: null })
  assert.equal(m.revenue, null)
  assert.equal(m.cost, 1000)
  assert.equal(m.margin, null)
  assert.equal(marginTotals([m]).unknown, 1)
})

test('견적 금액이 0 이면 이윤율은 모름', () => {
  const m = lineMargin({ ...line('a', '서비스', 1, 0) }, { cost_price: 100, vendor_id: null })
  assert.equal(m.margin, -100)
  assert.equal(m.rate, null)
})

test('실행 단가 고르기 — 승인된 것 · 업체마다 최근 · 그중 최저', () => {
  const picked = pickCosts([
    cost('석고보드 시공', 100, 'v1', '2026-11-01'), // v1 의 옛 단가 — 쓰지 않음
    cost('석고보드 시공', 300, 'v1', '2026-12-01'),
    cost('석고보드 시공', 250, 'v2', '2026-12-05'),
    cost('석고보드 시공', 50, 'v3', '2026-12-09', false), // 승인 전 — 쓰지 않음
  ])
  assert.deepEqual([...picked.values()], [{ cost_price: 250, vendor_id: 'v2' }])
})

test('빈칸 · 대소문자가 달라도 같은 품목 · 규격이 다르면 다른 품목', () => {
  const r = estimateMargins(
    [line('a', '석고보드  시공', 1, 1000, '9.5t'), line('b', '석고보드 시공', 1, 1000, '12.5T')],
    [cost('석고보드 시공', 400, null, '2026-12-01')])
  assert.equal(r.lines[0].cost, 400)
  assert.equal(r.lines[1].cost, null)
})

test('이윤율 글자', () => {
  assert.equal(rateText(0.4), '40.0%')
  assert.equal(rateText(0.1234), '12.3%')
  assert.equal(rateText(0), '0.0%')
  assert.equal(rateText(null), '–')
  assert.equal(rateText(Number.NaN), '–')
})
