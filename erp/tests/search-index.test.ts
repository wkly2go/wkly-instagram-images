// 홈페이지 색인 — 구글 · 빙 답 읽기와 '눌러야 할 것' 고르기
import test from 'node:test'
import assert from 'node:assert/strict'
import { bingInfo, bingLeft, bingNow, bingSend, each, EngineError, googleSitemaps, inspect, naverSend, readGoogle } from '../supabase/functions/search-index/engines.ts'
import { askToday, bingSay, groupPages, indexCounts, pageTitle, toAsk, type IndexPage } from '../src/lib/searchIndex.ts'

const U = 'https://www.thewklyn.com/trend/?bmode=view&idx=1', NOW = '2026-12-25T00:00:00.000Z'
const reply = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

test('구글 상태 문장을 네 갈래로 읽고, 모르는 문장은 그대로 남긴다', () => {
  const say = (verdict: string, coverageState: string) => { const r = readGoogle(U, { indexStatusResult: { verdict, coverageState } }, NOW); return [r.google_state, r.google_note] }
  assert.deepEqual(say('PASS', 'Submitted and indexed'), ['indexed', '검색에 나옴'])
  assert.deepEqual(say('NEUTRAL', 'URL is unknown to Google'), ['waiting', '구글이 아직 모르는 글'])
  assert.deepEqual(say('NEUTRAL', 'Discovered - currently not indexed')[0], 'waiting')
  assert.deepEqual(say('NEUTRAL', 'Crawled - currently not indexed')[0], 'skipped')
  assert.deepEqual(say('NEUTRAL', 'Duplicate, Google chose different canonical than user')[0], 'skipped')
  assert.deepEqual(say('FAIL', 'Blocked due to access forbidden (403)')[0], 'problem')
  assert.deepEqual(say('NEUTRAL', 'Something new'), ['skipped', 'Something new'])
  assert.throws(() => readGoogle(U, { indexStatusResult: {} }, NOW), EngineError)
})
test('구글 검사 화면 주소는 구글 것만 남긴다', async () => {
  const body = (link: string) => reply({ inspectionResult: { inspectionResultLink: link, indexStatusResult: { verdict: 'PASS', lastCrawlTime: NOW } } })
  assert.equal((await inspect('t', 's', U, body('https://search.google.com/search-console/inspect?x=1'))).google_link, 'https://search.google.com/search-console/inspect?x=1')
  assert.equal((await inspect('t', 's', U, body('https://evil.example/'))).google_link, undefined)
})
test('사이트맵은 사진 수를 빼고 센다', async () => {
  const [m] = await googleSitemaps('t', 's', reply({ sitemap: [{ path: 'p', lastDownloaded: NOW, errors: '2', contents: [{ type: 'web', submitted: '10' }, { type: 'image', submitted: '99' }] }] }))
  assert.deepEqual([m.urls, m.errors, m.read_at], [10, 2, NOW])
})
test('빙: 한도는 하루와 한 달 중 적은 쪽, 읽은 적 없는 날은 비워 둔다, 오류에 열쇠가 없다', async () => {
  assert.equal(await bingLeft('k', 'h', reply({ d: { DailyQuota: 26, MonthlyQuota: 9 } })), 9)
  assert.equal((await bingInfo('k', 'h', U, reply({ d: { LastCrawledDate: '/Date(-62135568000000-0800)/' } }))).bing_crawled_at, undefined)
  assert.equal((await bingInfo('k', 'h', U, reply({ d: { LastCrawledDate: '/Date(1798156800000-0800)/' } }))).bing_crawled_at, '2026-12-25T00:00:00.000Z')
  await bingSend('k', 'h', [U], reply({ d: null }))
  await assert.rejects(bingSend('SECRET', 'h', [U], reply({ ErrorCode: 3, Message: 'SECRET' }, 400)), (e: Error) => !e.message.includes('SECRET') && (e as EngineError).stop)
})
test('한도에 걸리면 남은 것을 그만두고 받은 것은 남긴다', async () => {
  let n = 0
  const r = await each(['a', 'b', 'c', 'd'], 1, Date.now() + 5000, async u => { if (++n === 3) throw new EngineError('한도', true); return u })
  assert.deepEqual([r.done, r.error, n], [['a', 'b'], '한도', 3])
})
const page = (x: Partial<IndexPage>): IndexPage => ({ url: U, kind: 'trend', lang: 'ko', title: 't', published_at: NOW, google_state: null, google_note: null, google_crawled_at: null, google_checked_at: null, google_link: null, google_asked_at: null, bing_sent_at: null, bing_crawled_at: null, bing_checked_at: null, naver_asked_at: null, naver_sent_at: null, ...x })
test('구글은 아직 읽지 않은 글만 권하고, 요청한 글은 2주 동안 다시 권하지 않는다', () => {
  const now = Date.parse('2026-12-26T00:00:00Z')
  const list = [page({ url: 'item', kind: 'item', google_state: 'waiting' }), page({ url: 'skip', google_state: 'skipped' }), page({ url: 'asked', google_state: 'waiting', google_asked_at: NOW }), page({ url: 'old', google_state: 'waiting', google_asked_at: '2026-12-01T00:00:00Z' }), page({ url: 'none' })]
  assert.deepEqual(toAsk(list, 'google', now).map(p => p.url), ['old', 'item'])
})
test('네이버: 받았다는 답만 보낸 것으로 치고, 열쇠 자리를 함께 알린다', async () => {
  let sent: { keyLocation?: string; urlList?: string[] } = {}
  const f = (status: number) => (async (_: string, q: RequestInit) => { sent = JSON.parse(String(q.body)); return new Response('', { status }) }) as unknown as typeof fetch
  assert.equal(await naverSend('k', 'www.thewklyn.com', [U], f(202)), 202)
  assert.deepEqual([sent.keyLocation, sent.urlList], ['https://www.thewklyn.com/app-ads.txt', [U]])
  await assert.rejects(naverSend('k', 'h', [U], f(403)), /네이버: .*열쇠/)
  assert.equal(await bingNow('k', 'www.thewklyn.com', [U], f(200)), 200)
  assert.deepEqual([sent.keyLocation, sent.urlList], ['https://www.thewklyn.com/app-ads.txt', [U]])
  await assert.rejects(bingNow('k', 'h', [U], f(429)), /빙: 한 번에/)
})
test('네이버에서 누를 것은 알리지 못한 새 한국어 글만', () => {
  const now = Date.parse('2026-12-26T00:00:00Z')
  const list = [page({ url: 'a' }), page({ url: 'en', lang: 'en' }), page({ url: 'done', naver_asked_at: NOW }), page({ url: 'sent', naver_sent_at: NOW }), page({ url: 'old', published_at: '2026-12-01T00:00:00Z' }), page({ url: 'item', kind: 'item' })]
  assert.deepEqual(toAsk(list, 'naver', now).map(p => p.url), ['a'])
})
test('확인 전은 어느 쪽에도 세지 않는다', () => {
  const n = indexCounts([page({}), page({ google_state: 'indexed', google_checked_at: NOW, bing_sent_at: NOW })])
  assert.deepEqual([n.all, n.checked, n.indexed, n.waiting, n.bingSent], [2, 1, 1, 0, 1])
  assert.equal(bingSay(page({})), '확인 전')
  assert.equal(pageTitle({ url: 'https://www.thewklyn.com/schedule?ln=en', title: null }), '팝업 일정 첫 화면')
})
test('모음과 분류 화면은 제 이름으로 부른다', () => {
  const t = (q: string) => pageTitle({ url: `https://www.thewklyn.com/schedule?${q}`, title: null })
  assert.deepEqual([t('ln=ja&topic=kpop'), t('category=Emc7dtd6NT'), t('ln=en&topic=new')], ['K-pop 팝업 모음', '팝업 일정 성수', 'new 팝업 모음'])
})
test('구글은 하루 다섯 건까지만 권하고, 오늘 요청한 만큼 줄인다', () => {
  const now = Date.parse('2026-12-25T03:00:00Z'), day = (t: string) => t.slice(0, 10)
  const wait = Array.from({ length: 9 }, (_, i) => page({ url: `w${i}`, google_state: 'waiting' })), asked = (n: number) => Array.from({ length: n }, (_, i) => page({ url: `a${i}`, google_state: 'waiting', google_asked_at: NOW }))
  const n = (k: number) => { const r = askToday([...wait, ...asked(k)], '2026-12-25', day, now); return [r.done, r.list.length] }
  assert.deepEqual([n(0), n(2), n(7)], [[0, 5], [2, 3], [7, 0]])
})
test('이름과 게시판이 같은 글만 한 줄로 묶는다', () => {
  const g = groupPages([page({ url: 'a' }), page({ url: 'b', title: 'x' }), page({ url: 'c', lang: 'en' }), page({ url: 'd', kind: 'item' })])
  assert.deepEqual(g.map(x => x.map(p => p.url)), [['a', 'c'], ['b'], ['d']])
})
