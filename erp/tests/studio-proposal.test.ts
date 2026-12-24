// 제작실 › 제안서 (proposalModel.ts): 1528 × 1080 · 시작 구성 · 인스타그램 콘텐츠와 섞이지 않음 · 안 보이는 글 알림
import test from 'node:test'
import assert from 'node:assert/strict'
import { addable, addPage, classicPreview, copyPage, removable } from '../src/lib/studio/classicModel.ts'
import { hiddenLines, SIZES, sizeOf, withFree, type Layer } from '../src/lib/studio/layers.ts'
import { allSlots, CLASSIC, defaultTitle, emptyDoc, fieldsOf, maxPages, missing, pageName, SERIES, seriesOf, setField } from '../src/lib/studio/model.ts'
import { addCell, cellsOf, dropCell, moveCell, PROPOSAL_KINDS, setAllTints, setTint, tintOf, ZONE } from '../src/lib/studio/proposalModel.ts'
import { tile } from '../src/lib/studio/tile.ts'

const make = () => emptyDoc('proposal', new Date('2026-12-23T16:00:00Z'), true)

test('시작 구성: 한 장 1528 × 1080, 14장, 같은 모양의 장은 하나씩', () => {
  const d = make(), { w, h } = sizeOf(d)
  assert.deepEqual([w, h, d.pages.length, d.info![1]], [1528, 1080, 14, '2026.12.24'])
  assert.deepEqual(d.pages.filter(p => p[0] === 'divider').map(p => p[3]), ['Concept', 'Design'])
  for (const kind of ['mood', 'zone']) assert.equal(d.pages.filter(p => p[0] === kind).length, 1, kind)
  for (const p of d.pages) assert.equal(p.length, PROPOSAL_KINDS[p[0]].texts.length + 2, p[0])
  assert.equal(new Set(allSlots('proposal', d)).size, d.pages.reduce((a, p) => a + (p[1] ? p[1].split(',').length : 0), 0), '사진 자리가 겹치지 않음')
})
test('인스타그램 콘텐츠 목록 · 크기 고르기에는 나오지 않음', () => {
  assert.ok(!SERIES.some(s => s.key === 'proposal') && !CLASSIC.some(s => s.key === ('proposal' as string)) && !SIZES.some(s => s.key === 'a4'))
  assert.deepEqual([seriesOf('proposal').name, maxPages('proposal'), maxPages('interview')], ['제안서', 40, 20])
})
test('예시 글은 미리보기에만: 저장되는 글과 남은 것 확인에는 빈칸', () => {
  const d = make(), title = fieldsOf('proposal', d, 0)[0]
  assert.equal(title.value, '')
  assert.ok(title.hint && classicPreview('proposal', d).pages[0][2] === title.hint)
  assert.ok(missing('proposal', d).some(m => m.page === 0 && m.text === '글 3칸'))
  assert.equal(defaultTitle('proposal', d), '새 제안서')
  assert.equal(defaultTitle('proposal', setField(d, title.at, '가나다 제안서')), '가나다 제안서')
})
test('장: 표지와 마지막은 그대로, 구역은 어디에나 더하고 번호가 이어짐', () => {
  const d = make(), last = d.pages.length - 1, zone = d.pages.findIndex(p => p[0] === 'zone')
  assert.deepEqual([removable('proposal', d, 0), removable('proposal', d, last), removable('proposal', d, zone)], [false, false, true])
  assert.ok(addable('proposal', d).filter(k => k.kind.startsWith('zone')).length === 1 && !addable('proposal', d).some(k => k.kind === 'cover'))
  const { doc, at } = addPage('proposal', d, 'zone', last)
  assert.deepEqual([at, doc.pages[at][0], doc.pages[at][3], doc.pages[at + 1][0], doc.size], [last, 'zone', 'ZONE 02', 'end', 'a4'])
  assert.equal(copyPage('proposal', d, zone).pages[zone + 1][3], 'ZONE 01')
  assert.match(pageName('proposal', d, zone), /^구역/)
})
test('글자 색: 하나씩 · 모든 장 한꺼번에 · 처음 색으로, 장을 복제해도 따라감', () => {
  const d = make(), base: [string, string] = ['3', '#a8705a'], one = setTint(d, 1, '3', '#112233')
  assert.deepEqual([tintOf(one, 1, base), tintOf(one, 2, base)], ['#112233', '#a8705a'])
  assert.equal(tintOf(copyPage('proposal', one, 1), 2, base), '#112233')
  const all = setAllTints(one, '#445566')
  assert.deepEqual([tintOf(all, 1, base), tintOf(all, 2, base), tintOf(setTint(all, 2, '3', '#778899'), 2, base)], ['#445566', '#445566', '#778899'])
  assert.equal(tintOf(setAllTints(all, null), 1, base), '#a8705a')
  assert.equal(tintOf(setTint(one, 1, '3', null), 1, base), '#a8705a')
  assert.ok(!fieldsOf('proposal', d, 1).some(f => f.label === '글자 색'), '입력 칸으로는 보이지 않음')
})
test('색상 칸: 고른 색이 그대로 컬러코드, 어두운 색 위 글은 흰색', () => {
  const d = make(), n = d.pages.findIndex(p => p[0] === 'mood'), f = fieldsOf('proposal', d, n).filter(x => x.color)
  assert.equal(f.length, 5)
  const at = Number(f[0].at[2]), e = setTint(d, n, `@${at}`, '#1a2b3c')
  assert.deepEqual([e.pages[n][at], tintOf(e, n, [`@${at}`, '']), tintOf(e, n, [`~${at}`, ''])], ['#1A2B3C', '#1A2B3C', '#ffffff'])
})
test('구역 사진: 넣은 만큼 자리가 생기고 이름표가 함께 움직임', () => {
  let d = make()
  const n = d.pages.findIndex(p => p[0] === 'zone'), tags = () => d.pages[n].slice(ZONE.tags, ZONE.tags + 3)
  assert.ok(missing('proposal', d).some(m => m.page === n && m.text.includes('공간 사진')))
  for (const k of ['a', 'b', 'c']) d = addCell(d, n, k, `${k}.jpg`, 0.75)
  d = setField(setField(d, ['pages', n, ZONE.tags], '하나'), ['pages', n, ZONE.tags + 2], '셋')
  d = moveCell(d, n, 'c', -1)
  assert.deepEqual([cellsOf(d.pages[n]), tags()], [['a', 'c', 'b'], ['하나', '셋', '']])
  const copy = copyPage('proposal', d, n), slots = cellsOf(copy.pages[n + 1])
  assert.deepEqual([slots.length, copy.photos[slots[1]], copy.ratio![slots[1]]], [3, 'c.jpg', 0.75])
  assert.equal(new Set(allSlots('proposal', copy)).size, allSlots('proposal', copy).length)
  d = dropCell(d, n, 'a')
  assert.deepEqual([cellsOf(d.pages[n]), tags(), d.photos.a], [['c', 'b'], ['셋', '', ''], undefined])
  for (let i = 0; i < 20; i++) d = addCell(d, n, `x${i}`, 'x.jpg', 1)
  assert.equal(cellsOf(d.pages[n]).length, 12)
})
test('사진 나누기: 1장부터 12장까지 빈틈없이 채우고, 세로와 가로를 알아봄', () => {
  const sets = Array.from({ length: 12 }, (_, i) => Array.from({ length: i + 1 }, (_, k) => [0.75, 1.5, 0.67, 1.33][k % 4]))
  for (const rs of sets) {
    const cells = tile(rs, 1088, 1080)
    assert.equal(cells.length, rs.length)
    assert.equal(cells.reduce((a, [, , w, h]) => a + w * h, 0), 1088 * 1080, `${rs.length}장`)
    assert.ok(cells.every(([x, y, w, h]) => x >= 0 && y >= 0 && w > 60 && h > 60 && x + w <= 1088 && y + h <= 1080))
  }
  const [a, , b] = tile([0.75, 0.75, 1.5, 1.5], 1088, 1080)
  assert.ok(a[2] < a[3] && b[2] > b[3], '세로 사진은 세로 칸, 가로 사진은 가로 칸')
})
test('직접 편집한 장에서 표에 더 적은 줄이 안 보이면 알려 줌', () => {
  const at = 2, text = (s: string): Layer => ({ id: s, t: 'text', x: 0, y: 0, w: 100, h: 20, s, look: { size: 18 } })
  const d = setField(withFree(make(), at, [text('{{9:0}}'), text('{{9:1}}'), text('{{4}}')]), ['pages', at, 9], '하나\n둘')
  assert.deepEqual(hiddenLines(d, at), [])
  assert.deepEqual(hiddenLines(setField(d, ['pages', at, 9], '하나\n둘\n셋'), at), ['셋'])
  assert.deepEqual(hiddenLines(setField(make(), ['pages', at, 9], '하나\n둘\n셋'), at), [], '직접 편집하지 않은 장은 늘 다 나옴')
})
