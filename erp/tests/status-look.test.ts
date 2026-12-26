// 상태 표시 모양 (2026-12-26 대표 '구분이 되도록 만들어 모든 인트라넷의 공통적인 문제야')
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { statusLook } from '../src/lib/statusLook.ts'

test('같은 낱말은 색 이름이 달라도 같은 모양', () => {
  for (const tone of ['acid', 'blue', 'green', 'outline']) { assert.equal(statusLook('완료', tone), 'done'); assert.equal(statusLook('진행 중', tone), 'go') }
  assert.equal(statusLook('확인 대기', 'yellow'), 'need')
  assert.equal(statusLook('기획'), 'plan')
  assert.equal(statusLook('보류', 'paper'), 'off')
})
test('대기는 사람이 처리할 것과 차례를 기다리는 것을 나눈다', () => {
  assert.equal(statusLook('대기', 'yellow'), 'need')
  assert.equal(statusLook('대기', 'outline'), 'plan')
})
test('빨강과 상태가 아닌 낱말 · 숫자는 예전 모양 그대로', () => {
  assert.equal(statusLook('확인 필요', 'red'), undefined)
  assert.equal(statusLook('업무 보고', 'blue'), undefined)
  assert.equal(statusLook(3, 'yellow'), undefined)
})
