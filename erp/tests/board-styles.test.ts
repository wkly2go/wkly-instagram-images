import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dropStyle, putColor, styleAt, styleOfPicked, styleUse, syncStyle, putPageStyle, putStyle, type BoardStyle } from '../src/lib/boardStyles.ts'
import { setFontSize, setShapeStyle, type PEl } from '../src/lib/boardProps.ts'
const el = (id: string, o: Partial<PEl> = {}): PEl => ({ id, type: 'rectangle', x: 0, y: 0, width: 10, height: 10, version: 1, versionNonce: 1, backgroundColor: '#ffffff', strokeColor: '#141414', ...o })
const red: BoardStyle = { id: 's1', kind: '색', name: '강조', color: '#E03131', look: null }
const head: BoardStyle = { id: 't1', kind: '글자', name: '제목', color: null, look: { f: 9, s: 48, l: 1.3 } }
const base = () => [el('a'), el('b'), el('t', { type: 'text', fontFamily: 2, fontSize: 20, lineHeight: 1.25 }), el('in', { type: 'text', containerId: 'a', fontFamily: 2, fontSize: 20 }), el('bg', { frameId: 'f', locked: true, customData: { frameBg: true } })]

test('쓰고, 값을 바꾸면 이어진 곳만 바뀜', () => {
  let e = putStyle(base(), ['a', 't'], 'bg', red)
  assert.equal(e[0].backgroundColor, '#E03131'); assert.equal(e[2].backgroundColor, '#ffffff')
  e = putStyle(e, ['t'], 'line', red, true)
  assert.equal(e[2].strokeColor, '#E03131'); assert.equal(styleOfPicked(e, ['a'], 'bg', false), 's1')
  const blue = { ...red, color: '#1971c2' }
  assert.deepEqual(styleUse(e, blue), { n: 2, old: 2 })
  e = syncStyle(e, blue)
  assert.equal(e[0].backgroundColor, '#1971c2'); assert.equal(e[2].strokeColor, '#1971c2'); assert.equal(e[1].backgroundColor, '#ffffff')
  assert.deepEqual(styleUse(e, blue), { n: 2, old: 0 }); assert.equal(syncStyle(e, blue), e)
})
test('사람이 따로 고친 것은 떨어짐', () => {
  let e = setShapeStyle(putStyle(base(), ['a', 'b'], 'bg', red), ['b'], { fill: '#2f9e44' })
  assert.equal(styleAt(e[1], 'bg'), null)
  e = syncStyle(e, { ...red, color: '#000000' })
  assert.equal(e[1].backgroundColor, '#2f9e44'); assert.equal(e[0].backgroundColor, '#000000')
})
test('글자 모양: 도형 안의 글까지 · 크기를 바꾸면 떨어짐 · 떼기', () => {
  let e = putStyle(base(), ['a', 't'], 'text', head)
  assert.deepEqual([e[2].fontFamily, e[2].fontSize, e[3].fontSize, e[3].lineHeight], [9, 48, 48, 1.3])
  assert.equal(putStyle(e, ['a', 't'], 'text', head), e)
  assert.equal(styleAt(setFontSize(e, ['t'], 60)[2], 'text'), null)
  e = dropStyle(e, ['t'], 'text'); assert.equal(styleAt(e[2], 'text'), null); assert.equal(e[2].fontSize, 48)
})
test('페이지 바탕 · 종류가 안 맞으면 그대로', () => {
  const e = putPageStyle(base(), 'f', red)
  assert.equal(e[4].backgroundColor, '#E03131'); assert.equal((e[4].customData as { frameBg: boolean }).frameBg, true)
  const b = base(); assert.equal(putStyle(b, ['a'], 'bg', head), b); assert.equal(putStyle(b, ['t'], 'text', red), b)
})
test('색 하나 쓰기: 도형은 채우기 · 화살표는 선 · 도형 안의 글은 그대로', () => {
  const e = putColor([...base(), el('ar', { type: 'arrow' })], ['a', 'in', 't', 'ar'], red)
  assert.equal(e[0].backgroundColor, '#E03131'); assert.equal(e[3].strokeColor, '#141414'); assert.equal(e[2].strokeColor, '#E03131')
  assert.equal(e[5].strokeColor, '#E03131'); assert.equal(e[5].backgroundColor, '#ffffff')
  assert.equal(putColor(base(), ['in'], red)[3].strokeColor, '#E03131')
})
