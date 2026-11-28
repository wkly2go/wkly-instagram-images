import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { frameColors, isSection, sectionBox, setFrameColors, syncFrameBgs, wrapInFrame, type FEl } from '../src/lib/boardFrames.ts'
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
