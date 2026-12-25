import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cornerFrom, CORNERS, emptyLetter, fill, gist, letterHtml, letterIssues, letterText, popupFrom, quoteOf, rangeOf, sourceName, tagged, UNSUB, type LetterWeek, type WeekPost } from '../src/lib/studio/letter.ts'

const post = (idx: string, kind: WeekPost['kind'], over: Partial<WeekPost> = {}): WeekPost => ({ idx, kind, title: `글 ${idx}`, category: null, url: `https://www.thewklyn.com/trend/?bmode=view&idx=${idx}`, photo: `https://cdn.imweb.me/${idx}.jpg`, summary: '', start: null, end: null, at: '2026-12-24', ...over })
const week: LetterWeek = {
  readers: 3, sources: [],
  posts: [
    post('1', 'item', { title: '가 팝업', category: '외부파사드', summary: 'Gate A큰 문을 세웠다. 입구 앞에 대기 줄을 두었다. 사진: 더위클리' }),
    post('2', 'item', { title: '가 팝업', category: '포토스팟' }),
    post('3', 'item', { title: '나 팝업', category: 'VMD', summary: '선반을 바꿨다. 집기를 다시 쓴다.' }),
    post('4', 'trend', { title: '다: 순서대로 여는 방', summary: 'TREND REPORT✔ What?방을 나눈 동선이다. 단계마다 문이 열린다.#태그' }),
    post('5', 'interview', { title: '라 인터뷰', summary: '담당자의 한 마디&ldquo;철수 시간을 먼저 정했습니다.&rdquo;*서면' }),
    post('6', 'interview', { title: '마 인터뷰', summary: '한 마디“두 번째 말입니다.”' }),
  ],
  popups: [{ idx: '9', title: '여는 곳', url: 'https://www.thewklyn.com/schedule/?idx=9', summary: '위치서울 성동구 길 1네이버 지도 바로가기', start: '2027-01-07', end: '2027-01-10' }],
}
const full = () => {
  const d = fill(emptyLetter('2026-12-26'), week)
  d.lead = '여는 글이다.'
  d.corners.forEach(c => { c.title = `${c.key} 제목`; c.body ||= '본문이다.' })
  return d
}

test('담는 기간은 발행일 전 이레, 해가 바뀌어도 맞음', () => {
  assert.deepEqual(rangeOf('2027-01-07'), { from: '2026-12-31', to: '2027-01-06' })
})
test('요약에서 쓸 문장만 뽑음', () => {
  assert.equal(gist(week.posts[0]), '입구 앞에 대기 줄을 두었다.')
  assert.equal(gist(week.posts[3]), '방을 나눈 동선이다. 단계마다 문이 열린다.')
  assert.equal(quoteOf(week.posts[4]), '철수 시간을 먼저 정했습니다.')
  assert.equal(popupFrom({ ...week.popups[0], start: '2027-01-07' }, '2027-01-06').place, '서울 성동구 길 1')
})
test('새 글로 네 주제를 겹치지 않게 채우고, 다시 채워도 고친 글과 고른 것은 그대로', () => {
  const d = fill(emptyLetter('2026-12-26'), week)
  const used = d.corners.map(c => c.idx).filter(Boolean)
  assert.equal(new Set(used).size, used.length)
  assert.equal(d.corners[0].idx, '1')
  assert.equal(d.lists.item.length, 2) // 한 팝업에 하나
  assert.ok(!d.lists.interview.some(l => l.idx === d.talk.idx))
  d.corners[0].title = '고친 제목'; d.lists.trend[0].on = false; d.lists.trend[0].title = '고친 이름'
  const more = fill(d, { ...week, posts: [post('7', 'trend', { title: '새 트렌드' }), ...week.posts] })
  assert.equal(more.corners[0].title, '고친 제목')
  assert.deepEqual(more.lists.trend.map(l => [l.title, l.on]), [['고친 이름', false], ['새 트렌드', false]])
  assert.equal(more.lists.item.length, 2)
  assert.equal(more.popups.length, 1)
})
test('네 주제와 인터뷰가 차야 보낼 수 있고, 기간 밖 글과 금액은 막음', () => {
  const blocks = (d = full()) => letterIssues(d).filter(x => x.block).map(x => x.text)
  assert.deepEqual(blocks(), [])
  for (const [i, key] of CORNERS.entries()) { const d = full(); d.corners[i].body = ' '; assert.ok(blocks(d)[0].includes(key)) }
  const none = full(); none.talk.quote = ''; assert.equal(blocks(none).length, 1)
  const old = full(); old.corners[0].date = '2026-12-01'; assert.equal(blocks(old).length, 1)
  const money = full(); money.lead = '입장료는 5,000원이다.'; assert.equal(blocks(money).length, 1)
  const word = full(); word.lead = '10원칙을 정리했다.'; assert.equal(blocks(word).length, 0)
  const script = full(); script.corners[0].url = 'javascript:alert(1)'; assert.equal(blocks(script).length, 1)
})
test('메일: 글은 모두 이스케이프, 수신 거부와 회사 정보가 늘 있고, 빈 묶음은 안 나옴', () => {
  const d = full(); d.lead = '<img src=x onerror=1>'
  const html = letterHtml(d, '2026-12-26', 'https://example.test')
  assert.ok(!html.includes('<img src=x')); assert.ok(html.includes('&lt;img src=x'))
  assert.equal(html.split(`href="${UNSUB}"`).length, 3)
  assert.ok(html.includes('양화로 50') && html.includes('Unsubscribe') && html.includes('(광고) '))
  assert.ok(!html.includes('이번 주 새 공간') && !html.includes('새로 나온 자료'))
  assert.ok(!/<(script|link|form)/.test(html) && !/display:\s*(flex|grid)/.test(html))
  assert.ok(letterText(d).includes('[철수]'))
})
test('링크: 우리 홈페이지 주소에만 어느 호에서 왔는지 붙임', () => {
  const u = new URL(tagged('https://www.thewklyn.com/trend/?bmode=view&idx=1', '2027-01-07'))
  assert.equal(u.searchParams.get('idx'), '1'); assert.equal(u.searchParams.get('utm_campaign'), 'letter-270107')
  assert.equal(tagged('https://example.com/a', '2027-01-07'), 'https://example.com/a')
  assert.equal(cornerFrom('입구', post('1', 'item', { url: 'https://evil.test/' })).url, '')
})
test('신청한 자리 이름', () => {
  assert.deepEqual(['main', 'report', 'link-instagram', 'link-letter', 'post-trend', 'post-abc'].map(sourceName), ['홈페이지 구독 창', '리포트 신청', '인스타그램 링크', 'letter 링크', '글 끝 (트렌드)', '글 끝 (abc)'])
})
