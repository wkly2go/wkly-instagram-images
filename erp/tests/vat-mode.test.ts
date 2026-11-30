import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vatFromInput, vatInputValue, vatModeOf, vatSwitch } from '../src/lib/vatMode.ts'

test('별도 adds 10% on top of the typed supply price', () => {
  assert.deepEqual(vatFromInput(2231000, '별도'), { amount: 2454100, vat: 223100 })
  assert.equal(vatInputValue(2454100, 223100, '별도'), 2231000)
})
test('포함 splits the typed total, 없음 keeps it', () => {
  assert.deepEqual(vatFromInput(1100000, '포함'), { amount: 1100000, vat: 100000 })
  assert.deepEqual(vatFromInput(500000, '없음'), { amount: 500000, vat: 0 })
  assert.deepEqual(vatFromInput(0, '별도'), { amount: 0, vat: 0 })
})
test('switching a saved payment', () => {
  assert.deepEqual(vatSwitch(2231000, 0, '없음', '별도'), { amount: 2454100, vat: 223100 })
  assert.deepEqual(vatSwitch(2454100, 223100, '별도', '없음'), { amount: 2231000, vat: 0 })
  assert.deepEqual(vatSwitch(1100000, 0, '없음', '포함'), { amount: 1100000, vat: 100000 })
  assert.deepEqual(vatSwitch(1100000, 100000, '포함', '없음'), { amount: 1100000, vat: 0 })
  assert.deepEqual(vatSwitch(1100000, 100000, '포함', '별도'), { amount: 1100000, vat: 100000 })
})
test('mode shown follows the data', () => {
  assert.equal(vatModeOf(0, '별도'), '없음')
  assert.equal(vatModeOf(100, '별도'), '별도')
  assert.equal(vatModeOf(100), '포함')
})
