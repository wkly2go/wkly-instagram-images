// 트렌드 나우: 원고 나누기 · 보내기 전 확인 · 홈페이지 본문 · 캐러셀 (글은 모두 지어낸 것)
import { classicDoc } from '../src/lib/studio/classicModel.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { articleHtml, articleText, cardProblems, cardSource, homeIssues, homePhotoIds, parseManuscript, splitManuscripts, trendCarousel, trendPics } from '../src/lib/studio/trendArticle.ts'
import { trendDemo } from '../src/lib/studio/trendDemo.ts'
import { cardIssues, strange, toCards } from '../supabase/functions/trend-cards/rules.ts'

const MD = `# 묶음
**게시물 제목** 나눠서 여는 방: 미션 동선
**h2 (부제)** 나눠서 여는 방
**h1** “미션으로 나눈 동선”
**✔ What?** 방을 차례로 여는 방식이다.

### 💡 Trend Now
- **운영:** 12분씩 나눈다.

### 🛋️ 흐름으로 읽는 트렌드 3 · 나눠서 여는 공간
**01. 문을 — 차례로 연다**
• 사례 | 무엇을 했나: 앞 방이 끝나면 열린다.
• WHY? | 더위클리의 해석: 간격이 안내가 된다.

### 📍 지금 가 볼 공간
- 이름: 예시 전시장
- 기간: 12.31까지
- 이유: 방이 한 줄로 이어진다.

### ✔ Summary
1. 미션이 동선을 나눈다.
(분홍 줄) **순서를 정한다.**

### 출처
- 예시 매체 https://example.com/a

---
**게시물 제목** 둘째 글: 현상
`
test('원고 파일을 편마다 나누고 칸에 넣는다', () => {
  const all = splitManuscripts(MD)
  assert.deepEqual(all.map(x => x.title), ['나눠서 여는 방: 미션 동선', '둘째 글: 현상'])
  const d = parseManuscript(all[0].body, '2026-12-20')
  assert.equal(d.h1, '미션으로 나눈 동선')
  assert.equal(d.theme, '나눠서 여는 공간')
  assert.equal(d.parts[0].did, '앞 방이 끝나면 열린다.')
  assert.equal(d.parts[0].title, '문을, 차례로 연다')
  assert.deepEqual(d.space, { name: '예시 전시장', when: '12.31까지', why: '방이 한 줄로 이어진다.' })
  assert.equal(d.slogan, '순서를 정한다.')
  assert.equal(d.summary, '미션이 동선을 나눈다.')
  assert.equal(d.sources, '예시 매체 https://example.com/a')
})
test('보내기 전 확인: 공간 소개 · 출처 둘 · 금액 · 사진 출처', () => {
  const blocks = (x: object) => homeIssues({ ...trendDemo(), ...x }).filter(i => i.block).map(i => i.text).join('|')
  assert.equal(blocks({}), '')
  assert.match(blocks({ space: { name: '', when: '', why: '' } }), /가 볼 공간/)
  assert.match(blocks({ sources: '하나 https://example.com/a' }), /두 곳 이상/)
  assert.match(blocks({ lead: '입장료는 12,000원이다.' }), /금액/)
  assert.match(blocks({ nut: '[추정] 늘어난다.' }), /추정/)
  assert.match(blocks({ photos: trendDemo().photos.map(p => ({ ...p, credit: '' })) }), /1장 사진/)
})
test('홈페이지 본문: 글은 모두 이스케이프하고, 래퍼 이름과 사진 자리 셋이 그대로다', () => {
  const html = articleHtml({ ...trendDemo(), lead: '<img src=x onerror=alert(1)>', sources: '나쁜 곳 javascript:alert(1)\n예시 https://example.com/a?b=1&c=2' })
  assert.ok(html.startsWith('<div class="wkly-minumsa-20261001">'))
  assert.deepEqual(html.match(/\[사진 넣기: [^\]]+\]/g), ['[사진 넣기: 대표]', '[사진 넣기: 본문 1]', '[사진 넣기: 본문 2]'])
  assert.ok(!html.includes('<img') && !html.includes('href="javascript'))
  assert.ok(html.includes('href="https://example.com/a?b=1&amp;c=2"'))
  assert.match(articleText(trendDemo()), /지금 가 볼 공간\n예시 전시장/)
})
test('카드 글: 길이 · 줄 수 · 원고에 없는 숫자를 잡는다', () => {
  const d = trendDemo()
  assert.deepEqual(cardProblems(d), [])
  const c = structuredClone(d.cards)
  c.cover.title = '열두 글자가 훌쩍 넘는 제목'; c.pages[0].lines = '모두 987명이 왔어요.'; c.pages[1].label = '설명만'
  const got = cardIssues(c, articleText(d)).join('|')
  assert.match(got, /표지 검색어: 한 줄에 10자/); assert.match(got, /987/); assert.match(got, /큰 숫자가 없습니다/)
  assert.deepEqual(strange('12월 5일 3만 명', '2026.12.05 개막, 3만 명'), [])
  assert.equal(toCards({ ...c, pages: c.pages.slice(1) }), null)
  assert.equal(toCards({ ...c, caption: 3 })!.caption, '')
  assert.equal(toCards({ ...c, caption: '첫 줄\\n#둘' })!.caption, '첫 줄\n#둘')
  assert.match(cardIssues({ ...d.cards, caption: '글 #1 #2 #3 #4 #5 #6' }, articleText(d)).join('|'), /해시태그는 5개까지/)
})
test('캐러셀 9장: 다시 채워도 사진과 옮긴 모양은 남는다', () => {
  const d = trendDemo(), a = trendCarousel(d, '2026-12-30')
  assert.equal(a.pages.length, 9)
  assert.deepEqual([a.pages[0][0], ...a.pages[0].slice(2, 6)], ['search2', '미션 전시', '왜 차례로 열까?', '방 네 개를 순서대로 여는 전시장', '공간'])
  assert.deepEqual(homePhotoIds(a), [undefined, undefined, undefined])
  a.photos[a.pages[0][1]] = 'p0'; a.photos[a.pages[2][1]] = 'p2'; a.photos[a.pages[3][1]] = 'p3'
  d.cards.cover.title = '새 제목'
  const b = trendCarousel(d, '2026-12-30', a)
  assert.equal(b.pages[0][2], '새 제목')
  assert.deepEqual(homePhotoIds(b), ['p0', 'p2', 'p3'])
  assert.deepEqual(b.photos, a.photos)
})

test('카드 아래 자료: 게시 글에 적은 외부 매체만 적고 우리 이름은 넣지 않는다', () => {
  const d = trendDemo(), say = (caption: string, sources = d.sources) => cardSource({ ...d, sources, cards: { ...d.cards, caption } })
  const doc = trendCarousel(d, '2027-01-04')
  assert.deepEqual([1, 2, 3, 4, 5].map(n => doc.pages[n][4]), Array(5).fill('기사 출처 · 예시 매체, 예시 신문'))
  assert.equal(doc.pages[6][4], d.space.name)
  assert.equal(doc.pages[7][5], '기사 출처 · 예시 매체, 예시 신문')
  assert.ok(!JSON.stringify(doc.pages).includes('트렌드 리포트'))
  assert.equal(say('글\n\n출처: 가신문(5.14, 8.25) · 더위클리(12.1) · 가신문(9.1) · 나일보(12.11)\n#하나'), '기사 출처 · 가신문, 나일보')
  assert.equal(say('출처 줄이 없는 글', '가신문, 제목, 2026-12-09 https://example.com/1\n나일보 2026.12.23 https://example.com/2'), '기사 출처 · 가신문, 나일보')
  assert.equal(say('출처 줄이 없는 글', ''), '')
})

test('캐러셀 9장: 예전 디자인으로 만든 자료는 새 디자인으로 바뀌고 사진은 남음 · 직접 편집한 자료는 그대로', () => {
  const d = trendDemo(), kinds = ['search', 'tall', 'tall', 'tall', 'tall', 'tall', 'tall', 'insight', 'end']
  const old = { ...classicDoc('trend', '2026-12-30', kinds), photos: {} as Record<string, string> }
  old.photos[old.pages[2][1]] = 'p2'
  const next = trendCarousel(d, '2026-12-30', old)
  assert.deepEqual(next.pages.map(p => p[0]), kinds.map(k => `${k}2`))
  assert.deepEqual(homePhotoIds(next)[1], 'p2')
  assert.deepEqual(old.pages.map(p => p[0]), kinds)
  const free = trendCarousel(d, '2026-12-30', { ...old, free: [{ layers: [] } as never] })
  assert.deepEqual(free.pages.map(p => p[0]), kinds)
})

test('원고에 적어 둔 사진은 그 장의 자리로 가고, 이미 넣은 자리는 건드리지 않는다', () => {
  const d = trendDemo(), pic = (n: number) => ({ drive: `d${n}`, name: `예시-${n}.jpg` })
  d.photos = d.photos.map((p, i) => (i === 1 ? p : { ...p, pic: pic(i) }))
  const doc = trendCarousel(d, '2026-12-30'), slot = (n: number) => doc.pages[n][1]
  doc.photos[slot(0)] = '사람이 넣은 사진'
  assert.deepEqual(trendPics(d, doc), Object.fromEntries([2, 3, 4, 5, 6, 7].map(i => [slot(i), pic(i)])))
  assert.deepEqual(trendPics(trendDemo(), doc), {})
})
