import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { alignTo, boxOf, distribute, editable, fontSizeOf, moveTo, resizeTo, setFontSize, type PEl } from '../src/lib/boardProps.ts'

const el = (id: string, o: Partial<PEl> = {}): PEl => ({ id, type: 'rectangle', x: 0, y: 0, width: 100, height: 100, version: 1, versionNonce: 1, ...o })
const by = (els: readonly PEl[], id: string) => els.find(e => e.id === id)!

test('position and size are set by number; bound text follows its shape; frames are left alone', () => {
  const els = [el('f', { type: 'frame', width: 1920, height: 1080 }), el('a', { x: 10, y: 20 }), el('t', { type: 'text', containerId: 'a', x: 30, y: 60, width: 60, height: 20, fontSize: 20 }), el('b', { x: 300, y: 20 })]
  assert.deepEqual(editable(els, ['f', 'a']).map(e => e.id), ['a'])
  const moved = moveTo(els, ['a'], { x: 110 })
  assert.equal(by(moved, 'a').x, 110); assert.equal(by(moved, 't').x, 130); assert.equal(by(moved, 'b').x, 300); assert.equal(by(moved, 'f').version, 1)
  assert.equal(moveTo(els, ['a'], { x: 10, y: 20 }), els)
  const sized = resizeTo(els, ['a', 'b'], { width: 780 })                 // group box 390 wide → ×2
  assert.equal(by(sized, 'a').width, 200); assert.equal(by(sized, 'b').x, 10 + 290 * 2); assert.deepEqual(boxOf(editable(sized, ['a', 'b']))!.width, 780)
  const line = resizeTo([el('l', { type: 'arrow', width: 100, height: 50, points: [[0, 0], [100, 50]] })], ['l'], { width: 200, height: 50 })
  assert.deepEqual(by(line, 'l').points, [[0, 0], [200, 50]])
})

test('font size changes the picked text and the text inside a picked shape, keeping its alignment', () => {
  const els = [el('a', { x: 0, y: 0, width: 200, height: 100 }), el('t', { type: 'text', containerId: 'a', textAlign: 'center', x: 70, y: 40, width: 60, height: 20, fontSize: 20 }), el('u', { type: 'text', x: 0, y: 300, width: 80, height: 25, fontSize: 20 })]
  assert.equal(fontSizeOf(els, ['a']), 20); assert.equal(fontSizeOf(els, ['a', 'u']), 20); assert.equal(fontSizeOf([el('z')], ['z']), undefined)
  const big = setFontSize(els, ['a', 'u'], 40)
  const t = by(big, 't'), u = by(big, 'u')
  assert.equal(t.fontSize, 40); assert.equal(t.width, 120); assert.equal(t.x + t.width / 2, 100); assert.equal(t.y + t.height / 2, 50)
  assert.equal(u.width, 160); assert.equal(u.x, 0)
  assert.equal(setFontSize(big, ['u'], 40), big)
  assert.equal(by(setFontSize(els, ['u'], 9999), 'u').fontSize, 400)
  const mixed = setFontSize(els, ['u'], 12); assert.equal(fontSizeOf(mixed, ['a', 'u']), null)
})

test('align uses the group box for several and the frame box for one; distribute evens the gaps', () => {
  const els = [el('a', { x: 0, y: 0 }), el('b', { x: 150, y: 40 }), el('c', { x: 500, y: 90 })]
  const left = alignTo(els, ['a', 'b', 'c'], 'left'); assert.deepEqual(left.map(e => e.x), [0, 0, 0])
  const mid = alignTo(els, ['a', 'b', 'c'], 'middle'); assert.deepEqual(mid.map(e => e.y + 50), [95, 95, 95])
  assert.equal(alignTo(els, ['a'], 'center'), els)                       // one element, no frame → nothing
  const inFrame = alignTo(els, ['a'], 'center', { x: 0, y: 0, width: 1920, height: 1080 }); assert.equal(by(inFrame, 'a').x, 910)
  const even = distribute(els, ['a', 'b', 'c'], 'h'); assert.deepEqual(even.map(e => e.x), [0, 250, 500])
  assert.equal(distribute(even, ['a', 'b', 'c'], 'h'), even); assert.equal(distribute(els, ['a', 'b'], 'h'), els)
})

test('피그마식 속성: 읽기 · 도형 값 · 글 값', async () => {
  const { styleOf, setShapeStyle, setTextStyle } = await import('../src/lib/boardProps.ts')
  const el = (id: string, type: string, more: Record<string, unknown> = {}) => ({ id, type, x: 0, y: 0, width: 200, height: 100, version: 1, versionNonce: 1, ...more })
  const els = [
    el('r', 'rectangle', { backgroundColor: '#dbeafe', strokeColor: '#1e1e1e', strokeWidth: 2, opacity: 100, roundness: null }),
    el('t', 'text', { containerId: 'r', fontFamily: 2, fontSize: 20, lineHeight: 1.25, textAlign: 'center', strokeColor: '#1e1e1e', height: 50 }),
    el('a', 'arrow', { strokeColor: '#e03131', strokeWidth: 2 }),
  ]
  const st = styleOf(els, ['r'])
  assert.equal(st.fill, '#dbeafe'); assert.equal(st.radius, 0); assert.equal(st.fontFamily, 2); assert.equal(st.onlyText, false)
  assert.equal(styleOf(els, ['r', 'a']).stroke, null)          // 서로 다른 값
  assert.equal(styleOf(els, ['a']).radius, undefined)         // 둥글릴 도형 없음
  const a = setShapeStyle(els, ['r'], { fill: '#ffffff', radius: 500, opacity: 40, stroke: 'nope' }) as typeof els
  assert.equal(a[0].backgroundColor, '#ffffff'); assert.deepEqual(a[0].roundness, { type: 3, value: 50 }); assert.equal(a[0].strokeColor, '#1e1e1e')
  assert.equal(a[1].opacity, 40)                               // 안의 글도 같이 흐려짐
  assert.equal(a[2], els[2])
  assert.equal(setShapeStyle(a, ['r'], { fill: '#ffffff' }), a)   // 같은 값이면 그대로
  const b = setTextStyle(els, ['r'], { lineHeight: 2.5, textAlign: 'left', color: '#e03131', fontFamily: 9 }) as typeof els
  assert.equal(b[1].lineHeight, 2.5); assert.equal(b[1].height, 100); assert.equal(b[1].textAlign, 'left'); assert.equal(b[1].strokeColor, '#e03131'); assert.equal(b[1].fontFamily, 9)
  assert.equal(b[0], els[0])
})
