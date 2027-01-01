// 노무비 공제 계산 = 회사 근로자사업소득 엑셀 수식 (값은 엑셀을 LibreOffice 로 다시 계산한 결과)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agencyName, agencyOf, agencyPatch, makeWorker, rowsOfPayment, hasRrn, laborCalc, laborOf, laborPatch, laborTitle, shouldSwitch, sumRows, groupRows, personKey } from '../src/lib/laborPay.ts'
import { classifyLaborFile, duplicateKey, laborRows, ledgerSheet, exportName } from '../src/lib/laborLedger.ts'

// 아래 값은 2026년 엑셀 — 2026년에 지급한 것으로 계산 (2027년 요율은 acct-year.test.ts)
const PAID = '2026-12-21'
const daily = (days: number, rate: number, other = 0, misc = 0) => laborCalc({ kind: '일용', days, rate, other, misc }, PAID)
const biz = (days: number, rate: number, other = 0, misc = 0) => laborCalc({ kind: '사업', days, rate, other, misc }, PAID)

test('일용근로 — 12월 엑셀 (15만 원 이하 · 17만 원은 하루 소득세 540 → 1,000 미만이라 0)', () => {
  assert.deepEqual(daily(1, 150000), { gross: 150000, ins: 1350, tax: 0, local: 0, deduct: 1350, net: 148650, total: 148650 })
  assert.deepEqual(daily(1, 110000), { gross: 110000, ins: 990, tax: 0, local: 0, deduct: 990, net: 109010, total: 109010 })
  assert.equal(daily(6, 170000).total, 1010820)
  assert.equal(daily(4, 170000).total, 673880)
  assert.equal(daily(1, 120000).total, 118920)
})

test('일용근로 — 하루 소득세가 1,000 이상이면 일수만큼 · 주민세는 하루 소득세의 10%', () => {
  const c = daily(3, 200000)
  assert.equal(c.ins, 5400)
  assert.equal(c.tax, 3 * 1350)
  assert.equal(c.local, 3 * 130)
  assert.equal(c.total, 600000 - 5400 - 4050 - 390)
})

test('사업소득 3.3% — 7~10월 통합 엑셀', () => {
  assert.deepEqual(biz(5, 450000), { gross: 2250000, ins: 0, tax: 67500, local: 6750, deduct: 74250, net: 2175750, total: 2175750 })
  assert.equal(biz(8, 300000, 0, 217900).total, 2538700)
  assert.deepEqual([biz(1, 512000).tax, biz(1, 512000).local], [15360, 1530])
  assert.equal(biz(1, 300000, 39600, 9900).total, 260400)
})

test('저장 칸: 금액 = 입금액 · 계약형태 · 내용', () => {
  const p = laborPatch({ kind: '일용', dates: '12/7-12/17', job: '일용', days: 6, rate: 170000, other: 0, misc: 0, agency: '일가인력' }, PAID)
  assert.equal(p.amount, 1010820)
  assert.equal(p.contract_type, '일용근로')
  assert.equal(p.title, '일용 12/7-12/17 6일')
  assert.equal(laborPatch({ kind: '사업', dates: '', job: '목공', days: 1, rate: 100000, other: 0, misc: 0, agency: '' }).contract_type, '사업소득(3.3%)')
  assert.equal(laborTitle({ kind: '사업', dates: '', job: '', days: 0, rate: 0, other: 0, misc: 0, agency: '' }), '사업소득')
})

test('주민번호는 받지 않음 · 대행 이름 다듬기 · 사업소득 전환 안내', () => {
  assert.ok(hasRrn('880102-1080715'))
  assert.ok(hasRrn('620919 - 1029512'))
  assert.ok(!hasRrn('12/7-12/17'))
  assert.equal(agencyName('*일가인력 위임'), '일가인력')
  assert.equal(agencyName('제일인력 대행'), '제일인력')
  assert.ok(shouldSwitch({ kind: '일용', days: 7 }))
  assert.ok(!shouldSwitch({ kind: '사업', days: 20 }))
})

const pay = (o: Record<string, unknown>) => ({ id: String(Math.random()), direction: '지급', project_id: 'p1', category: '노무비', status: '예정', is_estimate: false, amount: 0, payee: '홍길동', contract_type: '일용근로', created_at: '2026-12-01T00:00:00Z', paid_date: null, due_date: null, requested_date: '2026-12-21', ...o }) as never

test('모아 보기: 아트리어 프로젝트의 노무비만 · 예전 줄은 금액만', () => {
  const labor = laborPatch({ kind: '일용', dates: '', job: '', days: 6, rate: 170000, other: 0, misc: 0, agency: '일가인력' }, PAID)
  const rows = laborRows([
    pay({ ...labor }),
    pay({ amount: 500000, payee: '김철수 ' }),
    pay({ category: '운영비', amount: 9 }),
    pay({ status: '취소', amount: 9 }),
    pay({ project_id: 'other', amount: 9 }),
  ], new Set(['p1']))
  assert.equal(rows.length, 2)
  assert.equal(laborOf(rows[1].p)?.days ?? laborOf(rows[0].p)?.days, 6)
  const s = sumRows(rows)
  assert.equal(s.legacy, 1)
  assert.equal(s.total, 1010820 + 500000)
  assert.equal(s.ins, 9180)
  assert.equal(groupRows(rows, personKey).length, 2)
})

test('엑셀 내보내기: 회사 양식 칸 위치 · 수식', () => {
  const rows = laborRows([pay({ ...laborPatch({ kind: '일용', dates: '12/8', job: '일용', days: 1, rate: 150000, other: 0, misc: 0, agency: '제일인력' }, PAID) })], new Set(['p1']))
  const out = ledgerSheet(rows, () => 'AR2610-07 하이브')
  const cells = out.cells
  const r = Object.entries(cells).find(([, c]) => c.v === '홍길동')![0].slice(1)
  assert.equal(cells[`S${r}`].f, `ROUNDDOWN(N${r}*0.9%,-1)`)
  assert.equal(cells[`M${r}`].v, 150000)
  assert.match(String(cells[`AA${r}`].v), /하이브 · 제일인력 대행/)
  assert.ok(!Object.values(cells).some(c => /\d{6}-\d{7}/.test(String(c.v ?? ''))))
  assert.equal(exportName('2026-12'), '[아트리어]근로자사업소득_26년 12월.xlsx')
})

test('드라이브 02.근로자사업소득 파일 나누기', () => {
  assert.deepEqual(classifyLaborFile('월별 근로자사업소득', '[아트리어]근로자사업소득_12월.xlsx'), { kind: '월별 대장', group: '12월' })
  assert.deepEqual(classifyLaborFile('월별 근로자사업소득', '(아트리어)근로자사업소득_7~10월 통합.xlsx'), { kind: '월별 대장', group: '7~10월통합' })
  assert.deepEqual(classifyLaborFile('', '00.근로자사업소득_지정양식.xlsx'), { kind: '양식', group: '양식' })
  assert.equal(classifyLaborFile('노무비_포켓몬광주', '(2026-12-07_2026-12-17)아트리어디자인스튜디오_전체_노임1_82609_.xls').kind, '인력사무소 서류')
  assert.deepEqual(classifyLaborFile('노무비_RDL역삼', '노무비_RDL 역삼현장.xlsx'), { kind: '프로젝트 노무비', group: 'RDL역삼' })
  assert.equal(classifyLaborFile('노무비_가민이태원 › 더좋은인력 › 근로자사업소득_가민_이태원_6월 1차_더좋은인력', '주)더좋은인력 통장사본.PNG').kind, '인력사무소 서류')
  assert.equal(classifyLaborFile('OLD', 'x.xlsx').kind, '예전 자료')
  assert.equal(duplicateKey('주)더좋은인력 통장사본 (1).PNG', '335853'), duplicateKey('주)더좋은인력 통장사본.PNG', '335853'))
})

test('인력사무소 입금 한 건: 금액 = 사람들 입금액 합계 · 모아 보기는 사람마다 한 줄', () => {
  const w = (name: string, days: number, rate: number) => makeWorker(name, { kind: '일용', dates: '12/7-12/17', job: '일용', days, rate, other: 0, misc: 0, agency: '' }, undefined, PAID)
  const ws = [w('김태훈', 6, 170000), w('박남준', 4, 170000), w('정한주', 1, 120000)]
  const patch = agencyPatch('*일가인력 위임', ws)
  assert.equal(patch.payee, '일가인력')
  assert.equal(patch.amount, 1010820 + 673880 + 118920)
  assert.equal(patch.title, '일가인력 노무비 3명')
  const p = pay({ ...patch, status: '완료', paid_date: '2026-12-21' })
  assert.equal(laborOf(p), null)
  const a = agencyOf(p)!
  assert.equal(a.workers.length, 3)
  assert.equal(a.workers[0].total, 1010820)
  const rows = rowsOfPayment(p)
  assert.deepEqual(rows.map(r => [r.name, r.amount, r.agency, r.paid]), [['김태훈', 1010820, '일가인력', true], ['박남준', 673880, '일가인력', true], ['정한주', 118920, '일가인력', true]])
  const all = laborRows([p, pay({ ...laborPatch({ kind: '사업', dates: '', job: '목공', days: 1, rate: 100000, other: 0, misc: 0, agency: '' }, PAID), payee: '노성윤' })], new Set(['p1']))
  assert.equal(all.length, 4)
  const s = sumRows(all)
  assert.equal(s.total, patch.amount! + 96700)
  assert.equal(groupRows(all, r => r.agency || '직접').length, 2)
  // 명세가 바뀌면 다시 계산 (저장된 계산값을 믿지 않음)
  const tampered = pay({ labor: { mode: 'agency', agency: '일가인력', workers: [{ ...ws[0], total: 1 }] } })
  assert.equal(agencyOf(tampered)!.workers[0].total, 1010820)
})
