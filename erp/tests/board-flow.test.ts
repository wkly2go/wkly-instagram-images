import { test } from 'node:test'
import assert from 'node:assert/strict'
import { autoBoxOf, autoOf, canWrap, reflow, setAuto, unwrapAuto, wrapAuto } from '../src/lib/boardFlow.ts'
import type { PEl } from '../src/lib/boardProps.ts'
const el = (id: string, x: number, y: number, width: number, height: number, o: Partial<PEl> = {}): PEl => ({ id, type: 'rectangle', x, y, width, height, version: 1, versionNonce: 1, groupIds: [], frameId: null, ...o })
const box0 = () => el('box', 0, 0, 1, 1, { backgroundColor: 'transparent', strokeColor: 'transparent' })
const at = (els: readonly PEl[], id: string) => { const e = els.find(v => v.id === id)!; return [e.x, e.y, e.width, e.height] }
const three = () => wrapAuto([el('a', 100, 100, 200, 40), el('b', 100, 150, 100, 40), el('c', 100, 200, 300, 40)], ['a', 'b', 'c'], box0(), 'g1', 1)

test('묶으면 지금 놓인 방향과 간격을 그대로 씀', () => {
  const e = three()
  assert.deepEqual(autoOf(e.find(v => v.id === 'box')!), { d: 'v', g: 10, p: 24, a: 'start', o: ['a', 'b', 'c'] })
  assert.deepEqual(at(e, 'box'), [76, 76, 348, 188])
  assert.deepEqual(at(e, 'b'), [100, 150, 100, 40])
  assert.equal(reflow(e), e)
})
test('커지거나 지우면 뒤엣것이 따라오고 상자도 맞춤', () => {
  let e = three().map(v => (v.id === 'a' ? { ...v, height: 100, width: 500 } : v))
  let r = reflow(e)
  assert.deepEqual(at(r, 'b'), [100, 210, 100, 40]); assert.deepEqual(at(r, 'c'), [100, 260, 300, 40]); assert.deepEqual(at(r, 'box'), [76, 76, 548, 248])
  e = three().map(v => (v.id === 'b' ? { ...v, isDeleted: true } : v)); r = reflow(e)
  assert.deepEqual(at(r, 'c'), [100, 150, 300, 40]); assert.equal(reflow(r), r)
})
test('많이 커진 것도 순서는 그대로 (자리가 뒤집혀도 적어 둔 차례)', () => {
  const r = reflow(three().map(v => (v.id === 'a' ? { ...v, height: 900, y: 180 } : v)))
  assert.ok(at(r, 'a')[1] < at(r, 'b')[1] && at(r, 'b')[1] < at(r, 'c')[1])
})
test('끌어서 순서 바꾸기 · 밖으로 빼기 · 안으로 넣기', () => {
  let r = reflow(three().map(v => (v.id === 'a' ? { ...v, y: 178 } : v)), new Set(['a']))
  assert.deepEqual(['b', 'a', 'c'].map(k => at(r, k)[1]), [100, 150, 200])
  r = reflow(three().map(v => (v.id === 'b' ? { ...v, x: 900 } : v)), new Set(['b']))
  assert.deepEqual(r.find(v => v.id === 'b')!.groupIds, []); assert.equal(at(r, 'b')[0], 900); assert.equal(at(r, 'c')[1], 150)
  r = reflow([...three(), el('n', 120, 145, 60, 20), el('n2', 0, 0, 9, 9, { type: 'text', containerId: 'n' })], new Set(['n']))
  assert.deepEqual(r.find(v => v.id === 'n')!.groupIds, ['g1']); assert.deepEqual(r.find(v => v.id === 'n2')!.groupIds, ['g1'])
  assert.deepEqual(['a', 'n', 'b', 'c'].map(k => at(r, k)[1]), [100, 150, 180, 230])
})
test('상자째 옮기면 그대로 · 상자보다 큰 것은 넣지 않음', () => {
  const e = three().map(v => ({ ...v, x: v.x + 500 }))
  assert.equal(reflow(e, new Set(e.map(v => v.id))), e)
  const big = [...three(), el('big', 0, 0, 500, 400)]
  assert.equal(reflow(big, new Set(['big'])), big)
})
test('방향을 바꿔도 순서를 지키고 맞춤 · 여백이 먹음', () => {
  let r = setAuto(three(), 'box', { d: 'h', g: 20, p: 10, a: 'center' })
  assert.deepEqual(at(r, 'box'), [76, 76, 660, 60]); assert.deepEqual(['a', 'b', 'c'].map(k => at(r, k)[0]), [86, 306, 426])
  r = setAuto(r, 'box', { d: 'v' })
  assert.deepEqual(at(r, 'b').slice(0, 2), [186, 146])
})
test('상자 안의 상자: 안쪽이 커지면 바깥도', () => {
  let e = wrapAuto([...three(), el('d', 100, 400, 50, 50)], ['a', 'b', 'c', 'box', 'd'], { ...box0(), id: 'out' }, 'g2', 1)
  assert.equal(autoBoxOf(e, ['a'])!.id, 'box'); assert.equal(autoBoxOf(e, ['a', 'd'])!.id, 'out')
  const was = at(e, 'd')[1], h = at(e, 'out')[3]
  e = reflow(e.map(v => (v.id === 'b' ? { ...v, height: 140 } : v)))
  assert.equal(at(e, 'd')[1], was + 100); assert.equal(at(e, 'out')[3], h + 100); assert.equal(reflow(e), e)
})
test('숨긴 것 · 잇는 화살표는 세지 않음 · 하나만 고르면 묶지 않음 · 풀기', () => {
  const e = three().map(v => (v.id === 'b' ? { ...v, customData: { hidden: [100, false] } } : v))
  assert.equal(at(reflow([...e, el('w', 0, 0, 900, 900, { type: 'arrow', groupIds: ['g1'], startBinding: { elementId: 'a' } })]), 'c')[1], 150)
  assert.equal(canWrap(three(), ['a', 'b']), false)
  const u = unwrapAuto(three(), 'box')
  assert.ok(u.find(v => v.id === 'box')!.isDeleted); assert.deepEqual(u.find(v => v.id === 'a')!.groupIds, [])
})
test('끌어 바꾼 순서를 되돌리면 처음 순서로', () => {
  const e = three(), raw = e.map(v => (v.id === 'c' ? { ...v, y: 90 } : v)), done = reflow(raw, new Set(['c']))
  assert.deepEqual(autoOf(done.find(v => v.id === 'box')!)!.o, ['c', 'a', 'b'])
  const back = reflow(raw) // 되돌리기 한 번: 끌어 놓은 자리 + 예전 차례
  for (const k of ['a', 'b', 'c', 'box']) assert.deepEqual(at(back, k), at(e, k))
})
test('한 묶음에 상자가 둘이면 하나만 남기고 더 커지지 않음', () => {
  const left = three().map(v => ({ ...v, groupIds: [] }))
  const again = wrapAuto(left, left.map(v => v.id), { ...box0(), id: 'box2' }, 'g9', 1)
  assert.equal(again.filter(v => autoOf(v)).length, 1); assert.equal(reflow(again), again)
  const twin = reflow([...three(), { ...three().find(v => v.id === 'box')!, id: 'copy', x: 300 }])
  assert.equal(twin.filter(v => autoOf(v)).length, 1); assert.equal(reflow(twin), twin)
})
test('안쪽 상자에서 하나만 끌어내면 안쪽 상자는 그대로 남음', () => {
  const e = wrapAuto([...three(), el('d', 100, 400, 50, 50)], ['a', 'b', 'c', 'box', 'd'], { ...box0(), id: 'out' }, 'g2', 1)
  const r = reflow(e.map(v => (v.id === 'b' ? { ...v, x: 2000 } : v)), new Set(['b'])), g = (k: string) => r.find(v => v.id === k)!.groupIds
  assert.deepEqual(g('b'), []); assert.deepEqual(g('a'), ['g1', 'g2']); assert.deepEqual(g('box'), ['g1', 'g2']); assert.equal(reflow(r), r)
})
test('들어온 것은 상자보다 위 · 잇는 화살표는 도형을 따라감', () => {
  const r = reflow([el('n', 120, 145, 60, 20), ...three()], new Set(['n']))
  assert.ok(r.findIndex(v => v.id === 'n') > r.findIndex(v => v.id === 'c'))
  const w = (o: Partial<PEl>) => el('w', 200, 160, 0, 60, { type: 'arrow', points: [[0, 0], [0, 60]], ...o })
  const grow = [...three().map(v => (v.id === 'a' ? { ...v, height: 100 } : v)), w({ startBinding: { elementId: 'b' }, endBinding: { elementId: 'c' } }), el('lab', 200, 180, 20, 10, { type: 'text', containerId: 'w' })]
  let q = reflow(grow); assert.deepEqual(at(q, 'w'), [200, 220, 0, 60]); assert.deepEqual(at(q, 'lab').slice(0, 2), [200, 240]); assert.equal(reflow(q), q)
  q = reflow([...grow.slice(0, -2), w({ endBinding: { elementId: 'c' } })]); assert.deepEqual(at(q, 'w'), [200, 160, 0, 120]); assert.deepEqual(q.find(v => v.id === 'w')!.points, [[0, 0], [0, 120]])
})
