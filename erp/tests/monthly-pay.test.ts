import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byMonth, isOpsProject, monthOf, monthStage, shiftDate, shiftMonth } from '../src/lib/monthlyPay.ts'

const p = (o: Record<string, unknown>) => ({ id: String(Math.random()), amount: 100, status: '예정', is_estimate: false, stage: null, due_date: null, paid_date: null, requested_date: null, created_at: '2026-11-30T00:00:00Z', ...o }) as never
test('ops projects are XX0000', () => {
  assert.equal(isOpsProject('AR0000'), true)
  assert.equal(isOpsProject('TW0000'), true)
  assert.equal(isOpsProject('AR2611-06'), false)
  assert.equal(isOpsProject(null), false)
})
test('month of a payment: stage first, then dates', () => {
  assert.equal(monthOf(p({ stage: '2026년 12월', due_date: '2027-01-05' })), '2026-12')
  assert.equal(monthOf(p({ due_date: '2026-11-25' })), '2026-11')
  assert.equal(monthOf(p({ requested_date: '2026-10-02' })), '2026-10')
  assert.equal(monthStage('2026-03'), '2026년 3월')
})
test('month shifting wraps the year and clamps the day', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  assert.equal(shiftDate('2026-01-31', 1), '2026-02-28')
  assert.equal(shiftDate('2026-11-25', 1), '2026-12-25')
})
test('one payment per month, cancelled ones skipped', () => {
  const m = byMonth([p({ due_date: '2026-11-25' }), p({ due_date: '2026-11-26', created_at: '2026-12-01T00:00:00Z' }), p({ due_date: '2026-12-25', status: '취소' })], x => (x as { status: string }).status !== '취소')
  assert.deepEqual(Object.keys(m), ['2026-11'])
})
