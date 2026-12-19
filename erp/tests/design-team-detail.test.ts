import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openingSize, planQuantities, type PlanGeometry } from '../src/lib/designPlan.ts'
import { wallPieces } from '../src/lib/designPlanDraw.ts'
import { wallFaceArea } from '../src/lib/designDrawings.ts'

test('창 하단과 높이를 입면, 3D 벽, 가벽과 마감 수량에 동일하게 적용', () => {
  const plan: PlanGeometry = {
    unit: 'mm', height: 2700, items: [],
    walls: [{ id: 'a', kind: 'new', x1: 0, y1: 0, x2: 4000, y2: 0, t: 100, finish: 'PT-01' }],
    openings: [{ id: 'w', wall: 'a', kind: 'window', pos: 2000, width: 1000, sill: 713, height: 1450 }],
  }
  const w = plan.walls[0]
  const pieces = wallPieces(w, plan.openings, plan.height).filter(x => x.from === 1500)
  assert.deepEqual(pieces.map(x => [x.z0,x.z1]), [[0,713],[2163,2700]])
  assert.equal(wallFaceArea(plan, w), 9.35)
  assert.deepEqual(planQuantities(plan).map(x => x.qty), [9.35,9.35])
})
test('기존 창 기본값, 바닥부터 시작하는 창, 낮은 천장과 문', () => {
  assert.deepEqual(openingSize({kind:'window'},2700), {sill:900,h:1200})
  assert.deepEqual(openingSize({kind:'window',sill:0,height:2400},2200), {sill:0,h:2200})
  assert.deepEqual(openingSize({kind:'window'},800), {sill:800,h:0})
  assert.deepEqual(openingSize({kind:'door',sill:650},2700), {sill:0,h:2100})
})
