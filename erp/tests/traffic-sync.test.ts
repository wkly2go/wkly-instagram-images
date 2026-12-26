import test from 'node:test'
import assert from 'node:assert/strict'
import { addDays, asArt, bing, chatgptAds, findProperty, ga4, gsc, kstDay, metaAds, pickSite, SourceError, youtube } from '../supabase/functions/traffic-sync/sources.ts'

const J = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })
/** 주소를 보고 답하는 가짜 서버 */
const fake = (answer: (url: string, body: Record<string, unknown>) => Response) => {
  const urls: string[] = []
  return { urls, f: (async (url: string, init: RequestInit = {}) => { urls.push(String(url)); return answer(String(url), init.body ? JSON.parse(String(init.body)) : {}) }) as unknown as typeof fetch }
}

test('한국 날짜로 어제를 센다', () => {
  assert.equal(kstDay(new Date('2026-12-24T15:30:00Z')), '2026-12-25')
  assert.equal(addDays('2026-03-01', -1), '2026-02-28')
})
test('구글 애널리틱스: 전체 · 유입 · 쪽을 나눠 적는다', async () => {
  const { f } = fake((_u, b) => J({ rows: [{ dimensionValues: b.dimensions ? [{ value: 'naver / organic' }] : [], metricValues: [{ value: '1729' }, { value: '933' }, { value: '1010' }] }] }))
  const rows = await ga4('t', '1', '2026-12-24', f)
  assert.deepEqual(rows.map(r => [r.dim, r.name]), [['total', '전체'], ['channel', 'naver / organic'], ['page', 'naver / organic']])
  assert.deepEqual(rows[0].metrics, { views: 1729, visitors: 933, sessions: 1010 })
})
test('API가 꺼져 있으면 켜는 주소를 알려 준다', async () => {
  const { f } = fake(() => J({ error: { details: [{ reason: 'SERVICE_DISABLED', metadata: { activationUrl: 'https://console.test/on' } }] } }, 403))
  await assert.rejects(ga4('t', '1', '2026-12-24', f), (e: SourceError) => e instanceof SourceError && e.fix === 'https://console.test/on')
})
test('서치 콘솔: 확인된 사이트만 고르고, 자료가 있는 날만 자세히 묻는다', async () => {
  assert.equal(pickSite([{ siteUrl: 'https://www.a.com/', permissionLevel: 'siteUnverifiedUser' }], 'www.a.com'), null)
  assert.equal(pickSite([{ siteUrl: 'https://www.a.com/' }, { siteUrl: 'sc-domain:a.com' }], 'www.a.com'), 'sc-domain:a.com')
  const { f, urls } = fake((u, b) => u.endsWith('/sites') ? J({ siteEntry: [{ siteUrl: 'sc-domain:a.com', permissionLevel: 'siteOwner' }] })
    : J({ rows: [{ keys: [(b.dimensions as string[])[0] === 'date' ? '2026-12-22' : '성수 팝업'], clicks: 3, impressions: 90, position: 4.26 }] }))
  const rows = await gsc('t', 'www.a.com', '2026-12-20', '2026-12-24', f)
  assert.equal(urls.length, 6)
  assert.deepEqual(rows[0], { day: '2026-12-22', source: 'gsc', dim: 'total', name: '전체', metrics: { clicks: 3, impressions: 90, position: 4.3 } })
})
test('서치 콘솔: 외국어 페이지는 언어별로 합친다', async () => {
  const at = (ln: string, impressions: number, position: number) => ({ keys: ['2026-12-22', `https://www.a.com/trend?ln=${ln}&post=${impressions}`], clicks: 1, impressions, position })
  const { f } = fake((u, b) => u.endsWith('/sites') ? J({ siteEntry: [{ siteUrl: 'https://www.a.com/', permissionLevel: 'siteOwner' }] }) : J({ rows: b.dimensionFilterGroups ? [at('en', 10, 4), at('en', 30, 8), at('zh-TW', 5, 2), at('xx', 5, 2)] : [] }))
  assert.deepEqual((await gsc('t', 'www.a.com', '2026-12-20', '2026-12-24', f)).map(r => [r.dim, r.name, r.metrics]), [['lang', '영어', { clicks: 2, impressions: 40, position: 7 }], ['lang', '중국어 번체', { clicks: 1, impressions: 5, position: 2 }]])
})
test('아트리어 숫자는 다른 이름으로 적어 더위클리와 섞이지 않는다', () => {
  const row = (source: 'ga4' | 'gsc') => ({ day: '2026-12-24', source, dim: 'total', name: '전체', metrics: { views: 1 } })
  assert.deepEqual(asArt([row('ga4'), row('gsc')]).map(r => r.source), ['ga4_art', 'gsc_art'])
})
test('빙: 오래된 날은 빼고, 오류에 열쇠를 옮기지 않는다', async () => {
  const at = (d: string) => `/Date(${Date.parse(`${d}T00:00:00Z`)}-0800)/`
  const { f } = fake(u => J({ d: u.includes('GetQueryStats') ? [{ Date: at('2026-12-20'), Clicks: 1, Impressions: 5, Query: 'popup', AvgImpressionPosition: -1 }] : [{ Date: at('2026-11-01'), Clicks: 9, Impressions: 9 }] }))
  assert.deepEqual(await bing('k', 'www.a.com', '2026-12-10', f), [{ day: '2026-12-20', source: 'bing', dim: 'query', name: 'popup', metrics: { clicks: 1, impressions: 5 } }])
  await assert.rejects(bing('SECRETKEY', 'www.a.com', '2026-12-10', fake(() => J({ ErrorCode: 3 }, 400)).f), (e: Error) => !e.message.includes('SECRETKEY'))
})
test('유튜브: 아직 안 나온 날은 건너뛴다', async () => {
  const { f } = fake(u => {
    const p = new URL(u).searchParams
    if (p.get('startDate') === '2026-12-24') return J({ columnHeaders: [{ name: 'views' }], rows: [] })
    return p.get('dimensions') ? J({ columnHeaders: [{ name: p.get('dimensions') }, { name: 'views' }], rows: p.get('dimensions') === 'video' ? [['abc', 12]] : [['SHORTS', 9], ['NEW_A', 2], ['NEW_B', 1]] }) : J({ columnHeaders: [{ name: 'views' }, { name: 'averageViewDuration' }], rows: [[12, 21]] })
  })
  const rows = await youtube('t', '2026-12-23', '2026-12-24', f)
  assert.deepEqual(rows.map(r => [r.day, r.dim, r.name]), [['2026-12-23', 'total', '전체'], ['2026-12-23', 'video', 'abc'], ['2026-12-23', 'source', '쇼츠 피드'], ['2026-12-23', 'source', '그 밖']])
  assert.equal(rows[3].metrics.views, 3)
  assert.deepEqual(rows[0].metrics, { views: 12, avg_watch_sec: 21 })
})
test('메타 광고: 같은 게시물의 광고는 하루 한 줄로 합치고, 도달은 더하지 않는다', async () => {
  const { f, urls } = fake(u => u.includes('/insights') ? J({ data: ['1', '2'].map(ad_id => ({ ad_id, date_start: '2026-12-24', impressions: '100', reach: ad_id === '1' ? '80' : '60', clicks: '2', spend: '500' })) })
    : J({ data: ['1', '2'].map(id => ({ id, name: `광고${id}`, effective_status: id === '1' ? 'ACTIVE' : 'PAUSED', creative: { instagram_permalink_url: 'https://www.instagram.com/p/x/' } })) }))
  const got = await metaAds('t', '9', '2026-12-18', '2026-12-25', f)
  assert.equal(got.active, 1)
  assert.deepEqual(got.rows, [{ day: '2026-12-24', source: 'meta_ad', dim: 'media', name: 'https://www.instagram.com/p/x/', metrics: { impressions: 200, reach: 80, clicks: 4, spend: 1000 } }])
  assert.ok(urls.every(u => !u.includes('access_token')))
})
test('ChatGPT 광고: 다음 쪽까지 받아 캠페인별 하루 한 줄로, 원 단위로 적는다', async () => {
  const day = (id: string, spend: number) => ({ readable_time: '2026-12-24', campaign_id: id, campaign_name: '문의', impressions: 100, clicks: 3, spend })
  const { f, urls } = fake(u => u.endsWith('/ad_account') ? J({ currency_code: 'KRW' }) : u.includes('after=c1') ? J({ data: [day('c2', 200.4)], has_more: false }) : J({ data: [day('c1', 1000.3)], has_more: true, last_id: 'c1' }))
  assert.deepEqual(await chatgptAds('KEY', '2026-12-18', '2026-12-24', f), [{ date: '2026-12-24', platform: 'ChatGPT', campaign: '문의', impressions: 200, clicks: 6, cost: 1201, conversions: null, note: 'chatgpt · 자동 받기' }])
  const q = new URL(urls[1]).searchParams
  assert.deepEqual(JSON.parse(q.get('time_ranges[]')!), { type: 'date_range', since: '2026-12-18', until: '2026-12-24', timezone: 'Asia/Seoul' })
  assert.ok(urls.every(u => !u.includes('KEY')))
})
test('ChatGPT 광고: 원이 아니거나 비용이 빠지면 적지 않고, 나간 적이 없으면 빈 목록', async () => {
  const at = (cur: string, data: unknown[]) => fake(u => u.endsWith('/ad_account') ? J({ currency_code: cur }) : J({ data, has_more: false })).f
  await assert.rejects(chatgptAds('k', 'a', 'b', at('USD', [])), /통화/)
  await assert.rejects(chatgptAds('k', 'a', 'b', at('KRW', [{ readable_time: '2026-12-24', campaign_id: 'c', impressions: 1, clicks: 0 }])), /모양/)
  assert.deepEqual(await chatgptAds('k', 'a', 'b', at('KRW', [])), [])
  await assert.rejects(chatgptAds('SECRET', 'a', 'b', fake(() => J({}, 401)).f), (e: Error) => /열쇠/.test(e.message) && !e.message.includes('SECRET'))
})

test('아트리어 애널리틱스: 홈페이지에 심긴 측정 번호로 속성을 찾고, 볼 수 없으면 null', async () => {
  const { f, urls } = fake(u => u.includes('/accountSummaries')
    ? u.includes('pageToken=b') ? J({ accountSummaries: [{ propertySummaries: [{ property: 'properties/22' }] }] }) : J({ accountSummaries: [{ propertySummaries: [{ property: 'properties/11' }] }, {}], nextPageToken: 'b' })
    : u.includes('/properties/22/') ? J({ dataStreams: [{}, { webStreamData: { measurementId: 'G-ART' } }] }) : J({ dataStreams: [{ webStreamData: { measurementId: 'G-WKLY' } }] }))
  assert.equal(await findProperty('t', 'G-ART', f), '22')
  assert.equal(await findProperty('t', 'G-NONE', f), null)
  assert.ok(urls.every(u => u.startsWith('https://analyticsadmin.googleapis.com/v1beta/')))
})
