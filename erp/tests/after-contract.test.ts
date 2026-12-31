// 계약 뒤 준비 (lib/afterContract.ts) — 회차 나누기 · 남은 것 판단. 이름과 금액은 지어낸 것
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SPLITS, afterDone, afterState, afterWanted, amountChoices, invoiceDue, partLabel, readRatio, splitReceipts } from '../src/lib/afterContract.ts'
import type { DocVersion } from '../src/lib/submitDocs.ts'
import type { Payment } from '../src/lib/types.ts'

const sum = (l: number[]) => l.reduce((a, b) => a + b, 0)

test('어떤 금액 · 비율이어도 공급가와 부가세 합이 계약과 꼭 같음', () => {
  for (const contract of [45_000_000, 45_000_001, 99_999_999, 7, 1_234_567_895])
    for (const ratio of [...SPLITS, [33.3, 33.3, 33.4], [20, 30, 25, 25]]) {
      const rows = splitReceipts(contract, ratio)
      assert.equal(sum(rows.map(r => r.amount - r.vat)), contract)
      assert.equal(sum(rows.map(r => r.vat)), Math.round(contract / 10))
      if (contract > 100) assert.ok(rows.every(r => r.amount > r.vat && r.vat >= 0))
    }
  assert.deepEqual(splitReceipts(45_000_000, [30, 40, 30], ['2027-01-20', '', null]).map(r => [r.stage, r.amount, r.vat, r.due_date]),
    [['계약금 · 30%', 14_850_000, 1_350_000, '2027-01-20'], ['중도금 · 40%', 19_800_000, 1_800_000, null], ['잔금 · 30%', 14_850_000, 1_350_000, null]])
})

test('회차 이름은 결제 대장과 같은 말', () => {
  const src = readFileSync(new URL('../src/components/PayGroups.tsx', import.meta.url), 'utf8').match(/export const stageLabel = \(i: number, n: number\) => (.+)/)![1]
  const theirs = new Function('i', 'n', `return ${src}`) as (i: number, n: number) => string
  for (let n = 1; n <= 6; n++) for (let i = 0; i < n; i++) assert.equal(partLabel(i, n), theirs(i, n))
})

test('직접 적은 비율', () => {
  assert.deepEqual(readRatio('20, 30/50').ratio, [20, 30, 50])
  assert.deepEqual(readRatio('33.3 33.3 33.4').ratio, [33.3, 33.3, 33.4])
  assert.match(readRatio('30, 40').problem!, /70%/)
  for (const bad of ['', '가나', '100, 0', '-10, 110', '33.33, 66.67', Array(20).fill(5).join(',')]) assert.ok(readRatio(bad).problem, bad)
})

const pay = (p: Partial<Payment>) => ({ id: 'a', direction: '수금', status: '예정', is_estimate: false, amount: 1100, vat: 100, tax_invoice: '미발행', ...p }) as Payment

test('세 가지가 다 되면 카드가 사라짐', () => {
  assert.deepEqual(afterState(null, [], []), { amount: false, receipts: false, invoices: false, missing: 0 })
  const two = [pay({ id: 'a' }), pay({ id: 'b' })]
  assert.deepEqual(afterState(1000, two, [{ origin_ref: 'invoice:a' }]), { amount: true, receipts: true, invoices: false, missing: 1 })
  assert.ok(afterDone(afterState(1000, two, [{ origin_ref: 'invoice:a' }, { origin_ref: 'invoice:b' }])))
  // 이미 끊었거나 받은 회차 · 취소 · 예상 · 지급은 할 일이 필요 없음
  assert.equal(invoiceDue([pay({ tax_invoice: '발행' }), pay({ status: '완료' }), pay({ status: '취소' }), pay({ is_estimate: true }), pay({ direction: '지급' }), pay({ tax_invoice: '해당 없음' })]).length, 0)
  assert.ok(!afterState(1000, [pay({ status: '취소' })], []).receipts)
  assert.ok(afterWanted({ status: '진행', code: 'AR2701-01' }) && !afterWanted({ status: '완료', code: null }) && !afterWanted({ status: '진행', code: 'AR0000' }))
})

test('넣을 만한 금액은 확정된 것만 · 모르면 보이지 않음', () => {
  const doc = (d: Partial<DocVersion>) => ({ id: Math.random().toString(), project_id: 'p', title: '가온', status: '확정', is_latest: true, version: '1', doc_date: '2027-01-01', created_at: '2027-01-01', ...d }) as DocVersion
  const quote = doc({ kind: '견적서', amount_supply: 500 })
  assert.deepEqual(amountChoices([quote, doc({ kind: '계약서', amount_supply: 480 })]), [{ label: '확정 계약서', amount: 480 }, { label: '확정 견적', amount: 500 }])
  assert.deepEqual(amountChoices([quote, doc({ kind: '계약서', amount_supply: 500 })]), [{ label: '확정 계약서', amount: 500 }])
  assert.deepEqual(amountChoices([doc({ kind: '견적서', amount_supply: null }), doc({ kind: '계약서', amount_supply: null })]), [])
  assert.deepEqual(amountChoices([doc({ kind: '계약서', amount_supply: 1 }), doc({ kind: '계약서', amount_supply: 2, title: '나래' })]), [])
})
