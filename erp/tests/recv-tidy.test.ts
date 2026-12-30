import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { dropPatch, laterPatch, laterPicks, receivedPatch, recvGroups, sameRow, undoPatch } from '../src/lib/recvTidy.ts'

const today = '2026-12-30'
const pay = (id: string, o: Record<string, unknown> = {}) => ({ id, title: id, direction: '수금', status: '청구', is_estimate: false, amount: 100, due_date: '2026-12-01', paid_date: null, memo: null, project_id: 'ar', ...o }) as never
const projects = [
  { id: 'ar', code: 'AR2601-01', division: 'AR', status: '진행' },
  { id: 'done', code: 'AR2601-02', division: 'AR', status: '완료' },
  { id: 'tw', code: 'TW2601-01', division: 'TW', status: '진행' },
] as never
const ids = (rows: { p: { id: string } }[]) => rows.map(r => r.p.id)

test('open inbound rows that are late or have no date, oldest first, no date last', () => {
  const [ar] = recvGroups([
    pay('none', { due_date: null }), pay('new', { due_date: '2026-12-29' }), pay('old', { due_date: '2026-03-07' }),
    pay('today', { due_date: today }), pay('paid', { status: '완료' }), pay('cancel', { status: '취소' }), pay('out', { direction: '지급' }), pay('guess', { is_estimate: true }),
  ], projects, today)
  assert.deepEqual(ids(ar.todo), ['old', 'new', 'none'])
  assert.deepEqual(ar.todo.map(r => r.late), [298, 1, null])
  assert.equal(ar.total, 300)
})

test('the two companies are never added together', () => {
  const [ar, tw] = recvGroups([pay('a'), pay('b', { project_id: 'tw', amount: 7 }), pay('c', { project_id: null, amount: 1 })], projects, today)
  assert.deepEqual([ar.company, ids(ar.todo), ar.total], ['AR', ['a', 'c'], 101])
  assert.deepEqual([tw.company, ids(tw.todo), tw.total], ['TW', ['b'], 7])
})

test('a finished project keeps its open row in sight, but a new date takes it off the to-do count', () => {
  const row = pay('x', { project_id: 'done', due_date: null }) as { id: string }
  assert.deepEqual(ids(recvGroups([row as never], projects, today)[0].todo), ['x'])
  const [after] = recvGroups([{ ...row, ...laterPatch('2027-01-13') } as never], projects, today)
  assert.deepEqual([ids(after.todo), ids(after.waiting), after.total], [[], ['x'], 0])
})

test('quick dates are always after today', () => {
  assert.deepEqual(laterPicks(today).map(x => x.date), ['2027-01-06', '2027-01-13', '2026-12-31'])
  assert.deepEqual(laterPicks('2026-12-31')[2], { label: '다음 달 말', date: '2027-01-31' })
  assert.deepEqual(laterPicks('2027-02-10')[2], { label: '이번 달 말', date: '2027-02-28' })
})

test('the reason is added after the old memo, and undo puts back only what changed', () => {
  const p = pay('x', { memo: '분할 입금', due_date: null }) as never
  const drop = dropPatch(p, '  계약 해지 ', today)
  assert.deepEqual(drop, { status: '취소', memo: '분할 입금 · 받지 않음 2026-12-30 계약 해지' })
  assert.deepEqual(undoPatch(p, drop), { status: '청구', memo: '분할 입금' })
  assert.deepEqual(undoPatch(p, receivedPatch(today)), { status: '청구', paid_date: null })
  assert.deepEqual(undoPatch(p, laterPatch('2027-01-06')), { due_date: null })
})

test('a row someone else (or the bank match) changed meanwhile is not overwritten', () => {
  const seen = pay('x') as { id: string }
  assert.equal(sameRow(pay('x'), seen as never), true)
  assert.equal(sameRow({ ...seen, memo: undefined } as never, seen as never), true)
  assert.equal(sameRow({ ...seen, status: '완료', paid_date: today } as never, seen as never), false)
  assert.equal(sameRow({ ...seen, memo: '새 메모' } as never, seen as never), false)
  assert.equal(sameRow(undefined, seen as never), false)
})
