// 보드의 그림을 피그마에 넣을 때: 보이는 만큼만 · 크지 않게 · 뒤집은 그대로 (2027-01-02)
import test from 'node:test'
import assert from 'node:assert/strict'
import { cutOf, PICTURE_SIDES } from '../src/lib/boardPicture.ts'

test('자르지 않은 큰 사진은 긴 변만 줄이고, 작은 사진은 늘리지 않음', () => {
  assert.deepEqual(cutOf({ width: 400, height: 200 }, 4000, 2000, PICTURE_SIDES[0]), { sx: 0, sy: 0, sw: 4000, sh: 2000, w: 1600, h: 800, flipX: false, flipY: false })
  const c = cutOf({ width: 1000, height: 500 }, 200, 100, 1600); assert.deepEqual([c.w, c.h], [200, 100])
})
test('자른 사진은 보이는 데만 — 자른 기준 크기와 파일 크기가 달라도 같은 자리', () => {
  const crop = { x: 400, y: 0, width: 400, height: 400, naturalWidth: 800, naturalHeight: 400 }
  const a = cutOf({ width: 300, height: 300, crop }, 800, 400, 1600); assert.deepEqual([a.sx, a.sy, a.sw, a.sh, a.w, a.h], [400, 0, 400, 400, 400, 400])
  const b = cutOf({ width: 300, height: 300, crop }, 400, 200, 1600); assert.deepEqual([b.sx, b.sw, b.sh], [200, 200, 200])
  const edge = cutOf({ width: 300, height: 300, crop: { ...crop, x: 700 } }, 800, 400, 1600); assert.ok(edge.sx + edge.sw <= 800)
})
test('뒤집은 것과 눌러 놓은 비율은 보드에 보이는 그대로', () => {
  const c = cutOf({ width: 200, height: 400, scale: [-1, 1] }, 1000, 1000, 1600)
  assert.deepEqual([c.flipX, c.flipY], [true, false]); assert.equal(c.w * 2, c.h)
})
