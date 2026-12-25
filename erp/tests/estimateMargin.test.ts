import { test } from 'node:test'
import assert from 'node:assert/strict'
import { estimateMargins, lineMargin, loadCosts, marginTotals, pickCosts, rateText, searchWord, totalCells, type MarginCostIn, type MarginLineIn } from '../src/lib/estimateMargin.ts'

const line = (id: string, item: string, qty: number, unit_price: number | null, spec = '9.5T', unit = '㎡'): MarginLineIn =>
  ({ id, trade_code: 'IN', item, spec, unit, qty, unit_price, amount: unit_price == null ? null : Math.round(qty * unit_price) })
const cost = (item: string, cost_price: number, vendor_id: string | null, effective_date: string, approved = true, spec = '9.5T', unit = '㎡'): MarginCostIn =>
  ({ trade_code: 'IN', item, spec, unit, cost_price, vendor_id, effective_date, approved })

test('줄마다 원가 · 이윤 · 이윤율', () => {
  const r = estimateMargins([line('a', '석고보드 시공', 100, 30000)], [cost('석고보드 시공', 18000, 'v1', '2026-12-01')])
  assert.deepEqual(r.lines[0], { id: 'a', revenue: 3000000, cost_price: 18000, cost: 1800000, margin: 1200000, rate: 0.4, vendor_id: 'v1', cost_date: '2026-12-01' })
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
  const m = lineMargin(line('a', '도장', 10, null), { cost_price: 100, vendor_id: null, effective_date: '2026-12-01' })
  assert.equal(m.revenue, null)
  assert.equal(m.cost, 1000)
  assert.equal(m.margin, null)
  assert.equal(marginTotals([m]).unknown, 1)
})

test('견적 금액이 0 이면 이윤율은 모름', () => {
  const m = lineMargin({ ...line('a', '서비스', 1, 0) }, { cost_price: 100, vendor_id: null, effective_date: '2026-12-01' })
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
  assert.deepEqual([...picked.values()], [{ cost_price: 250, vendor_id: 'v2', effective_date: '2026-12-05' }])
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

test('실행 단가 0 은 쓰지 않는다 — 다른 업체 단가를 고르고, 0 뿐이면 모름', () => {
  const picked = pickCosts([cost('석고보드 시공', 0, 'v1', '2026-12-09'), cost('석고보드 시공', 700, 'v2', '2026-12-01')])
  assert.deepEqual([...picked.values()], [{ cost_price: 700, vendor_id: 'v2', effective_date: '2026-12-01' }])
  const r = estimateMargins([line('a', '도장', 10, 5000)], [cost('도장', 0, 'v1', '2026-12-01'), cost('도장', -5, 'v2', '2026-12-01'), cost('도장', Number.NaN, 'v3', '2026-12-01')])
  assert.equal(r.lines[0].cost, null)
  assert.equal(r.lines[0].margin, null)
  assert.equal(rateText(r.lines[0].rate), '–')
  assert.equal(r.totals.unknown, 1)
})

test('합계 칸 — 원가를 다 알면 매출 − 원가 = 이윤', () => {
  const t = estimateMargins([line('a', '석고보드 시공', 100, 30000)], [cost('석고보드 시공', 18000, 'v1', '2026-12-01')]).totals
  const c = totalCells(t)
  assert.deepEqual(c.map(x => x.label), ['매출', '원가', '이윤', '이윤율'])
  assert.equal(c[0].value! - c[1].value!, c[2].value)
})

test('합계 칸 — 모르는 줄이 섞이면 전체 매출은 따로, 원가 아는 줄 매출 − 원가 = 이윤', () => {
  const t = estimateMargins(
    [line('a', '석고보드 시공', 10, 1000), line('b', '도장', 10, 9000)],
    [cost('석고보드 시공', 600, 'v1', '2026-12-01')]).totals
  const c = totalCells(t)
  assert.deepEqual(c.map(x => x.label), ['전체 매출', '원가 아는 줄 매출', '원가', '이윤', '이윤율'])
  assert.deepEqual(c.map(x => x.value), [100000, 10000, 6000, 4000, 0.4])
  assert.equal(c[1].value! - c[2].value!, c[3].value)
  assert.equal(c[4].rate, true)
})

test('합계 칸 — 원가를 아는 줄이 없으면 원가 · 이윤은 모름(0 이 아님)', () => {
  const c = totalCells(estimateMargins([line('a', '도장', 10, 9000)], []).totals)
  assert.deepEqual(c.map(x => x.value), [90000, null, null, null, null])
})

test('찾을 낱말 — 기호에서 끊은 가장 긴 낱말', () => {
  assert.equal(searchWord('석고보드(방수) 시공'), '석고보드')
  assert.equal(searchWord('T5 조명기구, 간접'), '조명기구')
  assert.equal(searchWord(' ( ) '), '')
})

test('실행 단가 받기 — 꽉 찬 공종은 품목 이름으로 다시 받아 합친다', async () => {
  const all = [
    ...Array.from({ length: 5 }, (_, i) => ({ ...cost(`가품목${i}`, 100 + i, 'v1', '2026-12-01'), id: `a${i}` })),
    { ...cost('석고보드 시공', 300, 'v1', '2026-12-01'), id: 'z1' },
    { ...cost('석고보드 시공', 250, 'v2', '2026-12-01'), id: 'z2' },
  ]
  const calls: string[] = []
  const list = async (search: string, trade: string) => {
    calls.push(`${trade}:${search}`)
    return all.filter(c => c.trade_code === trade && c.item.includes(search)).slice(0, 5)
  }
  const r = await loadCosts([line('x', '석고보드 시공', 10, 1000), line('y', '석고보드 시공', 5, 1000)], list, 5)
  assert.deepEqual(calls, ['IN:', 'IN:석고보드'])
  assert.equal(r.refined, true)
  assert.equal(r.cut, false)
  assert.equal(r.costs.length, 7)
  assert.equal(estimateMargins([line('x', '석고보드 시공', 10, 1000)], r.costs).lines[0].cost_price, 250)
})

test('실행 단가 받기 — 꽉 차지 않으면 한 번만 · 이름으로 받은 것도 꽉 차면 일부만', async () => {
  const one = await loadCosts([line('x', '도장', 1, 1)], async () => [{ ...cost('도장', 10, null, '2026-12-01'), id: 'c1' }], 5)
  assert.deepEqual([one.cut, one.refined, one.costs.length], [false, false, 1])
  const full = Array.from({ length: 5 }, (_, i) => ({ ...cost('도장', 10 + i, `v${i}`, '2026-12-01'), id: `c${i}` }))
  const two = await loadCosts([line('x', '도장', 1, 1)], async () => full, 5)
  assert.deepEqual([two.cut, two.refined, two.costs.length], [true, true, 5])
})

test('같은 업체 · 같은 기준일 단가가 둘이면 순서와 상관없이 더 싼 쪽', () => {
  const a = cost('석고보드', 20000, 'v1', '2026-12-01')
  const b = cost('석고보드', 18000, 'v1', '2026-12-01')
  const k = [...pickCosts([a, b]).values()][0]
  const k2 = [...pickCosts([b, a]).values()][0]
  assert.equal(k.cost_price, 18000)
  assert.equal(k2.cost_price, 18000)
})

test('원가 기준일 — 뽑힌 단가의 날짜 그대로(더 싼 옛 단가면 옛 날짜) · 원가를 모르면 없음', () => {
  const r = estimateMargins([line('a', '석고보드 시공', 1, 1000), line('b', '없는 품목', 1, 1000)],
    [cost('석고보드 시공', 300, 'v1', '2024-10-01'), cost('석고보드 시공', 500, 'v2', '2026-12-05')])
  assert.equal(r.lines[0].cost_date, '2024-10-01')
  assert.equal(r.lines[1].cost_date, null)
})
