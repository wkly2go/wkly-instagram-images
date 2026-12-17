import { test } from 'node:test'
import assert from 'node:assert/strict'
import { balanceAutoOk, balanceBasis, basisOf, pctAmount, pctOf, typedFor } from '../src/lib/stagePercent.ts'
import { vatFromInput } from '../src/lib/vatMode.ts'

test('계약금 % → 계약 기준 금액', () => {
  assert.equal(pctAmount(10_000_000, 30), 3_000_000)
  assert.equal(pctAmount(10_000_001, 30), 3_000_000)
  assert.equal(pctAmount(10_000_000, 0), null)
  assert.equal(pctAmount(10_000_000, 120), null)
  assert.equal(pctAmount(0, 30), null)
})

test('매출: 계약(공급가) 30% 를 부가세 포함 칸에 치면 공급가가 계약의 30%', () => {
  const typed = typedFor('수금', 3_000_000, '포함')
  assert.equal(typed, 3_300_000)
  const saved = vatFromInput(typed, '포함')
  assert.equal(basisOf('수금', saved), 3_000_000)
  assert.equal(typedFor('수금', 3_000_000, '별도'), 3_000_000)
  assert.equal(basisOf('수금', vatFromInput(3_000_000, '별도')), 3_000_000)
})

test('매입: 계약(부가세 포함) 기준', () => {
  assert.equal(typedFor('지급', 6_600_000, '포함'), 6_600_000)
  assert.equal(typedFor('지급', 6_600_000, '별도'), 6_000_000)
  assert.equal(basisOf('지급', vatFromInput(6_000_000, '별도')), 6_600_000)
  assert.equal(typedFor('지급', 500_000, '없음'), 500_000)
})

test('잔금 = 계약 − 선금 − 중도금, 끝전은 잔금으로', () => {
  const c = 10_000_001
  const pre = pctAmount(c, 30)!
  const mid = pctAmount(c, 40)!
  assert.equal(balanceBasis(c, [pre, mid]), 3_000_001)
  assert.equal(pre + mid + balanceBasis(c, [pre, mid]), c)
  assert.equal(balanceBasis(1_000, [800, 500]), 0)
})

test('비율 표시 · 자동 조건', () => {
  assert.equal(pctOf(10_000_000, 3_000_000), 30)
  assert.equal(pctOf(3, 1), 33.3)
  assert.equal(pctOf(null, 1), null)
  assert.equal(balanceAutoOk({ contractFixed: true, contract: 100, balDone: false }), true)
  assert.equal(balanceAutoOk({ contractFixed: false, contract: 100, balDone: false }), false)
  assert.equal(balanceAutoOk({ contractFixed: true, contract: 100, balDone: true }), false)
})
