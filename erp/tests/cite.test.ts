// 인용 관리 — 숫자 문장 · 글 점검 · 보낼 글(lib/cite.ts)과 인용 찾기 규칙(functions/cite-sync/rules.ts)
import assert from 'node:assert/strict'
import test from 'node:test'
import { aiWeeks, citeFacts, CITE_LANGS, followUp, lacks, pitch, postsToFix, type CiteDay, type CiteOutlet, type CitePost } from '../src/lib/cite.ts'
import { fromNews, fromRefs, howCited, isMediaHost, plain, readPage, safeUrl } from '../supabase/functions/cite-sync/rules.ts'

const post = (x: Partial<CitePost>): CitePost => ({ board: 'trend', idx: 1, title: '글', at: '2026-12-20', ai: 0, num: true, src: true, dated: true, ...x })
const day = (x: Partial<CiteDay> = {}): CiteDay => ({
  day: '2026-12-26', ai: [], posts: [], fees: { n: 44, fee: 14 },
  popups: { from: '2026-09-28', n: 285, median: 14, short: 67, friday: 93, areas: [{ area: '그 밖', n: 90, median: 12 }, { area: '성수', n: 87, median: 14 }] },
  scenes: { n: 168, photo: 142, facade: 145, desk: 75, event: 130 }, ...x })
const of = (x: CiteDay, key: string, setup = {}) => citeFacts(x, setup).find(f => f.key === key)!

test('문장마다 표본 수 · 이름 · 기준일이 들어가고 네 언어가 다 있다', () => {
  assert.equal(of(day(), 'stay').say('ko'), '더위클리가 확인한 서울 팝업 285곳의 운영 기간 중앙값은 14일이다(2026년 12월 26일 기준)')
  assert.equal(of(day(), 'short').value, '24%')
  assert.equal(of(day(), 'area').label, '성수 팝업 운영 기간') // '그 밖'은 내놓지 않음
  for (const f of citeFacts(day(), { scenes_ok: true, name_en: 'WKLY Seoul' }).filter(f => f.ready)) for (const [lang] of CITE_LANGS) {
    const t = f.say(lang)
    assert.match(t, /2026/); assert.match(t, lang === 'ko' ? /더위클리/ : /WKLY Seoul/); assert.doesNotMatch(t, /undefined|NaN/)
  }
})
test('표본이 적거나 검토하지 않은 숫자는 문장을 내주지 않는다', () => {
  assert.equal(of(day({ popups: { ...day().popups, n: 40 } }), 'stay').ready, false)
  assert.equal(of(day(), 'photo').ready, false); assert.equal(of(day(), 'photo', { scenes_ok: true }).ready, true)
  assert.equal(of(day(), 'fee', { scenes_ok: true }).ready, false)
  assert.equal(of(day({ fees: { n: 44, fee: 40 } }), 'fee').ready, false) // 대관료는 사람이 다시 확인하기 전에는 늘 막음
  assert.equal(citeFacts(day({ popups: { from: '', n: 0, median: null, short: 0, friday: 0, areas: [] }, scenes: { n: 0, photo: 0, facade: 0, desk: 0, event: 0 } }), {}).filter(f => f.ready).length, 0)
})
test('AI 가 보내 주는 글부터 고치고, 공간 글에는 출처를 묻지 않는다', () => {
  assert.deepEqual(lacks(post({ num: false, src: false })), ['숫자', '출처']); assert.deepEqual(lacks(post({ board: 'space', src: false })), [])
  assert.deepEqual(postsToFix([post({ idx: 1 }), post({ idx: 2, src: false }), post({ idx: 3, src: false, ai: 5 })]).map(p => p.idx), [3, 2])
})
test('오늘은 빼고 7일씩 견주고, 앞주 기록이 없으면 비교하지 않는다', () => {
  const a = (d: string, n: number, who = 'ChatGPT') => ({ d, who, n })
  const w = aiWeeks(day({ ai: [a('2026-12-26', 99), a('2026-12-25', 10), a('2026-12-19', 5), a('2026-12-25', 2, 'Gemini')] }))
  assert.deepEqual([w.now, w.before, w.who[0]], [17, null, ['ChatGPT', 15]])
  assert.equal(aiWeeks(day({ ai: [a('2026-12-25', 10), a('2026-12-12', 4)] })).before, 4)
})
test('다시 보내기는 3일 뒤 한 번만', () => {
  const o = { status: '보냄', sent_on: '2026-12-23', followed_on: null } as CiteOutlet
  assert.equal(followUp(o, '2026-12-26'), true); assert.equal(followUp(o, '2026-12-25'), false); assert.equal(followUp(o, '2027-01-10'), false)
  assert.equal(followUp({ ...o, followed_on: '2026-12-26' }, '2026-12-26'), false); assert.equal(followUp({ ...o, status: '실림' }, '2026-12-26'), false)
})
test('보낼 글은 짧고 숫자 · 주소 · 표기 부탁이 들어간다', () => {
  for (const [lang] of CITE_LANGS) for (const again of [false, true]) {
    const t = pitch({ name: '매체', lang }, of(day(), 'stay'), {}, again)
    assert.match(t.body, /https:\/\/www\.thewklyn\.com\//); assert.match(t.body, /285/); assert.ok(t.body.split(/\s+/).length < 200)
  }
})
test('공개 https 주소만 연다', () => {
  assert.equal(safeUrl(' https://example.com/a#b ').href, 'https://example.com/a')
  for (const bad of ['http://example.com', 'https://localhost', 'https://127.0.0.1/', 'https://2130706433/', 'https://[::1]/', 'https://a.internal', 'https://u:p@example.com', 'https://example.com:8443', 'https://example.com.', 'file:///etc/passwd', '글']) assert.throws(() => safeUrl(bad), bad)
})
test('링크와 이름만을 가르고, 흔한 이름 The Weekly 는 세지 않는다', () => {
  assert.equal(howCited('<a href="https://www.thewklyn.com/schedule">출처</a>'), '링크')
  assert.equal(howCited('<p>자료: 더위클리</p>'), '이름만')
  assert.equal(howCited('<p>The Weekly said</p><script>var a="더위클리"</script>'), null)
  const p = readPage('https://www.example.com/x', '<html lang="en"><title>A &amp; B</title><meta property="og:site_name" content="Example"><p>THE WKLY</p>')
  assert.deepEqual([p.media, p.title, p.abroad, p.how], ['Example', 'A & B', true, '이름만'])
  assert.equal(readPage('https://news.example.com/x', '<html lang="ko"><title>글</title>').abroad, false)
  assert.equal(plain('&#x110000;&#0;a'), 'a')
})
test('방문 기록에서 검색 · SNS · AI · 우리 주소는 뺀다', () => {
  for (const h of ['www.google.co.kr', 'm.search.naver.com', 'l.instagram.com', 'chatgpt.com', 'www.thewklyn.com', 'com.google.android.googlequicksearchbox', 'tw.search.yahoo.com', 'localhost']) assert.equal(isMediaHost(h), false, h)
  assert.deepEqual(fromRefs([{ host: 'www.now-pop.com', n: 3, last: '2026-12-25' }, { host: 'm.blog.naver.com', n: 9, last: '2026-12-25' }]).map(f => [f.url, f.media, f.abroad]), [['https://www.now-pop.com/', 'now-pop.com', true]])
})
test('기사 검색은 우리 이름이 그대로 있는 것만', () => {
  const item = (title: string, originallink = 'https://news.example.co.kr/1') => ({ title, description: '', originallink, link: '', pubDate: 'Fri, 25 Dec 2026 23:30:00 +0000' })
  const r = fromNews({ items: [item('<b>더위클리</b> 조사, 팝업 두 주'), item('주간 팝업 소식'), item('더위클리', 'https://www.thewklyn.com/a'), item('더위클리', 'javascript:1')] })
  assert.deepEqual(r.map(f => [f.title, f.seen_on, f.how]), [['더위클리 조사, 팝업 두 주', '2026-12-26', null]])
  assert.throws(() => fromNews({}))
})
