import { test } from 'node:test'
import assert from 'node:assert/strict'
import { elId, fileId, filePath, flatToBoard, fontId, isTurned, textLines } from '../supabase/functions/figma/toBoard.ts'
import type { FlatEl } from '../supabase/functions/figma/parse.ts'

const els: FlatEl[] = [
  { id: '1:1', kind: 'frame', x: 1000, y: 2000, w: 1920, h: 1080, name: '01 Cover' },
  { id: '1:2', kind: 'rect', x: 1000, y: 2000, w: 1920, h: 1080, fill: '#eeeeee', stroke: null, frame: '1:1' },
  { id: '1:3', kind: 'text', x: 1100, y: 2100, w: 400, h: 40, text: '하이브 연말 파티', fontSize: 32, lineHeight: 1.25, weight: 700, align: 'center', color: '#222222', frame: '1:1' },
  { id: '1:4', kind: 'raster', x: 900, y: 1900, w: 800, h: 600, photo: true, frame: '1:1' },
  { id: '1:5', kind: 'raster', x: 1200, y: 2300, w: 50, h: 50, frame: '1:1' },
  { id: '1:6', kind: 'arrow', x: 1300, y: 2400, w: 100, h: 1, points: [[0, 0], [100, 0]], frame: '1:1' },
]
const run = () => flatToBoard(els, { ox: 1000, oy: 2000, stamp: 'ab12', now: 1_700_000_000_000, has: id => id === '1:4' })

test('프레임은 안의 요소 뒤에 오고 안의 요소는 그 프레임에 묶인다', () => {
  const { elements } = run()
  assert.equal(elements.at(-1)!.type, 'frame')
  assert.equal(elements.at(-1)!.id, elId('ab12', '1:1'))
  assert.equal(elements.at(-1)!.name, '01 Cover')
  for (const e of elements.slice(0, -1)) assert.equal(e.frameId, elId('ab12', '1:1'))
})

test('좌표는 기준점을 뺀 값 · 받은 그림은 그림 요소, 못 받은 그림은 점선 상자', () => {
  const { elements, used, missing } = run()
  const bg = elements.find(e => e.id === elId('ab12', '1:2'))!
  assert.deepEqual([bg.x, bg.y, bg.width, bg.height], [0, 0, 1920, 1080])
  const img = elements.find(e => e.id === elId('ab12', '1:4'))!
  assert.equal(img.type, 'image')
  assert.equal(img.fileId, fileId('ab12', '1:4'))
  assert.equal(img.status, 'saved')
  assert.deepEqual([img.x, img.y], [-100, -100])
  const lost = elements.find(e => e.id === elId('ab12', '1:5'))!
  assert.equal(lost.type, 'rectangle')
  assert.equal(lost.strokeStyle, 'dashed')
  assert.deepEqual(used, ['1:4'])
  assert.equal(missing, 1)
})

test('편집기가 그대로 읽도록 요소 칸을 빠뜨리지 않는다', () => {
  for (const e of run().elements) {
    for (const k of ['angle', 'strokeColor', 'backgroundColor', 'fillStyle', 'strokeWidth', 'strokeStyle', 'roughness', 'opacity', 'groupIds', 'seed', 'version', 'versionNonce', 'isDeleted', 'boundElements', 'updated', 'locked'])
      assert.ok(k in e, `${e.type} 에 ${k} 없음`)
    if (e.type === 'text') for (const k of ['text', 'originalText', 'fontSize', 'fontFamily', 'textAlign', 'verticalAlign', 'containerId', 'autoResize', 'lineHeight']) assert.ok(k in e, `text 에 ${k} 없음`)
    if (e.type === 'arrow') for (const k of ['points', 'startBinding', 'endBinding', 'endArrowhead']) assert.ok(k in e, `arrow 에 ${k} 없음`)
  }
})

test('가운데 정렬 글은 피그마 상자 가운데에 놓이고 굵은 글은 굵은 글꼴', () => {
  const t = run().elements.find(e => e.type === 'text')!
  assert.equal(t.textAlign, 'center')
  assert.equal(t.autoResize, false)
  assert.equal(t.fontFamily, 9)
  assert.ok(Math.abs((t.x + t.width / 2) - (100 + 200)) < 0.01)
  assert.equal(fontId('Gmarket Sans', 400), 7)
  assert.equal(fontId('Pretendard', 400), 2)
})

test('한 줄 글은 나누지 않고, 상자가 여러 줄 높이인 긴 글만 나눈다', () => {
  assert.deepEqual(textLines('짧은 글', 20, 1.25, 300, 25), ['짧은 글'])
  const long = '가나다라마바사 아자차카타파하 가나다라마바사 아자차카타파하'
  assert.ok(textLines(long, 20, 1.25, 300, 75).length >= 2)
  assert.deepEqual(textLines('첫 줄\n둘째 줄', 20, 1.25, 300, 50), ['첫 줄', '둘째 줄'])
})

test('같은 꼬리표면 같은 번호 · 파일 경로는 보드 폴더 안', () => {
  assert.equal(elId('ab12', '8765:69'), 'fg-ab12-8765_69')
  assert.equal(filePath('b-1', fileId('ab12', '1:4'), 'image/jpeg'), 'b-1/figma-ab12-1_4.jpg')
  assert.equal(filePath('b-1', fileId('ab12', '1:5'), 'image/png'), 'b-1/figma-ab12-1_5.png')
  assert.deepEqual(run().elements.map(e => e.id), run().elements.map(e => e.id))
})

test('세로로 돌려 쓴 치수 글은 글자마다 줄을 나누지 않고 한 줄로 돌려 놓는다', () => {
  assert.equal(isTurned('2440', 40, 48, 192), true)
  assert.equal(isTurned('6500', 40, 106, 48), false)
  assert.equal(isTurned('1', 24, 15, 29), false)
  const { elements } = flatToBoard([{ id: '2:1', kind: 'text', x: 500, y: 100, w: 48, h: 192, text: '2440', fontSize: 40, lineHeight: 1.2 }], { ox: 0, oy: 0, stamp: 's', now: 1, has: () => false })
  const t = elements[0]
  assert.equal(t.text, '2440')
  assert.ok(Math.abs((t.angle as number) - Math.PI * 1.5) < 1e-9)
  assert.ok(Math.abs(t.x + t.width / 2 - 524) < 0.01 && Math.abs(t.y + t.height / 2 - 196) < 0.01)
})
