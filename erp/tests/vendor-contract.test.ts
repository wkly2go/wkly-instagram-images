import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vendorContract } from '../src/lib/vendorContract.ts'

test('발주처 한 곳이면 프로젝트 매출 계약', () => {
  assert.equal(vendorContract({ dir: '수금', salesVendors: 1, projectContract: 8250000, lineContract: null, items: [{ amount: 2200000, vat: 200000 }] }), 8250000)
})
test('발주처 여러 곳이면 그 발주처 입금 합계(공급가) — 다 받으면 잔금 0', () => {
  const items = [{ amount: 2200000, vat: 200000 }, { amount: 2200000, vat: 200000 }]
  assert.equal(vendorContract({ dir: '수금', salesVendors: 7, projectContract: 8250000, lineContract: null, items }), 4000000)
})
test('매입: 예산 줄 계약(부가세 포함) 먼저 · 없으면 결제 합계', () => {
  assert.equal(vendorContract({ dir: '지급', salesVendors: 0, projectContract: null, lineContract: 1000000, items: [] }), 1100000)
  assert.equal(vendorContract({ dir: '지급', salesVendors: 0, projectContract: null, lineContract: null, items: [{ amount: 550000, vat: 50000 }, { amount: 330000 }] }), 880000)
  assert.equal(vendorContract({ dir: '지급', salesVendors: 0, projectContract: null, lineContract: null, items: [] }), null)
})
