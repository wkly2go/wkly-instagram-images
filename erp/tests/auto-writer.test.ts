// 원고 자동 작성 규칙: 근거 대조 · 원고와 홈페이지 글 검사 (글은 모두 지어낸 것)
import test from 'node:test'
import assert from 'node:assert/strict'
import { trendDemo } from '../src/lib/studio/trendDemo.ts'
import { addTopic, makePack, nextTopic, plain, postIssues, postText, quoted, short, sourcesOf, toPost, toTopic, researchRequest, toTrend, trendIssues, trendRough, verify, type Fact, type Pack, type PostDoc } from '../supabase/functions/auto-writer/rules.ts'

const A = 'https://news.example.com/1', B = 'https://www.example.org/2', A2 = 'https://m.example.com/9'
const quote = '예시 전시장은 12월 20일 성수동에 문을 열고 방 네 개를 차례로 연다'
const page = `<html><script>var x="${quote}"</script><p>예시 전시장은 <b>12월 20일</b>, 성수동에 문을 열고&nbsp;방 네 개를 차례로 연다.</p></html>`
const proof = (url: string, q = quote) => ({ url, outlet: '예시', date: '2026-12-20', quote: q })
const fact = (text: string, ...urls: string[]): Fact => ({ text, proofs: urls.map(u => proof(u)) })

test('근거 문장은 쪽에 그대로 있어야 한다', () => {
  assert.ok(quoted(quote, plain(page)))
  assert.ok(!plain(page).includes('var x'))
  assert.ok(!quoted('예시 전시장은 12월 21일 성수동에 문을 열고', plain(page)))
  assert.ok(!quoted('성수동', plain(page)), '너무 짧은 문장은 근거가 아님')
})
test('서로 다른 매체 두 곳에서 확인된 사실만 남는다', () => {
  const pages = { [A]: plain(page), [B]: plain(page), [A2]: plain(page) }
  assert.equal(verify([fact('12월 20일에 열었다', A, B)], pages).length, 1)
  assert.equal(verify([fact('12월 20일에 열었다', A, A2)], pages).length, 0, '같은 매체의 두 쪽')
  assert.equal(verify([fact('12월 20일에 열었다', A, 'https://none.example.net/3')], pages).length, 0, '못 읽은 쪽')
  assert.equal(verify([fact('하루 500명이 찾는다', A, B)], pages).length, 0, '근거에 없는 숫자')
  for (const ours of ['https://www.thewklyn.com/trend/1', 'https://popply.co.kr/popup/1']) assert.equal(verify([fact('12월 20일에 열었다', A, ours)], { ...pages, [ours]: pages[A] }).length, 0, '우리 글과 팝업 목록 사이트')
  assert.equal(verify([fact('입장료는 5,000원이다', A, B)], pages).length, 0, '금액')
})
test('사실이 모자라거나 공간을 못 찾으면 쓰지 않는다', () => {
  const t = { topic: '미션 전시', angle: '', space: '예시 전시장', facts: [] }, seven = Array.from({ length: 7 }, () => fact('열었다', A, B))
  assert.match(short(t, seven.slice(1)), /6가지/)
  assert.equal(short(t, seven), '')
  assert.match(short({ ...t, space: '다른 전시장' }, seven), /다른 전시장/)
  assert.equal(short({ ...t, space: "전시장 '예시'" }, seven), '', '이름의 순서나 따옴표가 달라도 같은 곳')
  assert.equal(toTopic({ topic: 'x', space: '예시 전시장 (서울 예시동, 2027-01-01~2027-02-09)', facts: [] })?.space, '예시 전시장', '위치와 기간은 이름에서 뗀다')
  assert.equal(sourcesOf(seven).length, 2)
  assert.equal(toTopic({ topic: 'x' }), null)
})
const demo = trendDemo(), raw = { ...demo, title: '왜 나눠서 열까?: 미션 동선', flow: '2026-11-20 예시 전시 개막\n2026-12-05 주말 예약 시작', photos: [{ page: 3, idx: 7, n: 1, alt: '도장대' }, { page: 3, idx: 7, n: 2, alt: '겹침' }, { page: 9, idx: 7, n: 1, alt: '' }, { page: 4, idx: 99, n: 1, alt: '' }] }
const shots = [{ idx: 7, title: '도장대', images: ['https://cdn.imweb.me/a.jpg', 'https://cdn.imweb.me/b.jpg'] }]
const known: Fact[] = [{ text: '2026년 11월 20일 개막, 12월 5일 예약, 방마다 12분, 도장 4개, 20명, 의자 16개, 12월 20일부터 31일까지', proofs: [proof(A), proof(B)] }]
test('원고: 우리 사진은 고른 장에 한 장씩, 출처는 확인한 주소로', () => {
  const d = toTrend(raw, { today: '2026-12-26', facts: known, shots })!
  assert.equal(d.photos.filter(p => p.pic).length, 1)
  assert.equal(d.photos[2].credit, '더위클리')
  assert.deepEqual(d.sources.split('\n').length, 2)
  assert.deepEqual(trendIssues(d, known), [])
  assert.equal(toTrend({ ...raw, parts: [] }, { today: '', facts: known, shots }), null)
})
test('원고: 없는 숫자와 상투어를 잡는다', () => {
  const d = toTrend({ ...raw, what: '이처럼 방문객이 38% 늘었다.' }, { today: '2026-12-26', facts: known, shots })!, bad = trendIssues(d, known).join('\n')
  assert.match(bad, /38/)
  assert.match(bad, /이처럼/)
})
const pack: Pack = { name: 'WHAT’S VENUE', board: '대관 공간', text: '층고 4m. 1층과 2층을 함께 쓴다. '.repeat(3), info: [['위치', '서울 성동구']], photos: [], ad: false, reel: false }
const good: PostDoc = { title: '예시 공간: 두 층을 함께 쓰는 법', lead: '서울 성동구에 있는 대관 공간이다. 두 층을 함께 쓴다.', body: `## 어떤 공간인가\n${'층고는 4m이고 두 층이 계단으로 이어진다. '.repeat(12)}\n## 가기 전에 볼 것\n${'반입 동선을 먼저 확인한다. '.repeat(18)}`, info: pack.info, photos: [], tags: [] }
test('홈페이지 글: 자료에 없는 숫자 · 금액 · 제공 표시', () => {
  assert.deepEqual(postIssues(good, pack), [])
  assert.match(postIssues({ ...good, lead: '면적은 330㎡다.' }, pack).join(), /330/)
  assert.match(postIssues({ ...good, lead: '하루 50만 원이다.' }, pack).join(), /금액/)
  assert.match(postIssues(good, { ...pack, ad: true }).join(), /제공받/)
  assert.match(postIssues({ ...good, body: '짧다' }).join(), /짧습니다/)
  assert.match(postText(good), /- 위치: 서울 성동구/)
  assert.equal(toPost({ title: '', body: 'x' }, pack), null)
})
test('홈페이지 글의 자료: 쓴 팝업의 기간과 위치는 홈페이지에서 그대로', () => {
  const base = { form: '', ad: false, popups: [{ slug: 'a', title: '예시 팝업', region: '성수', start: '2027-01-02', end: '2027-01-20', hours: '11:00 – 20:00', address: '서울 성동구 예시로 1', venue: '예시관', image: 'https://cdn.imweb.me/p.jpg', instagram: null }], spaces: [], items: [{ idx: 7, title: '도장대', summary: '도장을 찍는 대', cat: 'PLAY', images: ['https://cdn.imweb.me/i.jpg'] }] }
  const a = makePack({ ...base, line: 'route', used: ['a'], plan: { title: '걷는 길', blocks: [{ label: '입구', say: '문이 두 개예요.', facts: [{ t: '문 두 개' }] }] } })
  assert.deepEqual(a.info[0], ['기간', '2027.01.02 ~ 2027.01.20'])
  assert.equal(a.reel, true)
  assert.match(a.text, /문이 두 개예요/)
  const b = makePack({ ...base, line: 'howto', form: 'PLAY', used: ['7'], doc: { pages: [['corner', 'c', '**도장대**', '낮게 둬요']] } as never })
  assert.deepEqual([b.board, b.photos.length, b.name], ['팝업 아이템', 1, 'HOW TO PLAY'])
  assert.doesNotMatch(b.text, /corner|\*\*/)
})
test('원고: 얇은 사례 · 빈 결과 · 되풀이는 막지 않고 한 번 고쳐 쓰게 한다', () => {
  const long = '예시 전시장은 입구에서 도장대까지 한 줄로 걷게 하고 방마다 의자를 두어 사람이 멈추는 자리를 나눴다. 다음 방의 문은 도장을 찍은 뒤에 열린다. ', view = '다른 두 곳은 자유롭게 걷지만 이곳은 순서를 정해 두었다. 옮길 때는 방을 나눌 벽이 조건이다. 벽이 없으면 바닥 표시로 바꾼다.'
  const part = (n: string) => ({ title: `순서 정하기, ${n}`, did: `${n} ${long}`, detail: `${n}의 의자는 벽을 보고 놓여 있어 앉은 사람과 걷는 사람이 마주치지 않는다. 안내 글은 손잡이 높이에 붙였고 글자는 멀리서 읽힌다. 나가는 문은 따로 있다.`, result: `${n}의 공개된 방문 수치는 없다.`, why: view })
  const d = toTrend({ ...raw, parts: [part('가나'), part('다라'), part('마바')] }, { today: '2026-12-26', facts: known, shots })!
  assert.ok(trendRough(d).some(t => /되풀이/.test(t)))
  assert.ok(trendRough({ ...d, parts: d.parts.map(p => ({ ...p, result: '' })) }).some(t => /결과가 비었/.test(t)))
  assert.ok(trendRough({ ...d, space: { ...d.space, name: '가나' } }).some(t => /사례와 같습니다/.test(t)))
  assert.ok(trendRough({ ...d, insight: '줄을 나눈다.' }).some(t => /사례: 곳 이름/.test(t)))
})

test('자료가 모자라면 확인한 사실을 두고 모자란 것만 한 번 더 찾는다', () => {
  const t = { topic: '[예시] 주제', angle: '', space: '[예시] 전시장', facts: [] as Fact[], calls: 1 }
  const kept = [fact('하나', A, B), fact('둘', A, B)], why = '두 매체에서 확인된 사실이 2가지뿐입니다'
  const more = nextTopic(t, kept, why, ['example.net'])!
  assert.deepEqual([more.facts.length, more.lack, more.blocked, more.failed], [2, why, ['example.net'], undefined])
  const ask = researchRequest({ day: '2027-01-05', today: '2027-01-01', used: [], ours: [], meme: false, failed: [], blocked: more.blocked, more })
  for (const x of ['새 주제를 고르지 않는다', '- 하나', why, 'example.net']) assert.ok(ask.includes(x), x)
  assert.deepEqual(addTopic(more, { ...t, space: '[예시] 둘째', facts: [fact('둘', A, B), fact('셋', A, B)] }).facts.map(f => f.text), ['하나', '둘', '셋'])
  // 한 번 더 찾고도 모자라면 다른 주제로, 모두 합쳐 세 번까지만
  const other = nextTopic({ ...more, calls: 2 }, kept, why, [])!
  assert.deepEqual([other.facts.length, other.lack, other.failed], [0, '', ['[예시] 주제']])
  assert.equal(nextTopic({ ...other, calls: 3 }, kept, why, []), null)
  // 확인한 것이 거의 없으면 처음부터 다른 주제로
  assert.equal(nextTopic(t, [], why, [])!.lack, '')
})
