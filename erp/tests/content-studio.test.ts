import test from 'node:test'
import assert from 'node:assert/strict'
import { allSlots, autoCaption, CLASSIC, defaultTitle, drawData, emptyDoc, fieldsOf, missing, pageCount, SERIES, setField, slotsOf, tourPages, weekLabel, weekOf, type StudioDoc } from '../src/lib/studio/model.ts'

const now = new Date('2026-12-20T15:30:00Z') // 한국 21일 월요일 00:30
const fill = (key: (typeof SERIES)[number]['key'], d: StudioDoc) => { for (let n = 0; n < pageCount(key, d); n++) for (const f of fieldsOf(key, d, n)) if (!f.value) d = setField(d, f.at, `${f.label}${n}`); return { ...d, lead: '첫 문장', photos: Object.fromEntries(allSlots(key, d).map(s => [s, 'x'])) } }

test('주: 한국 날짜 월요일 기준', () => {
  assert.equal(weekOf(now), '2026-12-21')
  assert.equal(weekOf(new Date('2026-12-20T14:00:00Z')), '2026-12-14')
  assert.equal(weekLabel('2026-12-28'), '12.28 – 1.3')
})
test('여섯 시리즈: 장 수가 맞고, 다 채우면 남은 것이 없고, 미리보기에는 빈 글이 없음', () => {
  for (const s of SERIES.filter(s => s.key !== 'free')) {
    const d = emptyDoc(s.key, now)
    assert.equal(pageCount(s.key, d), s.pages, s.key)
    assert.ok(missing(s.key, d).length > 0)
    assert.deepEqual(missing(s.key, fill(s.key, d)), [], s.key)
    const p = drawData(s.key, d, true)
    for (let n = 0; n < s.pages; n++) for (const f of fieldsOf(s.key, { ...d, ...p }, n)) assert.ok(f.value, `${s.key} ${n} ${f.label}`)
    assert.ok(!/undefined/.test(autoCaption(s.key, d) + defaultTitle(s.key, d)), s.key)
    assert.ok(/#더위클리/.test(autoCaption(s.key, fill(s.key, d))))
  }
})
test('같은 사진 자리는 한 번만 묻고, 원래 자료는 바꾸지 않음', () => {
  const d = emptyDoc('items', now)
  assert.equal(allSlots('items', d).length, 8)
  assert.equal(missing('items', d).filter(m => /사진/.test(m.text)).length, 1)
  const next = setField(d, ['pages', 1, 2], '티셔츠')
  assert.equal(d.pages[1][2], '')
  assert.equal(next.pages[1][2], '티셔츠')
})
test('팝업 순례: 일정형은 사진 없이 여섯 곳 · 사진형은 사진', () => {
  const d = emptyDoc('tour', now)
  assert.deepEqual(allSlots('tour', d), [])
  assert.equal(fieldsOf('tour', d, 2).filter(f => f.head).map(f => f.head).join(), 'C번 팝업,D번 팝업')
  const p = { ...d, schedule: false, pages: tourPages(false, '2026-12-21') }
  assert.equal(allSlots('tour', p).length, 6)
  assert.equal(drawData('tour', d, false).asof, '2026-12')
})
test('공간 대관 세 번째 장은 넓은 칸과 좁은 칸 사진 둘', () => assert.deepEqual(slotsOf('venue', emptyDoc('venue', now), 3), ['c24', 'c9']))
// ── 지금 인스타그램에 올라가는 디자인 (2026-12-23)
const CARRIED = ['interview', 'tour', 'venue', 'trend'] as const
test('기존 디자인 네 가지: 다 채우면 남은 것이 없고, 미리보기에는 빈 글이 없음', () => {
  assert.deepEqual(CLASSIC.map(s => s.key).sort(), [...CARRIED, 'free'].sort())
  for (const key of CARRIED) {
    const d = emptyDoc(key, now, true)
    assert.equal(d.classic, true)
    assert.equal(pageCount(key, d), CLASSIC.find(s => s.key === key)!.pages, key)
    assert.ok(missing(key, d).length > 0, key)
    const full = fill(key, d)
    // 팝업 순례는 지도 자리까지 찍어야 끝남
    if (key === 'tour') assert.deepEqual(missing(key, full).map(m => m.text), ['지도 자리 A, B, C, D, E'])
    const pins = Object.fromEntries(allSlots(key, d).map(x => [`pin:${x}`, [1, 0.5, 0.5] as [number, number, number]]))
    assert.deepEqual(missing(key, key === 'tour' ? { ...full, adjust: pins } : full), [], key)
    assert.equal(new Set(allSlots(key, d)).size, allSlots(key, d).length, `${key}: 사진 자리 이름이 겹치지 않음`)
    assert.ok(!/undefined/.test(autoCaption(key, d) + defaultTitle(key, d)), key)
  }
})
