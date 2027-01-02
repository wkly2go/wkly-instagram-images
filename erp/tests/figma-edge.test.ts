// 피그마 ↔ 보드: 끝없이 주고받거나, 누르지 않은 것이 보내지거나, 되돌아가던 경우들 (2027-01-02 검토에서 나온 것)
import test from 'node:test'
import assert from 'node:assert/strict'
import { Fake } from './fake-figma.ts'
import { closeTables, table, wait } from './figma-table.ts'
import { applyOps } from '../figma-plugin/write.ts'
import { readFrame } from '../figma-plugin/read.ts'
import { pickLead, PLUGIN_V, BOARD_V, type BoardSeen } from '../src/lib/figmaBridge.ts'
import { allRestacks, holdSpots, movedAgain } from '../src/lib/figmaOrder.ts'
import { chainUndo } from '../src/lib/figmaDiff.ts'
import { ownFont } from '../src/lib/figmaLook.ts'
import { figmaToSkeleton } from '../src/lib/figmaToBoard.ts'
import type { LEl } from '../src/lib/figmaLink.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
type T = ReturnType<typeof table>
test.afterEach(closeTables)
const any = (v: unknown) => v as any
/** 피그마로 보낸 일을 적음 · 12번이 넘으면 끊음 (끝없이 이어지면 시험이 멈추지 않게) */
const spy = (b: T) => { const log: any[] = []; let n = 0; const hear = b.side.hear.bind(b.side); any(b.side).hear = (m: any) => { if (m.t === 'ops') { if (++n > 12) return Promise.resolve(); log.push(...m.ops) } return hear(m) }; return log }
const box = (b: T, id: string, o: Record<string, unknown> = {}) => ({ ...b.get('1:5'), id, x: b.get('1:5').x + 700, y: b.get('1:5').y + 300, customData: null, index: null, ...o }) as unknown as LEl
const pen = (b: T) => box(b, 'pen', { type: 'freedraw', width: 100, height: 60, points: [[0, 0], [50, 60], [100, 20]], pressures: [], simulatePressure: true, strokeColor: '#aa0000', strokeWidth: 4 })
const at = (b: T, id: string) => b.els().find(e => e.id === id)!
const penNode = (b: T) => b.page.findOne(n => n.name === '보드 손그림')
const more = (b: T, n = 3) => { for (let i = 1; i <= n; i++) b.n('1:2').appendChild(new Fake('RECTANGLE', { id: `3:${i}`, x: 800 + i * 20, y: 800, width: 50, height: 50, fill: '#110000' })); return b }
const figmaOrder = (b: T, frame = '1:2') => b.n(frame).children!.map(c => c.id)
const boardOrder = (b: T, frame = '1:2') => b.els().filter(e => !e.isDeleted && e.frameId === b.id(frame)).map(e => e.id.slice(b.id('').length).replace('_', ':'))
/** 하나를 다른 것 바로 위로 (over 가 없으면 맨 아래로) */
const above = (b: T, id: string, over: string | null) => b.shuffle(els => { const m = els.find(e => e.id === b.id(id))!, r = els.filter(e => e !== m), i = over ? r.findIndex(e => e.id === b.id(over)) + 1 : 0; return [...r.slice(0, i), m, ...r.slice(i)] })
/** 잇기 전에 보드에서 앞뒤를 바꿔 둔 것처럼 */
const before = async (b: T, fn: () => void) => { b.setFree(false); fn(); any(b.s).reset(); b.setFree(true); b.s.again(); await wait(700) }

test('다른 슬라이드로 끌어다 놓은 것: 끝없이 보내지 않음 · 사진도 · 되가져오면 그대로', async () => {
  const b = more(table()), pic = new Fake('RECTANGLE', { id: '4:1', x: 900, y: 20, width: 100, height: 100 }); pic.fills = [{ type: 'IMAGE', imageHash: 'a', visible: true }]; b.n('1:2').appendChild(pic)
  await b.start(); await wait(300)
  const log = spy(b), f = b.get('1:10'), was = JSON.stringify(readFrame(b.n('1:2')).els), home = { ...b.get('1:5') }
  for (const id of ['1:5', '4:1']) b.edit(b.id(id), { frameId: f.id, x: f.x + 300, y: f.y + 300 })
  await wait(1200)
  assert.deepEqual(log, []); assert.equal(JSON.stringify(readFrame(b.n('1:2')).els), was); assert.equal(b.get('1:5').frameId, f.id); assert.equal(b.s.status.only, 2)
  // 남은 것의 앞뒤를 바꾸면 그것만, 옮겨 간 것을 이웃으로 삼지 않고
  above(b, '3:1', '3:3'); await wait(700); assert.equal(log.length, 1); assert.equal(log[0].id, '3:1'); assert.equal(log[0].z.over, '3:3')
  b.edit(b.id('1:5'), { frameId: home.frameId, x: home.x, y: home.y }); await wait(700); assert.equal(log.length, 1); assert.equal(b.s.status.only, 1)
})
test('피그마에서 다른 슬라이드로 옮긴 것: 보드도 그 자리 그 차례로 가고, 보드의 차례를 되보내지 않음', async () => {
  const b = more(table()); await b.start(); const log = spy(b)
  for (const [id, i] of [['3:1', 0], ['3:3', 0], ['1:6', 1]] as const) { const n = b.n(id); b.n('1:10').insertChild(i, n); b.f.poke(n, ['parent']); await wait(500); assert.deepEqual(boardOrder(b, '1:10'), figmaOrder(b, '1:10')) }
  assert.deepEqual(log, []); assert.deepEqual(boardOrder(b, '1:10'), ['3:3', '1:6', '3:1', '1:11']); assert.deepEqual(boardOrder(b).filter(i => i[0] === '3'), ['3:2'])
})
test('바탕색이 있는 슬라이드에서 맨 뒤로 보내기: 피그마의 맨 아래로 가고 보드에서는 바탕 바로 위에', async () => {
  const b = more(table(), 2); b.n('1:2').fills = [{ type: 'SOLID', color: { r: 0.9, g: 0.9, b: 0.5 } }]; await b.start(); const log = spy(b)
  above(b, '3:2', null); await wait(900)
  assert.deepEqual(b.said, []); assert.equal(log.length, 1); assert.deepEqual(figmaOrder(b), ['3:2', '1:3', '1:6', '3:1']); assert.deepEqual(boardOrder(b).slice(0, 2), ['1:2_bg', '3:2'])
  // 이미 맨 아래인 것을 바탕 아래로 보내도 바탕 위로 돌아옴
  above(b, '3:2', null); await wait(900); assert.deepEqual(boardOrder(b).slice(0, 2), ['1:2_bg', '3:2']); assert.deepEqual(b.said, []); assert.equal(figmaOrder(b)[0], '3:2')
  // 슬라이드에 그것 하나뿐일 때도 바탕을 옮기려 하지 않음
  const c = table(); c.n('1:10').fills = [{ type: 'SOLID', color: { r: 0.2, g: 0.9, b: 0.5 } }]; await c.start(); const ops = spy(c)
  above(c, '1:11', null); await wait(900); assert.ok(ops.every(o => o.id === '1:11')); assert.ok(ops.length <= 1); assert.deepEqual(boardOrder(c, '1:10'), ['1:10_bg', '1:11']); assert.deepEqual(c.said, [])
  // 바탕을 아래 것으로 적어 보낸 말도 맨 아래로 알아들음
  const r = await applyOps(b.f, [{ t: 'set', el: 'e', id: '3:1', frame: '1:2', z: { over: null, under: '1:2:bg' } }], new Set(['1:2'])); assert.deepEqual(r.ack.no, []); assert.equal(figmaOrder(b)[0], '3:1')
})
test('잇기 전에 바꿔 둔 앞뒤: 이웃을 지우거나 피그마가 끼워 넣어도 저절로 보내지 않음 · 그것을 또 옮기면 보냄', async () => {
  const b = more(table(), 4); await b.start(); await before(b, () => above(b, '3:1', '3:3'))
  const log = spy(b); assert.equal(b.s.status.waiting, 1); const was = figmaOrder(b)
  b.edit(b.id('3:4'), { isDeleted: true }); await wait(700); assert.deepEqual(log.map(o => o.t), ['hide']); assert.deepEqual(figmaOrder(b), was); assert.equal(b.s.status.waiting, 1)
  b.edit(b.id('3:3'), { isDeleted: true }); await wait(700); assert.ok(log.every(o => o.t === 'hide')); assert.equal(b.s.status.waiting, 1)
  const n = new Fake('RECTANGLE', { id: '3:9', x: 1, y: 1, width: 30, height: 30, fill: '#990000' }); b.n('1:2').insertChild(3, n); b.f.poke(n, [], 'CREATE'); await wait(700)
  assert.deepEqual(log.filter(o => o.t !== 'hide'), []); assert.equal(b.s.status.waiting, 1)
  // 다른 것을 옮기면 그것만
  log.length = 0; above(b, '1:6', '3:2'); await wait(700); assert.deepEqual(log.map(o => o.id), ['1:6']); assert.equal(b.s.status.waiting, 1)
  const items = b.s.differences()!; assert.deepEqual(items.map(i => i.id), [b.id('3:1')]); assert.deepEqual(items[0].rows.map(r => r.what), ['겹침 순서'])
  // 쥐고 있던 것을 사람이 또 옮김
  log.length = 0; above(b, '3:1', '1:3'); await wait(700); assert.equal(b.s.status.waiting, 0); assert.deepEqual(boardOrder(b).filter(i => !['1:4', '1:5'].includes(i)), figmaOrder(b).filter(i => b.n(i).visible))
})
test('잇기 전에 바꿔 둔 앞뒤: 피그마로 보내기 · 피그마 내용으로 · 되돌리기', async () => {
  const b = more(table(), 2); await b.start(); await before(b, () => above(b, '3:1', '3:2')); const log = spy(b), was = figmaOrder(b)
  const items = b.s.differences()!; assert.equal(items.length, 1)
  assert.equal(b.s.pull(items, new Set(items.map(i => i.id))), true); await wait(400); assert.deepEqual(boardOrder(b).filter(i => i[0] === '3'), ['3:1', '3:2']); assert.equal(b.s.status.waiting, 0)
  assert.equal(b.s.unpull(), 1); await wait(500); assert.deepEqual(boardOrder(b).filter(i => i[0] === '3'), ['3:2', '3:1']); assert.equal(b.s.status.waiting, 1); assert.deepEqual(log, []); assert.deepEqual(figmaOrder(b), was)
  b.s.push(); await wait(700); assert.equal(b.s.status.waiting, 0); assert.deepEqual(figmaOrder(b).filter(i => i[0] === '3'), ['3:2', '3:1'])
})
test('쥐고 있는 앞뒤: 편집기의 순서 값이 있으면 누가 움직였는지 그것으로 가림', () => {
  const P = 'fg-L1-', el = (n: string, z: number, index: string) => ({ id: P + n, type: 'rectangle', x: 0, y: 0, width: 1, height: 1, version: 1, frameId: 'f', index, customData: { fgz: z, fgzf: 'f' } }) as unknown as LEl
  const b = el('b', 2, 'a0'), a = el('a', 1, 'a1'), c = el('c', 3, 'a2'), held = holdSpots([b, a, c], P, [P + 'a'])
  assert.deepEqual(movedAgain([b, a, c], P, held), [])
  assert.deepEqual(movedAgain([b, c], P, held), []); assert.deepEqual(movedAgain([a, c], P, held), [])
  // 이웃(c)이 아래로 내려온 것 / 쥐고 있던 것(a)이 위로 올라간 것
  assert.deepEqual(movedAgain([b, { ...c, index: 'a0V' } as LEl, a], P, held), []); assert.deepEqual(movedAgain([b, c, { ...a, index: 'a3' } as LEl], P, held), [P + 'a'])
  // 쥐고 있는 것은 견주는 데서 빠져, 이웃이 대신 '옮긴 것'이 되지 않음
  assert.deepEqual([...allRestacks([b, a], P, undefined, held).values()].map(r => [r.id, r.held]), [[P + 'a', true]]); assert.deepEqual([...allRestacks([b, a, c], P, undefined, held).values()].map(r => r.id), [P + 'a'])
})
test('지웠다 되살렸다 다시 지우면 피그마도 그때마다 따라감 (도형 · 손그림)', async () => {
  const b = table(); await b.start(); b.add(pen(b)); await wait(700)
  for (const gone of [true, false, true, false]) {
    b.edit(b.id('1:5'), { isDeleted: gone }); b.edit('pen', { isDeleted: gone }); await wait(700)
    assert.equal(b.n('1:5').visible, !gone); assert.equal(!!penNode(b), !gone); assert.equal(b.get('1:5').isDeleted, gone); assert.equal(at(b, 'pen').isDeleted, gone)
  }
  assert.equal(at(b, 'pen').type, 'freedraw'); assert.deepEqual(b.said, [])
})
test('손그림: 피그마에서 잠근 것을 지우면 한 번만 알리고 되살아남 · 피그마에서 숨겼다 보이면 돌아옴', async () => {
  const b = table(); await b.start(); b.add(pen(b)); await wait(700); const log = spy(b), n = penNode(b)!
  n.locked = true; b.edit('pen', { isDeleted: true }); await wait(1200)
  assert.equal(log.length, 1); assert.equal(b.said.length, 1); assert.match(b.said[0], /잠가 둔 것/); assert.equal(at(b, 'pen').isDeleted, false)
  n.locked = false; n.visible = false; b.f.poke(n, ['visible']); await wait(400); assert.equal(at(b, 'pen').isDeleted, true)
  n.visible = true; b.f.poke(n, ['visible']); await wait(700); const e = any(at(b, 'pen'))
  assert.equal(e.isDeleted, false); assert.equal(e.type, 'freedraw'); assert.deepEqual(e.points, [[0, 0], [50, 60], [100, 20]]); assert.equal(e.simulatePressure, true); assert.equal(e.customData.fgGone, undefined); assert.equal(log.length, 1)
})
test('손그림을 피그마에서 받을 때 보드의 것에서는 점과 그리는 모양만 이어 감', () => {
  const els = [{ id: '1:2', kind: 'frame', x: 0, y: 0, w: 500, h: 500, name: 'f' }, { id: '5:1', kind: 'raster', frame: '1:2', x: 10, y: 10, w: 100, h: 60, more: { form: 'draw', box: [10, 10, 100, 60], stroke: '#00ff00', sw: 3 } }]
  const old = { id: 'pen', type: 'freedraw', width: 100, height: 60, points: [[0, 0], [100, 60]], pressures: [0.5, 0.7], roughness: 1, isDeleted: true, version: 9, index: 'a7', frameId: '다른 슬라이드', opacity: 20, customData: { fgGone: true, fgz: 4, fgAs: { as: 'x', el: 'pen' } } }
  const e = any(figmaToSkeleton({ frames: [{ id: '1:2', els: any(els), truncated: false }], images: {}, skipped: 0 }, { x: 0, y: 0 }, 'L1', { keepDraw: () => old }).skeleton[0])
  assert.deepEqual([e.isDeleted, e.index, e.opacity, e.strokeColor, e.strokeWidth, e.roughness, e.frameId], [false, null, 100, '#00ff00', 3, 1, undefined]); assert.deepEqual(e.pressures, [0.5, 0.7]); assert.deepEqual(Object.keys(e.customData), ['fgp'])
})
test('자동 배치 안의 돌린 글: 글만 고친 것은 들어가고, 되돌렸다고 알리지 않음 · 옮긴 것은 까닭을 알림', async () => {
  const b = table(); b.n('1:3').layoutMode = 'VERTICAL'; b.n('1:4').rotation = -10; await b.start()
  b.edit(b.id('1:4'), { text: '바뀐 글' }); await wait(700); assert.equal(b.n('1:4').characters, '바뀐 글'); assert.equal(b.get('1:4').text, '바뀐 글'); assert.deepEqual(b.said, [])
  b.edit(b.id('1:4'), { x: b.get('1:4').x + 40 }); await wait(700); assert.equal(b.said.length, 1); assert.match(b.said[0], /자동 배치/)
})
test('돌려 놓은 카드 안에서 바로 서 있는 것: 옮기고 늘리면 그만큼만 바뀜 (가운데 맞춤 글도)', async () => {
  const b = table(); b.n('1:3').rotation = -20; b.n('1:5').rotation = 20; b.n('1:4').rotation = 20; b.n('1:4').textAlignHorizontal = 'CENTER'; await b.start(); const log = spy(b)
  for (const id of ['1:5', '1:4']) {
    const e = b.get(id), n = b.n(id).absoluteBoundingBox!
    b.edit(e.id, { x: e.x + 30, y: e.y - 12 }); await wait(700)
    const m = b.n(id).absoluteBoundingBox!; assert.ok(Math.abs(m.x - n.x - 30) < 1 && Math.abs(m.y - n.y + 12) < 1, id); assert.ok(Math.abs(b.get(id).x - e.x - 30) < 1.5, id)
  }
  const e = b.get('1:5'); b.edit(e.id, { width: 260 }); await wait(700); assert.equal(Math.round(b.n('1:5').width), 260); assert.ok(Math.abs(b.get('1:5').x - e.x) <= 1)
  assert.deepEqual(b.said, []); assert.equal(log.length, 3); assert.equal(Math.round(b.n('1:3').rotation), -20)
})
test('손글씨 · Nunito · 코드 글꼴: 피그마로 보내지 않고 보드에 남음 · 피그마에서 그 글이 바뀌어도', async () => {
  const b = table(); await b.start(); const log = spy(b), font = JSON.stringify(b.n('1:6').fontName)
  for (const [f, lh] of [[5, 1.25], [6, 1.35], [8, 1.25]]) { b.edit(b.id('1:6'), any({ fontFamily: f, lineHeight: lh })); await wait(500); assert.equal(any(b.get('1:6')).fontFamily, f) }
  assert.deepEqual(log, []); assert.deepEqual([b.s.status.waiting, b.s.status.only], [0, 0])
  b.n('1:6').characters = '피그마에서 고친 글'; b.f.poke(b.n('1:6'), ['characters']); await wait(400); assert.equal(b.get('1:6').text, '피그마에서 고친 글'); assert.equal(any(b.get('1:6')).fontFamily, 8)
  b.edit(b.id('1:6'), { strokeColor: '#ff0000' }); await wait(700); assert.equal(log.length, 1); assert.deepEqual([log[0].fill, log[0].bold, log[0].face, log[0].lh], ['#ff0000', undefined, undefined, undefined]); assert.equal(any(b.get('1:6')).fontFamily, 8); assert.equal(JSON.stringify(b.n('1:6').fontName), font)
  // 피그마에 있는 글꼴로 돌아오면 다시 오감
  b.edit(b.id('1:6'), any({ fontFamily: 9 })); await wait(700); assert.match(b.n('1:6').fontName.style, /Bold/); assert.deepEqual(b.said, [])
  assert.equal(ownFont(any({ type: 'text', fontFamily: 7 })), null); assert.deepEqual(ownFont(any({ type: 'text', fontFamily: 5, lineHeight: 2 })), { fontFamily: 5 })
})
test('보내지 않은 것으로 센 것은 모두 차이 목록에도 보임 (줄 간격 자동 · 글꼴 · 조금만 바꾼 값)', async () => {
  const b = more(table()); await b.start()
  const change: [string, Record<string, unknown>][] = [['1:6', { lineHeight: 1.7 }], ['1:4', { fontFamily: 9 }], ['3:1', { angle: 0.3 * Math.PI / 180 }], ['3:2', { opacity: 99 }], ['3:3', { strokeColor: '#00aa00' }], ['1:11', { fontSize: 30.3 }], ['1:5', { roundness: { type: 3, value: 6 } }]]
  await before(b, () => { for (const [id, p] of change) b.edit(b.id(id), any(p)) })
  assert.equal(b.s.status.waiting, change.length)
  const items = b.s.differences()!; assert.deepEqual(items.map(i => i.id).sort(), change.map(([id]) => b.id(id)).sort()); assert.ok(items.every(i => i.rows.length))
  assert.deepEqual(items.find(i => i.id === b.id('1:6'))!.rows, [{ what: '줄 간격', board: '170%', figma: '자동' }])
  // 피그마 내용으로: 맞췄던 값으로 돌아오고, 두 번에 나눠 덮었으면 되돌리기도 두 번 모두
  const was = (id: string) => any(b.get(id)), part = (ids: string[]) => { const d = b.s.differences()!; assert.equal(b.s.pull(d, new Set(ids.map(i => b.id(i)))), true); return () => b.s.unpull() }
  const one = part(['1:6']); await wait(300); assert.equal(was('1:6').lineHeight, 1.2); const two = part(['3:2', '3:3']); await wait(300); assert.equal(was('3:2').opacity, 100); assert.equal(b.s.status.waiting, change.length - 3)
  assert.equal(chainUndo(two, one)(), 3); await wait(300); assert.deepEqual([was('1:6').lineHeight, was('3:2').opacity, was('3:3').strokeColor], [1.7, 99, '#00aa00']); assert.equal(b.s.status.waiting, change.length); assert.equal(b.s.unpull(), 0)
})
test('주고받을 보드 화면 고르기: 예전 화면은 고르지 않고, 보고 있는 화면으로 옮겨 감', () => {
  const B = (o: Record<string, [boolean, number]>) => new Map(Object.entries(o).map(([k, [focus, v]]) => [k, { focus, v } as BoardSeen]))
  assert.equal(pickLead(B({ old: [true, 1] }), null, 'old'), null); assert.equal(pickLead(B({ old: [true, 1] }), 'old'), null)
  assert.equal(pickLead(B({ old: [true, 1], now: [false, BOARD_V] }), 'now', 'old'), 'now'); assert.equal(pickLead(B({ old: [true, 1], now: [false, BOARD_V] }), 'old'), 'now')
  assert.equal(pickLead(B({ a: [false, 3], b: [true, 3] }), 'a', 'b'), 'b'); assert.equal(pickLead(B({ a: [true, 3], b: [true, 3] }), 'a', 'b'), 'a'); assert.equal(pickLead(B({ a: [true, 3] }), 'gone'), 'a')
  assert.ok(BOARD_V >= 3 && PLUGIN_V >= 3)
})
