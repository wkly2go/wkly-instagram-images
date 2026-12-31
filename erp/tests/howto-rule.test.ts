// HOW TO 글을 AI 없이 (howtoRule.ts): 아이템 글에 있는 것만, 낱말 가운데서 끊지 않고, 같은 날은 늘 같은 글
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AutoSlot } from '../src/lib/studio/autoWeekApi.ts'
import { filled, weekTodo } from '../src/lib/studio/weekTodo.ts'
import { HOWTO, howtoIssues, keptHowto, makeHowto, popupName, type Item } from '../src/lib/studio/autoMake.ts'
import { itemSentences, polite, ruleHowto, shortLine, softly } from '../src/lib/studio/howtoRule.ts'

const NAMES = ['가나 상점 팝업스토어 @성수', '아주 긴 이름을 가진 브랜드의 겨울 팝업', '(사전 예약) 다라 X 마바 팝업', 'Objet Winter Collection Popup', '끊을곳없이아주길게이어진이름', '[예시] 사아']
const DID = ['건물 앞에 흰 벽을 세웠다.', '입구 옆에 대기 줄 자리를 두었다.', '낮은 탁자를 가운데에 놓고 양쪽으로 사람이 지나가게 했다.', '벽을 따라 선반을 걸고, 아래에 상자를 쌓았다.', '이용료는 5,000원이다.', '이곳은 조용하다.', '손님이 직접 고른 천으로 만든다.', '계단 아래에 거울이 있다.', '1층은 신발, 2층은 옷이다.']
const item = (n: number): Item => ({ idx: n, cat: '이벤트존', title: `${NAMES[n % NAMES.length]} - 코너`, images: [`https://cdn.imweb.me/${n}.jpg`, `https://cdn.imweb.me/${n}-2.jpg`],
  summary: `Name${n}소제목 ${DID[n % 9]} ${DID[(n * 3 + 1) % 9]} ${DID[(n * 5 + 2) % 9]} 사진: 더위클리 촬영.▪ Location서울 성동구▪ Dates2027.01.01` })
const fixed = Object.keys(HOWTO).flatMap(f => Array.from({ length: 60 }, (_, d) => ruleHowto(f, `day${d}`, [{ ...item(0), summary: '' }]).corners[0].lines)).flat()

test('네 코너 × 50가지 글: 규칙에 걸리지 않고, 아이템 글에 없는 말은 볼 곳을 짚는 정해진 줄뿐', () => {
  for (const form of Object.keys(HOWTO)) for (let k = 0; k < 50; k++) {
    const items = [0, 1, 2, 3].map(i => item(k * 4 + i)), w = ruleHowto(form, `2027-01-${k}`, items)
    assert.deepEqual(howtoIssues(w, 4, false), [], JSON.stringify(w))
    w.corners.forEach((c, i) => {
      assert.equal(new Set(c.lines).size, 3)
      const first = c.title.split('\n')[0]
      assert.ok(/^\d번째 팝업$/.test(first) || popupName(items[i].title).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, first.split(' ').length).join(' ') === first, first)
      for (const l of c.lines) assert.ok(fixed.includes(l) || itemSentences(items[i].summary).some(x => polite(x).endsWith(l)), l)
    })
    assert.deepEqual(ruleHowto(form, `2027-01-${k}`, items), w)
  }
})
test('줄 나눔이 없는 글의 첫 문장, 출처, 금액, 앞말을 가리키는 문장은 옮기지 않는다', () => {
  assert.deepEqual(itemSentences(item(0).summary), ['입구 옆에 대기 줄 자리를 두었다', '낮은 탁자를 가운데에 놓고 양쪽으로 사람이 지나가게 했다'])
  assert.deepEqual(itemSentences('이름 소제목 흰 벽이 있다. 이용료는 5,000원이다. 이곳은 넓다.'), [])
  assert.deepEqual(itemSentences('<p>소제목</p><p>흰 벽을 세웠다.</p>'), ['흰 벽을 세웠다'])
  assert.deepEqual(itemSentences('소제목이다. 폭 2&times;3 판을 90&deg;로 돌려 세웠다.'), ['폭 2×3 판을 90°로 돌려 세웠다'])
})
test('끝말은 분명한 것만 바꾸고, 길면 마디에서만 줄인다', () => {
  assert.equal(polite('흰 벽을 세웠다'), '흰 벽을 세웠어요'); assert.equal(polite('거울이 있다'), '거울이 있어요'); for (const [a, b] of [['천으로 만든다', '천으로 만들어요'], ['색을 바꾼다', '색을 바꿔요'], ['벽을 꾸민다', '벽을 꾸며요'], ['로고가 보인다', '로고가 보여요'], ['같은 간격이다', '같은 간격이에요'], ['높은 무대다', '높은 무대예요'], ['3m 높이다', '3m 높이예요'], ['줄이 없다', '줄이 없어요'], ['가깝다', '가까워요'], ['이름은 가나니다', ''], ['표를 판다', '']]) assert.equal(polite(a), b, a)
  assert.equal(shortLine('벽을 따라 긴 선반을 여러 개 걸고, 아래에 상자를 쌓았다', 22), '아래에 상자를 쌓았어요')
  assert.equal(shortLine('천장 아래에 흰 종이, 푸른 천, 얇은 나무 조각을 달았다', 22), '')
  assert.equal(shortLine('빈틈없이 아주 길게 이어진 하나의 문장으로 적힌 벽을 세웠다', 22), '')
})
test('위클리 설명: 바꾸지 못하는 문장은 빼고, 모두 못 바꾸면 적힌 그대로, 카드에 들어가는 만큼만', () => {
  assert.equal(softly('흰 벽을 세웠다. 이름은 가나니다. 이용료는 5,000원이다.'), '흰 벽을 세웠어요.')
  assert.equal(softly('이름은 가나니다.'), '이름은 가나니다.')
  assert.ok(softly('흰 벽을 길게 세우고 아래에 상자를 쌓았다. '.repeat(9)).length <= 109)
})
test('번호 자리는 사람에게 남기고, 이미 짚어 둔 글은 그대로 이어 쓴다', () => {
  const items = [0, 1, 2, 3].map(item), w = ruleHowto('PLAY', '2027-01-05', items), m = makeHowto('PLAY', '2027-01-05', items, w)
  assert.match(m.wait[0], /번호 1, 2, 3 자리/); assert.equal(Object.keys(m.doc.adjust).filter(k => k.startsWith('pin:')).length, 0); assert.equal(Object.keys(m.pics).length, 5)
  assert.equal(keptHowto(m.doc, 4), null)
  const spots = [[0.2, 0.4], [0.5, 0.5], [0.8, 0.6]], full = makeHowto('PLAY', '2027-01-05', items, { ...w, cover: { ...w.cover, spots }, corners: w.corners.map(c => ({ ...c, spots })) })
  assert.deepEqual(full.wait, []); assert.equal(keptHowto(full.doc, 4)?.corners[0].title, w.corners[0].title)
})

test('사람이 할 일: 맡길 트렌드 원고는 한 줄로, 멘트 확인과 번호 자리도 첫 화면에', () => {
  const day = '2027-01-05', items = [1, 2, 3, 4].map(i => ({ idx: i, title: `가상${i} 팝업`, summary: '', cat: '이벤트존', images: [`https://cdn.imweb.me/${i}.jpg`] }))
  const m = makeHowto('PLAY', day, items, ruleHowto('PLAY', day, items))
  for (const k of Object.keys(m.pics)) m.doc.photos[k] = 'x'
  const slot = (x: Partial<AutoSlot>): AutoSlot => ({ id: 'a', day, hm: '12:00', line: 'trend', form: '', status: '자료 기다림', title: '', wait: [], services: [], studio_id: null, job_id: null, review_id: null, studio: null, job: null, meal: null, ...x })
  const hand = '이 날짜의 트렌드 원고를 기다립니다. 직접 쓰거나 AI에게 맡겨 주세요', how = slot({ id: 'h', line: 'howto', form: 'PLAY', title: m.title, wait: m.wait, studio: { series: 'howto', doc: m.doc, title: m.title, review_id: null } })
  const list = weekTodo([slot({ id: 't1', wait: [hand] }), slot({ id: 't2', wait: [hand] }), slot({ id: 'c', line: 'curation', title: '가상', status: '만드는 중', job: { preview_path: null, status: '멘트 확인' } }), how], day)
  assert.deepEqual(list.map(x => [x.what, x.name]), [['script', '가상'], ['draft', 'TREND NOW 2편'], ['pins', m.title]])
  assert.equal(filled(how), false)
})
