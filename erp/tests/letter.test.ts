import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cornerFrom, CORNERS, emptyLetter, fill, gist, itemText, leadOf, letterHtml, letterIssues, letterText, mondayFrom, popupFrom, quoteOf, rangeOf, retell, sourceName, subjectFrom, tagged, talkFrom, talksOf, UNSUB, upto, type LetterWeek, type WeekPost } from '../src/lib/studio/letter.ts'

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

// ── 전문으로 채우기 (2026-12-31). 이름과 글은 모두 지어낸 예시
const talk = '📚 Part 1. 소개Q1. 종이 연구소는 어떤 곳인가요?&bull; Answer종이를 모으는 가상의 곳입니다.🏪 Part 2. 공간Q2. 방문객 동선은 어떻게 나눴나요?&bull; Answer입구에서 안쪽까지 한 방향으로 걷게 했습니다.통로는 두 사람이 비켜 갈 폭입니다.Q3. 예산은 어떻게 잡았나요?&bull; Answer비밀입니다.Q4. 준비하는 분께 할 말은?&bull; Answer도면을 먼저 보면 좋습니다. 공간 계약 전에 반입 시간과 철수 시간을 확인하시기를 권합니다. 엘리베이터도 재 보세요.💡MAIN CONTENTS▪︎ 주요 콘텐츠'
const report = '✔ What?방을 나눴다.#태그01. 순서대로 여는 방, 예시 상점&bull; 사례 | 무엇을 했나세 구역을 순서대로 지나간다.&bull; 디테일 | 눈여겨볼 장치미션을 마치면 문이 열린다.&bull; 결과 | 확인된 내용없음.📌 WKLY Insight기획할 때 가져갈 것구역마다 머무는 시간을 정한다(사례: 5분).집기를 다시 쓸 수 있게 만든다(사례: 접는 선반).✔ 읽어둘'
test('팝업 아이템: 붙어 있는 사진 제목과 설명을 나누고, 못 나누면 분류로 부름', () => {
  assert.deepEqual(itemText('Paper Lab바퀴를 단 인형 진열대헬로 얼굴 모양 집기를 놓았다. 아래에 상자를 쌓았다. 사진: 더위클리'), { title: '바퀴를 단 인형 진열대', body: '헬로 얼굴 모양 집기를 놓았다. 아래에 상자를 쌓았다.' })
  assert.equal(itemText('흰 벽과 아치 입구건물 앞에 벽을 세웠다.').title, '흰 벽과 아치 입구')
  assert.equal(itemText('입구 앞 안내 테이블과 자주색 가벽출입구 앞에 상자를 줄 세웠다.').title, '입구 앞 안내 테이블과 자주색 가벽')
  assert.equal(cornerFrom('집기', post('1', 'item', { title: '가 팝업', category: 'VMD', summary: '무언가 놓았다.' })).title, '가 진열')
})
test('인터뷰: 답은 글자 그대로, 예산 답은 빼고, 주제를 말하는 대목부터 옮김', () => {
  const p = post('1', 'interview', { title: '종이 연구소, 접는 가구의 기준', summary: '한 마디“말입니다.”', text: talk })
  assert.deepEqual(talksOf(talk).map(x => x.q), ['종이 연구소는 어떤 곳인가요?', '방문객 동선은 어떻게 나눴나요?', '준비하는 분께 할 말은?'])
  const c = cornerFrom('철수', p)
  assert.ok(c.body.startsWith('종이 연구소 인터뷰의 답변이다.')); assert.ok(c.body.includes('“공간 계약 전에 반입 시간과') || c.title.includes('공간 계약 전에'))
  const said = talk.replace(/\s/g, '')
  for (const x of talkFrom(p).qa) assert.ok(said.includes(x.a.replace(/\s/g, '')))
})
test('트렌드: 사례 한 곳과 체크리스트를 주제에 맞춰 나눠 씀', () => {
  const t = post('1', 'trend', { title: '여는 방: 예시', text: report }), c = cornerFrom('동선', t)
  assert.equal(c.title, '순서대로 여는 방, 예시 상점'); assert.equal(c.body, '세 구역을 순서대로 지나간다.\n미션을 마치면 문이 열린다.')
  assert.equal(c.tips, '구역마다 머무는 시간을 정한다.')
  assert.equal(cornerFrom('집기', post('2', 'item', { title: '가 팝업', category: 'VMD', summary: '긴 나무 선반이쪽에 놓았다.' }), [t]).tips, '집기를 다시 쓸 수 있게 만든다.')
})
test('문장 중간에서 자르지 않음', () => {
  assert.equal(upto('첫 문장이다. 둘째 문장은 길다.', 10), '첫 문장이다.')
  assert.equal(upto('넓이는 3.5m다. 다음이다.', 11), '넓이는 3.5m다.')
  assert.equal(upto('첫 문장이 한도보다 길어도 끝까지 쓴다. 뒤는 버린다.', 5), '첫 문장이 한도보다 길어도 끝까지 쓴다.')
})
test('여는 글 · 미리보기 · 제목은 저절로 채우고, 사람이 고친 뒤에는 그대로', () => {
  const d = fill(emptyLetter('2026-12-26'), week)
  assert.ok(d.lead.includes('인터뷰') && d.preview && d.lead === leadOf(d))
  const other = retell(d, { ...d, corners: d.corners.map((c, i) => i ? c : { ...c, title: '바꾼 제목' }) })
  assert.ok(other.lead.includes('바꾼 제목'))
  const mine = { ...d, lead: '직접 쓴 글이다.' }
  assert.equal(retell(mine, { ...mine, corners: [] }).lead, '직접 쓴 글이다.')
})

// ── 매주 월요일 오전 10시 발송 (2026-12-31 대표 규칙)
test('보내는 날은 늘 월요일이고 담는 기간은 전주 월~일', () => {
  assert.deepEqual(['2026-12-31', '2027-01-03', '2027-01-04', '2027-01-05'].map(mondayFrom), ['2027-01-04', '2027-01-04', '2027-01-04', '2027-01-11'])
  assert.deepEqual(rangeOf('2027-01-04'), { from: '2026-12-28', to: '2027-01-03' })
})
test('보내는 날 이미 끝난 팝업과 여러 곳을 모은 글은 저절로 빠짐', () => {
  const pop = (idx: string, title: string, start: string, end: string, at = '위치서울 성동구 길 1네이버 지도') => ({ idx, title, url: '', summary: at, start, end })
  const d = fill(emptyLetter('2027-01-04'), { readers: 0, sources: [], popups: [
    pop('1', '일요일에 끝난 곳', '2026-12-20', '2027-01-03'), pop('2', '월요일에 끝나는 곳', '2026-12-20', '2027-01-04'), pop('3', '수요일에 끝나는 곳', '2026-12-20', '2027-01-06'),
    pop('4', '1월 예시 팝업 10곳', '2027-01-05', '2027-01-09', ''), pop('5', '화요일에 여는 곳', '2027-01-05', '2027-01-20'),
  ], posts: [
    post('1', 'item', { title: '끝난 팝업', category: '외부파사드', at: '2026-12-30', summary: '흰 벽과 아치 입구건물 앞에 벽을 세웠다.▪Location: 서울 예시길 1▪Dates: 2026.12.17 – 12.28▪' }),
    post('2', 'item', { title: '하는 팝업', category: '외부파사드', at: '2026-12-29', summary: '나무 문 입구건물 앞에 문을 세웠다.▪Location: 서울 예시길 2▪Dates: 2026.12.17 – 2027.01.10▪' }),
  ] })
  assert.deepEqual(d.popups.map(p => [p.idx, p.tag, p.on]), [['2', '종료', false], ['3', '종료', true], ['5', '시작', true]])
  assert.equal(d.corners[0].idx, '2'); assert.ok(d.corners[0].body.includes('1월 10일까지다'))
  assert.deepEqual(d.lists.item.map(l => l.idx), ['2']); assert.ok(d.hero.endsWith('/2.jpg'))
})
test('제목: 따옴표 안의 쌍점과 쉼표에서 자르지 않음', () => {
  const d = emptyLetter('2027-01-04')
  d.talk.brand = '예시 개인전 ‘종이: PAPER’ 인터뷰, 접는 가구'
  assert.equal(subjectFrom(d), '예시 개인전 ‘종이: PAPER’ 인터뷰')
  d.talk.brand = '예시 상점: 문 여는 순서'; assert.equal(subjectFrom(d), '예시 상점 인터뷰')
})
