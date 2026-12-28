import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkRange, slim } from '../supabase/functions/my-calendar/rules.ts'

test('one calendar page at a time', () => {
  assert.deepEqual(checkRange('2026-12-01', '2026-12-31'), { from: '2026-12-01', to: '2026-12-31' })
  for (const [a, b] of [['2026-12-31', '2026-12-01'], ['2026-01-01', '2026-12-31'], ['2026-12-1', '2026-12-31'], [null, '2026-12-31'], ['2026-13-01', '2026-13-02']]) assert.equal(checkRange(a, b), null)
})

test('all-day, timed and midnight events land on the right Korean days', () => {
  const day = (start: object, end: object) => { const [e] = slim([{ id: 'x', summary: 's', start, end }], 'me@example.com'); return [e.from, e.to, e.time] }
  assert.deepEqual(day({ date: '2026-12-28' }, { date: '2026-12-29' }), ['2026-12-28', '2026-12-28', null])
  assert.deepEqual(day({ date: '2026-12-30' }, { date: '2027-01-02' }), ['2026-12-30', '2027-01-01', null])
  assert.deepEqual(day({ dateTime: '2026-12-28T22:00:00+09:00' }, { dateTime: '2026-12-29T00:00:00+09:00' }), ['2026-12-28', '2026-12-28', '22:00'])
  assert.deepEqual(day({ dateTime: '2026-12-27T23:30:00Z' }, { dateTime: '2026-12-28T00:30:00Z' }), ['2026-12-28', '2026-12-28', '08:30'])
})

test('cancelled and declined events are left out and only safe links pass', () => {
  const start = { date: '2026-12-28' }, end = { date: '2026-12-29' }
  const list = slim([
    { id: '1', status: 'cancelled', start, end }, { id: '2', attendees: [{ self: true, responseStatus: 'declined' }], start, end },
    { id: '3', summary: ' ', htmlLink: 'javascript:alert(1)', start, end }, { id: '4', summary: '약속', htmlLink: 'https://www.google.com/calendar/event?eid=1', start, end },
  ], 'me@example.com')
  assert.deepEqual(list.map(e => [e.title, e.link]), [['(제목 없음)', null], ['약속', 'https://www.google.com/calendar/event?eid=1']])
})
