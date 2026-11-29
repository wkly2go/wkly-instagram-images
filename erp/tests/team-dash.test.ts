import test from 'node:test'
import assert from 'node:assert/strict'
import { aheadWeek, attendanceFlow, mondayOf, stateOf, teamKpis, todayRows, weekLogs } from '../src/lib/teamDash.ts'

const people = [{ id: 'a', name: '가' }, { id: 'b', name: '나' }, { id: 'c', name: '다' }, { id: 'd', name: '라' }]
const today = '2026-11-27' // 금
const att = [{ user_id: 'a', day: today, first_at: 'x' }, { user_id: 'b', day: today, first_at: 'y', kind: '외근' }, { user_id: 'a', day: '2026-11-26', first_at: 'x' }]
const plans = [{ user_id: 'b', day: today, kind: '외근', status: '승인' }, { user_id: 'd', day: '2026-11-30', kind: '재택', status: '대기' }]
const leave = [{ profile_id: 'c', kind: '연차', start_date: '2026-11-27', end_date: '2026-11-28', status: '승인' }, { profile_id: 'a', kind: '반차', start_date: '2026-12-01', end_date: '2026-12-01', status: '신청' }]
const logs = [{ user_id: 'a', log_date: today, minutes: 60 }, { user_id: 'a', log_date: today, minutes: null }, { user_id: 'a', log_date: '2026-11-23', minutes: 30 }, { user_id: 'b', log_date: '2026-11-20', minutes: 10 }]
const tasks = [{ assignee_id: 'd', due_date: '2026-11-20', status: '할 일' }, { assignee_id: 'd', due_date: null, status: '완료' }, { assignee_id: 'a', due_date: '2026-12-01', status: '진행 중' }]

test('today state: leave, outside work, office, absent', () => {
  assert.equal(stateOf('a', today, att, plans, leave), '출근')
  assert.equal(stateOf('b', today, att, plans, leave), '외근')
  assert.equal(stateOf('c', today, att, plans, leave), '휴가')
  assert.equal(stateOf('d', today, att, plans, leave), '미출근')
})

test('rows put the absent first and count logs and late tasks', () => {
  const rows = todayRows(people, att, plans, leave, logs, tasks, today)
  assert.deepEqual(rows.map(r => r.id), ['d', 'c', 'b', 'a'])
  assert.deepEqual([rows[3].logs, rows[3].minutes, rows[3].open, rows[0].late], [2, 60, 1, 1])
  assert.deepEqual(teamKpis(rows, plans, leave), { total: 4, present: 1, out: 1, leave: 1, absent: 1, logged: 1, pending: 2 })
})

test('14-day flow, week logs and the week ahead', () => {
  const flow = attendanceFlow(people, att, plans, leave, today)
  assert.equal(flow.length, 14)
  assert.deepEqual(flow[13], { date: today, office: 1, out: 1, leave: 1 })
  assert.deepEqual(flow[12], { date: '2026-11-26', office: 1, out: 0, leave: 0 })
  assert.equal(mondayOf(today), '2026-11-23')
  assert.equal(mondayOf('2026-11-29'), '2026-11-23')
  assert.deepEqual(weekLogs(people, logs, mondayOf(today), today)[0], { id: 'a', name: '가', count: 3, minutes: 90, days: 2 })
  const ahead = aheadWeek(people, plans, leave, today)
  assert.deepEqual(ahead[0].items, [{ who: '다', label: '연차', pending: false }, { who: '나', label: '외근', pending: false }])
  assert.deepEqual(ahead[3].items, [{ who: '라', label: '재택', pending: true }])
  assert.deepEqual(ahead[4].items, [{ who: '가', label: '반차', pending: true }])
})
