// 팝업 스케줄 · 팝업 아이템의 글과 확인 규칙, 목록 파일 읽기
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyItem, emptyPopup, gmailUrl, homeHtml, homeIssues, itemIssues, itemOfFile, itemText, longRange, nextItems, openItems, permitMail, queueRows, readPopups, readPosted, readRange, regionOf, shortRange } from '../src/lib/studio/popup.ts'

const doc = (x = {}) => ({ ...emptyPopup(), title: '예시 팝업', venue: '예시관 1층', address: '서울 성동구 예시로 10', district: '서울 성동구', start: '2026-12-18', end: '2027-01-03', hours: '매일 11:00 – 20:00', intro: '유리 조명 서른 점을 방 세 곳에 나누어 걸었다. 방마다 밝기를 다르게 맞춰 같은 조명도 다르게 보인다.', info: '첫 방에는 탁상 조명을 두었다.\n이미지 출처: 예시 공식 인스타그램(@example)', note: '밝기를 차례로 낮췄다.', official: 'https://example.com/a', sources: 'https://example.com/a', cover: 'p1', ...x })
const thing = (x = {}) => ({ ...emptyItem('js1', 'p1'), heading: '입구의 종탑', body: '입구에 종탑을 세웠다.', ...x })
const stops = list => list.filter(i => i.block).map(i => i.text)

test('기간: 해가 바뀌면 뒤에도 연도를 쓴다', () => {
  assert.equal(longRange('2026-12-18', '2027-01-03'), '2026.12.18(금) – 2027.01.03(일)')
  assert.equal(longRange('2026-12-18', '2026-12-30'), '2026.12.18(금) – 12.30(수)')
  assert.equal(shortRange('2026-12-21', '2026-12-30'), '2026.12.21 – 12.30')
  assert.deepEqual(readRange(': 2026.12.21 – 12.30'), ['2026-12-21', '2026-12-30'])
  assert.deepEqual(readRange('2026.11.19 – 2027.01.03'), ['2026-11-19', '2027-01-03'])
})
test('지역은 주소로 고른다', () => {
  assert.equal(regionOf('서울 송파구 올림픽로 300'), '잠실'); assert.equal(regionOf('서울 중구 을지로 1'), '도심')
})
test('스케줄 글: 빠진 것과 쓰지 않는 말을 막고, 허락은 올린 뒤에 받으니 거절만 막는다', () => {
  assert.deepEqual(homeIssues(doc(), '허락', '2026-12-25'), [])
  for (const permit of ['요청 전', '요청함', '필요 없음']) assert.deepEqual(homeIssues(doc(), permit, '2026-12-25'), [])
  for (const info of ['첫 방에는 탁상 조명을 두었다.', '첫 방에는 탁상 조명을 두었다.\n이미지 출처:']) assert.ok(stops(homeIssues(doc({ info }), '허락', '2026-12-25'))[0].includes('이미지 출처'))
  assert.equal(stops(homeIssues(doc(), '거절', '2026-12-25')).length, 1)
  for (const bad of [{ cover: '' }, { end: '2026-12-20', start: '2026-12-10' }, { start: '2027-02-01' }, { sources: 'https://popga.co.kr/1' }, { instagram: 'https://example.com/x' }, { official: 'javascript:alert(1)' }, { note: '놓치지 마세요' }, { intro: `${doc().intro}!` }, { hours: '' }]) assert.ok(stops(homeIssues(doc(bad), '허락', '2026-12-25')).length, JSON.stringify(bad))
})
test('홈페이지 글: 넣은 글은 모두 이스케이프하고 빈 묶음은 싣지 않는다', () => {
  const html = homeHtml(doc({ title: '<b>가</b>', reserveUrl: 'javascript:alert(1)', reserve: '사전 예약' }))
  assert.ok(html.includes('&lt;b&gt;가&lt;/b&gt;')); assert.ok(!html.includes('<b>')); assert.ok(!html.includes('javascript:')); assert.ok(!html.includes('혜택'))
  assert.ok(homeHtml(doc({ programs: '체험' })).includes('<div class="cs-box-title">프로그램</div><div class="cs-box-body">🎁 체험</div>'))
  assert.ok(html.includes('class="cs-body wkly-intro"') && html.includes('<div class="wkly-map-slot"></div>'))
})
test('아이템: 빈 칸과 금액을 막는다', () => {
  assert.deepEqual(itemIssues(doc({ industry: '리빙' }), [thing()]), [])
  for (const bad of [[], [thing({ body: '' })], [thing({ photo: '' })], [thing({ body: '입장료는 5,000원이다.' })], Array.from({ length: 21 }, (_, i) => thing({ heading: `${i}` }))]) assert.ok(stops(itemIssues(doc({ industry: '리빙' }), bad)).length)
})
test('아이템 글 목록: 팝업마다 묶어 넣고, 다시 내보내도 같은 값이다', () => {
  const row = { k: 'js1', n: 'js1', img: 'https://cdn.example.com/a.jpg', sub: '예시 팝업', cat: '포토스팟', en: 'Example', t2: '종탑', desc: '종탑을 세웠다. 사진: 더위클리 촬영.', loc: ': 서울 송파구 올림픽로 300 예시몰 1층', dates: ': 2026.12.21 – 12.30', ind: ': 유통', kw: '#가', url: 'https://www.thewklyn.com/x?idx=1' }
  const [f, g] = readPopups(JSON.stringify([row, { ...row, n: 'js2', t2: '문', url: '' }, { ...row, sub: '다른 팝업' }]))
  assert.equal(g.doc.title, '다른 팝업')
  assert.deepEqual([f.doc.address, f.doc.venue, f.doc.district, f.doc.region, f.doc.start, f.doc.end], ['서울 송파구 올림픽로 300', '예시몰 1층', '서울 송파구', '잠실', '2026-12-21', '2026-12-30'])
  assert.deepEqual(f.links, { js1: row.url })
  assert.deepEqual(openItems(f.doc.items, f.links).map(i => i.id), ['js2'])
  const [out] = queueRows(f.doc, f.doc.items)
  for (const k of ['n', 'img', 'sub', 'cat', 'en', 't2', 'desc', 'loc', 'dates', 'ind', 'kw']) assert.equal(out[k], row[k], k)
  assert.ok(itemText(out).includes('▪ Location: 서울 송파구 올림픽로 300 예시몰 1층'))
  assert.deepEqual(readPosted(JSON.stringify([{ n: 'js2', url: row.url }, { n: '남의 것', url: row.url }]), f.doc.items), { js2: row.url })
  assert.throws(() => readPosted('[]', f.doc.items)); assert.throws(() => readPopups('글')); assert.throws(() => readPopups('[]'))
})
test('조사한 팝업 목록: 모르는 허락 상태는 요청 전으로 두고 메모에 남긴다', () => {
  const [a, b] = readPopups(JSON.stringify([{ title: '가', address: '서울 마포구 1', info: ['하나', '둘'], permit: '메일 초안', post_url: 'https://www.thewklyn.com/schedule?idx=1' }, { title: '나', permit: '요청함' }]))
  assert.deepEqual([a.permit, a.permitNote, a.doc.info, a.doc.region, a.links.home], ['요청 전', '메일 초안', '하나\n둘', '홍대', 'https://www.thewklyn.com/schedule?idx=1'])
  assert.deepEqual([b.permit, b.permitNote, b.links], ['요청함', '', {}])
})
test('사진 이름으로 아이템을 찾고, 허락 메일은 공개된 메일 주소로만 연다', () => {
  const items = [thing({ photo: '' })]
  assert.equal(itemOfFile(items, '01_js1.jpg'), items[0]); assert.equal(itemOfFile(items, 'xjs1.jpg'), undefined)
  assert.ok(permitMail(doc()).body.includes('소개하려고 합니다'))
  const after = permitMail(doc(), 'https://www.thewklyn.com/schedule/?idx=1').body
  assert.ok(after.includes('올린 글: https://www.thewklyn.com/schedule/?idx=1') && after.includes('바로 내리겠습니다') && !after.includes('소개하려고'))
  assert.ok(gmailUrl(doc({ contact: 'press@example.com' })).includes('to=press%40example.com'))
  assert.ok(gmailUrl(doc({ contact: '전화 문의' })).includes('to=&'))
})

test('한 팝업의 아이템이 20건을 넘으면 20건씩 나눠 보냄', () => {
  const items = Array.from({ length: 35 }, (_, i) => ({ id: `a${i + 1}` })), links = {}
  const first = nextItems(items, links)
  assert.equal(first.length, 20)
  for (const i of first) links[i.id] = 'https://www.thewklyn.com/x'
  assert.deepEqual(nextItems(items, links).map(i => i.id), items.slice(20).map(i => i.id))
})
