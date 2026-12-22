// 협력사 단가 비교
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bidRows } from '../src/lib/bidCompare.ts'
import type { UnitCost } from '../src/lib/design.ts'

const c = (vendor: string, price: number, date = '2026-12-01', item = '석고보드 9.5T'): UnitCost => ({ id: `${vendor}${price}${date}`, trade_code: 'IN', item, spec: '900x1800', unit: '매', cost_price: price, vendor_id: vendor, effective_date: date, source_doc: null, approved: true })

test('둘 이상 업체만 · 싼 순 · 업체마다 최근 단가', () => {
  const r = bidRows([c('A', 5000), c('B', 6000), c('A', 4500, '2026-12-10'), c('C', 9000, '2026-12-01', '도장')])
  assert.equal(r.length, 1)
  assert.deepEqual(r[0].bids.map(b => b.vendor_id), ['A', 'B'])
  assert.equal(r[0].bids[0].cost_price, 4500)
  assert.equal(Math.round(r[0].spread * 100), 33)
})
test('업체 없는 단가 · 0원은 뺌 · 띄어쓰기 달라도 같은 품목', () => {
  const r = bidRows([c('A', 5000), { ...c('B', 5500), item: '석고보드  9.5T' }, { ...c('', 1), vendor_id: null }, c('D', 0)])
  assert.equal(r.length, 1)
  assert.equal(r[0].bids.length, 2)
})
