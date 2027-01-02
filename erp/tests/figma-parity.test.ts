// 피그마 ↔ 보드: 투명도 · 돌리기 · 겹침 순서 · 벡터 · 선과 글의 모양이 양쪽으로 똑같이 오가는지 (2027-01-02)
//  - 늘 함께 보는 것: 한 바퀴 돌아도 값이 그대로 · 되울려 또 보내지 않음 · 이미 놓여 있던 것은 '고친 것'으로 보이지 않음 · 잇기만 해서는 피그마를 고치지 않음
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyOps } from '../figma-plugin/write.ts'
import { readFrame } from '../figma-plugin/read.ts'
import { Fake } from './fake-figma.ts'
import { closeTables, setup, table, wait } from './figma-table.ts'
import { flattenFrame } from '../supabase/functions/figma/parse.ts'
import { toRest } from '../figma-plugin/read.ts'
import { figmaToSkeleton } from '../src/lib/figmaToBoard.ts'
import { handled, planSync, stampIncoming, type LEl } from '../src/lib/figmaLink.ts'
import { allRestacks, strays } from '../src/lib/figmaOrder.ts'
import { drawNet } from '../src/lib/figmaBridge.ts'
import { applyDiff, diffLink, undoDiff } from '../src/lib/figmaDiff.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
type T = ReturnType<typeof table>
test.afterEach(closeTables)
const near = (a: number, b: number, m = '') => assert.ok(Math.abs(a - b) < 0.7, `${m} ${a} ≠ ${b}`)
const any = (v: unknown) => v as any
/** 조용한지: 피그마에 더 쓰지 않고 보드도 더 바뀌지 않음 */
const quiet = async (b: T) => { const look = () => JSON.stringify([b.els().map(e => [e.id, e.version]), readFrame(b.n('1:2')).els]); const was = look(); await wait(900); assert.equal(look(), was, '되울림'); assert.equal(b.s.status.waiting, 0) }
const box = (b: T, id: string, o: Record<string, unknown> = {}) => ({ ...b.get('1:5'), id, x: b.get('1:5').x + 700, y: b.get('1:5').y + 300, customData: null, index: null, ...o }) as unknown as LEl
const mid = (e: { x: number; y: number; width: number; height: number }) => [e.x + e.width / 2, e.y + e.height / 2]
/** 피그마 노드의 가운데 (돌린 것도) — 보드와 같은 좌표(ox = oy = 0) */
const nodeMid = (n: Fake) => { const b = n.absoluteBoundingBox!; return [b.x + b.width / 2, b.y + b.height / 2] }
/** 서버 함수로 받은 것처럼 (more 없이) */
const server = (b: T, cur: readonly LEl[], keep = true) => {
  const frames = ['1:2', '1:10'].map(id => ({ id, ...flattenFrame(toRest(b.n(id))) })), all = frames.flatMap(f => f.els)
  const images = Object.fromEntries(all.filter(e => e.kind === 'raster').map(e => [e.id, { mime: 'image/png', data: 'AAAA' }]))
  const sk = figmaToSkeleton({ frames: any(frames), images: keep ? images : {}, skipped: 0 }, { x: Math.min(...all.map(e => e.x)), y: Math.min(...all.map(e => e.y)) }, 'L1test00')
  const inc = stampIncoming(b.convert(sk.skeleton, sk.textBoxes))
  return { inc, plan: planSync(cur, inc, 'L1test00') }
}

test('투명도: 보드에서 바꾸면 피그마로, 피그마에서 바꾸면 보드로 · 되울리지 않음', async () => {
  const b = table(); await b.start()
  b.edit(b.id('1:5'), any({ opacity: 40 })); b.edit(b.id('1:6'), any({ opacity: 70 })); await wait(700)
  near(b.n('1:5').opacity * 100, 40); near(b.n('1:6').opacity * 100, 70); await quiet(b)
  b.n('1:5').opacity = 0.9; b.f.poke(b.n('1:5'), ['opacity']); await wait(400)
  assert.equal(any(b.get('1:5')).opacity, 90); await quiet(b)
  // 아주 흐린 것도 그대로
  b.edit(b.id('1:5'), any({ opacity: 2 })); await wait(700); near(b.n('1:5').opacity * 100, 2); assert.equal(any(b.get('1:5')).opacity, 2)
})
test('투명도: 안에 다른 것이 든 상자는 칠만 흐려지고 안의 글은 그대로 · 묶음이 흐리면 그보다 진하게 못 함', async () => {
  const b = table(); await b.start()
  b.edit(b.id('1:3'), any({ opacity: 30 })); await wait(700)
  near(b.n('1:3').fills[0].opacity * 100, 30); assert.equal(b.n('1:3').opacity, 1); assert.equal(any(b.get('1:4')).opacity, 100)
  b.n('1:3').opacity = 0.5; b.f.poke(b.n('1:3'), ['opacity']); await wait(400); assert.equal(any(b.get('1:4')).opacity, 50)
  b.edit(b.id('1:4'), any({ opacity: 90 })); await wait(700)
  assert.equal(any(b.get('1:4')).opacity, 50); assert.match(b.said.join(), /투명도에 막혀/)
})
test('선 굵기 · 점선: 양쪽으로, 8 보다 굵은 선도 그대로', async () => {
  const b = table(); b.n('1:5').strokes = [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }]; b.n('1:5').strokeWeight = 12; await b.start()
  assert.equal(any(b.get('1:5')).strokeWidth, 12)
  b.edit(b.id('1:5'), any({ strokeWidth: 3, strokeStyle: 'dashed' })); await wait(700)
  assert.equal(b.n('1:5').strokeWeight, 3); assert.deepEqual(b.n('1:5').dashPattern, [8, 11]); await quiet(b)
  b.n('1:5').dashPattern = [1, 4]; b.f.poke(b.n('1:5'), ['dashPattern']); await wait(400); assert.equal(any(b.get('1:5')).strokeStyle, 'dotted')
  b.n('1:5').dashPattern = []; b.f.poke(b.n('1:5'), ['dashPattern']); await wait(400); assert.equal(any(b.get('1:5')).strokeStyle ?? 'solid', 'solid'); await quiet(b)
})
test('글 굵기 · 줄 간격: 양쪽으로 · 피그마에 그 굵기가 없으면 되돌리고 알림', async () => {
  const b = table(); await b.start()
  b.edit(b.id('1:6'), any({ fontFamily: 9, lineHeight: 1.6 })); await wait(700)
  assert.deepEqual(b.n('1:6').fontName, { family: 'Pretendard', style: 'Bold' }); assert.deepEqual(b.n('1:6').lineHeight, { unit: 'PERCENT', value: 160 }); await quiet(b)
  b.n('1:6').fontName = { family: 'Pretendard', style: 'Regular' }; b.n('1:6').lineHeight = { unit: 'PERCENT', value: 120 }; b.f.poke(b.n('1:6'), ['fontName', 'lineHeight']); await wait(400)
  assert.equal(any(b.get('1:6')).fontFamily, 2); assert.equal(any(b.get('1:6')).lineHeight, 1.2); await quiet(b)
  b.n('1:4').fontName = { family: '굵기없음', style: 'Regular' }; b.f.poke(b.n('1:4'), ['fontName']); await wait(300)
  b.edit(b.id('1:4'), any({ fontFamily: 9 })); await wait(700); assert.equal(any(b.get('1:4')).fontFamily, 2); assert.match(b.said.join(), /글꼴이 없는 글/)
})

test('돌리기: 피그마에서 돌린 것이 같은 자리 · 같은 각도로, 보드에서 돌린 것도 피그마로 (가운데가 그대로)', async () => {
  const b = table(); await b.start()
  const n = b.n('1:5'), [cx, cy] = nodeMid(n)
  b.edit(b.id('1:5'), any({ angle: Math.PI / 6 })); await wait(700)
  near(n.rotation, -30); { const [x, y] = nodeMid(n); near(x, cx); near(y, cy) } assert.deepEqual([n.width, n.height], [200, 80])
  near(any(b.get('1:5')).angle * 180 / Math.PI, 30); await quiet(b)
  // 피그마에서 더 돌림 (왼쪽 위가 축)
  n.rotation = 45; b.f.poke(n, ['rotation']); await wait(400)
  const e = b.get('1:5'), [x, y] = mid(e), [nx, ny] = nodeMid(n)
  near(any(e).angle * 180 / Math.PI, 315); near(x, nx); near(y, ny); assert.deepEqual([Math.round(e.width), Math.round(e.height)], [200, 80]); await quiet(b)
  // 돌린 채로 옮기고 늘림
  b.edit(e.id, { x: e.x + 50, y: e.y - 20, width: 260 }); await wait(700)
  { const m = b.get('1:5'), [x2, y2] = mid(m), [nx2, ny2] = nodeMid(n); near(x2, nx2); near(y2, ny2); near(n.width, 260); near(x2, x + 80) } await quiet(b)
  b.edit(e.id, any({ angle: 0 })); await wait(700); near(n.rotation, 0); near(b.get('1:5').width, 260); await quiet(b)
})
test('돌리기: 글은 맞춤 쪽 끝이 그대로 · 돌린 카드 안의 것도 제 각도로 보임', async () => {
  const b = table(); await b.start()
  for (const al of ['left', 'center', 'right'] as const) {
    b.n('1:6').rotation = 0; b.n('1:6').textAlignHorizontal = al.toUpperCase(); b.f.poke(b.n('1:6'), ['rotation']); await wait(400)
    const e = b.get('1:6'), [cx, cy] = mid(e)
    b.edit(e.id, any({ angle: 1, x: e.x + 30 })); await wait(700)
    near(b.n('1:6').rotation, -1 * 180 / Math.PI); const [x, y] = mid(b.get('1:6')); near(x, cx + 30, al); near(y, cy, al); await quiet(b)
  }
  b.n('1:3').rotation = -20; b.f.poke(b.n('1:3'), ['rotation']); await wait(400)
  for (const id of ['1:3', '1:5']) { const e = b.get(id), [x, y] = mid(e), [nx, ny] = nodeMid(b.n(id)); near(any(e).angle * 180 / Math.PI, 20); near(x, nx); near(y, ny) }
  await quiet(b)
})
test('돌리기: 카드와 안의 것을 함께 골라 돌려도 두 번 돌지 않음', async () => {
  const b = table(); await b.start()
  const turn = (id: string) => { const e = b.get(id), [x, y] = mid(e), [cx, cy] = mid(b.get('1:3')), a = Math.PI / 9, c = Math.cos(a), s = Math.sin(a), nx = cx + (x - cx) * c - (y - cy) * s, ny = cy + (x - cx) * s + (y - cy) * c; return { id: e.id, angle: a, x: nx - e.width / 2, y: ny - e.height / 2 } }
  const next = ['1:4', '1:5', '1:3'].map(turn)
  for (const { id, ...p } of next) b.edit(id, any(p))
  await wait(700)
  near(b.n('1:3').rotation, -20); near(b.n('1:5').rotation, 0); { const [x, y] = nodeMid(b.n('1:5')); near(x, next[1].x + 100); near(y, next[1].y + 40) } await quiet(b)
  assert.deepEqual(b.said, [])
})
test('돌린 것: 플러그인이 꺼져 서버 함수로 받아도(바깥 상자만 앎) 각도와 모양이 남음 · 옮긴 것은 따라감', async () => {
  const b = table(); b.n('1:5').rotation = -30; b.n('1:5').strokes = [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }]; b.n('1:5').strokeWeight = 12; b.n('1:5').dashPattern = [8, 20]; await b.start(); await wait(300)
  const one = server(b, b.els())
  assert.deepEqual([one.plan.stats.updated, one.plan.stats.kept], [0, 0]); assert.ok(one.plan.elements.every((e, i) => e === b.els()[i]))
  b.n('1:5').x += 60; b.n('1:5').fills = [{ type: 'SOLID', color: { r: 1, g: 0, b: 0 } }]
  const was = b.get('1:5'), now = any(server(b, b.els()).plan.elements.find(e => e.id === was.id))
  near(now.x, was.x + 60); near(now.angle, any(was).angle); assert.equal(now.backgroundColor, '#ff0000'); assert.equal(now.strokeWidth, 12); assert.equal(now.strokeStyle, 'dashed'); assert.equal(now.width, was.width)
  // 다시 플러그인으로 받아도 바뀌는 것이 없음
  assert.equal(handled(now, b.get('1:2'), true), false)
  // 보드에서 고친 것은 서버로 받을 때도 남고, '피그마 내용으로'를 고르면 돌린 채로 돌아옴 · 되돌리기도 됨
  const mine = b.els().map(e => (e.id === was.id ? { ...e, angle: 2, opacity: 10 } as LEl : e)), r = server(b, mine)
  assert.equal(r.plan.stats.kept, 1)
  const items = diffLink(mine, r.inc, 'L1test00'); assert.deepEqual(items[0].rows.map(v => v.what), ['색', '투명도', '각도', '자리'])
  const done = applyDiff(mine, r.inc, 'L1test00', items, new Set([was.id])), back = any(done.elements.find(e => e.id === was.id))
  near(back.angle * 180 / Math.PI, 30); assert.equal(back.opacity, 100); near(back.x, was.x + 60)
  assert.equal(any(undoDiff(done.elements, done.undo).elements.find(e => e.id === was.id)).angle, 2)
})

test('겹침 순서: 가장 긴 커지는 차례에서 벗어난 것만 옮겨진 것', () => {
  assert.deepEqual([...strays([1, 2, 3])], []); assert.deepEqual([...strays([2, 3, 4, 1])], [3]); assert.deepEqual([...strays([4, 1, 2, 3])], [0]); assert.deepEqual([...strays([])], [])
})
const topOrder = (b: T) => b.n('1:2').children!.map(c => c.id)
const boardOrder = (b: T, ids: string[]) => b.els().filter(e => !e.isDeleted && ids.some(i => e.id === b.id(i))).map(e => ids.find(i => b.id(i) === e.id))
const withThree = () => { const b = table(); for (const [i, c] of ['#110000', '#220000', '#330000'].entries()) b.n('1:2').appendChild(new Fake('RECTANGLE', { id: `3:${i + 1}`, x: 800 + i * 20, y: 800, width: 50, height: 50, fill: c })); return b }
test('겹침 순서: 보드에서 앞뒤를 바꾸면 피그마의 그 하나만 옮겨지고, 피그마에서 바꾸면 보드도 · 되울리지 않음', async () => {
  const b = withThree(); await b.start()
  const ids = ['3:1', '3:2', '3:3']; assert.deepEqual(boardOrder(b, ids), ids)
  const v = b.els().map(e => [e.id, e.version])
  b.shuffle(els => [...els.filter(e => e.id !== b.id('3:1')), els.find(e => e.id === b.id('3:1'))!]); await wait(700)
  assert.deepEqual(topOrder(b), ['1:3', '1:6', '3:2', '3:3', '3:1']); assert.deepEqual(boardOrder(b, ids), ['3:2', '3:3', '3:1']); await quiet(b)
  const same = b.els().filter(e => v.find(q => q[0] === e.id)![1] === e.version).length
  assert.equal(same, b.els().length - 1, '옮기지 않은 것은 그대로')
  const c = b.n('1:2').children!; c.unshift(c.splice(3, 1)[0]); b.f.poke(b.n('3:3'), ['parent']); await wait(400)
  assert.deepEqual(boardOrder(b, ['3:3', '1:3', '1:4', '3:2', '3:1']), ['3:3', '1:3', '1:4', '3:2', '3:1']); await quiet(b)
})
test('겹침 순서: 피그마에서 새로 끼워 넣은 것은 그 사이에 · 다른 묶음 안의 것 사이로는 못 가고 알림', async () => {
  const b = withThree(); await b.start()
  const n = new Fake('RECTANGLE', { id: '3:9', x: 810, y: 810, width: 30, height: 30, fill: '#990000' }); b.n('1:2').insertChild(3, n); b.f.poke(n, [], 'CREATE'); await wait(400)
  assert.deepEqual(boardOrder(b, ['3:1', '3:9', '3:2']), ['3:1', '3:9', '3:2']); await quiet(b)
  // 카드(1:3) 안의 글과 사각형 사이로
  b.shuffle(els => { const m = els.find(e => e.id === b.id('3:3'))!, rest = els.filter(e => e !== m), i = rest.findIndex(e => e.id === b.id('1:4')); return [...rest.slice(0, i + 1), m, ...rest.slice(i + 1)] }); await wait(700)
  assert.deepEqual(topOrder(b), ['1:3', '1:6', '3:1', '3:9', '3:2', '3:3']); assert.deepEqual(boardOrder(b, ['3:2', '3:3']), ['3:2', '3:3']); assert.match(b.said.join(), /앞뒤를 바꿀 수 없는 것 1개/); await quiet(b)
})
test('겹침 순서: 서버로 받아도 따라가고 · 이미 어긋나 있던 것은 건드리지도 보내지도 않음 · 잇기 전에 바꾼 것은 쥐고 있음', async () => {
  const b = withThree(); await b.start(); await wait(300)
  const c = b.n('1:2').children!; c.push(c.splice(2, 1)[0])
  const got = server(b, b.els()); assert.equal(got.plan.stats.updated, 1)
  assert.deepEqual(got.plan.elements.filter(e => e.id.includes('-3_')).map(e => e.id), ['3:2', '3:3', '3:1'].map(b.id)); assert.ok(server(b, got.plan.elements).plan.elements.every((e, i) => e === got.plan.elements[i]))
  // 표시가 없던 예전 보드: 새로 생긴 것이 맨 위에 붙어 있던 것
  const old = b.els().map(e => ({ ...e, customData: { fg: e.customData!.fg, fga: e.customData!.fga, fgr: e.customData!.fgr } }) as LEl), at = server(b, old).plan
  assert.deepEqual(at.elements.map(e => e.id), old.map(e => e.id)); assert.equal(at.stats.updated, 0); assert.equal(allRestacks(at.elements, 'fg-L1test00-').size, 0)
  b.s.again(); await wait(300); b.setFree(false); b.shuffle(els => [...els].sort((x, y) => Number(x.id === b.id('3:2')) - Number(y.id === b.id('3:2'))))
  any(b.s).reset(); b.setFree(true); b.s.again(); await wait(700)
  assert.equal(b.s.status.waiting, 1); const was = topOrder(b), items = b.s.differences()!; assert.deepEqual(items[0].rows.map(r => r.what), ['겹침 순서'])
  b.s.pull(items, new Set(items.map(i => i.id))); await wait(300); assert.equal(b.s.status.waiting, 0); assert.deepEqual(boardOrder(b, ['3:1', '3:2', '3:3']), was.slice(2))
  assert.equal(b.s.unpull(), 1); await wait(500); assert.equal(b.s.status.waiting, 1); assert.deepEqual(topOrder(b), was)
  b.s.push(); await wait(500); assert.equal(topOrder(b).at(-1), '3:2')
})

const made = (b: T, name: string) => b.page.findOne(n => n.name === name)!
test('마름모: 벡터로 만들어지고 다시 마름모로 · 돌리고 늘려도 · 양쪽에서 고쳐도', async () => {
  const b = table(); await b.start()
  b.add(box(b, 'dia', { type: 'diamond', width: 120, height: 90, angle: Math.PI / 4, backgroundColor: '#ffcc00', strokeColor: '#111111', strokeWidth: 3, roundness: null })); await wait(700)
  const n = made(b, '보드 마름모'), e = () => any(b.els().find(v => v.id === 'dia')); const [x0, y0] = mid(box(b, 'q', { width: 120, height: 90 }))
  assert.equal(n.net.vertices.length, 4); near(n.rotation, -45); { const [x, y] = nodeMid(n); near(x, x0); near(y, y0) }
  assert.equal(e().type, 'diamond'); near(e().angle * 180 / Math.PI, 45); await quiet(b)
  b.edit('dia', any({ width: 200, backgroundColor: '#00ff00' })); await wait(700); near(n.width, 200); assert.equal(n.fills[0].color.g, 1); assert.equal(e().type, 'diamond'); await quiet(b)
  n.strokeWeight = 6; n.x += 40; b.f.poke(n, ['strokeWeight', 'x']); await wait(400); assert.equal(e().strokeWidth, 6); { const [x, y] = mid(e()), [nx, ny] = nodeMid(n); near(x, nx); near(y, ny) } await quiet(b)
  // 서버로 받으면 그림으로 오지만 보드의 마름모는 그대로
  const s = server(b, b.els()).plan; assert.equal(s.elements.find(v => v.id === 'dia')!.type, 'diamond'); assert.equal(s.stats.updated, 0)
})
test('선과 화살표: 왼쪽 위로 그은 것 · 꺾은 것 · 둥근 것 · 돌린 것이 점 그대로 오감', async () => {
  const b = table(); await b.start()
  const f = b.get('1:2'), at = { x: f.x + 900, y: f.y + 700 }
  const line = (id: string, type: string, points: [number, number][], o = {}) => { const xs = points.map(p => p[0]), ys = points.map(p => p[1]); return box(b, id, { type, ...at, points, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys), strokeColor: '#123456', backgroundColor: 'transparent', strokeWidth: 2, roundness: null, startArrowhead: null, endArrowhead: type === 'arrow' ? 'arrow' : null, ...o }) }
  b.add(line('up', 'arrow', [[0, 0], [-200, -120]])); b.add(line('zig', 'line', [[0, 0], [80, -60], [160, 40], [90, 120]], { roundness: { type: 2 } })); b.add(line('plain', 'line', [[0, 0], [100, -50]])); b.add(line('two', 'arrow', [[0, 0], [50, 0], [50, 90]], { startArrowhead: 'triangle' }))
  await wait(900)
  const e = (id: string) => any(b.els().find(v => v.id === id))
  for (const [id, pts] of Object.entries({ up: [[0, 0], [-200, -120]], zig: [[0, 0], [80, -60], [160, 40], [90, 120]], plain: [[0, 0], [100, -50]], two: [[0, 0], [50, 0], [50, 90]] })) { near(e(id).x, at.x, id); near(e(id).y, at.y, id); e(id).points.forEach((p: number[], i: number) => { near(p[0], pts[i][0], id); near(p[1], pts[i][1], id) }) }
  assert.equal(e('zig').roundness.type, 2); assert.equal(e('two').startArrowhead, 'triangle'); assert.equal(e('up').endArrowhead, 'arrow'); await quiet(b)
  const nodes = b.n('1:2').children!.filter(c => c.type === 'VECTOR'); assert.equal(nodes.length, 4)
  // 점을 끌고 · 통째로 옮기고 · 돌림
  b.edit('two', any({ points: [[0, 0], [50, 0], [-30, 90]], width: 80, height: 90 })); b.edit('up', { x: at.x + 15 }); b.edit('plain', any({ angle: Math.PI / 2 })); await wait(900)
  near(e('two').points[2][0], -30); near(e('up').x, at.x + 15); near(e('up').points[1][0], -200)
  assert.equal(Number(e('plain').angle || 0), 0); near(e('plain').points[1][0], 50); near(e('plain').points[1][1], 100); await quiet(b)
  // 피그마에서 점을 끌면 보드의 점도
  const z = nodes[1]; z.net = { ...z.net, vertices: z.net.vertices.map((v: any, i: number) => (i === 2 ? { ...v, y: v.y + 30 } : v)) }; b.f.poke(z, ['vectorNetwork']); await wait(400); near(e('zig').points[2][1], 70); await quiet(b)
  const s = server(b, b.els()).plan; assert.deepEqual(s.stats.updated, 0); assert.equal(s.elements.find(v => v.id === 'up')!.type, 'arrow')
})
test('손그림: 윤곽선 벡터로 만들어지고 보드에는 손그림으로 남음 · 옮기고 색과 굵기를 바꿔도', async () => {
  const b = table(); await b.start()
  b.add(box(b, 'pen', { type: 'freedraw', width: 100, height: 60, points: [[0, 0], [50, 60], [100, 20]], pressures: [], simulatePressure: true, strokeColor: '#aa0000', strokeWidth: 4, opacity: 80 })); await wait(700)
  const n = made(b, '보드 손그림'), e = () => any(b.els().find(v => v.id === 'pen')), x = e().x
  assert.equal(n.width, 104); near(n.absoluteBoundingBox!.x, x - 2); near(n.opacity * 100, 80); assert.equal(e().type, 'freedraw'); assert.equal(e().points.length, 3); await quiet(b)
  b.edit('pen', any({ x: x + 40, strokeColor: '#0000ff', angle: 1 })); await wait(700); assert.equal(n.fills[0].color.b, 1); { const [a, c] = mid(e()), [nx, ny] = nodeMid(n); near(a, nx); near(c, ny) } await quiet(b)
  b.edit('pen', any({ strokeWidth: 8 })); await wait(700); assert.equal(e().strokeWidth, 8); await quiet(b)
  n.resize(208, n.height); b.f.poke(n, ['width']); await wait(400); near(e().width, 200); near(e().points[2][0], 200); await quiet(b)
  assert.equal(server(b, b.els()).plan.elements.find(v => v.id === 'pen')!.type, 'freedraw')
})
test('손그림 윤곽선: 꼴이 다른 것은 보내지 않고, 곡선이 부푼 곳까지 재서 왼쪽 위를 0 으로', () => {
  const e = { width: 10, height: 10 } as never
  assert.equal(drawNet(e, null), null); assert.equal(drawNet(e, 'M 0 0 L 5 5 Z'), null)
  const d = drawNet(e, 'M 0,0 Q 10,-20 20,0 L 0,0 Z')!; assert.equal(d.t, 10); assert.equal(d.h, 10); assert.equal(d.path, 'M 0 10 Q 10 -10 20 10 L 0 10 Z')
})
test('피그마에서 그린 벡터와 아이콘은 전처럼 그림으로', async () => {
  const b = table(), v = new Fake('VECTOR', { id: '4:1', x: 20, y: 20, stroke: '#000000' }); await v.setVectorNetworkAsync({ vertices: [{ x: 0, y: 0 }, { x: 40, y: 50 }], segments: [{ start: 0, end: 1 }], regions: [] })
  b.n('1:2').appendChild(v); await b.start(); await wait(300)
  assert.equal(b.get('4:1').type, 'image')
  b.edit(b.id('4:1'), any({ angle: 1 })); await wait(600); assert.equal(b.n('4:1').rotation, 0); assert.equal(b.s.status.only, 1)
})

test('이미 놓여 있던 것: 표시가 없어도 고친 것으로 보이지 않고, 달랐던 값은 그대로 · 잇기만 해서는 피그마를 고치지 않음', async () => {
  const b = table(); b.n('1:5').opacity = 0.5; b.n('1:5').strokes = [{ type: 'SOLID', color: { r: 0, g: 0, b: 0 } }]; b.n('1:5').dashPattern = [10, 5]; await b.start(); await wait(300)
  const old = b.els().map(e => { const { fg, fga, fgr } = e.customData as any; return { ...e, ...(e.id === b.id('1:5') ? { opacity: 90, strokeStyle: 'solid' } : {}), customData: { fg, ...(fga === undefined ? {} : { fga }), ...(fgr === undefined ? {} : { fgr }) } } as LEl })
  assert.ok(old.every(e => !handled(e, b.get('1:2'), true) || e.type === 'frame' || e.frameId !== b.id('1:2')))
  const before = JSON.stringify(readFrame(b.n('1:2')))
  b.shuffle(() => old); any(b.s).reset(); b.s.again(); await wait(700)
  assert.equal(b.s.status.waiting, 0); assert.equal(JSON.stringify(readFrame(b.n('1:2'))), before); assert.deepEqual(b.f.log, [])
  assert.equal(any(b.get('1:5')).opacity, 90); assert.equal(any(b.get('1:5')).strokeStyle, 'dashed'); await quiet(b)
  // 그 뒤에 사람이 바꾸면 그때는 감
  b.edit(b.id('1:5'), any({ opacity: 30 })); await wait(700); near(b.n('1:5').opacity * 100, 30)
})
test('예전 플러그인(판 2): 새로 오가게 된 것은 보내지 않고 알림 · 전부터 되던 것은 그대로', async () => {
  const b = table({ v: 2 }); await b.start(); assert.equal(b.s.status.old, true)
  b.edit(b.id('1:5'), any({ angle: 1 })); b.edit(b.id('1:6'), any({ opacity: 20 })); b.add(box(b, 'dia', { type: 'diamond' })); b.edit(b.id('1:4'), { text: '글은 감' }); await wait(700)
  assert.equal(b.n('1:5').rotation, 0); assert.equal(b.n('1:6').opacity, 1); assert.equal(b.n('1:4').characters, '글은 감'); assert.equal(b.s.status.only, 3)
})
test('돌려 놓은 프레임 밖 · 뒤집은 것은 까닭을 돌려주고 그대로 둠', async () => {
  const { f, n } = setup(); n('1:3').locked = true
  const why = async (op: any) => (await applyOps(f, [{ t: 'set', el: 'e', id: '1:5', frame: '1:2', ...op }], new Set(['1:2']))).ack.no[0]?.why
  assert.equal(await why({ deg: 10, px: 0, py: 0 }), 'lock'); assert.equal(await why({ z: { over: null, under: '1:4' } }), 'lock'); n('1:3').locked = false
  n('1:3').layoutMode = 'VERTICAL'; assert.equal(await why({ deg: 10, px: 0, py: 0 }), 'auto'); assert.equal(await why({ z: { over: null, under: '1:4' } }), 'auto'); assert.equal(n('1:5').rotation, 0)
})
