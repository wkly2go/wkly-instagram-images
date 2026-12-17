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

test('부가세 포함으로 적은 계약은 저장 · 다시 읽기 뒤에도 같은 금액 (600,000 → 600,001 로 1원 남던 것)', async () => {
  const { inclFromSupply, supplyFromIncl } = await import('../src/lib/vendorContract.ts')
  assert.equal(supplyFromIncl(600000), 545455)
  assert.equal(inclFromSupply(545455), 600000)
  assert.equal(vendorContract({ dir: '지급', salesVendors: 0, projectContract: null, lineContract: 545455, items: [{ amount: 600000, vat: 54545 }] }), 600000)
  // 적은 금액이 그대로 돌아옴: 천 원 · 만 원 단위 금액 전부
  for (let n = 1000; n <= 30000000; n += 1000) assert.equal(inclFromSupply(supplyFromIncl(n)), n, String(n))
  // 실제 준 돈과 계약이 같은 공급가면 준 돈 그대로 → 잔금 0
  assert.equal(inclFromSupply(supplyFromIncl(1234567), 1234567), 1234567)
  // 11 로 나누어떨어지는 금액은 원래도 맞았음
  assert.equal(inclFromSupply(3000000), 3300000)
})
