// 제작실 › 제안서 (proposalModel.ts): 1528 × 1080 · 시작 구성 · 인스타그램 콘텐츠와 섞이지 않음 · 안 보이는 글 알림
import test from 'node:test'
import assert from 'node:assert/strict'
import { addable, addPage, classicPreview, copyPage, removable } from '../src/lib/studio/classicModel.ts'
import { hiddenLines, SIZES, sizeOf, withFree, type Layer } from '../src/lib/studio/layers.ts'
import { allSlots, CLASSIC, defaultTitle, emptyDoc, fieldsOf, maxPages, missing, pageName, SERIES, seriesOf, setField } from '../src/lib/studio/model.ts'
import { PROPOSAL_KINDS } from '../src/lib/studio/proposalModel.ts'

const make = () => emptyDoc('proposal', new Date('2026-12-23T16:00:00Z'), true)

test('시작 구성: 한 장 1528 × 1080, 21장, 간지와 구역 번호', () => {
  const d = make(), { w, h } = sizeOf(d)
  assert.deepEqual([w, h, d.pages.length, d.info![1]], [1528, 1080, 21, '2026.12.24'])
  assert.deepEqual(d.pages.filter(p => p[0] === 'divider').map(p => p[3]), ['Concept', 'Design'])
  assert.deepEqual(d.pages.filter(p => p[0].startsWith('zone')).map(p => p[3]), ['ZONE 01', 'ZONE 02', 'ZONE 03', 'ZONE 04', 'ZONE 05', 'ZONE 06', 'ZONE 07'])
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
test('장: 표지와 마지막은 그대로, 구역은 어디에나 더함', () => {
  const d = make()
  assert.deepEqual([removable('proposal', d, 0), removable('proposal', d, 20), removable('proposal', d, 14)], [false, false, true])
  assert.ok(addable('proposal', d).some(k => k.kind === 'zone6') && !addable('proposal', d).some(k => k.kind === 'cover'))
  const { doc, at } = addPage('proposal', d, 'zone4', 20)
  assert.deepEqual([at, doc.pages[20][0], doc.pages[21][0], doc.size], [20, 'zone4', 'end', 'a4'])
  assert.equal(copyPage('proposal', d, 13).pages[14][3], 'ZONE 01')
  assert.match(pageName('proposal', d, 14), /^구역/)
})
test('직접 편집한 장에서 표에 더 적은 줄이 안 보이면 알려 줌', () => {
  const at = 2, text = (s: string): Layer => ({ id: s, t: 'text', x: 0, y: 0, w: 100, h: 20, s, look: { size: 18 } })
  const d = setField(withFree(make(), at, [text('{{9:0}}'), text('{{9:1}}'), text('{{4}}')]), ['pages', at, 9], '하나\n둘')
  assert.deepEqual(hiddenLines(d, at), [])
  assert.deepEqual(hiddenLines(setField(d, ['pages', at, 9], '하나\n둘\n셋'), at), ['셋'])
  assert.deepEqual(hiddenLines(setField(make(), ['pages', at, 9], '하나\n둘\n셋'), at), [], '직접 편집하지 않은 장은 늘 다 나옴')
})
