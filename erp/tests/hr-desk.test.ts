// 급여명세서 · 법정 의무 규칙 (lib/payslip.ts · lib/hrDuties.ts) — 이름과 금액은 지어낸 것
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { HR_DOC_KINDS, needsHow, slipDates, slipFrom, slipProblem, slipText, sumOf, type MyPayslip } from '../src/lib/payslip.ts'
import { DUTIES, dutiesFor, headcount, periodStart, undone, type Firm } from '../src/lib/hrDuties.ts'

const firm = (more: Partial<Firm> = {}): Firm => ({ company: '아트리어', extra: 0, office_only: false, builder: false, pension: false, together: false, ...more })
const on = (n: number, f = firm()) => dutiesFor(n, f).filter(v => v.on).map(v => v.d.key)
const body = { profile_id: 'a', company: '아트리어', month: '2027-01', ...slipDates('2027-01'), pays: [{ name: '기본급', amount: 2300000, how: '' }], cuts: [{ name: '소득세', amount: 30000, how: '' }], note: '' }

test('5명이 되면 저절로 켜지는 것과 1명부터 있는 것', () => {
  const four = on(4), five = on(5), ten = on(10)
  for (const k of ['harassment', 'disability', 'privacy', 'safety_special', 'contract', 'payslip', 'notice', 'retire', 'week_off']) assert.ok(four.includes(k), k)
  for (const k of ['safety', 'safety_new', 'annual', 'holidays', 'premium', 'dismiss', 'hours', 'bullying', 'post_law']) { assert.ok(!four.includes(k), k); assert.ok(five.includes(k), k) }
  assert.ok(!five.includes('rules')); assert.ok(ten.includes('rules'))
  assert.equal(new Set(DUTIES.map(d => d.key)).size, DUTIES.length)
})
test('회사 사정: 퇴직연금 · 건설업 · 사무직만', () => {
  assert.ok(!on(5).includes('pension')); assert.ok(on(1, firm({ pension: true })).includes('pension'))
  assert.ok(on(5, firm({ builder: true })).includes('builder_basic')); assert.ok(!on(4, firm({ builder: true })).includes('builder_basic'))
  assert.ok(!on(5, firm({ office_only: true })).some(k => k.startsWith('safety')))
})
test('10명부터 성희롱 교육 방법이 바뀜', () => {
  const how = (n: number) => dutiesFor(n, firm()).find(v => v.d.key === 'harassment')!.how
  assert.match(how(9), /나눠 주는 방법으로 할 수/); assert.match(how(10), /자료를 나눠 주는 것만으로는 안/)
})
test('교육은 해마다 · 반기마다 다시 셈', () => {
  assert.equal(periodStart('해마다', '2027-08-02'), '2027-01-01'); assert.equal(periodStart('반기마다', '2027-06-30'), '2027-01-01'); assert.equal(periodStart('반기마다', '2027-07-01'), '2027-07-01'); assert.equal(periodStart('그때마다', '2027-07-01'), null)
  const t = { id: '1', company: '아트리어', duty: 'harassment', done_on: '2026-12-30', how: '', people: '' }
  const left = (list: typeof t[]) => undone(4, firm(), list, '2027-01-02').map(v => v.d.key)
  assert.ok(left([t]).includes('harassment')); assert.ok(!left([{ ...t, done_on: '2027-01-02' }]).includes('harassment')); assert.ok(left([{ ...t, done_on: '2027-01-02', company: '더위클리' }]).includes('harassment'))
  assert.deepEqual(undone(0, firm(), [], '2027-01-02'), [])
})
test('인원: 대표 · AI · 그만둔 사람은 빼고, 잠긴 인턴과 계정 없는 직원은 넣음', () => {
  const p = (id: string, more = {}) => ({ id, role: 'member', active: true, is_agent: false, title: null as string | null, ...more })
  const people = [p('1'), p('2', { role: 'admin' }), p('3', { is_agent: true }), p('4', { active: false }), p('5', { active: false, title: '인턴' }), p('6')]
  assert.equal(headcount(firm({ extra: 2 }), people, id => (id === '6' ? '더위클리' : '아트리어')), 4)
})
test('명세서: 기본 날짜 · 이어받기 · 막을 것', () => {
  assert.deepEqual(slipDates('2026-12'), { from_on: '2026-12-05', to_on: '2027-01-04', pay_on: '2027-01-05' })
  const next = slipFrom(body); next.pays[0].amount = 1; assert.equal(body.pays[0].amount, 2300000)
  assert.equal(sumOf(slipFrom(null).pays), 0); assert.equal(slipProblem(body), null)
  assert.match(slipProblem({ ...body, profile_id: '' })!, /받는 사람/); assert.match(slipProblem({ ...body, pays: [] })!, /지급 금액/)
  assert.match(slipProblem({ ...body, cuts: [{ name: '세금', amount: 9e6, how: '' }] })!, /공제가/)
  assert.ok(needsHow({ name: '고정연장수당', amount: 1, how: '' })); assert.ok(!needsHow({ name: '고정연장수당', amount: 1, how: '12,000 × 1.5 × 11시간' }))
})
test('인쇄할 글에는 법에서 정한 항목이 모두 있음', () => {
  const t = slipText({ ...body, id: 'x', gross: 2300000, cut: 30000, net: 2270000, name: '나래', no: 'A-01', birthday: null, sent_at: '', again: false, seen: false } as MyPayslip)
  for (const w of ['나래', 'A-01', '2027.02.05', '기본급', '2,300,000', '소득세', '공제 합계', '2,270,000']) assert.ok(t.includes(w), w)
})
test('서류 종류는 DB 와 같고, 서류 · 명세서를 비서와 드라이브에 잇지 않음', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20270102190000_hr_desk.sql', import.meta.url), 'utf8')
  for (const k of HR_DOC_KINDS) assert.ok(sql.includes(`'${k}'`), k)
  for (const f of ['agent-chat/index.ts', 'drive-auto-save/index.ts']) assert.doesNotMatch(readFileSync(new URL(`../supabase/functions/${f}`, import.meta.url), 'utf8'), /payslips|hr_docs|hr-files/)
})
