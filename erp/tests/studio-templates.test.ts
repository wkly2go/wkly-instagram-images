import test from 'node:test'
import assert from 'node:assert/strict'
import { addable, addPage, docFromTemplate, templateDoc } from '../src/lib/studio/classicModel.ts'
import { CLASSIC, emptyDoc, fieldsOf, pageCount, setField } from '../src/lib/studio/model.ts'
import { canRemoveTemplate, reelBody, withReel } from '../src/lib/studio/templates.ts'

const now = new Date('2026-12-20T15:30:00Z')
test('캐러셀 템플릿: 네 디자인 모두 장 구성은 그대로, 사진 · 지도 자리는 빼고, 글은 고른 때만', () => {
  for (const s of CLASSIC) {
    const start = emptyDoc(s.key, now, true), kind = addable(s.key, start)[0]?.kind
    let d = kind ? addPage(s.key, start, kind, 1).doc : start
    for (const f of fieldsOf(s.key, d, 0)) if (!f.options) d = setField(d, f.at, '내 글')
    d = { ...d, photos: { c1: 'x' }, adjust: { c1: [1, 0, 0] }, caption: '직접', lead: '첫 문장' }
    const bare = templateDoc(s.key, d, false), full = templateDoc(s.key, d, true)
    for (const t of [bare, full]) {
      assert.deepEqual(t.pages.map(p => p.slice(0, 2)), d.pages.map(p => p.slice(0, 2)), s.key)
      assert.deepEqual([t.classic, t.photos, t.adjust], [true, {}, {}])
    }
    assert.ok(!JSON.stringify(bare).includes('내 글') && bare.caption === null && bare.lead === '')
    assert.ok(JSON.stringify(full).includes('내 글') && full.caption === '직접')
    assert.equal(pageCount(s.key, docFromTemplate(s.key, bare, '2026-12-21')), pageCount(s.key, d))
  }
})
test('캐러셀 템플릿: 제목 자리처럼 고르는 값은 글을 빼도 남고, 트렌드 날짜는 만드는 날로', () => {
  const d = emptyDoc('interview', now, true)
  assert.deepEqual(templateDoc('interview', d, false).pages.map(p => p[5]), d.pages.map(p => (p[0] === 'photo' ? p[5] : p[0] === 'cover' ? '' : undefined)))
  assert.deepEqual(docFromTemplate('trend', templateDoc('trend', emptyDoc('trend', now, true), true), '2027-01-04').info, ['27. 01. 04'])
})
test('릴스 템플릿: 이번 영상에 적은 지시는 지키고, 바꿔 고르면 앞 템플릿의 지시만 빠짐', () => {
  const form = { title: '성수', source_folder: 'a/b', template: 'cuts' as const, instructions: '12월 27일까지', target_seconds: 45, review_script: true }
  const a = { ...reelBody(form), template: 'detail' as const, target_seconds: 30, instructions: '굿즈를 길게' }, b = { ...a, instructions: '입구부터' }
  const one = withReel(form, a), two = withReel(one, b, a)
  assert.deepEqual([one.title, one.source_folder, one.template, one.target_seconds, one.instructions], ['성수', 'a/b', 'detail', 30, '12월 27일까지\n굿즈를 길게'])
  assert.equal(withReel(one, a).instructions, one.instructions)
  assert.equal(two.instructions, '12월 27일까지\n입구부터')
  assert.equal(withReel(two, { ...b, instructions: '' }, b).instructions, '12월 27일까지')
})
test('템플릿 지우기: 만든 사람과 관리자만', () => {
  const t = { id: 't', name: '굿즈', created_by: 'me', created_at: '' }
  assert.deepEqual([canRemoveTemplate({ id: 'me', role: 'member' }, t), canRemoveTemplate({ id: 'you', role: 'member' }, t), canRemoveTemplate({ id: 'you', role: 'admin' }, t)], [true, false, true])
})
