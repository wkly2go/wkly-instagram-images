import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { frameColors, isSection, sectionBox, setFrameColors, syncFrameBgs, wrapInFrame, type FEl, keepFrameBoxes } from '../src/lib/boardFrames.ts'
import { pageList } from '../src/lib/boardPages.ts'

const el = (id: string, o: Partial<FEl> = {}): FEl => ({ id, type: 'rectangle', x: 0, y: 0, width: 100, height: 100, version: 1, versionNonce: 1, ...o })
const make = (f: Record<string, unknown>) => el('bg1', f as Partial<FEl>)

test('a frame gets a backing rectangle for its colours and it follows the frame', () => {
  const frame = el('f', { type: 'frame', x: 10, y: 20, width: 1920, height: 1080 })
  let els = setFrameColors([el('a'), frame], 'f', { fill: '#fff3bf' }, make) as FEl[]
  assert.equal(els[0].id, 'bg1'); assert.equal(els[0].frameId, 'f'); assert.equal(els[0].locked, true)
  assert.deepEqual(frameColors(els, 'f'), { fill: '#fff3bf', stroke: 'transparent' })
  assert.equal(syncFrameBgs(els), els)                       // nothing to do → same array
  els = els.map(e => (e.id === 'f' ? { ...e, x: 500, width: 800 } : e))
  const synced = syncFrameBgs(els)
  assert.notEqual(synced, els); assert.equal(synced[0].x, 500); assert.equal(synced[0].width, 800); assert.equal(synced[0].version, 2)
  const recolored = setFrameColors(synced, 'f', { stroke: '#e03131' }, make)
  assert.deepEqual(frameColors(recolored, 'f'), { fill: '#fff3bf', stroke: '#e03131' })
  assert.equal(recolored.filter(e => e.customData?.frameBg).length, 1)
  assert.equal(setFrameColors([frame], 'f', { fill: 'transparent' }, make).length, 1)   // no colours → nothing added
})

test('a backing rectangle without its frame, or a second one, is removed', () => {
  const frame = el('f', { type: 'frame' })
  const bg = (id: string, frameId: string | null) => el(id, { frameId, locked: true, customData: { frameBg: true } })
  const out = syncFrameBgs([bg('b1', 'f'), bg('b2', 'f'), bg('b3', 'gone'), frame])
  assert.deepEqual(out.map(e => !!e.isDeleted), [false, true, true, false])
  const moved = syncFrameBgs([el('a'), bg('b1', 'f'), frame])
  assert.equal(moved[0].id, 'b1')                            // back to the bottom of the stack
})

test('a section wraps what was picked and is not counted as a page', () => {
  const a = el('a', { x: 100, y: 100 }), b = el('b', { x: 400, y: 300, width: 200 })
  assert.deepEqual(sectionBox([a, b], { x: 0, y: 0 }), { x: 52, y: 52, width: 596, height: 396 })
  assert.deepEqual(sectionBox([], { x: 1000, y: 1000 }), { x: 600, y: 700, width: 800, height: 600 })
  const frame = el('s', { type: 'frame', customData: { section: true } }), bg = el('bg', { frameId: 's', customData: { frameBg: true } })
  const out = wrapInFrame([a, b, el('c')], frame, bg, ['a', 'b'])
  assert.equal(out[0].id, 'bg'); assert.equal(out.at(-1)!.id, 's')
  assert.deepEqual(out.filter(e => e.frameId === 's').map(e => e.id), ['bg', 'a', 'b'])
  assert.ok(isSection(frame))
  const page = el('p', { type: 'frame' })
  assert.deepEqual(pageList([frame, page] as never).map((p: { id: string }) => p.id), ['p'])
})

test('frames resize to a snapped size and the backing follows; pages line up in a regular grid with their contents', async () => {
  const { resizeFrames, tidyPages, frameOfSelection, snapSize, sizeKey } = await import('../src/lib/boardFrames.ts')
  assert.equal(snapSize(1083), 1080); assert.equal(snapSize(3), 100); assert.equal(sizeKey(1920, 1080), '16:9'); assert.equal(sizeKey(1000, 1000), '')
  const f1 = el('f1', { type: 'frame', x: 0, y: 0, width: 1920, height: 1080 })
  const f2 = el('f2', { type: 'frame', x: 2500, y: 37, width: 1920, height: 1080 })
  const sec = el('s', { type: 'frame', x: 9000, y: 9000, width: 800, height: 600, customData: { section: true } })
  const inside = el('t', { x: 2600, y: 100, frameId: 'f2' })
  let els = setFrameColors([inside, f1, f2, sec], 'f1', { fill: '#ffffff' }, make) as FEl[]
  const same = resizeFrames(els, ['f1'], 1920, 1080)
  assert.equal(same, els)
  els = resizeFrames(els, ['f1', 'f2'], 1083, 1352) as FEl[]
  assert.equal(els.find(e => e.id === 'f1')!.width, 1080); assert.equal(els.find(e => e.id === 'f2')!.height, 1350)
  assert.equal(els.find(e => e.customData?.frameBg)!.width, 1080)
  const tidy = tidyPages(els, 5, 120) as FEl[]
  const t2 = tidy.find(e => e.id === 'f2')!
  assert.equal(t2.x, 1080 + 120); assert.equal(t2.y, 0)
  assert.equal(tidy.find(e => e.id === 't')!.x, 2600 + (1200 - 2500)); assert.equal(tidy.find(e => e.id === 't')!.y, 100 - 37)
  assert.equal(tidy.find(e => e.id === 's')!.x, 9000)                    // sections stay where they are
  assert.equal(tidyPages(tidy, 5, 120), tidy)                            // already tidy → same array
  assert.equal(frameOfSelection(tidy, ['f1']), 'f1'); assert.equal(frameOfSelection(tidy, ['t']), 'f2'); assert.equal(frameOfSelection(tidy, ['t', 'f1']), null); assert.equal(frameOfSelection(tidy, []), null)
})

test('슬라이드 기본 흰 바탕: 바탕 없던 페이지에만 · 섹션 · 이미 정한 페이지는 그대로', async () => {
  const { whiteSlides } = await import('../src/lib/boardFrames.ts')
  const f = (id: string, more: Record<string, unknown> = {}) => ({ id, type: 'frame', x: 0, y: 0, width: 1920, height: 1080, version: 1, versionNonce: 1, ...more })
  const make = (fields: Record<string, unknown>) => ({ id: `bg-${fields.frameId}`, type: 'rectangle', version: 1, versionNonce: 1, ...fields }) as never
  const els = [f('p1'), f('sec', { customData: { section: true } }), f('p2'), { id: 'b2', type: 'rectangle', x: 0, y: 0, width: 1920, height: 1080, version: 1, versionNonce: 1, frameId: 'p2', backgroundColor: 'transparent', customData: { frameBg: true } }]
  const out = whiteSlides(els as never, make) as { id: string; backgroundColor?: string; frameId?: string }[]
  assert.equal(out.length, 5)
  assert.equal(out[0].id, 'bg-p1')
  assert.equal(out[0].backgroundColor, '#ffffff')
  assert.equal(whiteSlides(out as never, make), out)   // 두 번째는 바꿀 것 없음
})

test('뼈대 변환 뒤 프레임 자리는 적은 그대로 — 0 인 자리가 밀리지 않음', () => {
  const skeleton = [
    { type: 'text', x: 120, y: 90, text: '제목' },
    { type: 'frame', x: 0, y: 0, width: 1920, height: 1080, children: ['t'] },
    { type: 'frame', x: 2040, y: 0, width: 1920, height: 1080, children: [] },
  ]
  // Excalidraw 가 돌려주는 모양: 0 이던 자리는 안의 것 − 10 으로 바뀌어 있음
  const converted = [
    { id: 'n1', type: 'text', x: 120, y: 90, width: 200, height: 40 },
    { id: 'n2', type: 'frame', x: 110, y: 80, width: 1920, height: 1080 },
    { id: 'n3', type: 'frame', x: 2040, y: -10, width: 1920, height: 1080 },
  ]
  const fixed = keepFrameBoxes(converted, skeleton)
  assert.deepEqual(fixed.map(e => [e.id, e.x, e.y]), [['n1', 120, 90], ['n2', 0, 0], ['n3', 2040, 0]])
  assert.equal(fixed[0], converted[0])                      // 프레임이 아닌 것은 그대로
  const same = [{ id: 'a', type: 'frame', x: 5, y: 7, width: 10, height: 10 }]
  assert.equal(keepFrameBoxes(same, [{ type: 'frame', x: 5, y: 7, width: 10, height: 10 }]), same) // 이미 맞으면 받은 그대로
  assert.equal(keepFrameBoxes(converted, [{ type: 'frame', x: 0, y: 0 }]), converted)              // 수가 다르면 건드리지 않음
  assert.equal(keepFrameBoxes(converted, []), converted)
})

