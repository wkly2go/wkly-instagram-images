import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GROUPS, isReelLine, lineName, WEEK, weekSpots, routeArea } from '../src/lib/studio/weekPlan.ts'
import { crowdRow, fit, HOWTO, howtoIssues, makeRoute, makeHowto, makeInterview, makeTour, makeVenue, pickFolder, pickItems, pinAt, popupName, spaceFacts, spread, trim, weekName, type HowtoWords, type Item, type Popup, type Talk } from '../src/lib/studio/autoMake.ts'
import { missing } from '../src/lib/studio/model.ts'

const DAY = '2027-01-04'
const pop = (n: number, more: Partial<Popup> = {}): Popup => ({ slug: `p${n}`, title: `예시${n} 팝업 - 부제 @성수`, region: '성수', start: '2027-01-01', end: `2027-01-${10 + n}`, hours: '11:00 – 20:00', address: '서울 성동구 연무장길 35', venue: `예시 공간 ${n}`, image: `https://cdn.imweb.me/upload/${n}.jpg`, instagram: 'https://www.instagram.com/example/', lat: 37.5431, lng: 127.0535, ...more })
const f = Array.from({ length: 12 }, (_, i) => ({ h: String(i + 10), l: i > 7 ? 3 : 2 }))
const crowd = { at: `${DAY} 09:09`, areas: [{ a: '성수카페거리', f }] }

test('편성표: 31편, 모두 10시 이후, 캐러셀 21 · 릴스 10', () => {
  assert.equal(WEEK.length, 31)
  assert.ok(WEEK.every(p => p.hm >= '10:00' && p.hm < '22:00'))
  assert.equal(WEEK.filter(p => isReelLine(p.line)).length, 10)
  assert.equal(WEEK.filter(p => p.line === 'trend').length, 7)
  const spots = weekSpots(DAY)
  assert.deepEqual([spots[0].day, spots[0].line, spots.at(-1)!.day], [DAY, 'trend', '2027-01-10'])
  assert.equal(new Set(spots.map(s => `${s.day}${s.hm}${s.line}${s.form}`)).size, 31)
  assert.ok(WEEK.every(p => GROUPS.some(g => g.lines.includes(p.line))))
  assert.deepEqual([lineName('howto', 'PLAY'), lineName('tour', '성수'), lineName('curation'), lineName('trend')], ['HOW TO PLAY', '팝업순례 성수', 'WHAT’S CURATION', 'TREND NOW'])
})

test('팝업순례: 허락받은 곳만, 지도 자리와 혼잡도까지 채우면 남는 것이 없음', () => {
  const list = [1, 2, 3, 4].map(n => pop(n))
  const none = makeTour('성수', DAY, list, [], crowd)
  assert.equal(none.used.length, 0)
  assert.match(none.wait.join(), /허락 0곳.*후보 4곳/)
  const m = makeTour('성수', DAY, list, ['p1', 'p2', 'p3'], crowd)
  assert.deepEqual(m.used, ['p1', 'p2', 'p3'])
  for (const s of Object.keys(m.pics)) m.doc.photos[s] = 'x'
  assert.deepEqual([m.wait, missing('tour', m.doc)], [[], []])
  assert.equal(m.doc.pages[0][3], '1월 1주차')
  assert.equal(m.doc.pages[2][2], '예시1 팝업')
  // 다른 날 받은 혼잡도는 쓰지 않음
  assert.equal(crowdRow('성수', '2027-01-05', crowd), null)
  assert.match(makeTour('성수', DAY, list, ['p1', 'p2', 'p3'], null).wait.join(), /혼잡도/)
  // 지도 밖은 뺌
  assert.equal(makeTour('성수', DAY, [...list.slice(0, 2), pop(3, { lat: 37.6, lng: 127.2 })], ['p1', 'p2', 'p3'], crowd).used.length, 2)
})
test('지도 핀: 이름난 건물은 정한 자리, 같은 건물은 겹치지 않음', () => {
  const at = pinAt('여의도', pop(1, { venue: '더현대 서울 지하 1층', lat: null, lng: null }))!
  assert.ok(at)
  const s = spread([at, at, at, at, at, at, at]) as [number, number][]
  for (let i = 0; i < 7; i++) for (let k = 0; k < i; k++) assert.ok(Math.hypot((s[i][0] - s[k][0]) * 926, (s[i][1] - s[k][1]) * 956) >= 44)
  assert.equal(pinAt('성수', pop(1, { lat: null, lng: null })), null)
})
test('ROUTE: 한 동네를 걷는 코스, 가운데는 맛집', () => {
  assert.deepEqual(['2027-01-04', '2027-01-11', '2027-01-18', '2026-12-28'].map(routeArea), ['홍대', '성수', '홍대', '성수'])
  assert.equal(weekSpots('2027-01-11').find(s => s.line === 'route')?.form, '성수')
  // 동쪽부터 차례로 놓인 네 곳을 뒤섞어 줘도 지나온 길을 되돌아가지 않음
  const list = [3, 1, 4, 2, 5].map(n => pop(n, { lat: 37.5431, lng: 127.0535 + (n - 3) * .0008 })), m = makeRoute('성수', '2027-01-10', list, ['p1', 'p2', 'p3', 'p4'])
  assert.ok([['p1', 'p2', 'p3', 'p4'], ['p4', 'p3', 'p2', 'p1']].some(x => x.join() === m.used.join()))
  assert.deepEqual(m.doc.pages.map(p => p[0]), ['cover', 'course', 'place', 'place', 'meal', 'place', 'place', 'end'])
  assert.equal(m.doc.pages[1][4].split('\n')[2], '맛집')
  for (const s of Object.keys(m.pics)) m.doc.photos[s] = 'x'
  // 맛집은 저절로 채우지 않음: 사람이 적을 것만 남음
  assert.deepEqual(missing('route', m.doc).map(x => x.page), [4])
  assert.match(m.wait.join(), /맛집/)
  assert.equal(makeRoute('홍대', '2027-01-10', list, ['p1']).used.length, 0)
})
test('VENUE: 홈페이지 글에서 사실만 옮김', () => {
  const summary = 'VENUE예시 공간▪ 위치: 서울 성동구 예시길 1, 1층 &middot; 예시역 도보▪ 대관층 /총층&middot; 대관 층 : 1F &middot; 마당▪ 공간 평수&middot; 라운지 : 약 38.4평(126㎡)&middot; 마당 : 약 20평▪ 공간 특이 사항: 천장고 3.2m &middot; 자연채광 &middot; 주차 2대[ext][fp1]'
  const f = spaceFacts(summary)
  assert.deepEqual([f.floor, f.traits], ['1F, 마당', ['천장고 3.2m', '자연채광', '주차 2대']])
  const m = makeVenue(DAY, [{ idx: 5, title: '예시 공간', summary, images: ['a', 'b', 'c'], points: [], apply: [] }], [])
  for (const s of Object.keys(m.pics)) m.doc.photos[s] = 'x'
  assert.deepEqual([m.wait, missing('venue', m.doc), m.doc.pages[0][2]], [[], [], '약 38.4평'])
  assert.ok(makeVenue(DAY, [{ idx: 5, title: '예시 공간', summary, images: ['a'], points: [], apply: [] }], ['5']).wait.length)
})
test('INTERVIEW: 답변 원문만, 3번과 10번은 어디에도 없음', () => {
  const a = '저희는 이 골목을 오래 지켜봤습니다. 그래서 이곳을 골랐습니다.\n\n두 번째 문단입니다.'
  const t: Talk = { id: 't', brand: '예시 브랜드', event_name: '예시 팝업', venue: '성수', image_use: '가능', answers: { Q1: a, Q2: a, Q3: '비밀예산', Q4: a, Q7: a, Q9: a, Q10: '비밀계획' }, photos: Array.from({ length: 5 }, (_, i) => ({ drive: String(i), name: `${i}.jpg` })) }
  const m = makeInterview(DAY, [t], [])
  for (const s of Object.keys(m.pics)) m.doc.photos[s] = 'x'
  assert.ok(!JSON.stringify(m).includes('비밀'))
  assert.deepEqual(m.wait, [])
  assert.deepEqual(missing('interview', m.doc), [])
  assert.match(makeInterview(DAY, [{ ...t, image_use: '미확인' }], []).wait.join(), /허락/)
  assert.equal(Object.keys(makeInterview(DAY, [{ ...t, image_use: '미확인' }], []).pics).length, 0)
  assert.equal(trim('가나다. 라마바사.', 8), '가나다.')
})
test('HOW TO: 규칙에 걸리는 글은 쓰지 않음', () => {
  const items: Item[] = [1, 2, 3, 4, 5].map(i => ({ idx: i, title: `예시${i} 팝업`, summary: '', cat: '이벤트존', images: [`${i}.jpg`] }))
  assert.deepEqual(pickItems('PLAY', items, ['5']).map(i => i.idx), [4, 3, 2, 1])
  const spots = [[.3, .4], [.5, .5], [.7, .6]]
  const w: HowtoWords = { foot: '손이 먼저 가는 코너 네 곳', cover: { labels: ['안내', '뚜껑', '글씨'], spots }, corners: Array.from({ length: 4 }, () => ({ title: '상자로 만든\n뽑기 코너', lines: ['가', '나', '다'], spots })) }
  assert.deepEqual(howtoIssues(w), [])
  assert.ok(howtoIssues({ ...w, foot: '3만원으로 만든 코너' }).join().includes('금액'))
  assert.ok(howtoIssues({ ...w, corners: w.corners.slice(1) }).length)
  assert.ok(howtoIssues(null).length)
  const m = makeHowto('PLAY', DAY, pickItems('PLAY', items, []), w)
  for (const s of Object.keys(m.pics)) m.doc.photos[s] = 'x'
  assert.deepEqual([m.wait, missing('howto', m.doc)], [[], []])
  assert.deepEqual(Object.keys(HOWTO).sort(), [...new Set(WEEK.filter(p => p.line === 'howto').map(p => p.form))].sort())
})
test('릴스: 안 쓴 새 촬영 폴더만', () => {
  const at = (d: string, x = '영상', files = 20) => ({ path: `#WKLY/팝업 아이템/1월/${d}/예시/${x}`, files, newest: `2027-01-0${d.slice(-1)}T00:00:00+00:00` })
  assert.equal(pickFolder('curation', DAY, [at('20270101'), at('20270102'), at('20270103', '사진')], [])?.path, at('20270102').path)
  assert.equal(pickFolder('curation', DAY, [at('20270102')], [at('20270102').path]), null)
  assert.equal(pickFolder('curation', '2027-03-01', [at('20270102')], []), null)
})
test('글 자르기: 낱말 사이에서만', () => {
  assert.deepEqual([fit('서울 성동구 연무장길 35', 9), fit('가나다라마바사아자차', 5), popupName('예시 팝업 - 부제 @홍대'), weekName('2026-12-28')], ['서울 성동구', '', '예시 팝업', '12월 4주차'])
})
