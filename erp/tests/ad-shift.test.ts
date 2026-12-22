// 광고 이상 신호: 최근 3일 vs 앞 7일
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adShifts } from '../src/lib/adShift.ts'
import type { AdDaily } from '../src/lib/types.ts'

const day = (d: number) => `2026-12-${String(d).padStart(2, '0')}`
const row = (d: number, imp: number, clk: number, cost: number, campaign = '겨울'): AdDaily => ({ date: day(d), platform: 'Meta' as AdDaily['platform'], campaign, impressions: imp, clicks: clk, cost, conversions: 0, note: null, updated_at: '' })

test('CPC 가 크게 오르면 나쁨으로', () => {
  const rows = [...[1, 2, 3, 4, 5, 6, 7].map(d => row(d, 1000, 20, 10000)), ...[8, 9, 10].map(d => row(d, 1000, 20, 20000))]
  const s = adShifts(rows)
  const cpc = s.find(x => x.metric === 'CPC')!
  assert.equal(cpc.bad, true)
  assert.equal(Math.round(cpc.change * 100), 100)
  assert.equal(s.some(x => x.metric === 'CTR'), false)
})
test('클릭이 적거나 날짜가 짧으면 보지 않음', () => {
  assert.deepEqual(adShifts([1, 2, 3].map(d => row(d, 100, 5, 1000))), [])
  const few = [...[1, 2, 3, 4, 5, 6, 7].map(d => row(d, 100, 1, 1000)), ...[8, 9, 10].map(d => row(d, 100, 1, 9000))]
  assert.deepEqual(adShifts(few), [])
})
