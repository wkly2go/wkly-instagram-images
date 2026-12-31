// 제출 마감 한 줄 (lib/bidDue.ts) — 날짜 말 · 남은 날 · 업무일 거꾸로 세기
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { bidDay, bidInput, bidIso, bidLeft, bidReady, bidWhen, isSideTask } from '../src/lib/bidDue.ts'
import { endHint } from '../src/lib/projectEnd.ts'

const at = (s: string) => Date.parse(`${s}:00+09:00`)
const bid = (due: string, submit = '할 일') => ({ due_at: new Date(at(due)).toISOString(), steps: [{ step: 'submit' as const, task_id: 'x', status: submit, due_date: null }] })

test('한국 시각으로 적고 읽음 · 자정 근처도 날짜가 안 밀림', () => {
  assert.equal(bidWhen('2027-01-05T05:00:00+00:00'), '01.05 (화) 14:00')
  assert.equal(bidWhen(bidIso('2027-01-06', '00:30')!), '01.06 (수) 00:30')
  assert.deepEqual(bidInput(bidIso('2027-01-06', '')!), { day: '2027-01-06', time: '14:00' })
  assert.equal(bidIso('', '14:00'), null)
})

test('남은 날은 달력 날짜로 · 하루 안이면 급함 · 제출했으면 제출함', () => {
  const now = at('2027-01-01T23:00')
  assert.deepEqual(bidLeft(bid('2027-01-05T14:00'), now), { text: '4일 남음', soon: false })
  assert.deepEqual(bidLeft(bid('2027-01-02T14:00'), now), { text: '1일 남음', soon: true })
  assert.deepEqual(bidLeft(bid('2027-01-01T23:30'), now), { text: '오늘 마감', soon: true })
  assert.deepEqual(bidLeft(bid('2027-01-01T10:00'), now), { text: '마감 지남', soon: true })
  assert.deepEqual(bidLeft(bid('2027-01-01T10:00', '완료'), now), { text: '제출함', soon: false })
})

test("'제출했습니다'는 제출만 남았거나 마감 날이 되었을 때만", () => {
  const now = at('2027-01-01T23:00'), b = (due: string, rest: string[], submit = '할 일') => ({ ...bid(due, submit), steps: [...rest.map(status => ({ step: 'quote' as const, task_id: 'q', status, due_date: null })), ...bid(due, submit).steps] })
  assert.equal(bidReady(b('2027-01-05T14:00', ['할 일']), now), null)
  assert.equal(bidReady(b('2027-01-05T14:00', ['완료', '진행 중']), now), null)
  assert.equal(bidReady(b('2027-01-05T14:00', ['완료', '완료']), now)?.task_id, 'x')
  assert.ok(bidReady(b('2027-01-01T23:30', ['할 일']), now), '마감 날')
  assert.ok(bidReady(b('2026-12-30T14:00', []), now), '지난 마감')
  assert.equal(bidReady(b('2027-01-05T14:00', []), now), null, '남은 것이 제출뿐이어도 다른 단계를 다 지웠으면 마감 날에')
  assert.equal(bidReady(b('2027-01-01T23:30', ['완료'], '완료'), now), null)
})

test('체험 모드도: 마감 전에 일찍 내고 다음 마감을 넣으면 새 할 일 네 가지 · 앞의 자료는 세지 않음', async () => {
  registerHooks({ resolve: (s, c, next) => next(/^\.\/\w+$/.test(s) ? `${s}.ts` : s, c) })
  const { createBidDemo } = await import('../src/lib/bidDemo.ts')
  let tasks: { id: string; origin_ref: string; status: string }[] = []
  const api = createBidDemo({ tasks: () => tasks, setTasks: (l: never) => { tasks = l }, projects: () => [], me: () => 'me', nameOf: () => '', notify: () => undefined, save: () => undefined,
    docs: async () => [{ kind: '견적서', status: '확정', is_latest: true, created_at: '2026-01-01T00:00:00Z' }] } as never)
  const due = (n: number) => new Date(Date.now() + n * 864e5).toISOString()
  await api.saveProjectBid('p', { due: due(5), place: '', owner_id: 'me' })
  assert.equal((await api.getProjectBid('p'))!.steps.find(s => s.step === 'quote')!.status, '완료')
  tasks.find(t => t.origin_ref === 'bid:p:proposal')!.status = '완료'
  assert.equal((await api.getProjectBid('p'))!.steps.find(s => s.step === 'confirm')!.status, '완료', '안 내는 제안서를 손으로 끝내면 확인도')
  tasks.find(t => t.origin_ref === 'bid:p:submit')!.status = '완료'
  await api.saveProjectBid('p', { due: due(20), place: '', owner_id: 'me' })
  assert.deepEqual((await api.getProjectBid('p'))!.steps.map(s => s.status), ['할 일', '할 일', '할 일', '할 일'])
  assert.equal(tasks.filter(t => t.origin_ref.startsWith('bidpast:')).length, 4)
})

test('주말과 공휴일은 세지 않음', () => {
  assert.equal(bidDay('2027-01-05', 2), '2027-01-01')
  assert.equal(bidDay('2027-01-05', 2, new Set(['2027-01-01'])), '2026-12-31')
  assert.equal(bidDay('2027-01-10', 1), '2027-01-08')
})

test('저절로 만든 준비 할 일은 프로젝트 끝나는 날로 제안하지 않음', () => {
  assert.ok(['bid:p:submit', 'bidpast:p:quote', 'invoice:x', 'docfix:x'].every(isSideTask))
  assert.ok(![null, undefined, '', 'https://x', 'improve:1'].some(isSideTask))
  const p = { id: 'p', name: '가온 팝업', status: '진행', client_id: 'c', start_date: '2027-01-01', end_date: null, description: null, created_at: '2027-01-01T00:00:00Z' }
  const tasks = [{ title: '철거', due_date: '2027-02-10' }, { title: '세금계산서 발행 · 잔금', due_date: '2027-03-31', origin_ref: 'invoice:x' }]
  assert.equal(endHint(p, { tasks, payments: [] })?.end, '2027-02-10')
  assert.equal(endHint(p, { tasks: tasks.slice(1), payments: [] }), null)
})
