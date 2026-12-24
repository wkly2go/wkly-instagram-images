// 제작실 편집 화면의 계산 (arrange.ts · tone.ts · shapes.ts · icons.ts · classicModel movePageTo)
import test from 'node:test'
import assert from 'node:assert/strict'
import { align, grid, GRIDS, paper, placed, spread, styleOf, TEXT_SETS, textSet, touching, withStyle } from '../src/lib/studio/arrange.ts'
import { movePageTo } from '../src/lib/studio/classicModel.ts'
import { findIcons, iconName, ICONS } from '../src/lib/studio/icons.ts'
import { withFree, type Layer } from '../src/lib/studio/layers.ts'
import { emptyDoc } from '../src/lib/studio/model.ts'
import { MASKS, PATHS, POINTS, trace, type PathKind } from '../src/lib/studio/shapes.ts'
import { plainTone, toneOf, TONES } from '../src/lib/studio/tone.ts'

const box = (id: string, x: number, y: number, w = 100, h = 100, more: Partial<Layer> = {}): Layer => ({ id, t: 'shape', k: 'box', x, y, w, h, ...more })
const page = { w: 1080, h: 1350 }, xs = (l: Layer[]) => l.map(b => b.x), ys = (l: Layer[]) => l.map(b => b.y)

test('맞춤: 하나면 화면에, 여럿이면 서로에게, 잠근 것은 그대로', () => {
  const list = [box('a', 100, 50), box('b', 400, 300, 200), box('c', 700, 900, 100, 100, { lock: true })]
  assert.deepEqual(xs(align(list, list, ['a'], 'center', page)), [490, 400, 700])
  assert.deepEqual(ys(align(list, list, ['a'], 'bottom', page)), [1250, 300, 900])
  assert.deepEqual(xs(align(list, list, ['a', 'b', 'c'], 'right', page)), [500, 400, 700])
  assert.equal(align(list, list, ['c'], 'left', page), list)
})
test('간격 똑같이: 양 끝은 두고 가운데만 옮김 · 둘이면 그대로', () => {
  const list = [box('a', 0, 0), box('b', 120, 0, 200), box('c', 900, 0)]
  assert.deepEqual(xs(spread(list, list, ['a', 'b', 'c'], 'x')), [0, 400, 900])
  assert.equal(spread(list, list, ['a', 'b'], 'x'), list)
})
test('끌어서 고르기: 닿은 것만 · 잠근 바탕은 빼고 · 큰 사진은 다 둘러쌀 때만', () => {
  const list = [box('bg', 0, 0, 1080, 1350, { lock: true }), box('photo', 0, 0, 1080, 900), box('a', 100, 100), box('b', 600, 600)]
  assert.deepEqual(touching(list, { x: 50, y: 50, w: 100, h: 100 }), ['a'])
  assert.deepEqual(touching(list, { x: -10, y: -10, w: 1100, h: 920 }), ['photo', 'a', 'b'])
})
test('모양만 옮기기: 자리와 글은 그대로', () => {
  const from = box('a', 0, 0, 100, 100, { fill: '#ffff00', rd: 20 }), to = box('b', 500, 500, 50, 60, { fill: '#000000' })
  const [, done] = withStyle([from, to], ['b'], styleOf(from))
  assert.deepEqual([done.fill, done.rd, done.x, done.y, done.w, done.h], ['#ffff00', 20, 500, 500, 50, 60])
  const words: Layer = { id: 't', t: 'text', x: 0, y: 0, w: 10, h: 10, s: '글', look: { size: 30, lh: 40 } }
  assert.equal(withStyle([words], ['t'], styleOf(from))[0].s, '글')
})
test('글 묶음 · 사진 칸: 이름이 겹치지 않고 화면 안에 놓임', () => {
  for (const s of TEXT_SETS) { const l = textSet(s.key); assert.equal(new Set(l.map(b => b.id)).size, l.length); assert.equal(new Set(l.map(b => b.g)).size, 1) }
  for (const g of GRIDS) {
    const l = placed(grid(g.key, page.w, page.h, g.at.map((_, i) => 'new' + i)), page.w, page.h)
    assert.equal(new Set(l.map(b => b.slot)).size, g.at.length)
    for (const b of l) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= page.w && b.y + b.h <= page.h, g.name)
  }
})
test('바탕색: 있던 바탕은 색만, 없으면 맨 뒤에 잠가 넣음', () => {
  const one = paper([box('a', 10, 10)], page.w, page.h, '#ffffff')
  assert.deepEqual([one.length, one[0].lock, one[0].w, one[1].id], [2, true, 1080, 'a'])
  const two = paper(one, page.w, page.h, '#000000')
  assert.deepEqual([two.length, two[0].fill], [2, '#000000'])
})
test('사진 보정: 원본은 그대로 · 밝게는 밝아지고 · 흑백은 색이 없음', () => {
  const of = (name: string) => TONES.find(t => t.name === name)!.tone, near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 0.01)
  assert.ok(plainTone(undefined) && plainTone(of('원본')) && !plainTone(of('밝게')))
  assert.ok(near(toneOf(12, 130, 240, of('원본')), [12, 130, 240]))
  assert.ok(toneOf(100, 100, 100, of('밝게'))[0] > 105)
  const [r, g, b] = toneOf(200, 80, 30, of('흑백'))
  assert.ok(near([r, g], [g, b]))
  const warm = toneOf(120, 120, 120, of('따뜻하게'))
  assert.ok(warm[0] > warm[2])
})
test('도형: 모든 모양이 칸 안에서 닫힘', () => {
  for (const { key } of PATHS) {
    const seen: string[] = [], pen = new Proxy({}, { get: (_, k) => (...a: number[]) => { seen.push(String(k)); if (k !== 'roundRect') a.forEach((v, i) => assert.ok(v >= (i % 2 ? 19.9 : 9.9) && v <= (i % 2 ? 70.1 : 110.1), key)) } })
    trace(pen as never, key as PathKind, 10, 20, 100, 50)
    assert.ok(seen.includes('roundRect') || seen.at(-1) === 'closePath', key)
  }
  for (const k of MASKS) assert.ok(PATHS.some(p => p.key === k))
  assert.ok(Object.values(POINTS).every(p => p!.length > 2))
})
test('아이콘: 우리말로 찾고, 모르는 이름도 멈추지 않음', () => {
  assert.equal(findIcons('').length, Object.keys(ICONS).length)
  assert.ok(findIcons('선물').length > 0 && findIcons('선물').every(k => iconName(k)))
  assert.deepEqual(findIcons('없는말없는말'), [])
  assert.equal(iconName('nothing'), '아이콘')
})
test('장 끌어 옮기기: 표지와 마지막 장은 제자리 · 직접 편집한 것도 따라감', () => {
  let d = emptyDoc('trend', new Date('2026-12-20T15:30:00Z'), true)
  d = withFree(d, 1, [box('mark', 1, 1)])
  const last = d.pages.length - 1, { doc, at } = movePageTo('trend', d, 1, last - 1)
  assert.equal(at, last - 1)
  assert.deepEqual(doc.free?.[at]?.[0].id, 'mark')
  assert.deepEqual(doc.pages[at], d.pages[1])
  const edge = movePageTo('trend', d, 1, 0)
  assert.deepEqual([edge.at, edge.doc], [1, d])
  assert.equal(movePageTo('trend', d, 1, last).at, last - 1)
})
