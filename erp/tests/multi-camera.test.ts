import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { MAX_SHOTS, cameraErrorText, canAdd, holdTurn, shotName } from '../src/lib/multiCamera.ts'

test('burst shots get ordered Korean-time names and stop at the limit', () => {
  const ms = Date.UTC(2026, 10, 29, 3, 4, 5)                       // 12:04:05 KST
  assert.equal(shotName(ms, 0), '사진_261129-120405_01.jpg')
  assert.equal(shotName(ms, 11), '사진_261129-120405_12.jpg')
  assert.equal(canAdd(MAX_SHOTS - 1), true); assert.equal(canAdd(MAX_SHOTS), false)
  assert.match(cameraErrorText('NotAllowedError'), /허용/)
  assert.match(cameraErrorText(undefined), /기본 카메라/)
})

test('옆으로 들고 찍은 사진은 돌릴 각도를 준다 · 세워 들면 0', () => {
  assert.equal(holdTurn(0.3, 9.7), 0)
  assert.equal(holdTurn(9.6, 0.5), 270)
  assert.equal(holdTurn(-9.6, 0.5), 90)
  assert.equal(holdTurn(5, 5), 0)
  assert.equal(holdTurn(null, 9), 0)
})
