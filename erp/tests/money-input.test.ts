import { test } from 'node:test'
import assert from 'node:assert/strict'
import { commaFormat } from '../src/lib/moneyInput.ts'
import { manwon } from '../src/lib/date.ts'

// 2026-12-13 대표 지시 '금액 관련 내용은 텍스트 사용하지말고 숫자만 사용해 콤마는 자동으로 붙게하고'
test('amounts are digits and commas only — no 억 · 만 · 원 text', () => {
  assert.equal(manwon(45_000_000), '45,000,000')
  assert.equal(manwon(86_000), '86,000')
  assert.equal(manwon(324_000_000), '324,000,000')
  assert.equal(manwon(14_904_545), '14,904,545') // 끝자리까지 (반올림 없음)
  assert.equal(manwon(0), '0')
  assert.equal(manwon(-33_000), '−33,000')
  assert.equal(manwon(null), '')
  assert.equal(manwon(Number.NaN), '')
  assert.equal(manwon('1200000' as unknown as number), '1,200,000')
  for (const n of [1, 999, 10_000, 123_456_789, 9_999_999_999]) assert.match(manwon(n), /^[\d,]+$/)
})

test('typing in an amount box adds commas by itself', () => {
  assert.equal(commaFormat('1234').text, '1,234')
  assert.equal(commaFormat('1234567').text, '1,234,567')
  assert.equal(commaFormat('12,3456').text, '123,456')
  assert.equal(commaFormat('0012').text, '12')
  assert.equal(commaFormat('0').text, '0')
  assert.equal(commaFormat('').text, '')
  assert.equal(commaFormat('1,500원').text, '1,500')
  assert.equal(commaFormat('abc').text, '')
})

test('the caret stays where the person was typing', () => {
  // 끝에서 치는 보통의 경우: 끝에 그대로
  assert.deepEqual(commaFormat('1234', 4), { text: '1,234', caret: 5 })
  // 가운데에 숫자를 넣음: '12|34567' 에 9 → '129|34567' → '12,9|34,567' (오른쪽 숫자 5개 유지)
  const mid = commaFormat('12934567', 3)
  assert.equal(mid.text, '12,934,567')
  assert.equal(mid.text.slice(mid.caret).replace(/\D/g, '').length, 5)
  // 맨 앞
  const head = commaFormat('91234', 1)
  assert.equal(head.text, '91,234')
  assert.equal(head.text.slice(head.caret).replace(/\D/g, '').length, 4)
})

test('a leading minus is kept only where refunds are allowed', () => {
  assert.equal(commaFormat('-33000', 6, true).text, '-33,000')
  assert.equal(commaFormat('−33000', 6, true).text, '-33,000')
  assert.equal(commaFormat('-33000', 6).text, '33,000')
  assert.equal(commaFormat('-', 1, true).text, '-')
})
