import { test } from 'node:test'
import assert from 'node:assert/strict'
import { endHint, needsEndDate, periodIn, type EndPayment, type EndProject } from '../src/lib/projectEnd.ts'

const p = (x: Partial<EndProject> = {}): EndProject => ({ id: '1', code: 'AR2612-01', division: 'AR', name: '시험 매장 공사', status: '진행', client_id: 'c', start_date: '2026-12-01', end_date: null, description: null, created_at: '2026-12-01T00:00:00Z', ...x })
const pay = (x: Partial<EndPayment> = {}): EndPayment => ({ direction: '지급', stage: null, status: '예정', is_estimate: false, due_date: '2027-01-10', paid_date: null, ...x })
const none = { tasks: [], payments: [] }

test('진행 중이고 종료일이 빈 것만 묻고, 끝나지 않는 프로젝트는 뺀다', () => {
  assert.equal(needsEndDate(p()), true)
  assert.equal(needsEndDate(p({ end_date: '2027-01-01' })), false)
  assert.equal(needsEndDate(p({ status: '문의' })), false)
  assert.equal(needsEndDate(p({ code: 'TW0000', division: 'TW' })), false, '경영업무')
  assert.equal(needsEndDate(p({ code: 'RS2612-01', division: 'RS' })), false, '공통 회사운영업무')
  assert.equal(needsEndDate(p({ code: 'RS2612-01', division: null })), false)
  assert.equal(needsEndDate(p({ open_ended: true })), false, '끝나는 날 없음')
})

test('글에 적힌 기간을 읽는다', () => {
  const at = (s: string, near = '2026-12-01') => periodIn(s, near)
  assert.deepEqual(at('팝업 2026.12.20 ~ 2027.01.05'), { start: '2026-12-20', end: '2027-01-05' })
  assert.deepEqual(at('운영 2026년 12월 20일(일) ~ 1월 5일'), { start: '2026-12-20', end: '2027-01-05' })
  assert.deepEqual(at('팝업 12/20~1/5'), { start: '2026-12-20', end: '2027-01-05' })
  assert.deepEqual(at('팝업 1/8 ~ 1/20'), { start: '2027-01-08', end: '2027-01-20' }, '가까운 해')
  assert.deepEqual(at('계약서_261220-270105.pdf'), { start: '2026-12-20', end: '2027-01-05' })
  assert.deepEqual(at('준공 예정: 2027.02.10'), { start: null, end: '2027-02-10' })
})

test('기간이 아닌 숫자는 읽지 않는다', () => {
  for (const s of ['층고 4.5~5.2m', '계약 대비 진행상황 - 20261210_4', '2026-10-17 회의 신설', '주 17건 · 6~8건', '2026.02.31 ~ 2026.03.05', '2026.12.20 ~ 2026.12.01', '전화 02-555-0000', '결제대장 2026.01.05 정리', '입찰 마감: 2026.12.20', '견적 제출 마감 2026.12.20'])
    assert.equal(periodIn(s, '2026-12-01'), null, s)
})

test('적힌 기간이 먼저이고, 그 뒤에 할 일이 있으면 마지막 할 일', () => {
  const x = p({ description: '팝업 2026.12.20 ~ 2027.01.05' })
  assert.deepEqual(endHint(x, { tasks: [], payments: [pay({ due_date: '2027-02-28', stage: '잔금' })] }), { end: '2027-01-05', start: null, reason: '설명에 적힌 기간' }, '잔금 날짜가 기간을 늘리지 않음')
  assert.equal(endHint(x, { tasks: [{ title: '철수', due_date: '2027-01-06' }], payments: [] })?.reason, '마지막 할 일 기한 · 철수')
  assert.equal(endHint(p({ start_date: null, description: '2026.12.20 ~ 2027.01.05' }), none)?.start, '2026-12-20', '빈 시작일도 함께')
  assert.equal(endHint(p(), { ...none, docs: [{ kind: '계약서', title: '공사 계약', note: '2026.12.10 ~ 2027.03.10', is_latest: true }] })?.end, '2027-03-10')
})

test('기간이 없으면 마지막 할 일과 마지막 결제 가운데 늦은 날', () => {
  const tasks = [{ title: '도면', due_date: '2026-12-31' }, { title: '실측', start_date: '2026-12-02', due_date: '2026-12-03' }]
  assert.deepEqual(endHint(p({ start_date: null }), { tasks, payments: [pay({ due_date: '2026-12-20' })] }), { end: '2026-12-31', start: '2026-12-02', reason: '마지막 할 일 기한 · 도면' })
  assert.deepEqual(endHint(p(), { tasks, payments: [pay({ direction: '수금', stage: '잔금' })] }), { end: '2027-01-10', start: null, reason: '마지막 수금 날짜 · 잔금' })
  assert.equal(endHint(p(), { tasks, payments: [pay({ is_estimate: true }), pay({ status: '취소' })] })?.end, '2026-12-31', '예상 비용 · 취소는 빼고')
  assert.equal(endHint(p({ start_date: '2027-05-01' }), { tasks, payments: [] }), null, '시작일보다 이른 날은 제안하지 않음')
})

test('발주처도 결제도 없는 일은 할 일만으로 짐작하지 않는다', () => {
  const tasks = [{ title: '이번 주 게시', due_date: '2026-12-29' }]
  assert.equal(endHint(p({ client_id: null }), { tasks, payments: [] }), null)
  assert.equal(endHint(p({ client_id: null }), { tasks, payments: [pay({ due_date: '2026-12-01' })] })?.end, '2026-12-29')
  assert.equal(endHint(p(), none), null)
})
