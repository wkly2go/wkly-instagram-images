import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { byCompany, moneyCheckList, moneyFindings, quoteSum } from '../src/lib/moneyCheck.ts'

const M = 1_000_000
const pay = (sup: number, o: Record<string, unknown> = {}) => ({ direction: '수금', status: '예정', is_estimate: false, amount: Math.round(sup * 1.1), vat: Math.round(sup * 1.1) - sup, stage: null, project_id: 'p', ...o }) as never
const quote = (amount: number | null, o: Record<string, unknown> = {}) => ({ id: 'q', project_id: 'p', kind: '견적서', title: '보기 견적', version: '1차', doc_date: '2026-12-01', amount_supply: amount, status: '확정', created_at: '2026-12-01', is_latest: true, ...o }) as never
const check = (contract: number | null, payments: never[], o: Record<string, unknown> = {}) =>
  moneyFindings({ project: { code: 'AR2612-01', status: '진행' }, contract, payments, ...o } as never)
const kinds = (l: { severity: string }[]) => l.map(f => f.severity)

test('matching amounts and small rounding are quiet', () => {
  assert.deepEqual(check(45 * M, [pay(22.5 * M, { stage: '선금', status: '완료' }), pay(22.5 * M, { stage: '잔금' })], { quotes: [quote(45 * M)] }), [])
  assert.deepEqual(check(45_000_333, [pay(45 * M, { stage: '잔금' })]), [])
})

test('unknown is not zero', () => {
  assert.deepEqual(check(45 * M, []), [])
  assert.deepEqual(check(null, []), [])
  assert.deepEqual(check(null, [pay(M)]), []) // 선금만 적은 현장
  assert.deepEqual(check(45 * M, [], { quotes: [quote(null)] }), [])
  assert.equal(quoteSum([quote(10), quote(null, { title: '다른 견적' })]), null)
  assert.equal(quoteSum([quote(10, { status: '초안' })]), null)
})

test('installments still being entered are not called short', () => {
  assert.deepEqual(check(100 * M, [pay(10 * M, { stage: '선금' })]), []) // 10% 선금은 '10배'가 아님
  assert.deepEqual(check(100 * M, [pay(21 * M, { stage: '잔금', status: '완료' })]), []) // 앞 회차를 안 적은 현장
  assert.deepEqual(kinds(check(100 * M, [pay(10 * M, { stage: '선금' }), pay(70 * M, { stage: '잔금' })])), ['diff'])
  assert.deepEqual(kinds(check(100 * M, [pay(80 * M)], { project: { code: 'AR2612-01', status: '완료' } })), ['diff'])
})

test('ten times off, either way', () => {
  assert.deepEqual(check(4.5 * M, [pay(45 * M, { stage: '잔금' })])[0].fix, { label: '회차 합으로 바꾸기', amount: 45 * M })
  assert.deepEqual(kinds(check(450 * M, [], { quotes: [quote(45 * M)] })), ['ten'])
})

test('VAT mixed: the button appears only when the installments carry their VAT', () => {
  const [typedIncl] = check(49.5 * M, [pay(45 * M, { stage: '잔금' })])
  assert.deepEqual([typedIncl.severity, typedIncl.fix?.amount], ['vat', 45 * M])
  const [blank] = check(100 * M, [pay(100 * M, { status: '완료' }), pay(3 * M, { stage: '잔금', amount: 3 * M, vat: 0, status: '완료' })])
  assert.deepEqual([blank.severity, blank.fix], ['over', null])
  assert.match(blank.why, /부가세 칸/)
  const [rowsIncl] = check(45 * M, [pay(49.5 * M, { stage: '잔금', amount: 49.5 * M, vat: 0 })])
  assert.deepEqual([rowsIncl.severity, rowsIncl.fix], ['vat', null])
})

test('received more than the contract, but an extra order is only a difference', () => {
  assert.deepEqual(kinds(check(10 * M, [pay(12 * M, { status: '완료' })])), ['over'])
  const [f] = check(10 * M, [pay(10 * M, { status: '완료' }), pay(2 * M, { stage: '추가', status: '완료' })])
  assert.equal(f.severity, 'diff')
  assert.match(f.why, /추가 회차/)
})

test('received more: when the button writes another number than the row shows, the number is on the button', () => {
  const [f] = check(10 * M, [pay(12 * M, { stage: '선금', status: '완료' }), pay(5 * M, { stage: '잔금' })])
  assert.deepEqual([f.severity, f.label, f.other, f.fix], ['over', '받은 돈', 12 * M, { label: '회차 합 17,000,000으로 바꾸기', amount: 17 * M }])
  // 받은 돈 = 회차 합이면 줄에 이미 보이는 금액
  assert.deepEqual(check(10 * M, [pay(12 * M, { status: '완료' })])[0].fix, { label: '회차 합으로 바꾸기', amount: 12 * M })
})

test('missing contract: no button when an installment has an empty VAT cell', () => {
  const [f] = check(null, [pay(0, { stage: '일시불', amount: 5_500_000, vat: 0 })])
  assert.deepEqual([f.severity, f.other, f.fix], ['none', 5_500_000, null])
  assert.match(f.why, /부가세 칸/)
  assert.deepEqual(check(null, [pay(5 * M, { stage: '일시불' })])[0].fix, { label: '회차 합으로 넣기', amount: 5 * M })
  // 확정 견적은 공급가로 적혀 있어 그대로 넣을 수 있음
  assert.equal(check(null, [pay(0, { stage: '일시불', amount: 5_500_000, vat: 0 })], { quotes: [quote(5 * M)] })[0].fix?.amount, 5 * M)
})

test('cancelled and estimated rows are left out', () => {
  assert.deepEqual(check(10 * M, [pay(10 * M, { stage: '잔금' }), pay(5 * M, { status: '취소' }), pay(5 * M, { is_estimate: true }), pay(9 * M, { direction: '지급' })]), [])
})

test('the same number from quote and installments is one line', () => {
  const l = check(40 * M, [pay(45 * M, { stage: '잔금' })], { quotes: [quote(45 * M)] })
  assert.deepEqual(l.map(f => [f.severity, f.label]), [['diff', '회차 합 · 확정 견적']])
})

test('missing contract is quiet and offers the known amount', () => {
  const [f] = check(null, [], { quotes: [quote(45 * M)] })
  assert.deepEqual([f.severity, f.fix], ['none', { label: '확정 견적으로 넣기', amount: 45 * M }])
})

test('lost, held and monthly projects are skipped', () => {
  for (const project of [{ code: 'AR1', status: 'NIC' }, { code: 'AR1', status: '보류' }, { code: 'AR0000', status: '진행' }]) assert.deepEqual(check(10 * M, [pay(90 * M, { stage: '잔금' })], { project }), [])
})

test('the list is split by company, urgent first, and never holds "no contract"', () => {
  const p = (id: string, code: string) => ({ id, code, division: null, name: id, status: '진행' })
  const at = (id: string, sup: number, o = {}) => pay(sup, { project_id: id, stage: '잔금', ...o })
  const list = moneyCheckList([p('a', 'AR2612-01'), p('b', 'AR2612-02'), p('t', 'TW2612-01'), p('n', 'AR2612-03')] as never, {
    finances: [{ project_id: 'a', contract_amount: 10 * M }, { project_id: 'b', contract_amount: 10 * M }, { project_id: 't', contract_amount: 5 * M }],
    payments: [at('a', 90 * M / 5), at('b', 11 * M), at('t', 6 * M), at('n', 3 * M)],
    invoices: [{ project_id: 't', direction: '매출', supply: 9 * M }] as never,
  })
  assert.deepEqual(list.map(g => [g.company, g.rows.map(r => r.project.id)]), [['AR', ['b', 'a']], ['TW', ['t']]])
  assert.deepEqual(list[1].rows[0].findings.map(f => [f.severity, f.label]), [['over', '세금계산서'], ['diff', '회차 합']])
})

test('companies are split; unknown ones stay apart', () => {
  const s = byCompany([{ id: 'a', code: 'AR1' }, { id: 't', code: 'RS1' }, { id: 'x', code: null, division: null }] as never, [pay(1, { project_id: 'a' }), pay(2, { project_id: 't' }), pay(3, { project_id: 'x' }), pay(4, { project_id: null }), pay(5, { project_id: 'gone' })])
  assert.deepEqual([s.AR.payments.length, s.TW.payments.length, s.none.payments.length, s.none.projects.length], [1, 1, 3, 1])
})

test('dashboard and ledger use the same company rule, and payment links carry the company', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
  assert.match(read('../src/pages/Payments.tsx'), /byCompany\(allProjects, allData\.payments\)\[company\]\.payments/)
  assert.match(read('../src/components/DashInsights.tsx'), /onNavigate=\{[^}]*setCompany\(company\)\}/)
  for (const f of ['components/DashInsights.tsx', 'components/ProjectCloseout.tsx']) assert.doesNotMatch(read(`../src/${f}`), /['`]\/payments/, f)
})

test('screens send only the changed contract column', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
  assert.match(read('../src/components/FinancePanel.tsx'), /api\.saveFinance\(\{ project_id: project\.id, \.\.\.patch \}\)/)
  assert.match(read('../src/components/VendorSheet.tsx'), /api\.saveFinance\(\{ project_id: projectId, contract_amount: patch\.contract_amount \}\)/)
})
