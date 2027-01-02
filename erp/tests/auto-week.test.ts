import { test } from 'node:test'
import type { AutoSlot } from '../src/lib/studio/autoWeekApi.ts'
import { dayBoard, editedAfterOk, filmNotes, openWeek, steps, waiting, weekTodo } from '../src/lib/studio/weekTodo.ts'
import assert from 'node:assert/strict'
import { GROUPS, inSeries, isReelLine, lineName, SERIES, shelf, WEEK, weekSpots } from '../src/lib/studio/weekPlan.ts'
import { clearSpots, creditOf, crowdRow, fit, folderName, HOWTO, howtoIssues, tidyHowto, makeDrawn, makeRoute, routeAreas, shotSince, makeHowto, answerPages, paragraphs, placeTerm, stress, makeInterview, makeTour, makeVenue, pickFolder, pickItems, pinAt, pinOf, popupName, spaceFacts, spread, trim, weekName, type HowtoWords, type Item, type Popup, type Talk, aboutSpace, joinSpaces, mailPhotos, reelJob, toldAlready, usedFolders } from '../src/lib/studio/autoMake.ts'
import { captionOf, missing } from '../src/lib/studio/model.ts'
import { addable, classicCaption, classicDoc } from '../src/lib/studio/classicModel.ts'

const DAY = '2027-01-04'
const pop = (n: number, more: Partial<Popup> = {}): Popup => ({ slug: `p${n}`, title: `예시${n} 팝업 - 부제 @성수`, region: '성수', start: '2027-01-01', end: `2027-01-${10 + n}`, hours: '11:00 – 20:00', address: '서울 성동구 연무장길 35', venue: `예시 공간 ${n}`, image: `https://cdn.imweb.me/upload/${n}.jpg`, instagram: 'https://www.instagram.com/example/', lat: 37.5431, lng: 127.0535, ...more })
const f = Array.from({ length: 12 }, (_, i) => ({ h: String(i + 10), l: i > 7 ? 3 : 2 }))
const crowd = { at: `${DAY} 09:09`, areas: [{ a: '성수카페거리', f }] }

test('편성표: 30편과 촬영한 지역의 ROUTE, 모두 10시 이후, 캐러셀 20 · 릴스 10', () => {
  assert.equal(WEEK.length, 30)
  assert.ok(WEEK.every(p => p.hm >= '10:00' && p.hm < '22:00'))
  assert.equal(WEEK.filter(p => isReelLine(p.line)).length, 10)
  assert.equal(WEEK.filter(p => p.line === 'trend').length, 7)
  const spots = weekSpots(DAY)
  assert.deepEqual([spots[0].day, spots[0].line, spots.at(-1)!.day], [DAY, 'trend', '2027-01-10'])
  assert.equal(new Set(spots.map(s => `${s.day}${s.hm}${s.line}${s.form}`)).size, 30)
  assert.ok(WEEK.every(p => GROUPS.some(g => g.lines.includes(p.line))))
  assert.deepEqual([lineName('howto', 'PLAY'), lineName('tour', '성수'), lineName('curation'), lineName('trend')], ['HOW TO PLAY', '팝업순례 성수', 'WHAT’S CURATION', 'TREND NOW'])
})

test('WHAT’S 와 HOW TO: 모든 편이 한 시리즈에만 들어감', () => {
  for (const g of GROUPS.filter(x => SERIES[x.key])) {
    for (const p of WEEK.filter(x => g.lines.includes(x.line))) assert.equal(SERIES[g.key]!.filter(x => inSeries(x, p)).length, 1, `${p.line} ${p.form}`)
  }
  assert.deepEqual(SERIES.howto!.map(x => x.name), ['HOW TO PLAY', 'HOW TO PHOTO ZONE', 'HOW TO DISPLAY', 'HOW TO ENTRANCE', 'HOW TO 월말 결산'])
})

test('한 주 모두 보기: 시리즈를 가로로 이어 놓고 빈칸은 마지막 줄에만', () => {
  // 편수 차례: TREND NOW · 팝업순례 · INTERVIEW · TIPS · VENUE · SPOT · ROUTE · CURATION · HOW TO
  const rows = (n: number[], cols = 7) => shelf(n, cols).map(i => n[i])
  assert.deepEqual(rows([7, 3, 9, 1, 3, 1, 4, 8, 7]), [7, 7, 3, 4, 1, 3, 1, 9, 8])
  assert.deepEqual(rows([7, 3, 3, 1, 3, 1, 2, 8, 4]), [7, 3, 4, 3, 1, 3, 1, 2, 8])
  // 맨 앞은 늘 그대로이고 하나도 빠지지 않음
  assert.deepEqual(shelf([8, 7, 6], 7), [0, 2, 1])
  assert.deepEqual([...shelf([2, 5, 1, 9, 3], 7)].sort(), [0, 1, 2, 3, 4])
  assert.deepEqual(shelf([], 7), [])
})

test('팝업순례 주차는 그 주의 목요일로 셈', () => {
  assert.deepEqual(['2026-11-09', '2026-11-30', '2026-12-21', '2026-12-28', '2027-01-04'].map(weekName), ['11월 2주차', '12월 1주차', '12월 4주차', '12월 5주차', '1월 1주차'])
})

test('팝업순례: 사람이 완성한 그림은 한 장씩 그대로, 글도 적은 그대로', () => {
  const m = makeDrawn(DAY, { day: DAY, form: '성수', title: '팝업순례 예시', caption: '예시 글\n\n#예시', pics: [{ url: 'a', name: '1.png' }, { url: 'b', name: '2.png' }] })
  assert.equal(missing('tour', m.doc).length, 2)
  for (const s of Object.keys(m.pics)) m.doc.photos[s] = 'x'
  assert.deepEqual([m.wait, missing('tour', m.doc), captionOf('tour', m.doc)], [[], [], '예시 글\n\n#예시'])
  assert.deepEqual(m.doc.free!.map(p => [p![0].w, p![0].h, m.pics[p![0].slot!].name]), [[1080, 1440, '1.png'], [1080, 1440, '2.png']])
})

test('팝업순례: 허락을 기다리지 않고 거절한 곳만 뺌, 지도 자리와 혼잡도까지 채우면 남는 것이 없음', () => {
  const list = [1, 2, 3, 4].map(n => pop(n))
  const all = makeTour('성수', DAY, list, { ok: ['p4'], no: [] }, crowd)
  assert.deepEqual([all.used, all.wait], [['p4', 'p1', 'p2', 'p3'], []]) // 답을 받은 곳을 앞에
  assert.match(makeTour('성수', DAY, list, { ok: [], no: ['p1', 'p2'] }, crowd).wait.join(), /팝업 2곳 \(3곳부터/)
  const said = { ok: [], no: ['p4'] }, m = makeTour('성수', DAY, list, said, crowd)
  assert.deepEqual(m.used, ['p1', 'p2', 'p3'])
  for (const s of Object.keys(m.pics)) m.doc.photos[s] = 'x'
  assert.deepEqual([m.wait, missing('tour', m.doc)], [[], []])
  assert.equal(m.doc.pages[0][3], '1월 1주차')
  assert.equal(m.doc.pages[2][2], '예시1 팝업')
  // 아침에 채운 혼잡도는 낮에 다시 만들어도 남고, 다른 날 것은 잇지 않음
  const again = makeTour('성수', DAY, list, said, null, m.doc)
  assert.deepEqual([again.wait, again.doc.pages[1]], [[], m.doc.pages[1]])
  assert.match(makeTour('성수', '2027-01-11', list, said, null, m.doc).wait.join(), /혼잡도/)
  // 다른 날 받은 혼잡도는 쓰지 않음
  assert.equal(crowdRow('성수', '2027-01-05', crowd), null)
  assert.match(makeTour('성수', DAY, list, said, null).wait.join(), /혼잡도/)
  // 지도 밖은 뺌
  assert.equal(makeTour('성수', DAY, [...list.slice(0, 2), pop(3, { lat: 37.6, lng: 127.2 })], said, crowd).used.length, 2)
})
test('지도 핀: 이름난 건물은 정한 자리, 같은 건물은 겹치지 않음', () => {
  const at = pinAt('여의도', pop(1, { venue: '더현대 서울 지하 1층', lat: null, lng: null }))!
  assert.ok(at)
  const s = spread([at, at, at, at, at, at, at]) as [number, number][]
  for (let i = 0; i < 7; i++) for (let k = 0; k < i; k++) assert.ok(Math.hypot((s[i][0] - s[k][0]) * 926, (s[i][1] - s[k][1]) * 956) >= 44)
  assert.equal(pinAt('성수', pop(1, { lat: null, lng: null })), null)
})
test('ROUTE: 한 지역에 한 편씩, 찍은 폴더를 걷는 순서로 잇고 세 번째는 다녀온 사람이 적은 맛집', () => {
  assert.equal(weekSpots('2027-01-11').some(s => s.line === 'route'), false) // 자리는 찍은 지역에만
  const dir = (d: string, name: string, files = 12) => ({ path: `#WKLY/팝업 아이템/1월/${d}/${name}/영상`, files, newest: '2027-01-08T09:00:00+00:00' })
  // 동쪽부터 차례로 놓인 곳. 폴더는 뒤섞어 준다. 예시5 는 동네를 안 적었지만 홈페이지 일정에 같은 이름이 있고, 예시9 는 어디인지 모름
  const pops = [1, 2, 3, 5].map(n => pop(n, { end: '2027-01-18', lat: 37.5431, lng: 127.0535 + (n - 3) * .0008 }))
  const folders = [dir('20270108_성수', '예시3'), dir('20270108_성수', '맛집 예시국수', 4), dir('20270108', '예시5 팝업'), dir('20270108_성수', '예시1'), dir('20270108', '예시9'), dir('20270108_홍대', '예시8'), dir('20270108_성수', '예시2')]
  const meal = { name: '예시국수', dish: '비빔국수', taste: '매콤하고 면이 쫄깃했어요', ad: true }, m = makeRoute('성수', '2027-01-15', folders, pops, meal, [])
  assert.deepEqual(m.wait, [])
  const names = m.job!.look.folders.map(folderName)
  assert.ok([['예시1', '예시2', '맛집 예시국수', '예시3', '예시5 팝업'], ['예시5 팝업', '예시3', '맛집 예시국수', '예시2', '예시1']].some(x => x.join() === names.join()), names.join())
  assert.deepEqual([m.job!.look.series, m.job!.look.ad, folderName(m.job!.source_folder)], ['route', true, '맛집 예시국수'])
  assert.match(m.job!.instructions, /3번 맛집 예시국수 \| 먹은 음식 비빔국수/); assert.match(m.job!.instructions, /1월 18일까지 \(1\.18\)/)
  // 맛집을 적기 전, 금액이 든 글, 동네를 모르는 폴더만 있을 때는 만들지 않음
  assert.match(makeRoute('성수', '2027-01-15', folders, pops, null, []).wait.join(), /맛집의 이름/)
  assert.match(makeRoute('성수', '2027-01-15', folders, pops, { ...meal, dish: '국수 9,000원' }, []).wait.join(), /금액/)
  const none = makeRoute('홍대', '2027-01-15', folders, pops, meal, [])
  assert.equal(none.job, null); assert.match(none.wait.join(), /1곳 \(2곳부터.*맛집 촬영 폴더/)
  // 금요일 21시에 올리는 것은 지난 금요일부터 전날까지 찍은 것으로만
  assert.match(makeRoute('성수', '2027-01-22', folders, pops, meal, []).wait.join(), /지난 금요일부터 성수에서 찍은 팝업 0곳/)
  // 끝난 팝업은 뺌. 맛집 폴더는 다른 릴스에 쓰지 않음
  assert.equal(makeRoute('성수', '2027-01-15', folders, pops.map(p => ({ ...p, end: '2027-01-14' })), meal, []).job, null)
  assert.equal(pickFolder('spot', '2027-01-15', [dir('20270108_성수', '맛집 예시국수')], []), null)
})
test('ROUTE: 촬영한 지역마다 만들고, 두 곳이 안 되는 지역은 자리를 만들지 않음', () => {
  const FRI = '2027-01-15', dir = (d: string, name: string, files = 6, newest = '2027-01-08T05:00:00+00:00') => ({ path: `#WKLY/팝업 아이템/1월/${d}/${name}/영상`, files, newest })
  const at = (d: string, k: string, n: number) => Array.from({ length: n }, (_, i) => dir(d, `${k}${i + 1}`)), meal = { name: '예시국수', dish: '비빔국수', taste: '쫄깃했어요', ad: false }
  const folders = [...at('20270108_잠실', '가게', 4), ...at('20270108_여의', '상점', 3), ...at('20270108_명동', '매장', 3), ...at('20270108_홍대', '하나뿐', 1), ...at('20270108', '모름', 5), ...at('20270108_팝업촬영', '모름b', 3), dir('20270108_잠실', '맛집 예시국수', 3)]
  assert.deepEqual(routeAreas(FRI, folders, []), ['잠실', '명동', '여의도'])
  assert.deepEqual([shotSince(FRI, folders), shotSince('2027-01-22', folders), routeAreas('2027-01-22', folders, []), routeAreas(FRI, [], [])], [true, false, [], []])
  const m = makeRoute('잠실', FRI, folders, [], meal, [])
  assert.deepEqual([m.wait, m.title, m.job!.look.folders.length], [[], 'WHAT’S ROUTE 잠실 1월 15일', 5]); assert.match(m.job!.instructions, /^잠실에서 걷는 순서입니다/)
  // 여의도와 영등포역 둘레는 걸어서 이어지지 않으니 섞지 않음: 폴더에 적은 이름, 일정이 '여의도'로만 적힌 곳은 주소로
  const two = [...at('20270108_영등포', '상점a', 2), ...at('20270108_여의도', '상점b', 2)], ydp = [1, 2].map(n => pop(n, { title: `상점a${n} 팝업`, region: '여의도', address: '서울 영등포구 영중로 15', end: '2027-01-18' }))
  assert.deepEqual([routeAreas(FRI, two, []).sort(), routeAreas(FRI, two, ydp).sort()], [['여의도', '영등포'], ['여의도', '영등포']])
  assert.deepEqual(routeAreas(FRI, two, [1, 2].map(n => pop(n, { title: `상점a${n} 팝업`, region: '여의도', address: '서울 영등포구 여의대로 108', end: '2027-01-18' }))), ['여의도'])
  // 올리는 날 찍은 것은 다음 금요일 몫이고, 이미 ROUTE 로 만든 폴더는 다시 세지 않음
  assert.deepEqual(routeAreas('2027-01-08', folders, []), []); assert.equal(shotSince('2027-01-08', folders), false)
  assert.deepEqual(routeAreas(FRI, folders, [], folders.slice(0, 3).map(f => f.path)), ['명동', '여의도'])
  assert.deepEqual(makeRoute('여의도', FRI, folders, [], meal, []).wait, ['맛집 촬영 폴더를 기다립니다 (예: 20270108_여의도 / 맛집 가게이름 / 영상)'])
  // 폴더를 한곳에 넣었어도 홈페이지 일정에 다른 지역으로 있는 팝업은 그 지역으로 세고, 끝난 팝업은 뺌. 지도가 없는 지역은 좌표로 걷는 차례를 정함
  const seen = at('20270108_성수', '예시', 5), pops = [1, 2, 3, 4].map(n => pop(n, { region: '잠실', end: n === 4 ? '2027-01-14' : '2027-01-18', lat: 37.51, lng: 127.1 + (n % 3) * .001 }))
  assert.deepEqual(routeAreas(FRI, seen, pops), ['잠실'])
  const walk3 = makeRoute('잠실', FRI, [...seen, dir('20270108_잠실', '맛집 예시국수', 3)], pops, meal, []).job!.look.folders.map(folderName)
  assert.ok([['예시3', '예시1', '맛집 예시국수', '예시2'], ['예시2', '예시1', '맛집 예시국수', '예시3']].some(x => x.join() === walk3.join()), walk3.join())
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
test('VENUE: 말 중간에서 끊지 않고, 넓이 둘과 많은 특징은 장을 나눔', () => {
  const summary = '▪ 위치: 서울 예시구 예시로 38, 1층 · 예시역 4번 출구에서 걸어서 3분▪ 대관층 / 총층 : 1F · 마당▪ 공간 평수 · 라운지 : 약 38.4평 · 마당 : 약 20평▪ 공간 특이 사항 : 건물 앞 광고판 약 5.9×8.2m(3일 이상 대관할 때만) · 천장고 3.2m · 오전 11시 이전 반입 · 통창 · 출입구 2곳'
  const m = makeVenue(DAY, [{ idx: 7, title: '예시관', summary, images: ['a', 'b', 'c', 'd', 'e'], points: [], apply: ['전면 광고판은 3일 이상 대관 조건이 붙어 있으므로 기간을 함께 맞추세요.'] }], []), p = m.doc.pages
  assert.deepEqual(p.map(x => x[0]), ['cover2', 'spec2', 'spec2', 'spec2', 'spec2', 'end2'])
  assert.deepEqual([p[0][5], p[1][5], p[2][5]], ['서울 예시구 예시로 38, 1층\n**천장고 3.2m**', '서울 예시구 예시로 38, 1층\n1F, 마당', '라운지 : 약 38.4평\n마당 : 약 20평'])
  assert.deepEqual([p[3][4], p[3][5]], ['1\n조건\n2\n3', '건물 앞 광고판 약 5.9×8.2m\n3일 이상 대관할 때만\n천장고 3.2m\n오전 11시 이전 반입'])
  assert.ok(!JSON.stringify(p).includes('붙어'))
  // 번지와 소개 글(OVERVIEW)은 섞지 않음
  const g = spaceFacts('▪ 위치 : 서울특별시 예시구 예시로29다길 13(예시동 335-24) · 예시역 도보 5분▪ 공간 특이 사항 : 통창 · 판매대 8개OVERVIEW : 모퉁이 상가. 브랜드 팝업 · 런칭쇼.[fac]')
  assert.deepEqual([g.where, g.traits], ['서울 예시구 예시로29다길 13', ['통창', '판매대 8개']])
})
test('VENUE: 공간 쪽이 메일로 보낸 사진을 이어 쓰고, 넓이를 모르면 그 칸을 뺌', () => {
  const files = ['1.jpg', '2.jpg', '10.jpg', 'yesi_floorplan.jpg', '대기열1.png', 'image001.png', 'image.png', '01_COVER.png', '1F 도면.png'].map((name, i) => ({ name, drive: `d${i}` }))
  const photos = mailPhotos(files)
  assert.deepEqual(photos.map(p => p.name), ['d0-1.jpg', 'd1-2.jpg', 'd2-10.jpg'])
  const summary = '▪ 위치 : 서울 예시구 예시로 1 2층▪ 대관층 / 총층 : 2층▪ 공간 특이 사항 : 층고 3.2m · 출입문 폭 70cm · 1·2층과 같은 넓이'
  assert.deepEqual(spaceFacts(summary).traits, ['층고 3.2m', '출입문 폭 70cm', '1·2층과 같은 넓이'])
  const m = makeVenue(DAY, [{ idx: 9, title: '홍대 예시관 팝업 대관', summary, images: [], points: [], apply: [], photos }, { idx: 10, title: '사진 없는 곳', summary, images: [], points: [], apply: [] }], [])
  for (const s of Object.keys(m.pics)) m.doc.photos[s] = 'x'
  assert.deepEqual([m.wait, missing('venue', m.doc), m.used, m.doc.pages[0][2], m.title], [[], [], ['9'], '층고 3.2m', 'WHAT’S VENUE 홍대 예시관'])
  assert.ok(!JSON.stringify(m.doc).includes('넓이\n'))
  // 메일 제목에 공간 이름이 다 들어 있어야 그 공간의 사진
  assert.deepEqual([aboutSpace("[더위클리] '예시관' 공간 소개", '홍대 예시관 팝업 대관'), aboutSpace('오후 미팅 안내', '갤러리 오후'), aboutSpace('갤러리 오후 자료', '갤러리 오후'), aboutSpace('성수 공간 대관', '성수 공간'), aboutSpace('삼성 예시 회사 견적', 'YESI-HALL 삼성')], [true, false, true, false, false])
  // 사람이 고른 사진은 홈페이지 사진에 이어 붙고, 빈 목록이면 메일에서도 찾지 않음
  const home = [{ idx: 1, title: '가', summary: '', images: ['u'], points: [], apply: [] }, { idx: 2, title: '나', summary: '', images: [], points: [], apply: [] }]
  const j = joinSpaces(home, [{ idx: 1, photos: [{ drive: 'x', name: 'x.jpg' }] }, { idx: 2, photos: [] }, { idx: 3, title: '다', summary: '사실' }, { idx: 4, photos: [] }])
  assert.deepEqual(j.map(x => [x.idx, x.title, x.images.length, x.photos?.length]), [[1, '가', 1, 1], [2, '나', 0, 0], [3, '다', 0, undefined]])
})
test('INTERVIEW: 사진이 적으면 사진 장을 줄이고, 이미 올린 브랜드는 뺌', () => {
  const a = '저희는 이 골목을 오래 지켜봤습니다. 그래서 이곳을 골랐습니다.', answers = { Q1: a, Q2: a, Q4: a, Q6: a, Q9: a }
  const t: Talk = { id: 't', brand: '예시 (운영사)', event_name: '예시픽 팝업 - 부제', venue: '성수', image_use: '가능 (포스터 1장)', answers, photos: [1, 2, 3].map(i => ({ drive: String(i), name: `${i}.jpg` })) }
  const m = makeInterview(DAY, [t], [])
  for (const s of Object.keys(m.pics)) m.doc.photos[s] = 'x'
  assert.deepEqual([Object.keys(m.pics).length, m.wait, missing('interview', m.doc)], [1, [], []])
  // 사진을 더 많이 쓸 수 있는 곳이 먼저
  assert.deepEqual(makeInterview(DAY, [t, { ...t, id: 'u', image_use: '가능' }], []).used, ['u'])
  assert.match(makeInterview(DAY, [{ ...t, photos: [] }], []).wait.join(), /표지 사진/)
  assert.deepEqual([toldAlready(t, ['예시픽 인터뷰 기사']), toldAlready(t, ['예시픽 팝업 릴스']), toldAlready(t, ['다른곳 인터뷰'])], [true, false, false])
})
test('INTERVIEW: 골라 둔 문답은 그 날 먼저 쓰고, 답변에 없는 말은 넣지 않음', () => {
  const t: Talk = { id: 'p', brand: '예시 작가', event_name: '예시 전시', venue: '홍대', answers: null, image_use: '가능', photos: [1, 2, 3].map(i => ({ drive: String(i), name: `${i}.jpg` })),
    picked: { day: DAY, line: '나무를 골랐습니다', who: ['작가', '예시'], qa: [['왜 나무인가요?', '가장 가까운 재료라서 나무를 골랐습니다.'], ['무엇이 어려웠나요?', '한눈에 볼 자리가 없었습니다.']], cards: [['왜', '나무일까', '가장 가까운 재료라서'], ['지어낸', '말', '아무도 하지 않은 말']] } }
  const m = makeInterview(DAY, [t], [])
  for (const s of Object.keys(m.pics)) m.doc.photos[s] = 'x'
  assert.deepEqual([m.used, m.wait, missing('interview', m.doc), m.doc.pages.map(p => p[0])], [['p'], [], [], ['cover2', 'photo2', 'qa2', 'qa2', 'end2']])
  // 사진 장이 여럿이어도 문답 사이에 끼우지 않고, 문답은 물은 순서 그대로
  const two = makeInterview(DAY, [{ ...t, picked: { ...t.picked!, cards: [['왜', '나무일까', '가장 가까운 재료라서'], ['설치의', '어려움', '한눈에 볼 자리가']] } }], []).doc.pages
  assert.deepEqual([two.map(p => p[0]), two.filter(p => p[0] === 'qa2').map(p => p[2])], [['cover2', 'photo2', 'photo2', 'qa2', 'qa2', 'end2'], ['왜 나무인가요?', '무엇이 어려웠나요?']])
  assert.ok(!JSON.stringify(m.doc).includes('아무도 하지 않은'))
  assert.equal(m.doc.info?.[2], '더위클리') // 우리가 찍은 사진
  assert.deepEqual([makeInterview('2030-01-01', [t], []).used, makeInterview(DAY, [t], ['p']).used], [[], []])
})
test('INTERVIEW: 답변 원문만, 3번과 10번은 어디에도 없음', () => {
  const a = '저희는 이 골목을 오래 지켜봤습니다. 그래서 이곳을 골랐습니다.\n\n두 번째 문단입니다.'
  const t: Talk = { id: 't', brand: '예시 브랜드', event_name: '예시 팝업', venue: '성수', image_use: '가능', answers: { Q1: a, Q2: '싣지 않는 답', Q3: '비밀예산', Q4: a, Q6: a, Q9: a, Q10: '비밀계획' }, photos: Array.from({ length: 5 }, (_, i) => ({ drive: String(i), name: `${i}.jpg` })) }
  const m = makeInterview(DAY, [t], [])
  for (const s of Object.keys(m.pics)) m.doc.photos[s] = 'x'
  assert.ok(!JSON.stringify(m).includes('비밀'))
  assert.deepEqual(m.wait, [])
  assert.deepEqual(missing('interview', m.doc), [])
  assert.match(makeInterview(DAY, [{ ...t, image_use: '미확인' }], []).wait.join(), /허락/)
  assert.equal(Object.keys(makeInterview(DAY, [{ ...t, image_use: '미확인' }], []).pics).length, 0)
  assert.equal(trim('가나다. 라마바사.', 8), '가나다.')
  // 네 질문만, 짧은 질문과 받은 원문으로. 다른 번호의 답은 싣지 않음
  const said = (x: typeof m) => x.doc.pages.filter(p => p[0] === 'qa2')
  assert.deepEqual([said(m).length, said(m)[0][2], said(m).map(p => p[3].replaceAll('**', '')).every(v => v === a), JSON.stringify(m).includes('싣지 않는 답')], [4, '예시 브랜드는 어떤 브랜드인가요?', true, false])
  // 답이 없거나 금액이 든 질문은 비워 두고 몇 번인지 알림
  const b = '예시 가게는 ‘손이 먼저 가는 곳’에서 시작했습니다. 운영 방향도 이 기준에서 늘 출발하고 있습니다.', x = makeInterview(DAY, [{ ...t, answers: { Q1: b, Q4: b, Q6: '사은품은 2만원부터 드렸습니다.', Q9: b } }], []), y = makeInterview(DAY, [{ ...t, answers: { Q1: b, Q4: b, Q6: b } }], [])
  assert.ok(!JSON.stringify(x).includes('2만원') && x.doc.pages[0].join('').includes('손이 먼저') && !x.doc.pages[0].join('').includes('이 기준'))
  assert.match(x.wait.join(), /장 빈 글 칸: 6번 질문의 답변에 금액/); assert.match(y.wait.join(), /9번 질문의 답변이 없습니다/)
  assert.ok(missing('interview', { ...x.doc, photos: Object.fromEntries(Object.keys(x.pics).map(k => [k, 'x'])) }).length > 0)
  // 네 답이 모두 있는 곳이 먼저이고, 같은 사진은 한 번만
  assert.deepEqual(makeInterview(DAY, [{ ...t, id: 'half', answers: { Q1: b, Q4: b, Q6: b } }, t], []).used, ['t'])
  assert.equal(Object.keys(makeInterview(DAY, [{ ...t, photos: [t.photos[0], t.photos[0], { ...t.photos[1], name: '0.jpg' }] }], []).pics).length, 1)
})
test('INTERVIEW: 새 편은 12/26 확정 디자인이고, 하루 쓴 디자인으로 만든 것은 그대로 열림', () => {
  const a = '저희는 ‘머무는 자리’를 기준으로 골랐습니다. 이 골목을 오래 지켜본 뒤에 정한 곳입니다.', t: Talk = { id: 't', brand: '예시 브랜드', event_name: '예시 팝업', venue: '예시몰 1층(예시로 1) · 1/2~1/9', image_use: '가능', answers: { Q1: a, Q4: a, Q6: a, Q9: a }, photos: [{ drive: '1', name: '1.jpg' }] }
  const m = makeInterview(DAY, [t], []), [, , part, who, brand, what, said] = m.doc.pages[0]
  assert.deepEqual([part, who, brand, what, said], ['', '', '예시 브랜드', '예시 팝업', '**“저희는 ‘머무는 자리’를**\n**기준으로 골랐습니다”**'])
  assert.deepEqual(m.doc.info!.slice(3), [DAY.slice(2).replaceAll('-', '. '), '예시몰 1층(예시로 1)', placeTerm(t.venue, DAY).ko])
  const post = classicCaption('interview', m.doc), old = classicDoc('interview', DAY, ['cover3', 'photo3', 'qa3', 'end3'])
  assert.ok(post.startsWith('THE WEEKLY POP-UP NEWS | BRAND INTERVIEW') && post.includes('✨ 예시몰 1층에 예시 브랜드 팝업이') && post.includes('<예시 팝업>') && post.includes('📍 예시몰 1층(예시로 1)'))
  assert.equal(post.match(/#\S+/g)!.length, 5)
  old.pages[0].splice(2, 4, '예시 브랜드', '예시몰', '예시\n팝업', '소개'); old.info = ['', '', '예시', '예시로 1', '']
  assert.ok(classicCaption('interview', old).includes('✨ 예시몰에 예시 브랜드 팝업이') && addable('interview', old).every(x => x.kind.endsWith('3')))
})
test('INTERVIEW: 긴 답은 문단 끝에서 나누고 한 글자도 버리지 않음', () => {
  const p = '예시 문장을 길게 적어 한 줄을 채웁니다. '.repeat(8).trim(), long = [p, p, p, p, p].join('\n\n'), ps = answerPages(long)
  assert.ok(ps.length > 1 && ps.length <= 3)
  assert.equal(ps.join('\n\n'), long)
  assert.deepEqual(answerPages('짧은 답입니다.'), ['짧은 답입니다.'])
  const one = '한 문단으로만 적은 아주 긴 답변의 문장입니다. '.repeat(40).trim()
  assert.equal(answerPages(one).join(' '), one)
  assert.equal(paragraphs('첫 문장입니다.\n둘째 문장은 중간에서,\n줄이 바뀝니다.\n• 하나\n• 둘'), '첫 문장입니다.\n\n둘째 문장은 중간에서, 줄이 바뀝니다.\n• 하나\n• 둘')
  assert.equal(stress('인사드립니다 반갑습니다.\n\n가장 중요한 기준은 오래 머무는 자리였습니다. 네.'), '인사드립니다 반갑습니다.\n\n**가장 중요한 기준은 오래 머무는 자리였습니다.** 네.')
  assert.equal(stress('예시 브랜드의 방향도 이 기준에서 출발합니다.'), '예시 브랜드의 방향도 이 기준에서 출발합니다.')
})
test('INTERVIEW: 표에 적힌 장소와 기간', () => {
  assert.deepEqual(placeTerm('예시몰 1층(서울 예시구 예시로 1) · 12/25~1/7', '2026-12-30'), { place: '예시몰 1층(서울 예시구 예시로 1)', short: '예시몰 1층', term: '26. 12. 25. FRI\n- 27. 01. 07. THU', ko: '2026년 12월 25일 ~ 2027년 1월 7일' })
  assert.deepEqual([placeTerm('성수', '2026-12-30').term, placeTerm(null, '2026-12-30').place], ['', ''])
})
test('HOW TO: 사진 출처는 글에 적힌 대로만', () => {
  assert.deepEqual(['문 앞. 사진: 더위클리 촬영.▪ Location: 서울', '사진 제공 | 더위클리EXAMPLE 매장', '등을 세웠다. 사진 제공: 예시재단.▪ Location', '사진 제공: 예시 X 보기 (@a_b @c).▪ L', '벽에 사진을 붙였다.▪ Location: 서울', ''].map(creditOf),
    ['사진 더위클리', '사진 더위클리', '사진 제공 예시재단', '사진 제공 예시 X 보기', '', ''])
  // 우리가 찍은 사진부터 고르고, 출처를 모르는 카드에는 팝업 이름만
  const say = ['사진: 더위클리 촬영.', '사진: 더위클리 촬영.', '', '사진 제공: 예시재단.', ''], items: Item[] = say.map((summary, i) => ({ idx: i + 1, title: `예시${i + 1} 팝업`, summary, cat: '이벤트존', images: [`${i}.jpg`] }))
  const four = pickItems('PLAY', items, []), spots = [[.3, .4], [.5, .5], [.7, .6]]
  assert.deepEqual(four.map(i => i.idx), [2, 1, 5, 4])
  const m = makeHowto('PLAY', DAY, four, { foot: '네 곳', cover: { labels: ['가', '나', '다'], spots }, corners: four.map(() => ({ title: '가\n나', lines: ['가', '나', '다'], spots })) })
  assert.deepEqual(m.doc.pages.slice(1, 5).map(p => p.at(-1)), ['예시2 팝업 · 사진 더위클리', '예시1 팝업 · 사진 더위클리', '예시5 팝업', '예시4 팝업 · 사진 제공 예시재단'])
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
  assert.deepEqual(tidyHowto({ ...w, cover: { ...w.cover, labels: ['노란 줄무늬 천막', '간판', '문 앞 화분'] } })!.cover.labels, ['천막', '간판', '문 앞 화분'])
  // 줄바꿈을 글자로 적거나 번호 높이가 벗어난 것은 고쳐서 씀
  assert.deepEqual(howtoIssues(tidyHowto({ ...w, corners: w.corners.map(c => ({ ...c, title: '상자로 만든\\n뽑기 코너', spots: [[.02, .1], [.5, .5], [.9, .9]] })) })), [])
  const m = makeHowto('PLAY', DAY, pickItems('PLAY', items, []), w)
  for (const s of Object.keys(m.pics)) m.doc.photos[s] = 'x'
  assert.deepEqual([m.wait, missing('howto', m.doc)], [[], []])
  // 번호는 제목 글자와 아래 상자를 가리지 않고 서로 겹치지 않음
  assert.deepEqual(clearSpots([[.5, .32], [.52, .34], [.5, .7]], false), [[.5, .38], [.61, .38], [.5, .67]])
  assert.deepEqual(clearSpots([[.01, .5]], false), [[.06, .5]])
  assert.deepEqual(clearSpots([[.2, .3], [.5, .5], [.9, .75]], true), [[.2, .43], [.5, .5], [.9, .72]])
  assert.deepEqual(Object.keys(HOWTO).sort(), [...new Set(WEEK.filter(p => p.line === 'howto').map(p => p.form))].sort())
})
test('릴스: 안 쓴 새 촬영 폴더만', () => {
  const at = (d: string, x = '영상', files = 20) => ({ path: `#WKLY/팝업 아이템/1월/${d}/예시/${x}`, files, newest: `2027-01-0${d.slice(-1)}T00:00:00+00:00` })
  assert.equal(pickFolder('curation', DAY, [at('20270101'), at('20270102'), at('20270103', '사진')], [])?.path, at('20270102').path)
  assert.equal(pickFolder('curation', DAY, [at('20270102')], [at('20270102').path]), null)
  assert.equal(pickFolder('curation', '2027-03-01', [at('20270102')], []), null)
})
test('릴스: 열려 있는 팝업을 먼저 고르고, 끝나는 날은 확인된 것만 말함', () => {
  const dir = (d: string, name: string) => ({ path: `#WKLY/팝업 아이템/1월/${d}/${name}/영상`, files: 12, newest: `2027-01-0${d.slice(-1)}T00:00:00+00:00` }), folders = [dir('20270103', '모르는곳'), dir('20270102', '예시1')], pops = [pop(1, { end: '2027-01-18' })]
  const f = pickFolder('tips', '2027-01-09', folders, [], pops)!
  assert.equal(folderName(f.path), '예시1')
  assert.match(reelJob('tips', '2027-01-09', f, pops[0]).instructions, /1월 18일까지 열립니다/)
  assert.match(reelJob('tips', '2027-01-20', f, pops[0]).instructions, /날짜와 지금 열려/)
  const jobs = [{ source_folder: 'a', look: { series: 'curation' } }, { source_folder: 'b', look: null }, { source_folder: 'c', look: { series: 'tips' } }]
  assert.deepEqual([usedFolders('curation', jobs), usedFolders('tips', jobs)], [['a', 'b'], ['c']])
})
test('릴스: 팝업을 정해 둔 자리는 그 팝업만, 다른 자리는 그 팝업을 남겨 둠', () => {
  const dir = (name: string) => ({ path: `#WKLY/팝업 아이템/1월/20270108_홍대/${name}/영상`, files: 12, newest: '2027-01-08T06:00:00+00:00' }), all = [dir('예시가'), dir('예시나 팝업'), dir('예시다')]
  const pins = [{ day: '2027-01-09', hm: '15:00', line: 'curation', place: '예시나' }, { day: '2027-01-11', line: 'curation', place: '예시가' }], name = (f: { path: string } | null) => f && folderName(f.path)
  const at = (day: string, hm: string, list = all, used: string[] = []) => name(pickFolder('curation', day, list, used, [], pinOf(pins, 'curation', day, hm), pins))
  assert.deepEqual([at('2027-01-09', '15:00'), at('2027-01-11', '21:00'), at('2027-01-10', '18:00')], ['예시나 팝업', '예시가', '예시다'])
  // 정해 둔 팝업의 영상이 아직 없으면 다른 팝업으로 채우지 않는다
  assert.equal(at('2027-01-09', '15:00', [all[0], all[2]]), null)
  assert.equal(at('2027-01-10', '18:00', all.slice(0, 2)), null)
  // 시리즈가 다르면 상관없음
  assert.equal(pinOf(pins, 'tips', '2027-01-09', '15:00'), null)
  assert.equal(name(pickFolder('tips', '2027-01-09', [all[1]], [], [], null, pins)), '예시나 팝업')
})
test('처음 여는 주: 주말에도 오늘부터 올릴 확인 대기가 남았으면 이번 주, 없으면 다음 주', () => {
  const s = (day: string, status: AutoSlot['status'] = '확인 대기') => ({ day, status }) as AutoSlot, here = '2026-12-21', next = '2026-12-28', today = '2026-12-27'
  assert.equal(openWeek(here, next, [s(today)], today), here)
  assert.equal(openWeek(here, next, null, today), here)
  assert.equal(openWeek(here, next, [s('2026-12-26'), s(today, '승인'), s(today, '자료 기다림')], today), next)
  assert.equal(openWeek(next, next, [], '2026-12-28'), next)
  assert.deepEqual(waiting([s('2026-12-26'), s(today)], today).map(x => x.day), [today])
})
test('사람이 할 일: 사진 · 맛집만 모으고, 저절로 채워지는 것과 지난 날은 뺌', () => {
  const slot = (x: Partial<AutoSlot>): AutoSlot => ({ id: 'a', day: DAY, hm: '12:00', line: 'trend', form: '', status: '자료 기다림', title: '', wait: [], services: [], studio_id: null, job_id: null, review_id: null, studio: null, job: null, meal: null, ...x })
  const v = makeVenue(DAY, [{ idx: 1, title: '예시관', summary: '▪ 위치 : 서울 예시구▪ 공간 평수 : 약 30평▪ 공간 특이 사항 : 층고 3m · 주차 2대', images: ['x'], points: [], apply: [] }], [])
  v.doc.photos[Object.keys(v.pics)[0]] = 'x'
  const studio = { series: 'venue' as const, doc: v.doc, title: v.title, review_id: null }
  const list = weekTodo([slot({ id: 't', wait: ['이 날짜의 트렌드 원고를 기다립니다'] }), slot({ id: 'p1', line: 'tour', form: '성수', wait: ['이날 볼 수 있는 팝업 2곳 (3곳부터 만듦)'] }), slot({ id: 'v', line: 'venue', title: v.title, studio }), slot({ id: 'r', line: 'route', form: '홍대' }), slot({ id: 'old', line: 'venue', day: '2020-01-01', studio }), slot({ id: 'ok', line: 'venue', status: '확인 대기', studio })], DAY)
  assert.deepEqual(list.map(x => [x.what, x.name, x.text]), [['photo', v.title, '사진 2장 넣기'], ['meal', 'ROUTE 홍대', '다녀온 맛집 적기']])
})
test('글 자르기: 낱말 사이에서만', () => {
  assert.deepEqual([fit('서울 성동구 연무장길 35', 9), fit('가나다라마바사아자차', 5), popupName('예시 팝업 - 부제 @홍대'), weekName('2026-12-28')], ['서울 성동구', '', '예시 팝업', '12월 5주차'])
})

test('완성본에 남은 확인할 점은 한 문장씩, 없으면 비어 있음', () => {
  assert.deepEqual(filmNotes({ voice_note: '마지막 날을 확인하지 못했습니다. 얼굴을 봐 주세요. 얼굴을 봐 주세요.' }), ['마지막 날을 확인하지 못했습니다.', '얼굴을 봐 주세요.'])
  assert.deepEqual([filmNotes(null), filmNotes({}), filmNotes({ voice_note: ' ' })], [[], [], []])
})

test('승인한 뒤 고친 편은 그림을 다시 만들고, 고치지 않았으면 승인한 그림을 그대로 씀', () => {
  const note = (kind: '승인' | '의견', created_at: string) => ({ id: 1, version: 1, user_id: null, kind, body: '', file_id: null, at_sec: null, created_at })
  const ok = { status: '승인' as const, notes: [note('승인', '2026-12-26T15:05:01.4+00:00'), note('의견', '2026-12-27T01:00:00+00:00')] }
  assert.equal(editedAfterOk('2026-12-26T14:07:39+00:00', ok), false)
  assert.equal(editedAfterOk('2026-12-26T23:07:39+09:00', ok), false)
  assert.equal(editedAfterOk('2026-12-26T16:00:00+00:00', ok), true)
  assert.deepEqual([editedAfterOk(undefined, ok), editedAfterOk('2026-12-27T00:00:00Z', undefined), editedAfterOk('2026-12-27T00:00:00Z', { ...ok, status: '수정 요청' }), editedAfterOk('2026-12-27T00:00:00Z', { status: '승인', notes: [] })], [false, false, false, false])
})

test('요일 일곱 칸: 사람이 볼 것을 먼저 적고, 쉬는 편은 세지 않음', () => {
  const s = (day: string, status: AutoSlot['status']) => ({ day, status }), week = '2026-12-28'
  const slots = [s('2026-12-28', '올림'), s('2026-12-29', '승인'), s('2026-12-29', '확인 대기'), s('2026-12-29', '확인 대기'), s('2026-12-30', '실패'), s('2026-12-30', '확인 대기'), s('2026-12-31', '쉼'), s('2027-01-01', '올리는 중'), s('2027-01-01', '올림'), s('2027-01-03', '자료 기다림')]
  assert.deepEqual(dayBoard(week, slots).map(x => [x.day, x.n, x.say]), [['2026-12-28', 1, '모두 올림'], ['2026-12-29', 3, '확인 대기 2'], ['2026-12-30', 2, '문제 1'], ['2026-12-31', 0, '쉬는 날'], ['2027-01-01', 2, '배포 예약 1'], ['2027-01-02', 0, '쉬는 날'], ['2027-01-03', 1, '자료 기다림 1']])
  assert.deepEqual(steps(slots).map(x => `${x.name} ${x.n}`), ['자료 기다림 1', '확인 대기 3', '배포 예약 2', '올림 2', '문제 1', '쉼 1'])
})
