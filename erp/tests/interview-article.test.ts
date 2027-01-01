import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { articleHtml, articleText, changed, draftCaption, emptyArticle, filled, issues, putBack, seedArticle, unanswered, unused, type ArticleDoc } from '../src/lib/studio/interviewArticle.ts'

// 지어낸 시험 자료
const IV = {
  brand: '시험 브랜드', event_name: '겨울 상점', venue: '서울 성수',
  answers: {
    Q1: '골목 끝 창고를 골랐습니다. 발견하는 즐거움을 주고 싶었습니다.', Q3: '전체 예산은 오천만 원 안팎입니다.',
    Q4: '향을 따라 걷는 동선이 중심입니다.\n\n조도는 낮게 두었습니다.', Q10: '파트너는 시공 품질을 가장 먼저 봅니다.',
  },
}
const ready = (over: Partial<ArticleDoc> = {}): ArticleDoc => ({ ...emptyArticle(IV), title: '[성수] 시험 브랜드 팝업 [동선]', seo: '시험 브랜드 팝업 인터뷰', category: '뷰티', quote: '발견하는 즐거움을 주고 싶었습니다', target: '향을 좋아하는 방문객', format: '시향', main: '향 터널', date: '2026.12.21 - 2026.12.30', ...over })

test('첫 원고는 답변 그대로, 답이 없는 질문과 내부용 답은 넣지 않는다', () => {
  const d = emptyArticle(IV)
  assert.deepEqual(d.parts.flatMap(p => p.qa).map(x => x.no), ['Q1', 'Q4'])
  assert.equal(d.parts[0].qa[0].a, IV.answers.Q1)
  assert.deepEqual(unanswered(IV).map(q => q.no), ['Q2', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9'])
  for (const out of [JSON.stringify(d), articleText(d), articleHtml(d)]) assert.ok(!/오천만|시공 품질/.test(out))
  assert.equal(d.date, '', '모르는 기간은 비워 둔다')
  assert.ok(draftCaption(d, IV.brand).startsWith('THE WEEKLY POP-UP NEWS | BRAND INTERVIEW'))
})

test('편 창의 첫 원고: 제목 · 한 마디 · 기간도 받은 글자로만, 분류는 비워 둔다', () => {
  const r = { ...IV, brand: '가나 X 시험', event_name: '시험 립밤 팝업', venue: '시험 백화점 B2 중앙홀(시험로 1) · 11/5~11/11' }, d = seedArticle(r)
  assert.equal(d.title, '[시험 백화점] 가나 X 시험 립밤 팝업 인터뷰')
  assert.equal(d.seo, '가나 X 시험 립밤 팝업 기획 인터뷰, 시험 백화점')
  assert.deepEqual([d.location, d.date, d.category], ['시험 백화점 B2 중앙홀(시험로 1)', '11/5~11/11', ''])
  assert.equal(d.quote, '발견하는 즐거움을 주고 싶었습니다.')
  assert.deepEqual(issues(d, r, 'home').filter(x => x.block).map(x => x.text), ['비어 있는 칸: 분류'])
  assert.equal(seedArticle({ ...r, venue: '성수 · 1층' }).date, '', '날짜가 아니면 장소에 그대로')
  assert.equal(seedArticle({ ...r, answers: { Q3: IV.answers.Q3 } }).quote, '', '내부용 답에서 뽑지 않는다')
})

test('뺀 질문은 다시 넣을 수 있고, 질문 번호는 실리는 것만 센다', () => {
  const d = ready()
  d.parts[0].qa = []
  assert.deepEqual(unused(d, IV).map(q => q.no), ['Q1'])
  assert.deepEqual(filled(d).flatMap(p => p.qa).map(x => x.n), [1])
  const back = putBack(d, IV, 'Q1')
  assert.deepEqual(unused(back, IV), [])
  assert.deepEqual(filled(back).flatMap(p => p.qa).map(x => x.n), [1, 2])
  assert.equal(d.parts[0].qa.length, 0, '원래 글을 바꾸지 않는다')
})

test('원문과 다른 문장: 띄어쓰기와 굵은 글씨는 넘어가고 말이 바뀌면 잡는다', () => {
  assert.deepEqual(changed('골목 끝 창고를 **골랐습니다**.\n\n발견하는  즐거움을 주고 싶었습니다!', IV), [])
  assert.deepEqual(changed('골목 끝 창고를 골랐습니다. 매출이 두 배로 늘었습니다.', IV), ['매출이 두 배로 늘었습니다.'])
})

test('보내기 전 확인: 막을 것과 알릴 것', () => {
  const stops = (d: ArticleDoc, p: 'home' | 'feed' = 'home') => issues(d, IV, p).filter(x => x.block).map(x => x.text).join(' / ')
  assert.equal(stops(ready()), '')
  assert.match(stops(ready({ category: '', location: '' })), /분류, 장소/)
  // 답변에 없을 수 있는 칸은 막지 않고, 비면 그 줄 없이 올린다
  const bare = ready({ target: '', format: '', main: '', date: '' })
  assert.equal(stops(bare), '')
  assert.match(issues(bare, IV, 'home').map(x => x.text).join(), /CORE TARGET, EXPERIENCE FORMAT, 주요 콘텐츠, 기간/)
  for (const out of [articleHtml(bare), articleText(bare)]) assert.ok(!/CORE TARGET|EXPERIENCE FORMAT|MAIN CONTENTS/.test(out) && /SPACE INFO/.test(out))
  assert.match(stops(ready({ quote: '우리가 최고입니다' })), /답변에 없는 문장/)
  assert.match(stops(ready({ main: '파트너는 시공 품질을 가장 먼저 봅니다.' })), /내부 참고용/)
  assert.match(stops(ready({ caption: '문의 010-1234-5678' }), 'feed'), /휴대폰 번호/)
  assert.match(stops(ready({ caption: 'help@example.com' }), 'feed'), /메일 주소/)
  assert.match(stops(ready({ caption: '가'.repeat(2201) }), 'feed'), /2,200자/)
  const d = ready()
  d.parts[0].qa[0].a += ' 덧붙인 문장입니다.'
  assert.deepEqual(issues(d, IV, 'home').map(x => x.block), [false])
})

test('홈페이지 본문: 글은 이스케이프하고 굵은 글씨와 문단만 살린다', () => {
  const d = ready({ main: '<img src=x onerror=alert(1)>' })
  d.parts[0].qa[0].a = '**굵게** 한 말 <script>\n\n둘째 문단'
  const h = articleHtml(d)
  assert.ok(h.includes('<p><strong>굵게</strong> 한 말 &lt;script&gt;</p><p>둘째 문단</p>'))
  assert.ok(!/<(img|script)/.test(h))
  assert.ok(!h.includes('5년 후'), '예측을 비우면 싣지 않는다')
  assert.ok(articleHtml(ready({ forecast: '늘어날 수 있다' })).includes('공식 계획이 아닙니다'))
  const order = ['SUMMARY VIEW', 'Part 1', 'Part 2', 'MAIN CONTENTS', 'SPACE INFO', '#더위클리'].map(s => h.indexOf(s))
  assert.deepEqual(order, [...order].sort((a, b) => a - b))
  assert.ok(order.every(i => i >= 0))
})

test('화면: AI 호출 · 메일 · 자동 게시가 없고 예전 자리는 옮겨짐', async () => {
  for (const f of ['InterviewDesk', 'InterviewEditor', 'InterviewPost']) {
    const s = await readFile(new URL(`../src/components/studio/${f}.tsx`, import.meta.url), 'utf8')
    assert.ok(!/functions\.invoke|runGrowthAi|mailto:|postedReview|decideReview/.test(s), f)
  }
  const make = await readFile(new URL('../src/lib/studio/makeTabs.ts', import.meta.url), 'utf8')
  assert.ok(make.includes("interview: '인터뷰 기사'"))
})
