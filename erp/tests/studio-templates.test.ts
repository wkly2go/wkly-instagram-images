import test from 'node:test'
import assert from 'node:assert/strict'
import { addable, addPage, docFromTemplate, fixable, movePage, removePage, STARTERS, starterDoc, templateDoc, unfix } from '../src/lib/studio/classicModel.ts'
import { CLASSIC, emptyDoc, fieldsOf, pageCount, setField } from '../src/lib/studio/model.ts'
import { readCells, readSheet, sheetLines, sheetText } from '../src/lib/studio/sheet.ts'
import { canRemoveTemplate, reelBody, withReel } from '../src/lib/studio/templates.ts'

const now = new Date('2026-12-20T15:30:00Z')
test('캐러셀 템플릿: 네 디자인 모두 장 구성은 그대로, 사진 · 지도 자리는 빼고, 글은 고른 때만', () => {
  for (const s of CLASSIC) {
    const start = emptyDoc(s.key, now, true), kind = addable(s.key, start)[0]?.kind
    let d = kind ? addPage(s.key, start, kind, 1).doc : start
    for (const f of fieldsOf(s.key, d, 0)) if (!f.options) d = setField(d, f.at, '내 글')
    d = { ...d, photos: { c1: 'x' }, adjust: { c1: [1, 0, 0] }, caption: '직접', lead: '첫 문장' }
    const bare = templateDoc(s.key, d, []), full = templateDoc(s.key, d, fixable(s.key, d).map(f => f.key))
    for (const t of [bare, full]) {
      assert.deepEqual(t.pages.map(p => p.slice(0, 2)), d.pages.map(p => p.slice(0, 2)), s.key)
      assert.deepEqual([t.classic, t.photos, t.adjust], [true, {}, {}])
    }
    assert.ok(!JSON.stringify(bare).includes('내 글') && bare.caption === null && bare.lead === '')
    assert.equal(full.caption, null)
    if (s.key !== 'tour' && s.key !== 'free') assert.ok(JSON.stringify(full).includes('내 글'))
    assert.equal(pageCount(s.key, docFromTemplate(s.key, bare, '2026-12-21')), pageCount(s.key, d))
  }
})
test('캐러셀 템플릿: 제목 자리처럼 고르는 값은 글을 빼도 남고, 트렌드 날짜는 만드는 날로', () => {
  const d = emptyDoc('interview', now, true)
  assert.deepEqual(templateDoc('interview', d, []).pages.map(p => p[5]), d.pages.map(p => (p[0] === 'photo2' ? p[5] : ['cover2', 'qa2'].includes(p[0]) ? '' : undefined)))
  assert.deepEqual(docFromTemplate('trend', templateDoc('trend', emptyDoc('trend', now, true), []), '2027-01-04').info, ['27. 01. 04'])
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

test('고정한 글: 고른 칸만 남고, 장을 더하고 옮기고 빼도 같은 칸을 가리킴', () => {
  let d = emptyDoc('interview', now, true)
  d = setField(setField(d, ['pages', 3, 2], '늘 같은 제목'), ['pages', 2, 2], '이번 제목')
  const t = docFromTemplate('interview', templateDoc('interview', d, ['3.2']), '2026-12-21')
  assert.deepEqual([t.pages[3][2], t.pages[2][2], t.fixed], ['늘 같은 제목', '', ['3.2']])
  const at = (x: typeof t) => { const [n, c] = x.fixed![0].split('.').map(Number); return x.pages[n][c] }
  assert.equal(at(addPage('interview', t, 'photo2', 1).doc), '늘 같은 제목')
  assert.equal(at(movePage('interview', t, 3, -1)), '늘 같은 제목')
  assert.equal(at(movePage('interview', t, 2, 1)), '늘 같은 제목')
  assert.equal(at(removePage(t, 1)), '늘 같은 제목')
  assert.deepEqual([removePage(t, 3).fixed, unfix(t, '3.2').fixed], [[], []])
})
test('기본 템플릿: 네 디자인 안의 장만 쓰고, 더할 수 있는 장 수를 넘지 않음', () => {
  assert.equal(new Set(STARTERS.map(s => s.id)).size, STARTERS.length)
  for (const s of STARTERS) {
    const d = starterDoc(s, '2026-12-21'), slots = d.pages.flatMap(p => (p[1] ? p[1].split(',') : []))
    assert.ok(d.classic && d.pages.length <= 20 && new Set(slots).size === slots.length, s.id)
    for (const a of addable(s.series, d)) assert.ok(a.kind)
    assert.match(d.pages.at(-1)![0], s.series === 'free' ? /^page$/ : /^end[23]?$/)
  }
  assert.equal(starterDoc(STARTERS.find(s => s.id === 'tour-hongdae')!, '2026-12-21').pages[0][2], '홍대')
})
test('표: 복사한 표를 채워 붙이면 줄 바꿈과 따옴표까지 그대로, 고정한 글은 저절로', () => {
  for (const s of STARTERS.filter(s => s.series !== 'free')) {
    const base = starterDoc(s, '2026-12-21'), lines = sheetLines(s.series, base)
    assert.equal(new Set(lines.map(l => l.label)).size, lines.length, `${s.id} 칸 이름이 겹침`)
    assert.ok(readSheet(s.series, base, sheetText(s.series, base, 3), '2026-12-21').error, '채우지 않은 표')
    const cells = readCells(sheetText(s.series, base, 2)), row = cells.findIndex(r => r[0] === lines.find(l => l.at && !l.options)!.label)
    cells[row][2] = '첫 줄\n"둘째" 줄'
    const text = cells.map(r => r.map(c => (c.includes('\n') ? `"${c.replaceAll('"', '""')}"` : c)).join('\t')).join('\r\n')
    const got = readSheet(s.series, base, text, '2026-12-21')
    assert.deepEqual([got.error, got.posts.length, got.posts[0].problems, got.unknown], [null, 1, [], []], s.id)
    assert.ok(got.posts[0].doc.pages.flat().includes('첫 줄\n"둘째" 줄'), s.id)
  }
  const fixed = templateDoc('interview', setField(emptyDoc('interview', now, true), ['pages', 5, 2], '공통 질문'), ['5.2'])
  assert.ok(!sheetText('interview', fixed, 1).includes('공통 질문') && !sheetLines('interview', fixed).some(l => l.at?.join() === 'pages,5,2'))
  const p = readSheet('interview', fixed, '콘텐츠 이름\t\t가\t나', '2026-12-21').posts
  assert.deepEqual(p.map(x => [x.title, x.doc.pages[5][2]]), [['가', '공통 질문'], ['나', '공통 질문']])
  assert.notEqual(p[0].doc, p[1].doc)
})
test('표: 잘못 채운 것을 알려 줌', () => {
  const d = emptyDoc('tour', now, true), read = (t: string) => readSheet('tour', d, t, '2026-12-21')
  assert.match(read('아무 글').error!, /칸 이름을 찾지/)
  assert.match(read('콘텐츠 이름\t\t가\n콘텐츠 이름\t\t나').error!, /두 번/)
  assert.match(read(`콘텐츠 이름\t\t${Array.from({ length: 11 }, (_, i) => i).join('\t')}`).error!, /10개까지/)
  assert.deepEqual(read('콘텐츠 이름\t\t가\n1. 지도 표지 · 지역\t\t부산\n없는 칸\t\tx').posts[0].problems.length, 1)
  assert.deepEqual(read('콘텐츠 이름\t\t가\n없는 칸\t\tx').unknown, ['없는 칸'])
  assert.equal(read('칸\t콘텐츠 1\n콘텐츠 이름\t가').posts[0].title, '가', "'적는 법' 열을 지운 표")
  assert.deepEqual(readCells('"좋다" 라고\t그는 "좋다"'), [['"좋다" 라고', '그는 "좋다"']])
})
