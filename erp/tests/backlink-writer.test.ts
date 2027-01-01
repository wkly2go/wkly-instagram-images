import { test } from 'node:test'
import assert from 'node:assert/strict'
import { outletPosts } from '../src/lib/studio/backlinkList.ts'
import type { BacklinkArticle } from '../src/lib/studio/backlinkApi.ts'
import { blocked, call, copied, dueOutlet, endsIn, headRead, inspect, linkFor, linkState, pageText, pickArea, pickLead, pickSpace, pickTrend, popupPeriod, postedUrl, signed, systemPrompt, toHtml, writeRequest, type Fact, type Outlet, type Page, type Past, type Popup } from '../supabase/functions/backlink-writer/rules.ts'

const LINK = 'https://www.thewklyn.com/trend/?bmode=view&idx=1'
const FACT: Fact = { url: LINK, title: '소원 화면', text: '가나 광장 화면은 폭 40m다. 다라 백화점은 12월 1일부터 27일까지, 17:00부터 연다.' }
const O = { lang: 'ko' as const, min_len: 60, max_len: 1000 }
const BODY = signed(`연말 소원벽이 화면으로 바뀌고 있다.\n\n## 광장\n\n화면 폭은 40m다. 크기는 [소원 화면 세 곳 비교](${LINK})에 있다.\n\n## 백화점\n\n12월 27일까지 오후 5시부터 연다.\n\n## 참고할 공간\n\n1층 전시장에 화면을 걸 수 있다.`, 'ko')
const run = (body: string, x: Partial<Parameters<typeof inspect>[0]> = {}, title = '연말 소원 화면 세 곳') => inspect({ outlet: O, draft: { title, body }, facts: [FACT], link: LINK, today: '2026-12-25', ...x })
const bad = (...a: Parameters<typeof run>) => run(...a).filter(c => !c.ok).map(c => c.key)

test('규칙을 지킨 글은 통과하고 소속 줄은 한 번만 붙음', () => {
  assert.deepEqual(bad(BODY), [])
  assert.equal(signed(BODY, 'ko'), BODY)
})
test('링크는 정해진 주소로 하나만, 설명하는 글로', () => {
  assert.ok(bad(BODY.replace(`(${LINK})`, '(https://www.thewklyn.com/)')).includes('link'))
  assert.ok(bad(`${BODY}\n\n[다른 곳](https://example.com/)`).includes('link'))
  assert.ok(bad(`${BODY}\n\nhttps://example.com`).includes('link'))
  assert.ok(bad(BODY.replace('소원 화면 세 곳 비교', '여기')).includes('anchor'))
  assert.ok(bad(BODY, { past: [{ anchor: '소원 화면 세 곳 비교', body: '' }] }).includes('anchor'))
  assert.ok(bad(BODY.replace('연말 소원벽이', `[연말 소원벽이 있는 곳](${LINK})`)).includes('place'))
})
test('자료에 없는 숫자 · 상투어 · 홍보 · 연락처 · 다녀온 척은 막음', () => {
  assert.ok(bad(BODY.replace('40m', '53m')).includes('facts'))
  assert.ok(bad(BODY.replace('바뀌고 있다', '바뀌며 주목받고 있다')).includes('cliche'))
  assert.ok(bad(`${BODY}\n\n대관은 문의 주세요.`).includes('sales'))
  assert.ok(bad(`${BODY}\n\n02-123-4567`).includes('contact'))
  assert.ok(bad(`${BODY}\n\n지난주에 다녀왔다.`).includes('visited'))
  assert.ok(blocked(run(BODY.replace('40m', '53m'))))
})
test('홈페이지 글이나 앞선 기고를 옮기면 막음', () => {
  assert.ok(copied(BODY, BODY) > 0.9)
  assert.ok(bad(BODY, { facts: [{ ...FACT, text: BODY }] }).includes('copy'))
  assert.ok(bad(BODY, { past: [{ anchor: '', body: BODY }] }).includes('twin'))
})
test('언어 · 길이 · 말투 · 끝난 팝업', () => {
  assert.ok(bad(BODY, { outlet: { ...O, lang: 'en' } }).includes('lang'))
  assert.ok(bad(BODY, { outlet: { ...O, min_len: 5000, max_len: 6000 } }).includes('length'))
  assert.ok(bad(BODY.replaceAll('다.', '습니다.')).includes('tone'))
  assert.ok(bad(BODY, { facts: [{ ...FACT, end: '2026-12-26' }] }).includes('period'))
  const tw = (s: string) => bad(s, { outlet: { ...O, lang: 'zh-tw' } }).includes('lang')
  assert.equal(tw('這個快閃店位於聖水站出口附近，營業時間到晚上八點。'), false)
  assert.equal(tw('这个快闪店位于圣水站出口附近，营业时间到晚上八点。'), true)
})
test('홈페이지 글 읽기: 머리의 설명 칸과 기간', () => {
  const p = pageText(`<head><title>겨울 상점 : 더위클리</title><meta name="description" content="일정서울 성동구 | 2026.12.04(금) &amp;ndash; 2027.02.01(월)운영 매일 &middot; ${'가'.repeat(200)}"/></head>`)!
  assert.equal(p.title, '겨울 상점')
  assert.deepEqual(popupPeriod(p.text), { area: '서울 성동구', start: '2026-12-04', end: '2027-02-01' })
  assert.equal(popupPeriod('일정경기 양평군 | 2026.12.05(토) – 2027.03.07(일)'), null)
  assert.equal(pageText('<title>x</title>'), null)
  // 머리가 1.2MB 라 제목과 설명이 다 온 데까지만 읽는다
  assert.equal(headRead('<head><title>겨울</title><meta name="description" content="일정'), false)
  assert.equal(headRead('<head><title>겨울</title><meta name="description" content="일정"'), true)
})

const NOW = Date.parse('2026-12-25T03:00:00Z'), ago = (d: number) => new Date(NOW - d * 86_400_000).toISOString()
const o = (key: Outlet['key'], state: string, cadence_days = 30) => ({ key, state, cadence_days }) as Outlet
const past = (outlet: string, status: string, days: number, url = 'u', area = ''): Past => ({ outlet, status, created_at: ago(days), sources: [{ url }], area })
test('차례: 신청 전에는 견본 한 편, 활동은 주기마다, 확인 전 글이 있거나 멈췄으면 쉼', () => {
  const pick = (outs: Outlet[], p: Past[]) => dueOutlet(outs, p, NOW)?.key ?? null
  assert.equal(pick([o('ditoday', '신청 전')], []), 'ditoday')
  assert.equal(pick([o('ditoday', '신청 전')], [past('ditoday', '승인', 90)]), null)
  assert.equal(pick([o('naver', '활동', 7)], [past('naver', '게시함', 6)]), null)
  assert.equal(pick([o('naver', '활동', 7)], [past('naver', '게시함', 8)]), 'naver')
  assert.equal(pick([o('naver', '활동', 7)], [past('naver', '확인 대기', 8)]), null)
  assert.equal(pick([o('naver', '유료라 멈춤'), o('vocus', '쉼')], []), null)
  assert.equal(pick([o('ditoday', '신청 전'), o('naver', '활동', 7)], [past('naver', '게시함', 9)]), 'naver')
})
const page = (url: string, kind: string, days: number, x: Partial<Page> = {}): Page => ({ url, kind, lang: 'ko', title: url, published_at: ago(days), google_state: null, ...x })
test('트렌드 글: 홈페이지에 먼저 오른 것만, 다른 매체에 쓴 글은 빼고, 인터뷰는 고르지 않음', () => {
  const pages = [page('new', 'trend', 1), page('a', 'trend', 5), page('b', 'trend', 6), page('i', 'interview', 4), page('s', 'space', 9)]
  assert.deepEqual(pickTrend(pages, [], NOW).map(p => p.url), ['a', 'b'])
  assert.deepEqual(pickTrend(pages, [past('openads', '게시함', 9, 'a')], NOW).map(p => p.url), ['b'])
  assert.deepEqual(pickTrend([page('new', 'trend', 1, { google_state: 'indexed' })], [], NOW).map(p => p.url), ['new'])
  assert.deepEqual(pickTrend([page('i', 'interview', 9)], [], NOW), [])
})
test('동네: 열흘 넘게 남은 팝업 세 곳부터, 지난번과 다른 동네', () => {
  const pop = (url: string, area: string, end = '2027-01-31'): Popup => ({ ...page(url, 'popup', 5), area, start: '2026-12-01', end, text: '' })
  const list = [pop('a1', '가'), pop('a2', '가'), pop('a3', '가'), pop('a4', '가'), pop('b1', '나'), pop('b2', '나'), pop('b3', '나'), pop('c1', '다'), pop('c2', '다'), pop('c3', '다', '2026-12-30')]
  assert.equal(pickArea(list, 'vocus', [], '2026-12-25')?.area, '가')
  assert.equal(pickArea(list, 'vocus', [past('vocus', '게시함', 20, 'a1', '가')], '2026-12-25')?.area, '나')
  assert.equal(pickArea(list, 'naver', [], '2026-12-25')?.list.length, 3)
  assert.equal(pickArea(list.slice(7), 'vocus', [], '2026-12-25'), null)
})
test('외국어 매체에는 그 언어 페이지로 잇고, 없으면 쓰지 않음', () => {
  const pages = [page('https://www.thewklyn.com/schedule?ln=en&post=7', 'popup', 5, { lang: 'en' })]
  assert.equal(linkFor('https://www.thewklyn.com/schedule/?bmode=view&idx=7', 'en', pages), pages[0].url)
  assert.equal(linkFor('https://www.thewklyn.com/schedule/?bmode=view&idx=7', 'ja', pages), null)
})
test('올린 주소는 그 매체 것만, 링크 상태 읽기', () => {
  assert.equal(postedUrl('naver', 'https://blog.naver.com/a/1')?.read, 'https://m.blog.naver.com/a/1')
  for (const u of ['https://evil.com/x', 'http://blog.naver.com/a/1', 'https://blog.naver.com.evil.com/a', 'https://127.0.0.1/a', 'https://blog.naver.com:8443/a', 'x']) assert.equal(postedUrl('naver', u), null, u)
  assert.equal(postedUrl('ditoday', 'https://www.ditoday.com/a')?.save, 'https://www.ditoday.com/a')
  const a = (rel: string) => `<a href="https://www.thewklyn.com/trend/?bmode=view&amp;idx=1" ${rel}>x</a>`
  assert.equal(linkState(a('rel="noopener"'), LINK), '정상')
  assert.equal(linkState(a('rel="noopener nofollow"'), LINK), 'nofollow')
  assert.equal(linkState('<a href="https://www.thewklyn.com/trend/?idx=2">x</a>', LINK), '없음')
  assert.equal(linkState(`<meta name="robots" content="noindex">${a('')}`, LINK), '색인 막힘')
})
test('붙여 넣을 HTML 은 글을 글자로만, https 링크만 살림', () => {
  assert.equal(toHtml('## 제목\n\n<img src=x onerror=1> [글](https://a.kr/?b=1&c=2)\n- 하나\n- 둘'), '<h2>제목</h2>\n<p>&lt;img src=x onerror=1&gt; <a href="https://a.kr/?b=1&amp;c=2">글</a></p>\n<ul><li>하나</li><li>둘</li></ul>')
  assert.ok(!toHtml('[x](javascript:alert(1)) [y](https://a"onmouseover="1)').includes('href="javascript') && !toHtml('[y](https://a"onmouseover="1)').includes('"onmouseover'))
})
test('저장한 규칙이 그대로 AI 지침에 들어감', () => assert.match(systemPrompt([{ title: '새 규칙', body: '이렇게 쓴다' }]), /1\. 새 규칙: 이렇게 쓴다/))

test('도구를 강제로 고르지 않는다 (이 모델이 400 으로 거절함)', () => {
  const r = call(systemPrompt([{ title: '링크', body: '한 번만' }]), '자료')
  assert.deepEqual(r.tool_choice, { type: 'auto' })
  assert.match(r.system, /반드시 save_article 도구를 한 번/)
})

const TREND = { ...O, topic: 'trend' as const, structure: '요약 → 사례 두 가지 → 공간' }
const SRC: Fact[] = [{ ...FACT, text: `${FACT.text} 가나 광장은 한 번에 5명씩 90초 동안 쓴다. 📌 WKLY Insight 체크리스트 체험은 120초 안팎으로 잡는다. ✔ 읽어둘 것` }, { url: 'https://www.thewklyn.com/space/?idx=2', title: '마바 전시장', text: '마바 전시장은 성수동 1층이다.', tie: ['같은 동네(성수)'] }]
const LAST = BODY.replace('1층 전시장에', '마바 전시장 1층에'), trend = (body: string, cases?: string[]) => inspect({ outlet: TREND, draft: { title: '연말 소원 화면 세 곳', body, ...(cases ? { cases } : {}) }, facts: SRC, link: LINK, today: '2026-12-25' }).filter(c => !c.ok).map(c => c.key)
test('거절하는 글 · 자료 이야기 · 서로 같은 사례는 막음', () => {
  assert.deepEqual(trend(LAST, []), ['cases'])
  assert.ok(trend('게재 보류: 팝업 종료일 기준 미충족', []).includes('refuse'))
  assert.ok(trend(`${LAST}\n\n관람객 수는 자료에 없다.`).includes('inside'))
  const two = LAST.replace('화면 폭은', '가나 광장 화면 폭은').replace('12월 27일까지', '다라 백화점은 12월 27일까지')
  assert.deepEqual(trend(two, ['가나 광장', '다라 백화점']), [])
  assert.ok(trend(two, ['가나 광장 화면', '가나 광장 무대']).includes('cases'))
})
test('본문 첫 줄에 다시 적은 제목은 뺌', () => {
  assert.equal(signed('# 제목\n\n첫 문단\n\n## 소제목', 'ko'), signed('첫 문단\n\n## 소제목', 'ko'))
})
test('방문을 권하지 않는다는 말은 독자에게 보이지 않게 막음', () => {
  assert.ok(trend(LAST + '\n\n곧 끝나므로 방문을 권하지 않고 참고용으로 적는다.').includes('inside'))
})
test('기준 숫자: 자료에 없으면 막고, 우리 제안이나 한 사례의 값이면 밝히게 함', () => {
  const add = (x: string) => trend(LAST.replace('## 백화점', `${x}\n\n## 백화점`))
  assert.ok(add('화면에 올릴 물건은 열 개 이상 둔다.').includes('basis'))
  assert.ok(add('한 사람의 체험은 120초 안팎으로 잡는다.').includes('wide'))
  assert.deepEqual(add('더위클리는 한 사람의 체험을 120초 안팎으로 잡기를 제안한다.'), [])
  assert.deepEqual(add('가나 광장은 한 번에 다섯 명까지만 들였다.'), [])
  assert.ok(add('두 화면은 지금 열려 있다.').includes('now'))
})
test('마지막 공간 · 점검표 · 같은 말 되풀이', () => {
  assert.ok(trend(BODY).includes('space'))
  assert.ok(trend(`${LAST.replace('## 백화점', '가나 광장의 큰 화면은 소원을 글자로 크게 보여 준다.\n\n## 백화점')}\n\n가나 광장의 큰 화면은 소원을 글자로 크게 보여 줬다.`).includes('again'))
  assert.ok(inspect({ outlet: { ...TREND, structure: '점검표 → 공간' }, draft: { title: '제목', body: LAST }, facts: SRC, link: LINK }).some(c => c.key === 'list' && !c.ok))
})
test('자료 고르기: 끝난 사례가 많은 글은 뒤로, 공간은 주제와 이어지는 곳', () => {
  assert.deepEqual(endsIn('가 12-04~2027.02.01 나 2026.12.21 – 12.30 다 12.20(일) ~ 01.05', '2026-12-25'), ['2027-02-01', '2026-12-30', '2027-01-05'])
  assert.equal(pickLead([{ text: '가 12-04~12-27' }, { text: '나 12-20~2027.02.01' }], '2026-12-25')?.text, '나 12-20~2027.02.01')
  const sp = [{ url: '1', title: '대관 공간 4곳 비교', text: '성수 마당' }, { url: '2', title: '가', text: '삼성 지하' }, { url: '3', title: '나', text: '성수동 마당 20평' }]
  assert.equal(pickSpace('성수 마당에서 시작해 성수 야외 마당으로', sp, [])?.url, '3')
  assert.deepEqual(pickSpace('성수 마당에서 시작해 성수 야외 마당으로', sp, [])?.tie, ['같은 동네(성수)', '야외 자리'])
  const ask = writeRequest({ ...TREND, key: 'iboss', name: '가', form: '나' } as Outlet, SRC, LINK, '2026-12-25', [])
  assert.match(ask, /4~40자/); assert.match(ask, /마바 전시장/); assert.match(ask, /같은 동네/)
})
test('매체별 링크: 준비하는 글 하나와 가장 최근에 실린 글', () => {
  const a = (id: string, status: string, x = {}) => ({ id, outlet: 'openads', status, created_at: '2026-12-25', posted_url: null, posted_at: null, ...x }) as BacklinkArticle
  const got = outletPosts('openads', [a('1', '게시함', { posted_url: 'https://a/1', posted_at: '2026-11-01' }), a('2', '게시함', { posted_url: 'https://a/2', posted_at: '2026-12-01' }), a('3', '실패'), a('4', '내림'), a('5', '고칠 것'), { ...a('6', '확인 대기'), outlet: 'iboss' }])
  assert.equal(got.draft?.id, '5'); assert.equal(got.posted?.id, '2')
  assert.deepEqual(outletPosts('naver', []), { draft: undefined, posted: undefined })
})
