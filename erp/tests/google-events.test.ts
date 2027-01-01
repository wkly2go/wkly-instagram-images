import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { formProblem, moveStart, newEventId, newForm, setAllDay, spanOf, swapText, withoutCopies } from '../src/lib/googleEvents.ts'
const ev = (title: string, from: string, to = from, copy = true) => ({ key: title + from, title, from, to, time: null, place: null, link: null, account: 'me@example.com', ...(copy ? { copy: true as const } : {}) })

test('구글 캘린더에 추가로 넣은 복사본은 원래 일정이 보일 때만 숨긴다', () => {
  const tasks = [{ title: '도면 검토', start_date: '2027-01-05', due_date: '2027-01-06' }], personal = [{ title: '병원', start_date: '2027-01-07', end_date: '2027-01-07', start_time: '09:30:00' }]
  const list = [ev('도면 검토', '2027-01-05', '2027-01-06'), ev('09:30 병원', '2027-01-07'), ev('도면 검토', '2027-01-20'), ev('도면 검토', '2027-01-05', '2027-01-06', false)]
  assert.deepEqual(withoutCopies(list, tasks, personal), list.slice(2))
  assert.equal(withoutCopies(list, [], []).length, 4)
  // 구글에서 시각을 정한 복사본은 그대로 보임
  assert.equal(withoutCopies([{ ...list[0], time: '15:00' }], tasks, personal).length, 1)
})

test('시작을 옮기면 길이를 지키고, 새 일정은 하루짜리다', () => {
  const f = { ...newForm('2027-01-05'), title: '가', start: '10:00', end: '11:30' }
  assert.deepEqual([f.from, f.to], ['2027-01-05', '2027-01-05'])
  const m = moveStart(f, '2027-01-08', '23:00', spanOf(f)!)
  assert.deepEqual([m.from, m.start, m.to, m.end], ['2027-01-08', '23:00', '2027-01-09', '00:30'])
  // 연도를 한 글자씩 치는 동안 끝나는 날이 틀어지거나 화면이 깨지지 않음
  for (const first of [{ ...newForm('2027-01-05'), to: '2027-01-07' }, { ...f, to: '2027-01-07' }]) {
    let x = first, span = spanOf(x)!
    for (const y of ['0002', '0020', '0202', '20270', '2028']) { x = moveStart(x, `${y}-01-05`, x.start, span); span = spanOf(x) ?? span; if (y !== '2028') assert.ok(formProblem({ ...x, title: '가' })) }
    assert.deepEqual([x.from, x.to, x.end], ['2028-01-05', '2028-01-07', first.end])
  }
  assert.deepEqual([setAllDay(f, true).start, setAllDay(newForm('2027-01-05'), false).end, setAllDay(setAllDay(f, true), false, { start: '10:00', end: '11:30' }).end], [null, '10:00', '11:30'])
  assert.equal(formProblem(f), null)
  for (const bad of [{ title: '' }, { end: '09:00' }, { to: '2027-01-01' }, { start: '' }]) assert.ok(formProblem({ ...f, ...bad }))
  // 원래 제목이 없던 일정은 시각만 고칠 수 있음
  const none = { ...f, title: '' }; assert.equal(formProblem({ ...none, end: '12:00' }, none), null)
  assert.deepEqual(swapText({ ...f, title: '내가 고침', memo: '그날 글' }, { title: '가', place: '', memo: '그날 글' }, { title: '원본', place: '성수', memo: '매주 글' }), { ...f, title: '내가 고침', place: '성수', memo: '매주 글' })
  assert.match(newEventId(), /^[0-9a-f]{32}$/); assert.notEqual(newEventId(), newEventId())
})

test('일정을 고치는 권한은 내 계정 연결에만, 부르는 곳은 화면 하나뿐이다', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
  const gdrive = read('../src/lib/gdrive.ts'), company = gdrive.slice(gdrive.indexOf('googleConnectCode'), gdrive.indexOf('const CALENDAR_EDIT'))
  assert.ok(company.includes('calendar.readonly') && !company.includes('CALENDAR_EDIT') && !company.includes('calendar.events') && company.includes('include_granted_scopes: false'))
  // 비서가 일정을 고치는 길을 만들지 않음
  const agent = read('../supabase/functions/agent-chat/index.ts')
  assert.ok(!/my-calendar\/edit|functions\/v1\/my-calendar|auth\/calendar\.events/.test(agent))
  assert.ok(!/console\.\w+\([^)]*(summary|title|form)/.test(read('../supabase/functions/my-calendar/edit.ts')))
})

test('답을 듣지 못한 쓰기는 안 됐다고 하지 않고, 서버의 까닭은 그대로 전한다', async () => {
  const src = readFileSync(new URL('../src/lib/personalAccountsApi.ts', import.meta.url), 'utf8')
  for (const a of ['create', 'update', 'delete']) assert.match(src, new RegExp(`action: '${a}'[^\\n]*\\}, true\\)`))
  for (const a of ['calendars', 'event']) assert.doesNotMatch(src, new RegExp(`action: '${a}'[^\\n]*\\}, true\\)`))
})
