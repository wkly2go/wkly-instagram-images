import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { isAutoTask, isStaleTask, lateBucket, movePatch, narrowOverdue, nextMonday, overdueTasks } from '../src/lib/overdue.ts'

const t = (id: string, due: string | null, o: Record<string, unknown> = {}) => ({ id, title: id, due_date: due, status: '할 일', assignee_id: 'me', created_by: 'me', start_date: null, remind_at: null, ...o }) as never

test('only unfinished tasks past their due date, oldest first, by scope', () => {
  const list = [t('a', '2026-12-18'), t('b', '2026-11-01'), t('c', '2026-12-19'), t('d', '2026-12-01', { status: '완료' }), t('e', null), t('f', '2026-12-10', { assignee_id: 'kim', created_by: 'me' }), t('g', '2026-12-02', { assignee_id: 'kim', created_by: 'kim' })]
  assert.deepEqual(overdueTasks(list, '2026-12-19', 'mine', 'me').map(x => (x as { id: string }).id), ['b', 'a'])
  assert.deepEqual(overdueTasks(list, '2026-12-19', 'sent', 'me').map(x => (x as { id: string }).id), ['f'])
  assert.deepEqual(overdueTasks(list, '2026-12-19', 'all', 'me').map(x => (x as { id: string }).id), ['b', 'g', 'f', 'a'])
})

test('a task with no assignee belongs to whoever made it', () => {
  assert.equal(overdueTasks([t('x', '2026-12-01', { assignee_id: null })], '2026-12-19', 'mine', 'me').length, 1)
})

test('next monday and buckets', () => {
  assert.equal(nextMonday('2026-12-19'), '2026-12-21') // 토
  assert.equal(nextMonday('2026-12-21'), '2026-12-28') // 월 → 다음 주
  assert.equal(lateBucket('2026-11-01', '2026-12-19'), '한 달 넘게')
  assert.equal(lateBucket('2026-12-05', '2026-12-19'), '1~4주')
  assert.equal(lateBucket('2026-12-15', '2026-12-19'), '일주일 안')
})

test('moving keeps a one-day task one day and shifts the alarm', () => {
  const p = movePatch({ due_date: '2026-12-10', start_date: '2026-12-10', remind_at: '2027-01-01T00:00:00.000Z' }, '2026-12-21')
  assert.equal(p.due_date, '2026-12-21')
  assert.equal(p.start_date, '2026-12-21')
  assert.equal(p.remind_at, '2027-01-12T00:00:00.000Z')
  const q = movePatch({ due_date: '2026-12-10', start_date: '2026-12-01', remind_at: null }, '2026-12-21')
  assert.equal(q.start_date, undefined)
  const old = movePatch({ due_date: '2026-12-10', start_date: null, remind_at: '2026-11-01T00:00:00.000Z' }, '2026-12-21')
  assert.equal(old.remind_at, '2026-12-21T00:00:00.000Z')
})

test('tasks made by an AI teammate or by the system count as auto-made', () => {
  const agents = new Set(['bot'])
  assert.equal(isAutoTask({ created_by: 'bot', origin_ref: null }, agents), true)
  assert.equal(isAutoTask({ created_by: 'me', origin_ref: null }, agents), false)
  // 사람이 만들었으면 출처가 있어도 사람이 만든 일 (회의록에서 고른 할 일 등)
  assert.equal(isAutoTask({ created_by: 'me', origin_ref: 'meeting:1:a' }, agents), false)
  // 만든 사람이 없고 출처가 있으면 자동 (문의 답장 할 일)
  assert.equal(isAutoTask({ created_by: null, origin_ref: 'inquiry:1' }, agents), true)
  assert.equal(isAutoTask({ created_by: null, origin_ref: null }, agents), false)
})

test('stale means untouched for more than two weeks', () => {
  const now = Date.parse('2026-12-20T00:00:00Z')
  assert.equal(isStaleTask({ updated_at: '2026-12-05T23:59:00Z' }, now), true)
  assert.equal(isStaleTask({ updated_at: '2026-12-06T00:00:00Z' }, now), false)
  assert.equal(isStaleTask({ updated_at: '2026-12-19T10:00:00Z' }, now), false)
})

test('narrowing keeps the order and only filters', () => {
  const now = Date.parse('2026-12-20T00:00:00Z')
  const agents = new Set(['bot'])
  const list = [
    t('a', '2026-11-01', { created_by: 'bot', updated_at: '2026-11-01T00:00:00Z' }),
    t('b', '2026-12-01', { created_by: 'me', updated_at: '2026-12-18T00:00:00Z' }),
    t('c', '2026-12-10', { created_by: 'bot', updated_at: '2026-12-19T00:00:00Z' }),
  ] as never[]
  const ids = (x: unknown[]) => x.map(v => (v as { id: string }).id)
  assert.deepEqual(ids(narrowOverdue(list, 'all', agents, now)), ['a', 'b', 'c'])
  assert.deepEqual(ids(narrowOverdue(list, 'auto', agents, now)), ['a', 'c'])
  assert.deepEqual(ids(narrowOverdue(list, 'stale', agents, now)), ['a'])
})
