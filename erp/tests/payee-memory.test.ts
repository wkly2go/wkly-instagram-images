import test from 'node:test'
import assert from 'node:assert/strict'
import { payeeMemory } from '../src/lib/payeeMemory.ts'
import type { Payment } from '../src/lib/types.ts'

const p = (o: Partial<Payment>): Payment => ({ id: Math.random().toString(36), project_id: 'x', direction: '지급', payee: null, title: 't', contract_type: null, stage: null, amount: 0, vat: 0, tax_invoice: '미발행', tax_invoice_date: null, status: '예정', is_estimate: false, requested_date: null, due_date: null, paid_date: null, advance_by: null, bank_name: null, account_no: null, account_holder: null, memo: null, created_by: null, created_at: '2026-12-01', updated_at: '2026-12-01', ...o } as Payment)

test('이름이 조금 달라도(띄어쓰기 · (주)) 가장 최근 계좌를 기억', () => {
  const all = [
    p({ payee: '(주)가나 목공', bank_name: '국민', account_no: '111', account_holder: '가나', category: '목공', contract_type: '세금계산서', updated_at: '2026-11-01' }),
    p({ payee: '가나목공', bank_name: '신한', account_no: '222', account_holder: '가나', updated_at: '2026-12-01' }),
    p({ payee: '다른업체', account_no: '999' }),
  ]
  const m = payeeMemory(all, '가나 목공')
  assert.equal(m.account_no, '222'); assert.equal(m.bank_name, '신한')
  assert.equal(m.category ?? '목공', '목공')
})

test('계좌 없는 최근 줄은 건너뛰고 · 모르는 업체는 빈 값 · 자기 줄은 뺌', () => {
  const a = p({ payee: '라마', account_no: '333', updated_at: '2026-10-01' })
  const b = p({ payee: '라마', updated_at: '2026-12-01' })
  assert.equal(payeeMemory([a, b], '라마').account_no, '333')
  assert.deepEqual(payeeMemory([a, b], '없는곳'), {})
  assert.equal(payeeMemory([a], '라마', a.id).account_no, undefined)
})

test('매출(수금) 줄의 공사구분 · 계약 형태는 매입에 옮기지 않음', () => {
  const m = payeeMemory([p({ payee: '사바', direction: '수금', category: '광고주', contract_type: '세금계산서' })], '사바')
  assert.equal(m.category, undefined)
})

test('payeeKey 는 DB private.payee_key 와 같은 규칙 (통장사본 찾기)', async () => {
  const { payeeKey } = await import('../src/lib/payeeMemory.ts')
  assert.equal(payeeKey('(주) 이미지 칼라'), '이미지칼라')
  assert.equal(payeeKey('㈜ABC 주식회사'), 'abc')
  assert.equal(payeeKey(null), '')
})
