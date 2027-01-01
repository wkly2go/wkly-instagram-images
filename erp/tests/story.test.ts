// 특집기사: 사진 자리와 차례 · 인용할 사실의 기준일과 출처 · 글 넣기 전 막음
import assert from 'node:assert/strict'
import test from 'node:test'
import { STORY_NAMES } from '../src/lib/lazyNames.ts'
import { rowProblem, storyRow } from '../src/lib/studio/homePost.ts'
import { emptyPopup } from '../src/lib/studio/popup.ts'
import { citeLine, emptyStory, fromHowTo, fromPopup, LEAST, MOST, storyHtml, storyIssues, storyLength, storyPhotos, storyShots, wideCrop, type StoryDoc } from '../src/lib/studio/story.ts'

const pic = (id: string, cap = '설명') => ({ from: 'popup' as const, id, cap })
const full = (o: Partial<StoryDoc> = {}): StoryDoc => ({
  ...emptyStory(), region: '성수', title: '예시 <조명> 팝업', lead: '예시 팝업이 열린다.', cover: pic('a', ''), facts: '기간: 2027년 1월 1일 ~ 1월 9일',
  key: [{ text: '방은 세 곳이다.', asof: '2026-12-28', from: '공식 안내', url: 'https://example.com/a' }],
  parts: [{ h: '첫째', body: '글', steps: '', photo: pic('b') }, { h: '둘째', body: '', steps: '하나\n둘', photo: pic('c') }, { h: '', body: '', steps: '', photo: null }],
  see: '볼 점', sources: '공식 안내 https://example.com/a', ...o,
})
const blocks = (d: StoryDoc) => storyIssues(d).filter(x => x.block).map(x => x.text)

test('다 채운 글은 막지 않고, 사진 자리와 사진 차례가 같다', () => {
  const d = full({ more: { h: '묶음', body: '', photos: [pic('d'), pic('b')] } })
  assert.deepEqual(blocks(d), [])
  assert.deepEqual(storyPhotos(d).map(p => p.id), ['a', 'b', 'c', 'd', 'b'])
  assert.equal(storyShots(d), 6)
  const r = storyRow('s', d, ['1', '2', '3', '4', '5', '6'])
  assert.equal(rowProblem(r), null); assert.equal(r.board, 'feature'); assert.equal(r.category, '특집기사'); assert.equal(r.pop, null)
  assert.match(rowProblem(storyRow('s', d, ['1']))!, /사진/)
})
test('홈페이지 글에는 태그가 새지 않고 DB 가 막는 것이 없다', () => {
  const h = storyHtml(full({ act: { label: '예약', url: 'https://example.com/b' } }))
  assert.match(h, /예시 &lt;조명&gt; 팝업/); assert.doesNotMatch(h, /<조명>/)
  assert.doesNotMatch(h, /<\s*(script|style|iframe|object|embed|form)|javascript:|\son[a-z]+\s*=/i)
  assert.doesNotMatch(h, /<h1/); assert.match(h, /wka-cover[^]*<h2><span class="wka-t1"/); assert.equal(h.match(/<div/g)?.length, h.match(/<\/div>/g)?.length)
  assert.match(h, /사진 1\. 설명<\/p>.*사진 2\. 설명/); assert.match(h, /2026년 12월 28일 기준 · 출처 <a href="https:\/\/example\.com\/a"/)
})
test('사진은 넘기는 칸 하나에 모이고, 사진 없는 단락과 표를 쓸 수 있다', () => {
  const d = full({ parts: [{ h: '가격', body: '', steps: '', table: '거울: 98,000\n엽서 <A>: 1,000', photo: null }, { h: '입구', body: '문은 2026년 12월 4일에 열었다.', steps: '', photo: pic('b') }] }), h = storyHtml(d)
  assert.deepEqual(blocks(d), [])
  assert.equal(h.match(/class="wka-slide"/g)?.length, 1); assert.doesNotMatch(h.slice(h.indexOf('wka-text'), h.indexOf('wka-slide')), /\[\[사진/)
  assert.match(h, /<th>엽서 &lt;A&gt;<\/th><td>1,000<\/td>/); assert.match(h, /<span class="wka-nb">2026년 12월 4일<\/span>/)
  assert.match(blocks(full({ parts: [{ h: '가', body: '', steps: '', table: '그냥 글', photo: null }, { h: '나', body: '다', steps: '', photo: null }] })).join(), /표는/)
  const old = full(); assert.equal('table' in old.parts[0], false); assert.doesNotMatch(storyHtml(old), /wka-tab/)
})
test('첫 화면에는 대표 사진과 제목만 있고, 대표 사진은 넘기는 칸에 다시 나오지 않는다', () => {
  const h = storyHtml(full({ title: '예시 팝업, 2월 1일까지…1층은 카페', coverAt: 0 })), top = h.slice(0, h.indexOf('wka-head'))
  assert.match(top, /wka-cover wka-y0/); assert.equal(top.replace(/<[^>]+>|\[\[사진 [12]\]\]|<div class="$/g, ''), '예시 팝업, 2월 1일까지…1층은 카페')
  assert.equal(h.match(/\[\[사진 1\]\]/g)?.length, 1); assert.match(h, /\[\[사진 3\]\]<\/p><p class="wka-cap">사진 1\. /)
  assert.match(storyHtml(full()), /wka-y50/); assert.match(storyHtml(full({ coverAt: 33 })), /wka-y50/)
})
test('사진만 넣은 단락은 본문에 빈 자리를 만들지 않는다', () => {
  const h = storyHtml(full({ parts: [{ h: '', body: '하나', steps: '', photo: null }, { h: '', body: '', steps: '', photo: pic('b') }] }))
  assert.doesNotMatch(h, /<div class="wka-p"><\/div>/); assert.match(h, /\[\[사진 3\]\]/)
})
test('신문 기사 분량보다 짧거나 길면 알리고, 막지는 않는다', () => {
  const size = (d: StoryDoc) => storyIssues(d).filter(x => /자로 (짧|깁)/.test(x.text)), d = full()
  assert.match(size(d)[0].text, /짧습니다/); assert.equal(size(d)[0].block, false)
  d.parts[0].body = '가 '.repeat(LEAST); assert.ok(storyLength(d) >= LEAST); assert.equal(size(d).length, 0)
  d.parts[0].body = '가 '.repeat(MOST); assert.match(size(d)[0].text, /깁니다/)
})
test('소제목 없이 문단만 이어 쓸 수 있고, 공간 이야기 다음에 출처가 온다', () => {
  const d = full({ parts: [{ h: '', body: '하나', steps: '', photo: null }, { h: '', body: '둘', steps: '', photo: pic('b') }], more: { h: '', body: '', photos: [pic('c')] } }), h = storyHtml(d)
  assert.deepEqual(blocks(d), []); assert.deepEqual(storyPhotos(d).map(p => p.id), ['a', 'b', 'c'])
  assert.equal(h.match(/<h2>/g)?.length, 2); assert.ok(h.indexOf('볼 점') < h.indexOf('wka-key')); assert.equal(h.match(/<div/g)?.length, h.match(/<\/div>/g)?.length)
})
test('인용할 사실에는 기준일과 출처가 있어야 한다', () => {
  assert.match(blocks(full({ key: [{ text: '세 곳', asof: '', from: '', url: 'http://x' }] })).join(), /기준일.*출처.*주소/)
  assert.ok(storyIssues(full({ key: [] })).some(x => !x.block && /핵심 정보/.test(x.text)))
})
test('빈 글 · 공간 이야기 없는 글 · 설명 없는 사진은 보내지 못한다', () => {
  assert.ok(blocks(emptyStory()).length > 5)
  assert.match(blocks(full({ see: '' })).join(), /공간에서 볼 점/)
  assert.match(blocks(full({ parts: [{ h: '가', body: '나', steps: '', photo: pic('b', '') }, { h: '다', body: '라', steps: '', photo: pic('c') }] })).join(), /사진 설명/)
  assert.match(blocks(full({ facts: '그냥 글' })).join(), /기간/)
})
test('팝업에서 시작하면 적힌 것만 옮기고, 하우투는 장마다 단락이 된다', () => {
  const p = fromPopup({ ...emptyPopup(), title: '예시', region: '홍대', start: '2027-01-02', end: '2027-01-10', venue: '예시관', sources: '공식 https://example.com/p' })
  assert.match(p.facts, /^기간: 2027년 1월 2일 ~ 2027년 1월 10일\n장소: 예시관$/); assert.equal(p.key[0].url, 'https://example.com/p'); assert.equal(p.key[0].asof, '')
  assert.equal(fromPopup(emptyPopup()).key.length, 0)
  const h = fromHowTo({ pages: [['cover', 'c1', '4가지', '', 'HOW TO\nPHOTO ZONE', ''], ['corner', 'c2', '빨간\n**전화부스**', '문을 연다\n리스를 건다', '예시 마켓 · 사진 더위클리'], ['end']], photos: { c1: 'x', c2: 'y' } }, '제목', 'r1')
  assert.equal(h.series, 'HOW TO PHOTO ZONE'); assert.equal(h.parts.length, 1); assert.equal(h.parts[0].h, '빨간 전화부스'); assert.equal(h.parts[0].photo?.cap, '예시 마켓'); assert.deepEqual(h.reels, ['r1'])
})
test('하우투 위클리에서 시작하면 아이템 하나가 한 단락', () => {
  const h = fromHowTo({ pages: [['week', 'c1', '12월 4주차', '', '참여 코너', ''], ['list', 'c2', '', '', ''], ['item', 'c3', '색을 나눈\n돌림판', '입구 옆에 세웠어요.', '예시 팝업 · 사진 더위클리'], ['end']], photos: { c1: 'x', c3: 'y' } }, 'HOW TO PLAY 12월 4주차', null)
  assert.deepEqual(h.parts.map(p => [p.h, p.body, p.steps, p.photo?.cap]), [['색을 나눈 돌림판', '입구 옆에 세웠어요.', '', '예시 팝업']])
})
test('출처 문장', () => assert.equal(citeLine(' 제목 ', '2026-12-29', 'https://www.thewklyn.com/feature/?idx=1'), '더위클리, ‘제목’, 2026년 12월 29일, https://www.thewklyn.com/feature/?idx=1'))
test('나중에 불러오는 이름에 빠진 것이 없다', () => assert.equal(Object.keys(STORY_NAMES).length, 10))
test('디스커버에 쓰는 가로 대표 사진은 16:9 · 폭 1200 이상이고 고른 자리를 남긴다', () => {
  assert.deepEqual(wideCrop(2400, 3200, 0), { x: 0, y: 0, w: 2400, h: 1350, W: 2400, H: 1350 })
  assert.equal(wideCrop(1800, 2400, 100)!.y, 2400 - 1013); assert.equal(wideCrop(4000, 3000)!.W, 2400)
  const side = wideCrop(4000, 1500)!; assert.equal(side.h, 1500); assert.ok(side.x > 0)
  assert.equal(wideCrop(1080, 1440), null); assert.equal(wideCrop(3000, 600), null)
  assert.match(storyHtml(full()), /wka-wide">\[\[사진 1\]\]<\/p><p class="wka-tall">\[\[사진 2\]\]/); assert.match(storyHtml(full()), /class="wka-by">글 더위클리 편집부 · 사진 더위클리</)
})
test('감추거나 부풀린 제목은 알린다', () => {
  const says = (title: string) => storyIssues(full({ title })).filter(x => /제목/.test(x.text)).length
  assert.equal(says('성수 예시 팝업, 2월까지 연다'), 0); assert.equal(says('성수 팝업에 이런 게?! 알고 보니'), 1); assert.equal(says('예시의 하루'), 1)
})
test('ROUTE 는 번호 붙은 들르는 곳과 가는 길, SPOT 은 사진이 먼저이고 자리마다 사진 번호가 붙는다', () => {
  const parts = [{ h: '첫 곳', body: '글', steps: '65번지까지 걷는다.', table: '시간: 12:00 ~ 20:00', photo: pic('b') }, { h: '둘째 곳', body: '글', steps: '', table: '시간: 10:00 ~ 22:00', photo: pic('c') }]
  const r = full({ series: 'WHAT’S ROUTE', parts }), h = storyHtml(r)
  assert.ok(h.includes('<span>팝업 순례</span>') && !h.includes('ROUTE'))
  assert.deepEqual(blocks(r), []); assert.match(h, /^<div class="wka wka-route">/); assert.equal(h.match(/wka-go/g)?.length, 1); assert.ok(h.indexOf('wka-text') < h.indexOf('wka-slide'))
  assert.match(h, /<p class="wka-no">2<\/p><h2>둘째 곳/); assert.equal(h.match(/<div/g)?.length, h.match(/<\/div>/g)?.length)
  const s = full({ series: 'WHAT’S SPOT', parts: [{ h: '', body: '여는 말', steps: '', photo: null }, ...parts] }), t = storyHtml(s)
  assert.match(t, /^<div class="wka wka-spot">/); assert.ok(t.indexOf('wka-slide') < t.indexOf('wka-text')); assert.match(t, /서는 자리<\/b> 65번지까지 걷는다\. \(사진 1\)/); assert.match(t, /wka-p"><p>여는 말/)
  assert.ok(storyIssues(s).some(x => /2번 찍는 자리에 서는 자리/.test(x.text)))
  assert.match(blocks(full({ series: 'WHAT’S SPOT', parts: parts.map(p => ({ ...p, photo: null })) })).join(), /찍는 자리의 사진/)
  assert.match(storyHtml(full()), /^<div class="wka"><div/)
})
