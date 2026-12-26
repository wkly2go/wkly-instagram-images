import test from 'node:test'
import assert from 'node:assert/strict'
import { BOARD_SHAPES, DESIGN_SIZES, GRIDS, PALETTES, TEMPLATES, TEXT_SETS, applyPalette, build, buildPage, coverCrop, gridItems, isClosedLine, refit, shapePoints, slotFor, boxOfEl, type DEl, type Item, type Role } from '../src/lib/boardDesign.ts'
import { textWidth } from '../src/lib/slideMaker.ts'
import { setShapeStyle, styleOf } from '../src/lib/boardProps.ts'
import { sceneForSave } from '../src/lib/board.ts'

const lum = (h: string) => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2] }
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const hOf = (it: Item) => (it.k === 'text' ? it.t.split('\n').length * it.fs * (it.lh ?? 1.35) : it.h)
/** 뼈대를 보드 요소처럼 */
const live = (sk: Record<string, unknown>[], frame: string): DEl[] => sk.map(s => {
  const p = s.points as [number, number][] | undefined
  const size = p ? { width: Math.max(...p.map(q => q[0])) - Math.min(...p.map(q => q[0])), height: Math.max(...p.map(q => q[1])) - Math.min(...p.map(q => q[1])) } : s.type === 'text' ? { width: Math.max(...String(s.text).split('\n').map(l => textWidth(l, s.fontSize as number))), height: String(s.text).split('\n').length * (s.fontSize as number) * (s.lineHeight as number) } : {}
  return { version: 1, versionNonce: 1, ...s, ...size, ...(s.type === 'frame' ? {} : { frameId: frame }) } as unknown as DEl
})

test('색 조합: 바탕은 밝고 글은 읽힘', () => {
  for (const { name, c } of PALETTES) {
    assert.ok(lum(c.bg) > 0.85, `${name} 바탕이 어두움`)
    for (const [a, b, min] of [['ink', 'bg', 7], ['ink', 'soft', 7], ['sub', 'bg', 4.5], ['sub', 'soft', 4.5], ['on', 'accent', 4.5]] as [Role, Role, number][]) assert.ok(contrast(c[a], c[b]) >= min, `${name} ${a}/${b} ${contrast(c[a], c[b]).toFixed(2)}`)
  }
})
test('템플릿: 이름이 겹치지 않고, 모든 요소가 종이 안에 있고, 글이 칸을 넘지 않음', () => {
  assert.equal(new Set(TEMPLATES.map(t => t.id)).size, TEMPLATES.length)
  for (const t of TEMPLATES) for (const it of t.items) {
    assert.ok(it.x >= 0 && it.y >= 0 && it.x + it.w <= t.w && it.y + hOf(it) <= t.h, `${t.name}: ${JSON.stringify(it)}`)
    if (it.k === 'text') for (const l of it.t.split('\n')) assert.ok(textWidth(l, it.fs) <= it.w, `${t.name}: '${l}' ${textWidth(l, it.fs)} > ${it.w}`)
  }
  for (const s of TEXT_SETS) for (const it of s.items) if (it.k === 'text') assert.ok(textWidth(it.t, it.fs) <= it.w, s.name)
})
test('템플릿 글끼리 겹치지 않음', () => {
  for (const t of TEMPLATES) {
    const x = t.items.filter((i): i is Extract<Item, { k: 'text' }> => i.k === 'text')
    x.forEach((a, i) => x.slice(i + 1).forEach(b => assert.ok(!(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + hOf(b) && b.y < a.y + hOf(a)), `${t.name}: ${a.t} / ${b.t}`)))
  }
})
test('도형: 모두 닫혀 있고 칸을 넘지 않음', () => {
  for (const s of BOARD_SHAPES) for (const [w, h] of [[300, 100], [100, 300], [200, 200]]) {
    const p = shapePoints(s.key, w, h)
    assert.ok(isClosedLine({ type: 'line', points: p }), s.name)
    assert.ok(p.every(([x, y]) => x >= -0.01 && y >= -0.01 && x <= w + 0.01 && y <= h + 0.01), `${s.name} ${w}x${h}`)
  }
})
test('한 장 만들기: 바탕이 맨 앞 · 프레임이 맨 뒤 · 닫힌 선의 첫 점은 0,0', () => {
  for (const t of TEMPLATES) {
    const b = buildPage(t, PALETTES[0].c, { x: 500, y: 900 }, 'a')
    assert.equal((b.skeleton[0].customData as { frameBg?: boolean }).frameBg, true)
    const f = b.skeleton[b.skeleton.length - 1]
    assert.equal(f.type, 'frame')
    assert.deepEqual(f.children, b.skeleton.slice(0, -1).map(s => s.id))
    for (const s of b.skeleton) if (s.points) assert.deepEqual((s.points as number[][])[0], [0, 0])
  }
})
test('색 바꾸기: 역할 색만 바뀌고 다른 페이지 · 손으로 칠한 도형 · 사진은 그대로', () => {
  const b = buildPage(TEMPLATES[0], PALETTES[0].c, { x: 0, y: 0 }, 'a')
  const mine: DEl = { id: 'm', type: 'rectangle', x: 0, y: 0, width: 10, height: 10, version: 1, versionNonce: 1, frameId: 'ds-a-f', backgroundColor: '#123456' }
  const other: DEl = { ...mine, id: 'o', frameId: 'zz', customData: { role: { fill: 'accent' } } }
  const els = [...live(b.skeleton, 'ds-a-f'), mine, other]
  const next = applyPalette(els, 'ds-a-f', PALETTES[4].c)
  assert.equal(next[0].backgroundColor, PALETTES[4].c.bg)
  assert.equal(next[1].backgroundColor, PALETTES[4].c.accent)
  assert.equal(next.find(e => e.id === 'm'), mine)
  assert.equal(next.find(e => e.id === 'o'), other)
  assert.equal(applyPalette(next, 'ds-a-f', PALETTES[4].c), next)
})
test('다른 크기로: 어떤 템플릿을 어떤 크기로 바꿔도 종이 밖으로 나가지 않고 겹치지 않던 것이 새로 겹치지 않음', () => {
  const hit = (a: DEl, b: DEl) => { const p = boxOfEl(a), q = boxOfEl(b); return p.x < q.x + q.w - 0.5 && q.x < p.x + p.w - 0.5 && p.y < q.y + q.h - 0.5 && q.y < p.y + p.h - 0.5 }
  for (const t of TEMPLATES) for (const z of DESIGN_SIZES) {
    const els = live(buildPage(t, PALETTES[0].c, { x: 300, y: 200 }, 'a').skeleton, 'ds-a-f'), next = refit(els, 'ds-a-f', z.w, z.h)
    const f = next.find(e => e.id === 'ds-a-f')!
    assert.deepEqual([f.width, f.height], [z.w, z.h])
    next.filter(e => e.frameId).forEach(e => { const b = boxOfEl(e); assert.ok(b.x >= 300 - 1 && b.y >= 200 - 1 && b.x + b.w <= 300 + z.w + 1 && b.y + b.h <= 200 + z.h + 1, `${t.name} → ${z.name}: ${e.id}`) })
    for (let i = 1; i < els.length - 1; i++) for (let j = i + 1; j < els.length - 1; j++) if (!hit(els[i], els[j])) assert.ok(!hit(next[i], next[j]), `${t.name} → ${z.name}: ${els[i].id} / ${els[j].id}`)
  }
})
test('사진: 칸 비율로 가운데를 자르고 사진 밖으로 나가지 않음', () => {
  assert.deepEqual(coverCrop(2000, 1000, 100, 100), { x: 500, y: 0, width: 1000, height: 1000, naturalWidth: 2000, naturalHeight: 1000 })
  const c = coverCrop(2000, 1000, 100, 100, { x: 1500, y: 0, width: 500, height: 500, naturalWidth: 2000, naturalHeight: 1000 })
  assert.deepEqual([c.x, c.width], [1500, 500]) // 당겨 본 크기를 지킴
})
test('사진 칸: 고른 칸이 먼저, 없으면 이 페이지 첫 빈칸', () => {
  const g = GRIDS.find(v => v.id === 'g4')!
  const els = live(build(gridItems(g.id, 800, 800), PALETTES[0].c, { x: 0, y: 0 }, i => `s${i}`).skeleton, 'p')
  assert.equal(slotFor(els, ['s2'], 'p')!.id, 's2')
  assert.equal(slotFor(els, [], 'p')!.id, 's0')
  assert.equal(slotFor(els, [], 'q'), null)
  assert.equal(slotFor(els, [], 'p', true), null)
})
test('속성 칸: 닫힌 도형은 색을 채우고, 그냥 선은 채우지 않음', () => {
  const s = live(build([{ k: 'path', shape: 'star', x: 0, y: 0, w: 100, h: 100, fill: 'accent' }, { k: 'line', x: 0, y: 0, w: 100, h: 0 }], PALETTES[0].c, { x: 0, y: 0 }, i => `e${i}`).skeleton, 'p')
  assert.equal(styleOf(s as never, ['e0']).fill, '#ffe100')
  assert.equal(styleOf(s as never, ['e1']).fill, undefined)
  assert.equal(setShapeStyle(s as never, ['e0'], { fill: '#112233' })[0].backgroundColor, '#112233')
})
test('저장: 보정 · 모양을 바꾼 사진의 원본도 함께 남김 (다시 열어도 원본으로 되돌릴 수 있게)', () => {
  const ref = (id: string) => ({ id, mimeType: 'image/jpeg', path: `b/${id}.jpg`, created: 1 })
  const s = sceneForSave([{ id: 'a', type: 'image', version: 1, fileId: 'made', customData: { photo: { src: 'orig', w: 1, h: 1 } } } as never], { made: ref('made'), orig: ref('orig'), old: ref('old') })
  assert.deepEqual(Object.keys(s.files).sort(), ['made', 'orig'])
})

test('합치기: 사이에 넣은 사진 · 뒤로 보낸 사진의 위아래 차례가 남의 저장과 합쳐져도 그대로', async () => {
  const { mergeElements } = await import('../src/lib/board.ts')
  const E = (id: string, index: string | null, version = 1) => ({ id, index, version, versionNonce: 1, type: 'text' }) as never
  const ids = (l: { id: string }[]) => l.map(e => e.id).join()
  const theirs = [E('bg', 'a0'), E('slot', 'a1'), E('title', 'a2'), E('frame', 'a3'), E('B', 'a4')]
  assert.equal(ids(mergeElements([E('bg', 'a0'), E('photo', 'a1V'), E('title', 'a2')], theirs)), 'bg,slot,photo,title,frame,B')
  assert.equal(ids(mergeElements([E('B', 'Zz', 2)], theirs)), 'B,bg,slot,title,frame')
  // index 가 없거나 어긋난 서버 그림은 예전 방식 그대로
  assert.equal(ids(mergeElements([E('n', 'a0')], [E('x', 'a5'), E('y', 'a1')])), 'x,y,n')
  assert.equal(ids(mergeElements([], [E('x', 'a1'), E('y', null), E('z', 'a2')])), 'x,y,z')
})
test('사진: 당겨 본 크기를 지킴 · 원본 크기를 모르는 사진은 찌그러뜨리지 않음', () => {
  const zoomed = coverCrop(1000, 1000, 100, 100, { x: 200, y: 200, width: 300, height: 300, naturalWidth: 1000, naturalHeight: 1000 })
  assert.deepEqual([zoomed.x, zoomed.y, zoomed.width], [200, 200, 300])
  const page = { id: 'p', type: 'frame', x: 0, y: 0, width: 1600, height: 900, version: 1, versionNonce: 1 }, pic = { id: 'i', type: 'image', frameId: 'p', x: 0, y: 0, width: 1600, height: 900, version: 1, versionNonce: 1, fileId: 'f' }
  const got = refit([pic, page] as never, 'p', 900, 1600)[0] as unknown as { width: number; height: number }
  assert.ok(Math.abs(got.width / got.height - 16 / 9) < 0.001)
})
test('댓글 자리: 맨 위 요소에 붙어 함께 움직이고, 지워도 자리가 남음 · @이름', async () => {
  const t = await import('../src/lib/boardTalk.ts')
  const els = [{ id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 100 }, { id: 'b', type: 'text', x: 50, y: 50, width: 20, height: 20 }]
  assert.deepEqual(t.anchorAt(els, 55, 60), { element_id: 'b', x: 5, y: 10 })
  assert.deepEqual(t.anchorAt(els, 500, 5), { element_id: null, x: 500, y: 5 })
  assert.deepEqual(t.pinSpot(new Map([['b', { ...els[1], x: 200, isDeleted: true }]]), { element_id: 'b', x: 5, y: 10 }), { x: 205, y: 60 })
  assert.equal(t.pinSpot(new Map(), { element_id: 'z', x: 1, y: 1 }), null)
  assert.equal(t.mentionQuery('확인 @김'), '김'); assert.equal(t.mentionQuery('a@b'), null)
  assert.equal(t.putMention('확인 @김', '김하나'), '확인 @김하나 ')
})
