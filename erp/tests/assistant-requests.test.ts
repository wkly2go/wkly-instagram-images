import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { leaveDraft, leaveLine, planDraft, planLine, workdays } from '../supabase/functions/agent-chat/requests.ts'

const chat = readFileSync(new URL('../supabase/functions/agent-chat/index.ts', import.meta.url), 'utf8')
const today = '2026-12-19'

test('workdays skip weekends and public holidays', () => {
  assert.equal(workdays('2026-12-21', '2026-12-25'), 5)
  assert.equal(workdays('2026-12-21', '2026-12-25', ['2026-12-25']), 4)
  assert.equal(workdays('2026-12-19', '2026-12-20'), 0)
})

test('a leave request counts its own days and never trusts a number from the model', () => {
  const d = leaveDraft({ kind: '연차', start_date: '2026-12-24', end_date: '2026-12-28', days: 1 }, today, ['2026-12-25'])
  assert.equal(d.days, 2)
  assert.equal(leaveLine(d), '연차 2026-12-24 ~ 2026-12-28 · 2일')
  const half = leaveDraft({ kind: '반차', start_date: '2026-12-24', end_date: '2026-12-30' }, today)
  assert.deepEqual([half.days, half.end_date], [0.5, '2026-12-24'])
})

test('bad leave input is refused with a reason', () => {
  assert.throws(() => leaveDraft({ kind: '휴직', start_date: '2026-12-24' }, today), /종류/)
  assert.throws(() => leaveDraft({ kind: '연차', start_date: '2026-12-32' }, today), /start_date/)
  assert.throws(() => leaveDraft({ kind: '연차', start_date: '2026-12-24', end_date: '2026-12-23' }, today), /end_date/)
  assert.throws(() => leaveDraft({ kind: '연차', start_date: '2026-12-01' }, today), /지난 휴가/)
  assert.throws(() => leaveDraft({ kind: '연차', start_date: '2026-12-26', end_date: '2026-12-27' }, today), /근무일이 없습니다/)
})

test('an out-of-office request needs a place, a real day, and a near date', () => {
  assert.throws(() => planDraft({ kind: '외근', day: '2026-12-21' }, today), /place/)
  assert.throws(() => planDraft({ kind: '출장', day: '2026-12-21' }, today), /종류/)
  assert.throws(() => planDraft({ kind: '재택', day: '2026-12-18' }, today), /지난 날짜/)
  assert.throws(() => planDraft({ kind: '재택', day: '2027-06-01' }, today), /두 달/)
  const d = planDraft({ kind: '외근', day: '2026-12-21', place: ' 성수  Y173 ' }, today)
  assert.equal(planLine(d), '외근 2026-12-21 · 성수 Y173')
})

test('the tools file for the owner only, as a request, and are offered only to personal assistants', () => {
  const leave = chat.slice(chat.indexOf("case 'request_leave'"), chat.indexOf("case 'request_work_plan'"))
  const plan = chat.slice(chat.indexOf("case 'request_work_plan'"), chat.indexOf("case 'my_requests'"))
  for (const body of [leave, plan]) assert.match(body, /if \(!ownSecretary\(ctx\)\) throw/)
  assert.match(leave, /profile_id: ctx\.requester\.id/)
  assert.match(leave, /status: '신청'/)
  assert.doesNotMatch(leave, /'승인'/)
  assert.match(plan, /user_id: ctx\.requester\.id/)
  assert.doesNotMatch(plan, /status:/)
  const sec = chat.slice(chat.indexOf('const SECRETARY_TOOLS'), chat.indexOf("name: 'update_work_log'"))
  assert.match(sec, /name: 'request_leave'/)
  assert.match(sec, /name: 'request_work_plan'/)
  assert.match(chat, /'request_leave', 'request_work_plan'/)
})
