// 팝업 아이템 모으기(popup-items/rules.ts)와 HOW TO 위클리(autoMake.ts makeWeekly) · 이름과 글은 모두 지어낸 것
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fromLine, KINDS8, makeMonthly, makeWeekly, mondayOf, nthWeek, twoLines, weekItems, WEEKLY_CATS, type WeekItem } from '../src/lib/studio/autoMake.ts'
import { MONTHLY, weekSpots } from '../src/lib/studio/weekPlan.ts'
import { classicCaption } from '../src/lib/studio/classicModel.ts'
import { missing } from '../src/lib/studio/model.ts'
import { findWords } from '../src/lib/studio/popupItemFind.ts'
import { gathering, needsPins, weekTodo } from '../src/lib/studio/weekTodo.ts'
import { imagesOf, readPage, toRow, type Feed } from '../supabase/functions/popup-items/rules.ts'

const SUM = "Example Shop Pop-up in Seongsu유리 조명을 매단 흰 벽흰 벽 앞에 유리 조명을 달았다. 아래에 분홍&middot;빨강 상자를 두었다. 사진: 더위클리 촬영.▪ Location: 서울 성동구 예시로 1 (예시관)▪ Dates: 2026.12.17 &ndash; 2027.01.05▪ Industry: 뷰티#뷰티 #예시 #예시"
const feed = (o: Partial<Feed> = {}): Feed => ({ idx: 7, url: 'https://www.thewklyn.com/POPUP-ITEMS/?idx=7&bmode=view', title: '예시(EXAMPLE) 성수 팝업', summary: SUM, cat: '포토스팟', thumb: 'https://cdn.imweb.me/thumbnail/a.jpg', photo: null, at: '2026-12-27T15:30:00+00:00', start: '2026-12-17', end: '2027-01-05', views: 3, ...o })
const page = (body: string) => `<html><script>var a="유리 조명을 매단 흰 벽"</script><img src="https://cdn.imweb.me/upload/S1/logo.png"><h2>예시(EXAMPLE) 성수 팝업</h2><img src="https://cdn.imweb.me/upload/S1/one.jpg">${body}</html>`

test('요약에서 팝업, 자리, 날짜, 출처, 해시태그를 나눈다. 올린 날은 한국 시각', () => {
  const r = toRow(feed())
  assert.deepEqual([r.popup, r.posted_on, r.week, r.place, r.credit, r.tags, r.photo], ['예시(EXAMPLE) 성수 팝업', '2026-12-28', '2026-12-28', '서울 성동구 예시로 1 (예시관)', '사진 더위클리', ['뷰티', '예시'], null])
  assert.equal(r.body, '아래에 분홍·빨강 상자를 두었다.')
  assert.equal(toRow(feed({ summary: null, photo: 'https://cdn.imweb.me/thumbnail/a.jpg' })).photo, null, '작은 그림은 원본으로 보지 않음')
})
test('아이템 이름은 글 화면에서 줄이 나뉜 자리로만 안다', () => {
  const ok = readPage(page('<p>Example Shop Pop-up in Seongsu</p><p><b>유리 조명을 매단 흰 벽</b></p><p>흰 벽 앞에 유리 조명을 달았다. 아래에 분홍&middot;빨강 상자를 두었다.</p><p>사진: 더위클리 촬영.</p><p>▪ Location: 서울</p>'), SUM, imagesOf(page('')).slice(0, 1))
  assert.deepEqual(ok, { heading: '유리 조명을 매단 흰 벽', body: '흰 벽 앞에 유리 조명을 달았다. 아래에 분홍·빨강 상자를 두었다.', credit: '사진 더위클리', photo: 'https://cdn.imweb.me/upload/S1/one.jpg' })
  const other = readPage(page('<p>다른 글 이름</p><p>다른 글의 설명이다.</p>'), SUM)
  assert.deepEqual([other.heading, other.body], [null, null])
  assert.equal(readPage(page('유리 조명을 매단 흰 벽흰 벽 앞에 유리 조명을 달았다.'), SUM).heading, null, '줄이 나뉘지 않으면 짐작하지 않음')
})

const item = (n: number, o: Partial<WeekItem> = {}): WeekItem => ({ idx: n, popup: `가상${n} 팝업`, cat: '이벤트존', heading: `색을 나눈 ${n}번 돌림판`, body: '돌림판을 입구 옆에 세웠다. 바닥에 서는 자리를 표시했다.', credit: '사진 더위클리', photo: `https://cdn.imweb.me/upload/${n}.jpg`, posted_on: '2026-12-29', views: n, ...o })
const DAY = '2027-01-05', seven = [1, 2, 3, 4, 5, 6, 7].map(n => item(n))
test('앞 주 월요일부터 일요일까지 올린 것만, 한 팝업은 한 번, 여섯 곳까지', () => {
  assert.equal(mondayOf('2027-01-03'), '2026-12-28')
  const got = weekItems('PLAY', DAY, [...seven, item(8, { popup: '가상7 팝업' }), item(9, { posted_on: '2027-01-04' }), item(10, { cat: 'VMD' }), item(11, { photo: null }), item(12, { heading: null })], ['6'])
  assert.deepEqual([got.items.map(i => i.idx), got.from, got.to], [[8, 5, 4, 3, 2, 1], '2026-12-28', '2027-01-03'])
  assert.deepEqual(weekItems('PLAY', DAY, [item(1, { credit: '' }), item(2, { credit: '사진 제공 예시' }), item(3), item(4)], []).items.map(i => i.idx), [4, 3, 2, 1], '더위클리가 찍은 사진부터')
})
test('여섯이 안 차면 같은 팝업에서 하나 더, 네 곳이 안 되면 앞 주로 넓히고 센 기간을 적는다', () => {
  assert.deepEqual(weekItems('PLAY', DAY, [item(1), item(2), item(3), item(8, { popup: '가상3 팝업' }), item(9, { popup: '가상3 팝업' })], []).items.map(i => i.idx), [9, 2, 1, 8])
  const wide = [item(1), item(2), item(3, { posted_on: '2026-12-22' }), item(4, { posted_on: '2026-12-21' })], m = makeWeekly('PLAY', DAY, wide, [], DAY)
  assert.deepEqual([m.doc.pages[0][2], m.doc.pages[0][3], m.doc.pages[1][5]], ['1월 1째주 팝업하우투', '이벤트존 네 가지', '12월 21일 ~ 1월 3일 더위클리 홈페이지에 올린 아이템'])
  assert.deepEqual(makeWeekly('PLAY', DAY, wide.slice(1), [], DAY).wait, ['사진이 있는 이벤트존·굿즈&기프트 3곳 (4곳부터 만듦)'])
})
test('네 편이 홈페이지 분류 여덟 가지를 빠짐없이 나눠 맡고, 한 편 안에서는 분류를 고르게 담는다', () => {
  assert.deepEqual(Object.values(WEEKLY_CATS).flat().sort(), [...KINDS8].sort())
  const all = [1, 2, 3, 4, 5].flatMap(n => [item(n, { cat: '사인물' }), item(n + 10, { cat: '외부파사드' })]), got = (more: WeekItem[]) => weekItems('ENTRANCE', DAY, [...all, ...more], []).items.map(i => i.cat)
  assert.deepEqual(got([]), ['외부파사드', '외부파사드', '외부파사드', '사인물', '사인물', '사인물'])
  assert.deepEqual(got([item(30, { cat: '옥외광고', popup: '가상30 팝업' })]), ['외부파사드', '외부파사드', '외부파사드', '사인물', '사인물', '옥외광고'])
})
test('배포하는 날의 월과 주를 적는다', () => {
  assert.deepEqual(['2026-12-29', '2027-01-01', '2027-01-05', '2027-01-29'].map(nthWeek), ['12월 5째주', '12월 5째주', '1월 1째주', '1월 4째주'])
})
test('위클리 한 편은 표지와 마지막까지 열 장이고, 남은 칸이 없다', () => {
  const more = [item(20, { cat: 'VMD' }), item(21, { cat: 'VMD', photo: null, heading: null }), item(22, { cat: '굿즈&기프트' }), item(23, { posted_on: '2026-12-21' })]
  const m = makeWeekly('PLAY', DAY, [...seven, ...more], [], DAY)
  assert.deepEqual(m.doc.pages.map(p => p[0]), ['week', 'count', 'list', ...Array(6).fill('item'), 'end'])
  assert.deepEqual([m.title, m.used, m.wait], ['HOW TO PLAY 1월 1째주 이벤트존·굿즈&기프트 여섯 가지', ['7', '6', '5', '4', '3', '22'], []])
  assert.deepEqual(m.doc.pages[1].slice(2, 5), ['한 주 결산\n팝업 10곳, 아이템 10개', '포토스팟\n외부파사드\nVMD\n사인물\n이벤트존\n인포데스크\n굿즈&기프트\n옥외광고', '0\n0\n2\n0\n7\n0\n1\n0'], '여덟 분류를 홈페이지 이름과 순서로. 사진이 없는 것도 센다. 지난 주 것은 세지 않는다')
  assert.deepEqual(m.doc.pages[3].slice(2), ['색을 나눈\n7번 돌림판', '돌림판을 입구 옆에 세웠어요. 바닥에 서는 자리를 표시했어요.', '가상7 팝업 · 사진 더위클리', '이벤트존'])
  for (const k of Object.keys(m.pics)) m.doc.photos[k] = 'x'
  assert.deepEqual(missing('howto', m.doc), [])
  assert.match(classicCaption('howto', m.doc), /^1월 1째주 팝업하우투\n해 보고 받아 가는 재미, 무엇으로 만들었을까\n\n이벤트존·굿즈&기프트 여섯 가지\n\n1\. 색을 나눈 7번 돌림판\n돌림판을/)
  for (const f of ['PHOTO ZONE', 'ENTRANCE', 'DISPLAY']) assert.ok(makeWeekly(f, DAY, seven.map(i => ({ ...i, cat: { 'PHOTO ZONE': '포토스팟', ENTRANCE: '사인물', DISPLAY: 'VMD' }[f]! })), [], DAY).used.length === 6, f)
})
test('장소와 기간은 짧게, 모르면 적지 않는다', () => {
  assert.equal(fromLine(item(1, { place: '서울 성동구 예시로 1 (예시관)', starts: '2026-12-17', ends: '2027-01-05' })), '가상1 팝업 · 사진 더위클리\n서울 성동구 예시관 · 12월 17일 ~ 1월 5일')
  assert.equal(fromLine(item(1, { credit: '', place: '', starts: null })), '가상1 팝업')
})
test('월말 결산: 1월부터 달의 마지막 날에 한 자리', () => {
  const months = (monday: string) => weekSpots(monday).filter(s => s.form === MONTHLY)
  assert.deepEqual(months('2026-12-28'), [])
  assert.deepEqual(months('2027-01-25'), [{ day: '2027-01-31', hm: '14:00', line: 'howto', form: MONTHLY }])
  assert.deepEqual([months('2027-02-22')[0].day, months('2027-03-29')[0].day, months('2027-02-01').length], ['2027-02-28', '2027-03-31', 0])
  assert.ok(![...weekSpots('2027-01-25')].some(s => s.form !== MONTHLY && s.hm === '14:00'))
})
test('월말 결산 한 편: 분류마다 하나씩 열 장이고, 올리기 하루 전에 만든다', () => {
  const cats = ['VMD', '포토스팟', '굿즈&기프트', '이벤트존', '사인물', '외부파사드', '인포데스크'], all = cats.flatMap((cat, c) => [1, 2].map(n => item(c * 10 + n, { cat, popup: n === 2 ? '모두 하는 팝업' : `가상${c} 팝업`, posted_on: '2027-01-12' })))
  const day = '2027-01-31', out = [item(90, { posted_on: '2027-01-30' }), item(91, { posted_on: '2026-12-31' })]
  assert.deepEqual(makeMonthly(day, all, '2027-01-29').wait, ['1월 팝업 아이템을 모으는 중입니다. 1월 30일에 저절로 만듭니다'])
  const m = makeMonthly(day, [...all, ...out], '2027-01-30')
  assert.deepEqual(m.doc.pages.map(p => p[0]), ['month', 'count', ...Array(7).fill('best'), 'end'])
  assert.deepEqual([m.title, m.used.length, m.wait, m.doc.pages[0][5], m.doc.pages[2][5]], ['1월 팝업 결산 일곱 장면', 7, [], '팝업 8곳, 아이템 14개', '이달의 포토스팟'])
  assert.equal(new Set(m.doc.pages.slice(2, 9).map(p => p[4])).size, 7, '되도록 서로 다른 팝업에서')
  assert.equal(m.doc.pages[1][5], '1월 1일 ~ 1월 29일 더위클리 홈페이지에 올린 아이템')
  for (const k of Object.keys(m.pics)) m.doc.photos[k] = 'x'
  assert.deepEqual(missing('howto', m.doc), [])
  assert.match(classicCaption('howto', m.doc), /^1월 팝업 결산\n1월의 팝업, 일곱 장면으로 남겨요\n\n팝업 8곳, 아이템 14개\n분류마다 하나씩 골랐어요\n\n이달의 포토스팟\n1\. /)
  const full = makeMonthly(day, [...all, item(80, { cat: '옥외광고', popup: '가상8 팝업', posted_on: '2027-01-12' })], '2027-01-30')
  assert.deepEqual(full.doc.pages.map(p => p[0]), ['month', ...Array(8).fill('best'), 'end'], '여덟 분류가 다 있어도 열 장')
  assert.deepEqual([full.doc.pages[1][5], full.doc.pages[8][5]], ['이달의 포토스팟', '이달의 옥외광고'])
  assert.deepEqual(makeMonthly(day, all.filter(i => i.cat < 'W'), '2027-01-30').used, [])
})
test('앞 주가 끝나기 전에는 만들지 않고, 사람에게 시키지도 않는다', () => {
  const m = makeWeekly('PLAY', DAY, seven, [], '2027-01-03')
  assert.deepEqual([m.used, m.wait], [[], ['12월 28일부터 한 주의 팝업 아이템을 모으는 중입니다. 1월 4일에 저절로 만듭니다']])
  assert.doesNotMatch(m.wait[0], /번호 1, 2, 3|맡겨|곳부터 만듦/)
  // 번호를 짚던 예전 판이 남아 있어도 번호를 묻지 않음
  const slot = { id: 'a', day: DAY, hm: '15:00', line: 'howto', form: 'PLAY', status: '자료 기다림', title: '', wait: m.wait, services: [], studio_id: 's', job_id: null, review_id: null, job: null, meal: null, studio: { series: 'howto', doc: { ...m.doc, pages: [['cover', 'c1', '4가지', '줄', '제목', '가\n나\n다'], ['end', '']], photos: { c1: 'x' } }, title: '', review_id: null } } as never
  assert.ok(gathering(slot)); assert.equal(needsPins(slot), false); assert.deepEqual(weekTodo([slot], '2027-01-03'), [])
})
test('이름은 빈칸에서만 두 줄로 나눈다', () => {
  assert.equal(twoLines('트리 사이 나무 상자형 사진 인화기'), '트리 사이 나무\n상자형 사진 인화기'); assert.equal(twoLines('짧은 이름'), '짧은 이름'); assert.equal(twoLines('띄어쓰기없이길게적힌이름하나'), '띄어쓰기없이길게적힌이름하나')
})
test('찾는 말에서 검색식 글자를 뺀다', () => assert.deepEqual(findWords(' 유리,조명 (50%) a.b '), ['유리', '조명', '50', 'a', 'b']))
