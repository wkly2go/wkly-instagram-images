// '나를 기다리는 것' 화면 규칙 (lib/waiting.ts) — 이름 · 제목은 지어낸 것
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mayDecide, toDecide } from '../src/lib/docConfirm.ts'
import { firstLines, plainSubject, reason, waitingItems, type WaitRow } from '../src/lib/waiting.ts'

const now = Date.parse('2026-12-31T10:00:00+09:00')
const row = (k: WaitRow['k'], ref: string, more: Partial<WaitRow> = {}): WaitRow => ({ k, ref, title: ref, who: null, project: null, at: '2026-12-31T09:00:00+09:00', due: null, link: '/', n: 1, ...more })
const ap = (id: string, more = {}) => ({ id, kind: '지출', title: id, status: '대기', requested_by: 'mate', can_decide: true, created_at: '2026-12-31T08:00:00+09:00', ...more }) as never
const task = (id: string, more = {}) => ({ id, title: id, status: '할 일', assignee_id: 'me', created_by: 'me', created_at: '2026-12-30T00:00:00Z', due_date: null, origin_ref: null, project_id: null, ...more }) as never
const run = (i: { rows?: WaitRow[]; approvals?: never[]; tasks?: never[]; role?: string; review?: { text: string; sub: string; to: string } | null }) =>
  waitingItems({ rows: i.rows ?? [], approvals: i.approvals ?? [], tasks: i.tasks ?? [], review: i.review, me: { id: 'me', role: i.role ?? 'admin' }, person: id => (id === 'mate' ? '나래' : null), now })

test('처리할 결재: 대기 · 내가 결정할 수 있는 것 · 내가 올린 것은 대표만', () => {
  const list = [ap('a'), ap('mine', { requested_by: 'me' }), ap('done', { status: '승인' }), ap('other', { can_decide: false })] as { id: string; status: string; can_decide: boolean; requested_by: string }[]
  assert.deepEqual(toDecide(list, { id: 'me', role: 'admin' }).map(x => x.id), ['a', 'mine'])
  assert.deepEqual(toDecide(list, { id: 'me', role: 'member' }).map(x => x.id), ['a'])
  assert.equal(mayDecide(list[3], { id: 'me', role: 'admin' }), false)
})

test('왜 지금인지: 한국 날짜로', () => {
  const r = (k: WaitRow['k'], at: string | null, due: string | null = null) => { const x = reason({ k, at, due }, now); return `${x.why}${x.hot ? '!' : ''}` }
  assert.equal(r('approval', null, '2026-12-31T14:00:00+09:00'), '오늘 14:00까지!')
  assert.equal(r('approval', null, '2027-01-01T09:00:00+09:00'), '내일 09:00까지!')
  assert.equal(r('bid', null, '2027-01-03T18:00:00+09:00'), '01.03 18:00까지')
  assert.equal(r('approval', null, '2026-12-31T09:30:00+09:00'), '09:30 지남!')
  assert.equal(r('bid', null, '2026-12-29T18:00:00+09:00'), '2일 지남!')
  assert.equal(r('pay', null, '2026-12-31T18:00:00+09:00'), '오늘까지!')
  assert.equal(r('leave', null, '2027-01-04T09:00:00+09:00'), '01.04 시작')
  assert.equal(r('plan', null, '2027-01-01T09:00:00+09:00'), '내일 시작!')
  assert.equal(r('mail', '2026-12-31T00:10:00+09:00'), '오늘 받음')
  assert.equal(r('mail', '2026-12-29T23:50:00+09:00'), '2일째 답 없음!')
  assert.equal(r('inquiry_old', '2026-12-01T00:00:00+09:00'), '30일째 답 없음')
  assert.equal(r('sent', '2026-12-31T09:00:00+09:00'), '확인 필요!')
  assert.equal(r('ad', '깨진 값'), '확인 필요')
})

test('급한 것 → 오래 기다린 것 → 묶음 순서', () => {
  const items = run({
    rows: [row('inquiry_old', 'old', { at: '2026-11-01T00:00:00Z', n: 12 }), row('mail', 'new'), row('mail', 'late', { at: '2026-12-28T00:00:00Z' }), row('bid', 'bid', { due: '2026-12-31T18:00:00+09:00' })],
    approvals: [ap('plain'), ap('due', { due: '2026-12-31T12:00:00+09:00' })] as never[],
    tasks: [task('t', { due_date: '2026-12-20' })] as never[],
    review: { text: '검수 2건', sub: '카드', to: '/review' },
  })
  assert.deepEqual(items.map(x => x.ref), ['due', 'bid', 'late', 'plain', 'new', 'old', 'tasks', 'review'])
  assert.equal(items[0].tag, '지출')
})

test('할 일은 건수 한 줄로 · 맡겨 받은 일도 여기에 · 이미 제 줄이 있는 것은 두 번 세지 않음', () => {
  const items = run({ tasks: [
    task('today', { due_date: '2026-12-31', created_by: 'mate' }), task('late', { due_date: '2026-12-30' }), task('done', { due_date: '2026-12-30', status: '완료' }), task('notmine', { due_date: '2026-12-30', assignee_id: 'x' }),
    task('asked', { created_by: 'mate', created_at: '2026-12-01T00:00:00Z' }), task('started', { created_by: 'mate', status: '진행 중' }), task('auto', { created_by: 'mate', origin_ref: 'studio:1' }), task('bot', { created_by: 'bot' }),
  ] as never[] })
  assert.deepEqual(items.map(x => [x.k, x.title, x.who, x.n, x.link]), [['tasks', '오늘 마감 1건 · 기한 지난 것 1건 · 맡겨 받은 일 1건', '나래', 3, '/projects?view=mine']])
  assert.deepEqual(run({ tasks: [task('late', { due_date: '2026-12-30' })] as never[] }).map(x => [x.link, x.hot]), [['/overdue', true]])
  assert.deepEqual(run({ tasks: [task('free')] as never[] }), [])
  const own = [task('f', { due_date: '2026-12-31', origin_ref: 'docfix:a' }), task('b', { due_date: '2026-12-31', origin_ref: 'bid:P:submit' }), task('i', { due_date: '2026-12-31', origin_ref: 'inquiry:Q' })] as never[]
  assert.deepEqual(run({ tasks: own, rows: [row('fix', 'f'), row('bid', 'P'), row('inquiry', 'Q')] }).filter(x => x.k === 'tasks'), [])
  assert.equal(run({ tasks: own })[0].n, 3) // 서버 목록을 못 받았으면 할 일 줄에 남음
})

test('접으면 다섯 줄 · 한 종류는 먼저 두 줄까지', () => {
  const items = run({ rows: [...['1', '2', '3', '4', '5'].map(n => row('mail', `m${n}`, { at: `2026-12-2${n}T00:00:00Z` })), row('ad', 'ad'), row('guest', 'g')] })
  assert.deepEqual(firstLines(items).map(x => x.ref), ['m1', 'm2', 'm3', 'ad', 'g'])
  assert.equal(firstLines(items.slice(0, 5)).length, 5)
  assert.equal(firstLines([...items].filter(x => x.k === 'mail')).length, 5)
})

test('메일 제목 앞의 Re: 를 걷어 냄', () => {
  assert.equal(plainSubject('Re: RE: [회신] 도면 확인'), '도면 확인')
  assert.equal(plainSubject('Fwd: 견적'), '견적')
  assert.equal(plainSubject('Remodeling 문의'), 'Remodeling 문의')
  assert.equal(plainSubject('[RE100] 행사'), '[RE100] 행사')
  assert.equal(plainSubject('Re:'), 'Re:')
})

test('휴대폰 출근 확인은 관리자에게만, 대기인 것과 남의 것만', () => {
  const c = (id: string, more = {}) => ({ id, user_id: 'mate', at: '2026-12-31T00:30:00Z', kind: '외근', note: '현장', status: '대기', ...more }) as never
  const go = (role: string) => waitingItems({ rows: [], approvals: [], tasks: [], me: { id: 'me', role }, person: () => null, nameOf: () => '나래', checkins: [c('a'), c('b', { status: '승인' }), c('d', { user_id: 'me' })], now }).filter(x => x.k === 'checkin')
  assert.deepEqual(go('admin').map(x => [x.ref, x.title, x.who, x.link]), [['a', '09:30 외근 · 현장', '나래', '/hr?tab=attendance']])
  assert.equal(go('member').length, 0)
})
