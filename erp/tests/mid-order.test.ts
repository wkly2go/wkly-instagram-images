import test from 'node:test'
import assert from 'node:assert/strict'
import { midRenames, sortMids } from '../src/lib/midOrder.ts'

test('중도금 차수는 입금 일정 순', () => {
  const mids = [
    { id: 'a', stage: '중도금 3차', due_date: '2026-12-11' },
    { id: 'b', stage: '중도금 4차', due_date: '2026-07-03', paid_date: '2026-07-03' },
    { id: 'c', stage: '중도금 1차', due_date: null, paid_date: '2026-05-01' },
    { id: 'd', stage: '중도금 2차' },
  ]
  const s = sortMids(mids)
  assert.deepEqual(s.map(m => m.id), ['c', 'b', 'a', 'd'])
  assert.deepEqual(midRenames(s), [{ id: 'b', stage: '중도금 2차' }, { id: 'd', stage: '중도금 4차' }])
})

test('이미 맞으면 바꿀 것 없음', () => {
  const s = sortMids([{ id: 'a', stage: '중도금 1차', due_date: '2026-01-01' }, { id: 'b', stage: '중도금 2차', due_date: '2026-02-01' }])
  assert.deepEqual(midRenames(s), [])
})
