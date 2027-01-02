import test from 'node:test'
import assert from 'node:assert/strict'
import { movePages, snapBox, snapPages } from '../src/lib/boardSnap.ts'

const S = (x: number, y: number, width = 1920, height = 1080) => ({ x, y, width, height })
const P = (id: string, x: number, y: number, o: object = {}) => ({ id, type: 'frame', ...S(x, y), ...o })
const view = { scrollX: 500, scrollY: 500, zoom: 0.2, width: 1400, height: 900 }

test('옆 슬라이드와 윗줄이 맞고 간격 120 에 붙음', () => {
  const r = snapBox(S(2061, 30), [S(0, 0)], 50)
  assert.deepEqual([2061 + r.dx, 30 + r.dy], [2040, 0])
  assert.ok(r.lines.some(l => l.type === 'gap' && l.direction === 'horizontal'))
  assert.ok(r.lines.some(l => l.type === 'points' && l.points[0][1] === 0 && l.points[1][1] === 0))
})
test('아래로 옮기면 왼쪽 끝과 세로 간격이 맞음', () => {
  const r = snapBox(S(-20, 1230), [S(0, 0)], 50)
  assert.deepEqual([-20 + r.dx, 1230 + r.dy], [0, 1200])
})
test('멀면 그대로 · 선도 없음', () => {
  assert.deepEqual(snapBox(S(2300, 400), [S(0, 0)], 50), { dx: 0, dy: 0, lines: [] })
})
test('이미 있는 간격(200)에도 붙음', () => {
  const r = snapBox(S(4250, 10), [S(0, 0), S(2120, 0)], 50)
  assert.equal(4250 + r.dx, 4240)
})
test('크기가 다르면 가운데에도 붙음', () => {
  const r = snapBox(S(570, 1700, 794, 300), [S(0, 0)], 20)
  assert.equal(570 + r.dx, 563)
})
test('이미 맞은 자리에서는 더 움직이지 않음', () => {
  const r = snapBox(S(2040, 0), [S(0, 0), S(4080, 0)], 50)
  assert.deepEqual([r.dx, r.dy], [0, 0])
})
test('다른 슬라이드 안의 것 · 섹션 · 지운 슬라이드 · 화면 밖은 기준이 아님', () => {
  const els = [P('a', 0, 0), P('in', 30, 30, { type: 'rectangle', frameId: 'b' }), P('sec', 20, 20, { customData: { section: true } }), P('gone', 10, 10, { isDeleted: true }), P('far', 10, 90000)]
  const r = snapPages(els, ['a'], view)
  assert.deepEqual(r && [r.dx, r.dy, r.lines.length], [0, 0, 0])
})
test('슬라이드가 아닌 것을 함께 골랐으면 하지 않음', () => {
  const els = [P('a', 15, 0), P('b', 2040, 0), P('t', 0, 0, { type: 'text' })]
  assert.equal(snapPages(els, ['a', 't'], view), null)
  assert.ok(snapPages(els, ['a'], view))
})
test('여러 장을 함께 옮기면 묶음째 붙음', () => {
  const r = snapPages([P('a', 7, 1215), P('b', 2047, 1215), P('c', 0, 0), P('d', 2040, 0)], ['a', 'b'], view)
  assert.deepEqual(r && [r.dx, r.dy], [-7, -15])
})
test('슬라이드를 맞출 때 안의 것은 함께, 밖에서 이어진 화살표는 끝만 따라감', () => {
  const e = (id: string, o: object) => ({ id, type: 'rectangle', x: 0, y: 0, width: 10, height: 10, version: 1, versionNonce: 1, ...o }) as never
  const els = [e('p', { type: 'frame' }), e('in', { frameId: 'p', x: 5 }), e('out', { x: 100 }), e('a', { type: 'arrow', x: 100, points: [[0, 0], [-90, 0]], startBinding: { elementId: 'out' }, endBinding: { elementId: 'in' } })]
  const n = movePages(els, ['p'], 7, 3) as unknown as { x: number; y: number; points?: number[][] }[]
  assert.deepEqual(n.slice(0, 3).map(v => [v.x, v.y]), [[7, 3], [12, 3], [100, 0]])
  assert.deepEqual([n[3].x, n[3].points], [100, [[0, 0], [-83, 3]]])
  assert.equal(movePages(els, ['p'], 0, 0), els)
})
