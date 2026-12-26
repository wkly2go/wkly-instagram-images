import assert from 'node:assert/strict'
import test from 'node:test'
import { layerGroups, layerLabel, moveLayer, renameLayer, setLocked, type YEl } from '../src/lib/boardLayers.ts'
import { angleOf, gapOf, rotateTo, stack, type PEl } from '../src/lib/boardProps.ts'

const el = (id: string, o: Partial<YEl> = {}): YEl => ({ id, type: 'rectangle', x: 0, y: 0, width: 100, height: 50, version: 1, ...o })
const scene: YEl[] = [
  el('bg', { frameId: 'f1', customData: { frameBg: true } }),
  el('f1', { type: 'frame', name: '표지', x: 0, y: 0, width: 800, height: 600 }),
  el('a', { frameId: 'f1' }),
  el('box', { frameId: 'f1' }),
  el('boxText', { type: 'text', text: '단추', containerId: 'box', frameId: 'f1' }),
  el('t', { type: 'text', text: '아주 긴 제목이 들어 있는 글 상자입니다 그래서 줄여서 보여 줍니다\n둘째 줄', frameId: 'f1' }),
  el('gone', { frameId: 'f1', isDeleted: true }),
  el('f2', { type: 'frame', name: '', x: 1000, y: 0, width: 800, height: 600, customData: { section: true } }),
  el('loose', { type: 'arrow', x: 3000 }),
]

test('레이어 묶음: 페이지 순서대로 · 안의 줄은 위에 놓인 것부터 · 바탕 · 도형 안 글 · 지운 것은 빼고 · 프레임 밖은 맨 아래', () => {
  const g = layerGroups(scene)
  assert.deepEqual(g.map(x => [x.id, x.label, x.section]), [['f1', '표지', false], ['f2', '프레임', true], [null, '프레임 밖', false]])
  assert.deepEqual(g[0].rows.map(r => r.id), ['t', 'box', 'a'])
  assert.equal(g[0].rows[1].label, '단추', '도형 안 글이 이름')
  assert.equal(g[0].rows[0].label.endsWith('…'), true)
  assert.equal(g[0].rows[2].label, '사각형')
  assert.deepEqual(g[2].rows.map(r => [r.id, r.kind]), [['loose', '화살표']])
  const cut = layerGroups(scene, 2)
  assert.equal(cut[0].rows.length, 2)
  assert.equal(cut[0].more, 1)
})

test('이름: 붙인 이름이 먼저 · 프레임은 프레임 이름', () => {
  assert.equal(layerLabel(el('x', { customData: { name: '로고' } })), '로고')
  const named = renameLayer(scene, 'a', '  배경   상자 ')
  assert.equal(named.find(e => e.id === 'a')!.customData!.name, '배경 상자')
  assert.equal(named.find(e => e.id === 'a')!.version, 2)
  assert.equal(renameLayer(named, 'a', '배경 상자'), named, '같은 이름이면 그대로')
  assert.equal(renameLayer(named, 'a', '').find(e => e.id === 'a')!.customData!.name, undefined)
  assert.equal(renameLayer(scene, 'f1', '첫 장').find(e => e.id === 'f1')!.name, '첫 장')
})

test('순서: 같은 프레임 안에서 한 칸씩 · 도형 안 글은 함께 · 끝에서는 그대로', () => {
  const up = moveLayer(scene, 'a', 'up')
  assert.deepEqual(layerGroups(up)[0].rows.map(r => r.id), ['t', 'a', 'box'])
  const ids = up.map(e => e.id)
  assert.ok(ids.indexOf('boxText') === ids.indexOf('box') + 1, '도형과 그 글은 붙어 있음')
  assert.ok(ids.indexOf('a') > ids.indexOf('boxText'))
  const down = moveLayer(scene, 'box', 'down')
  assert.deepEqual(layerGroups(down)[0].rows.map(r => r.id), ['t', 'a', 'box'])
  assert.ok(down.map(e => e.id).indexOf('boxText') === down.map(e => e.id).indexOf('box') + 1)
  assert.equal(moveLayer(scene, 't', 'up'), scene)
  assert.equal(moveLayer(scene, 'a', 'down'), scene)
  assert.equal(moveLayer(scene, 'f1', 'up'), scene, '프레임은 여기서 옮기지 않음')
  assert.equal(up.length, scene.length)
})

test('잠금: 도형 안 글도 함께 · 이미 같으면 그대로', () => {
  const l = setLocked(scene, 'box', true)
  assert.deepEqual(l.filter(e => e.locked).map(e => e.id), ['box', 'boxText'])
  assert.equal(setLocked(l, 'box', true), l)
  assert.equal(layerGroups(l)[0].rows.find(r => r.id === 'box')!.locked, true)
})

const p = (id: string, o: Partial<PEl> = {}): PEl => ({ id, type: 'rectangle', x: 0, y: 0, width: 100, height: 40, version: 1, versionNonce: 1, ...o }) as PEl

test('회전: 도 단위로 읽고 고침 · 서로 다르면 여러 값', () => {
  const els = [p('a'), p('b', { angle: Math.PI / 2 } as Partial<PEl>)]
  assert.equal(angleOf(els, ['a']), 0)
  assert.equal(angleOf(els, ['b']), 90)
  assert.equal(angleOf(els, ['a', 'b']), null)
  assert.equal(angleOf(els, []), undefined)
  const r = rotateTo(els, ['a', 'b'], 45)
  assert.equal(angleOf(r, ['a', 'b']), 45)
  assert.equal(rotateTo(r, ['a', 'b'], 45), r, '같은 값이면 그대로')
  assert.equal(angleOf(rotateTo(els, ['a'], -90), ['a']), 270)
})

test('쌓기: 정한 간격으로 가로 한 줄(위 맞춤) · 세로 한 칸(왼쪽 맞춤) · 지금 틈 읽기', () => {
  const els = [p('a', { x: 0, y: 10 }), p('b', { x: 300, y: 50, width: 60 }), p('c', { x: 130, y: 0 })]
  const h = stack(els, ['a', 'b', 'c'], 'h', 20)
  const hx = Object.fromEntries(h.map(e => [e.id, [e.x, e.y]]))
  assert.deepEqual(hx, { a: [0, 0], c: [120, 0], b: [240, 0] })
  assert.equal(gapOf(h, ['a', 'b', 'c'], 'h'), 20)
  assert.equal(stack(h, ['a', 'b', 'c'], 'h', 20), h, '이미 그 모양이면 그대로')
  const v = stack(els, ['a', 'b', 'c'], 'v', 8)
  const vy = Object.fromEntries(v.map(e => [e.id, [e.x, e.y]]))
  assert.deepEqual(vy, { c: [0, 0], a: [0, 48], b: [0, 96] })
  assert.equal(gapOf(els, ['a', 'b', 'c'], 'h'), null)
  assert.equal(stack(els, ['a'], 'h', 10), els)
  // 간격만 바꾸기(keepCross): 줄 방향 자리만 옮기고 세로 자리는 그대로 — 속성 칸에 간격을 적을 때
  const row = [p('a', { x: 0, y: 10 }), p('b', { x: 140, y: 50 }), p('c', { x: 280, y: 0 })]
  assert.equal(gapOf(row, ['a', 'b', 'c'], 'h'), 40)
  const tight = stack(row, ['a', 'b', 'c'], 'h', 12, 1, true)
  assert.deepEqual(Object.fromEntries(tight.map(e => [e.id, [e.x, e.y]])), { a: [0, 10], b: [112, 50], c: [224, 0] })
  assert.equal(gapOf(tight, ['a', 'b', 'c'], 'h'), 12)
  const col = stack([p('a', { x: 5, y: 0 }), p('b', { x: 30, y: 150 })], ['a', 'b'], 'v', 0, 1, true)
  assert.deepEqual(col.map(e => [e.x, e.y]), [[5, 0], [30, 40]])
})

test('끌어 옮기기 · 숨기기 · 찾아 바꾸기', async () => {
  const { moveLayerTo, setHidden, textHits, replacedTexts, isHidden } = await import('../src/lib/boardLayers.ts')
  const e = (id: string, more = {}) => ({ id, type: 'rectangle', x: 0, y: 0, width: 1, height: 1, version: 1, frameId: 'f', ...more })
  const els = [e('a'), e('at', { type: 'text', containerId: 'a', text: '가격 문\n의', originalText: '가격 문의' }), e('b'), e('c', { frameId: null }), e('d', { type: 'text', text: 'A+B a+b', locked: true })]
  const ids = (l: readonly { id: string }[]) => l.map(v => v.id).join()
  assert.equal(ids(moveLayerTo(els, 'a', 'b')), 'b,a,at,c,d'); assert.equal(ids(moveLayerTo(els, 'b', null)), 'b,a,at,c,d')
  assert.equal(moveLayerTo(els, 'a', 'c'), els)
  const off = setHidden(els, 'a', true)
  assert.ok(isHidden(off[0]) && isHidden(off[1])); assert.equal(off[0].opacity, 0)
  const on = setHidden(off, 'a', false)
  assert.equal(on[0].opacity, 100); assert.equal(on[0].locked, false); assert.ok(!isHidden(on[0]))
  assert.deepEqual(textHits(els, '문의').map(h => [h.root, h.n]), [['a', 1]]); assert.equal(textHits(els, 'a+b')[0].n, 2)
  assert.equal(replacedTexts(els, '문의', '$& 안내').get('at'), '가격 $& 안내'); assert.equal(replacedTexts(els, 'a+b', 'x').size, 0)
})
