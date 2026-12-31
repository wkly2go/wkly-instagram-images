import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byDivision, dashKpis, dayFlow, nearDeadlines, sparkOf, teamLoad, weekAhead } from '../src/lib/dashboard.ts'

const T = '2026-11-28'
const tasks = [
  { id: 't1', title: '시안', project_id: 'p1', assignee_id: 'a', due_date: '2026-11-28', status: '할 일' },
  { id: 't2', title: '견적', project_id: 'p1', assignee_id: 'a', due_date: '2026-11-20', status: '진행 중' },
  { id: 't3', title: '발주', project_id: 'p1', assignee_id: 'b', due_date: '2026-12-02', status: '할 일' },
  { id: 't4', title: '끝낸 일', project_id: 'p1', assignee_id: 'b', due_date: '2026-11-25', status: '완료', completed_at: '2026-11-26T03:00:00Z' },
  { id: 't5', title: '오래전', project_id: 'p2', assignee_id: 'b', due_date: null, status: '완료', completed_at: '2026-10-01T03:00:00Z' },
]
const projects = [
  { id: 'p1', name: '팝업 A', code: 'AR2611-01', status: '진행', start_date: '2026-11-01', end_date: '2026-12-01' },
  { id: 'p2', name: '매거진', code: 'TW2611-02', status: '문의', start_date: '2026-11-30', end_date: null },
  { id: 'p3', name: '끝난 것', code: 'AR2610-01', status: '완료', start_date: null, end_date: '2026-11-29' },
  { id: 'p4', name: '운영', code: 'RS2611-01', division: 'RS', status: '진행', start_date: null, end_date: '2026-11-20' },
]

test('숫자 띠', () => {
  assert.deepEqual(dashKpis(tasks, projects, T), { active: 2, inquiry: 1, dueToday: 1, late: 1, week: 2, doneWeek: 1 })
})

test('구분별 · 팀원별', () => {
  const d = byDivision(projects)
  assert.deepEqual(d.map(x => [x.div, x.active, x.inquiry, x.done, x.total]), [['AR', 1, 0, 1, 2], ['TW', 0, 1, 0, 1], ['RS', 1, 0, 0, 1]])
  const l = teamLoad(tasks, [{ id: 'b', name: '나' }, { id: 'a', name: '가' }, { id: 'c', name: '다' }], T)
  assert.deepEqual(l.map(r => [r.name, r.open, r.late, r.today]), [['가', 2, 1, 1], ['나', 1, 0, 0], ['다', 0, 0, 0]])
})

test('앞으로 7일 · 끝난 프로젝트는 빼고', () => {
  const w = weekAhead(tasks, projects, T)
  assert.equal(w.length, 7)
  assert.deepEqual(w[0].items.map(i => i.id), ['t1'])
  assert.deepEqual(w[1].items, [])
  assert.deepEqual(w[2].items.map(i => i.kind), ['start'])
  assert.deepEqual(w[3].items.map(i => i.kind), ['end'])
  assert.deepEqual(w[4].items.map(i => i.id), ['t3'])
})

test('마감이 가까운 프로젝트 · 진행률', () => {
  const n = nearDeadlines(tasks, projects, T)
  assert.deepEqual(n.map(p => [p.id, p.daysLeft, p.progress, p.openTasks, p.lateTasks]), [['p4', -8, 0, 0, 0], ['p1', 3, 25, 3, 1]])
})

test('업무 흐름 · 작은 막대', () => {
  const f = dayFlow(tasks, T, 13, 14)
  assert.equal(f.length, 28)
  const at = (d: string) => f.find(x => x.date === d)!
  assert.deepEqual(at('2026-11-26'), { date: '2026-11-26', done: 1, due: 0, late: 0 })
  assert.deepEqual(at('2026-11-20'), { date: '2026-11-20', done: 0, due: 0, late: 1 })
  assert.deepEqual(at(T), { date: T, done: 0, due: 1, late: 0 })
  assert.deepEqual(sparkOf([0, 2, 4]), [0, 0.5, 1])
  assert.deepEqual(sparkOf([0, 0]), [0, 0])
})

test('team requests: only people (not AI or me), only waiting items, newest first', async () => {
  const { teamRequests } = await import('../src/lib/dashboard.ts')
  const people = [{ id: 'me', name: '대표' }, { id: 'a', name: '김' }, { id: 'b', name: '이' }]
  const r = teamRequests({
    approvals: [
      { id: '1', title: '견적 결재', status: '대기', requested_by: 'a', created_at: '2026-11-30T01:00:00Z' },
      { id: '2', title: 'AI 보고', status: '대기', requested_by: 'bot', created_at: '2026-11-30T02:00:00Z' },
      { id: '3', title: '끝난 것', status: '승인', requested_by: 'a', created_at: '2026-11-30T03:00:00Z' },
    ],
    leave: [{ id: 'l', profile_id: 'b', kind: '연차', start_date: '2026-12-03', days: 1, status: '신청', created_at: '2026-11-30T04:00:00Z' }],
    plans: [{ id: 'p', user_id: 'me', day: '2026-12-01', kind: '외근', status: '대기' }],
    tasks: [
      { id: 't', title: '자료 봐 주세요', status: '할 일', assignee_id: 'me', created_by: 'b', created_at: '2026-11-29T00:00:00Z', due_date: null },
      { id: 'u', title: '내가 만든 것', status: '할 일', assignee_id: 'me', created_by: 'me', created_at: '2026-11-30T05:00:00Z', due_date: null },
    ],
  }, people, 'me')
  assert.deepEqual(r.rows.map(x => `${x.kind}:${x.id}`), ['휴가:l', '결재:1', '업무 지시:t'])
  assert.equal(r.total, 3)
  assert.equal(r.rows[0].who, '이')
})

test('team requests: a confirmation with a deadline comes first, the nearest one on top', async () => {
  const { teamRequests } = await import('../src/lib/dashboard.ts')
  const ask = (id: string, created_at: string, due?: string) => ({ id, title: id, status: '대기', requested_by: 'a', created_at, due })
  const r = teamRequests({
    approvals: [ask('late', '2026-12-31T05:00:00Z', '2027-01-06T05:00:00Z'), ask('plain', '2026-12-31T09:00:00Z'), ask('soon', '2026-12-30T01:00:00Z', '2027-01-04T18:00:00+09:00')],
    leave: [], plans: [], tasks: [],
  }, [{ id: 'a', name: '김' }], 'me')
  assert.deepEqual(r.rows.map(x => x.id), ['soon', 'late', 'plain'])
  assert.equal(r.rows[2].due, undefined)
})
