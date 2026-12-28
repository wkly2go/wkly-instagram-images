// 할 일 가운데 개인 업무는 나만 (2026-12-28 대표 '할일 중 개인업무는 외부에 노출안되게 만들어')
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canMakePersonal, doingFirst, openPersonal } from '../src/lib/personalTasks.ts'

const e = (id: string, start: string, end = start, o: Record<string, unknown> = {}) => ({ id, user_id: 'me', title: id, start_date: start, end_date: end, start_time: null, memo: null, done: false, created_at: '', ...o }) as never

test('내 할 일에는 끝나지 않은 개인 업무만, 이번 주 뒤는 따로', () => {
  const r = openPersonal([e('late', '2026-12-20'), e('done', '2026-12-28', '2026-12-28', { done: true }), e('next', '2027-01-10'), e('b', '2026-12-28'), e('a', '2026-12-28', '2026-12-28', { start_time: '09:00:00' })], '2027-01-03')
  assert.deepEqual(r.now.map(x => x.id), ['late', 'a', 'b'])
  assert.deepEqual(r.later.map(x => x.id), ['next'])
})

test('다른 사람이 지시한 일은 바로 개인으로 바꾸지 못함', () => {
  assert.equal(canMakePersonal({ assignee_id: 'me', created_by: 'me' }, 'me', false), true)
  assert.equal(canMakePersonal({ assignee_id: 'me', created_by: 'ai' }, 'me', true), true)
  assert.equal(canMakePersonal({ assignee_id: 'me', created_by: 'boss' }, 'me', false), false)
  assert.equal(canMakePersonal({ assignee_id: 'other', created_by: 'me' }, 'me', false), false)
})

test('진행 중이 맨 위, 나머지 차례는 그대로', () => {
  assert.deepEqual(doingFirst([{ status: '할 일', n: 1 }, { status: '진행 중', n: 2 }, { status: '할 일', n: 3 }] as never[]).map((t: { n: number }) => t.n), [2, 1, 3])
})

test('개인 업무 표는 본인만 읽고, 팀 구독 주소 · 비서는 읽지 않음', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
  assert.match(read('../supabase/migrations/0100_personal_events.sql'), /for all to authenticated\s+using \(user_id = \(select auth\.uid\(\)\)/)
  assert.match(read('../supabase/functions/calendar-feed/index.ts'), /team \? Promise\.resolve\(\{ data: \[\][^\n]*from\('personal_events'\)/)
  assert.doesNotMatch(read('../supabase/functions/agent-chat/index.ts'), /personal_events/)
})
