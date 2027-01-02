import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dashKpis } from '../src/lib/dashboard.ts'
import { forDiv, planChecks, planEvents, planGrid, planKpis, planMove, planRange, planRows, planTitle, yearRows, type PlanData } from '../src/lib/planBoard.ts'

const T = '2027-01-06'
const p = (id: string, o: object = {}) => ({ id, name: `시험 ${id}`, code: `PJ2701-${id}`, status: '진행', division: 'AR', owner_id: 'u', start_date: null, end_date: null, ...o })
const t = (id: string, project_id: string | null, due_date: string | null, status = '할 일') => ({ id, title: `일 ${id}`, project_id, assignee_id: null, due_date, status })
const g = (id: string, o: object = {}) => ({ id, title: ` 공고 ${id}`, org: null, apply_end: '2027-01-08', status: '신규', fit: '높음', fits: { wkly: { fit: '높음' } }, owner_id: null, ...o })
const data: PlanData = {
  projects: [p('1', { start_date: '2026-11-01', end_date: '2027-03-10' }), p('2', { division: 'TW', owner_id: null }), p('3', { status: 'NIC', end_date: '2027-01-07' }), p('4', { division: 'RS' }), p('5', { status: '제안 · 견적', division: 'TW' }), p('6', { status: '문의' })],
  tasks: [t('a', '1', '2027-01-05'), t('b', '1', '2027-01-06', '완료'), t('c', '2', '2027-01-10'), t('d', null, '2027-01-11'), t('e', '2', null)],
  gov: [g('1'), g('2', { fit: '보통' }), g('3', { status: '신청 준비', fit: '보통', fits: {}, owner_id: 'u' }), g('4', { status: '마감' })],
  tax: [{ company: 'AR', kind: 'vat', title: '부가세', due_date: '2027-01-25', done: true }, { company: 'TW', kind: 'vat', title: '부가세', due_date: '2027-01-25', done: false }],
}

test('기간: 주는 월요일부터, 달 · 해의 끝날과 앞뒤로 옮기기', () => {
  assert.deepEqual(planRange('week', '2027-01-03'), ['2026-12-28', '2027-01-03'])
  assert.deepEqual(planRange('month', '2028-02-10'), ['2028-02-01', '2028-02-29'])
  assert.deepEqual(planRange('year', T), ['2027-01-01', '2027-12-31'])
  assert.equal(planMove('month', '2027-01-31', 1), '2027-02-01')
  assert.equal(planMove('week', '2027-01-03', 1), '2027-01-04')
  assert.equal(planMove('year', T, -1), '2026-01-01')
  assert.equal(planTitle('week', T), '2027년 1월 4일 ~ 1월 10일')
  const grid = planGrid(T)
  assert.equal(grid.length % 7, 0)
  assert.equal(grid.indexOf('2027-01-01'), 4) // 금요일
  assert.equal(grid.filter(Boolean).length, 31)
})

test('일정: NIC 프로젝트와 보통 · 마감 공고는 빼고, 두 회사의 같은 세무 일정은 한 줄', () => {
  const ev = planEvents(data, '2027-01-01', '2027-01-31', T)
  assert.deepEqual(ev.map(e => e.key[0] + (e.kind === 'tax' ? '' : e.key.slice(1))), ['ta', 'tb', 'g1', 'g3', 'tc', 'td', 'x'])
  const tax = ev.at(-1)!
  assert.deepEqual(tax.divs, ['AR', 'TW'])
  assert.equal(tax.done, false) // 한 회사라도 남았으면 남은 것
  assert.equal(ev[0].late, true)
  assert.equal(ev[1].late, false)
  assert.equal(ev.find(e => e.key === 'g1')!.title, '공고 1')
})

test('숫자는 홈 대시보드와 같다', () => {
  const k = planKpis(data, '2027-01-04', '2027-01-10', T), h = dashKpis(data.tasks, data.projects, T)
  assert.equal(k.active, h.active)
  assert.equal(k.late, h.late)
  assert.equal(k.quote + k.inquiry, h.inquiry)
  assert.equal(k.noEnd, 1) // 공통 운영업무는 끝나는 날을 묻지 않음
  assert.deepEqual([k.due, k.done, k.gov, k.govFree, k.tax], [2, 1, 2, 1, 0])
})

test('팀원에게는 지원사업과 세무가 0이 아니라 없음', () => {
  const k = planKpis({ ...data, gov: null, tax: null }, '2027-01-01', '2027-12-31', T)
  assert.deepEqual([k.gov, k.govFree, k.tax, k.taxDone], [null, null, null, null])
})

test('회사로 거르기', () => {
  const tw = forDiv(data, 'TW')
  assert.deepEqual(tw.projects.map(x => x.id), ['2', '5'])
  assert.deepEqual(tw.tasks.map(x => x.id), ['c', 'e'])
  assert.deepEqual(tw.gov!.map(x => x.id), ['1', '2', '4'])
  assert.equal(tw.tax!.length, 1)
  assert.equal(forDiv({ ...data, gov: null, tax: null }, 'TW').gov, null)
})

test('연간 표와 진행 프로젝트 막대', () => {
  const rows = yearRows(planEvents(data, '2027-01-01', '2027-12-31', T), ['end', 'task'])
  assert.deepEqual(rows[0].months.map(m => m.n), [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  assert.deepEqual(rows[1].months[0], { n: 4, late: 1, done: 1 })
  const r = planRows(data, '2027')
  assert.deepEqual(r.map(x => x.id), ['1', '2', '4'])
  assert.deepEqual([r[0].bar, r[0].done, r[0].total, r[0].next], [[1, 3], 1, 2, '2027-01-05'])
  assert.deepEqual([r[1].bar, r[1].openEnd], [[1, 12], true])
  assert.equal(planRows(data, '2028')[0].bar, null)
})

test('확인할 것은 있는 것만', () => {
  assert.deepEqual(planChecks(data, T).map(c => [c.key, c.n]), [['late', 1], ['end', 1], ['owner', 1], ['nodue', 1], ['gov', 1]])
  assert.deepEqual(planChecks({ projects: [], tasks: [], gov: null, tax: null }, T), [])
})

test('화면: 팀원이면 지원사업 · 세무를 부르지 않고, 금액을 읽지 않는다', () => {
  const src = readFileSync(new URL('../src/pages/PlanBoard.tsx', import.meta.url), 'utf8')
  assert.match(src, /admin \? api\.listGovPlan\(\)/)
  assert.match(src, /admin \? api\.acctTaxCalendar\(/)
  assert.doesNotMatch(src, /listPayments|listLedger|listFinances|manwon|business_goals/)
})
