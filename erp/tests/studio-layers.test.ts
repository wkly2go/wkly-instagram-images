// 제작실 직접 편집 (layers.ts · classicModel.ts): 글 칸과 이어짐, 옮기기 · 크기 · 순서 · 맞춤, 장을 옮겨도 따라감
import test from 'node:test'
import assert from 'node:assert/strict'
import { addPage, classicSlots, copyPage, docFromTemplate, movePage, removePage, templateDoc } from '../src/lib/studio/classicModel.ts'
import { around, boundIn, cloned, freeOf, hit, moved, NEW, refit, reorder, resized, sizeOf, snap, textOf, typedOf, typeInto, withFree, withGroup, type Layer } from '../src/lib/studio/layers.ts'
import { captionOf, emptyDoc, fieldsOf, missing, setField } from '../src/lib/studio/model.ts'

const now = new Date('2026-12-20T15:30:00Z')
const text = (id: string, s: string, more: Partial<Layer> = {}): Layer => ({ id, t: 'text', x: 100, y: 100, w: 300, h: 50, s, look: { size: 30, lh: 40 }, ...more })
const box = (id: string, x: number, y: number, w = 100, h = 100, more: Partial<Layer> = {}): Layer => ({ id, t: 'shape', k: 'box', x, y, w, h, ...more })

test('글: 칸과 이어진 글은 칸에 담기고, 직접 적은 글은 요소에 담김', () => {
  let d = emptyDoc('trend', now, true)
  const list = [text('a', '{{2}}'), text('b', '{{4:1}}'), text('c', '사진 제공: {{i0}}'), text('d', '직접'), text('e', '{{p}} / {{t}}')]
  d = setField(setField(d, ['pages', 0, 2], '한글'), ['pages', 0, 4], '첫 줄\n둘째 줄')
  assert.equal(textOf(list[0], d, 0), '한글')
  assert.equal(textOf(list[1], d, 0), '둘째 줄')
  assert.equal(textOf(list[4], d, 0), `01 / ${String(d.pages.length).padStart(2, '0')}`)
  const one = typeInto(d, 0, list, 'b', '바꾼\n줄')
  assert.deepEqual([one.pages[0][4], freeOf(one, 0), d.pages[0][4]], ['첫 줄\n바꾼 줄', null, '첫 줄\n둘째 줄'])
  const two = typeInto(d, 0, list, 'c', '더위클리')
  assert.deepEqual([two.info![0], textOf(list[2], two, 0), typedOf(list[2], two, 0)], ['더위클리', '사진 제공: 더위클리', '더위클리'])
  assert.equal(freeOf(typeInto(d, 0, list, 'd', '새 글'), 0)![3].s, '새 글')
  assert.equal(textOf(list[2], { ...d, info: [''] }, 0), '')
})
test('옮기기 · 순서 · 묶음 · 복제는 원래 목록을 바꾸지 않음', () => {
  const list = [box('바탕', 0, 0, 1080, 1440, { lock: true }), box('a', 0, 0), box('b', 0, 0, 100, 100, { g: 'x' }), box('c', 0, 0, 100, 100, { g: 'x' })]
  const ids = (l: Layer[]) => l.map(x => x.id).join('')
  assert.deepEqual(moved(list, ['a'], 5, 7).map(l => [l.x, l.y])[1], [5, 7])
  assert.equal(list[1].x, 0)
  assert.equal(ids(reorder(list, ['a'], 'up')), '바탕bac')
  assert.equal(ids(reorder(list, ['a'], 'front')), '바탕bca')
  assert.equal(ids(reorder(list, ['c'], 'back')), '바탕cab')
  assert.equal(ids(reorder(list, ['c'], 'down')), '바탕acb')
  assert.deepEqual(withGroup(list, ['b']), ['b', 'c'])
  const two = cloned(list.slice(2))
  assert.ok(two[0].g === two[1].g && two[0].g !== 'x' && two[0].id !== 'b')
})
test('크기: 모서리는 비율과 글자까지, 옆은 폭만. 기울어 있어도 맞은편은 제자리', () => {
  const t = text('a', '글'), b = { x: 100, y: 100, w: 300, h: 50 }
  const big = resized(t, b, 'se', 300, 50), wide = resized(t, b, 'e', 60, 0)
  assert.deepEqual([big.w, big.h, big.look!.size, big.look!.lh, big.x, big.y], [600, 100, 60, 80, 100, 100])
  assert.deepEqual([wide.w, wide.look!.size], [360, 30])
  assert.equal(resized(box('b', 0, 0), box('b', 0, 0), 'nw', 500, 500).w, 12)
  const r = { ...box('c', 100, 100, 200, 100), r: 90 }, s = resized(r, r, 'e', 100, 0)
  // 90도 돌린 것의 왼쪽 끝(화면에서는 위쪽)이 그대로
  assert.deepEqual([around([s]).y, around([r]).y, around([s]).h], [50, 50, 300])
})
test('누르기 · 맞춤선: 잠근 바탕보다 앞의 것, 가운데에 가까우면 붙음', () => {
  const list = [box('바탕', 0, 0, 1080, 1440, { lock: true }), box('a', 100, 100), box('b', 150, 150)]
  assert.deepEqual([hit(list, 160, 160), hit(list, 110, 110), hit(list, 900, 900), hit(list, -20, -20)], ['b', 'a', '바탕', null])
  const s = snap({ x: 486, y: 300, w: 100, h: 100 }, [], { w: 1080, h: 1440 }, 8)
  assert.deepEqual([s.dx, s.dy, s.v, s.h], [4, 0, [540], []])
})
test('화면 크기: 바탕은 채우고 아래 띠는 아래에, 되돌아오는 크기는 화면 안', () => {
  const list = [box('바탕', 0, 0, 1080, 1440), box('띠', 0, 1412, 1080, 28), box('글', 100, 600)]
  const tall = refit(list, { w: 1080, h: 1440 }, { w: 1080, h: 1920 })
  assert.deepEqual([tall[0].h, tall[1].y, tall[2].y], [1920, 1892, 840])
  const square = refit(list, { w: 1080, h: 1440 }, { w: 1080, h: 1080 })
  assert.ok(square.every(l => l.y >= 0 && l.y + l.h <= 1080.5), JSON.stringify(square))
  assert.equal(sizeOf({ ...emptyDoc('free', now, true), size: 'story' }).h, 1920)
})
test('장을 더하고 옮기고 빼고 복제해도 직접 편집한 모양이 그 장을 따라감', () => {
  const start = emptyDoc('interview', now, true)
  const d = withFree(start, 2, [text('글', '{{2}}'), { id: 'p', t: 'photo', slot: start.pages[2][1], x: 0, y: 0, w: 10, h: 10 }])
  const where = (x: typeof d) => x.free?.map((f, i) => (f ? i : -1)).filter(i => i >= 0)
  assert.deepEqual(where(addPage('interview', d, 'photo', 1).doc), [3])
  assert.deepEqual(where(movePage('interview', d, 2, -1)), [1])
  assert.deepEqual(where(movePage('interview', d, 1, 1)), [1])
  assert.deepEqual(where(removePage(d, 1)), [1])
  assert.ok(!where(removePage(d, 2))?.length)
  const pic = { ...d, photos: { [start.pages[2][1]]: 'x' } }, two = copyPage('interview', pic, 2)
  assert.deepEqual(where(two), [2, 3])
  const [a] = classicSlots(two, 2), [b] = classicSlots(two, 3)
  assert.ok(a !== b && two.photos[a] === 'x' && two.photos[b] === 'x')
})
test('직접 편집한 장: 지운 글은 묻지 않고, 예시 글과 빈 장은 남은 것으로 알림. 템플릿에는 모양이 담김', () => {
  const d = setField(emptyDoc('interview', now, true), ['pages', 2, 2], '제목')
  assert.ok(fieldsOf('interview', withFree(d, 2, [text('a', '{{2}}')]), 2).length < fieldsOf('interview', d, 2).length)
  assert.deepEqual([...boundIn([text('a', '{{2}} {{^i0}}')])], ['2', 'i0'])
  const free = emptyDoc('free', now, true)
  assert.deepEqual(missing('free', free).map(m => m.text), ['빈 장', '게시글 첫 문장'])
  const made = withFree({ ...free, lead: '첫 문장', size: 'story' }, 0, [NEW.text(1080, 1920, true)])
  assert.deepEqual(missing('free', made).map(m => m.text), ['아직 안 바꾼 글 1개'])
  assert.match(captionOf('free', made), /^첫 문장\n[\s\S]*#더위클리/)
  const back = docFromTemplate('free', templateDoc('free', made, []), '2026-12-21')
  assert.deepEqual([back.free, back.size, back.lead], [made.free, 'story', ''])
  assert.equal(copyPage('free', made, 0).free!.length, 2)
})
