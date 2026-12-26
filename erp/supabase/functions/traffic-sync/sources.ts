// 매일 성과 자료를 받는 곳들 (2026-12-25 대표 '왜빼? 다 포함해 · 모든 포탈에 유입량을 포함한 분석데이타를 일일보고해') — 모두 읽기만, 무료
//  한 줄 = 하루 · 받은 곳 · 묶음 · 이름. 받지 못한 값은 0 으로 적지 않고 줄을 만들지 않는다
export type Metrics = Record<string, number>
export interface Row { day: string; source: 'home' | 'ga4' | 'gsc' | 'ga4_art' | 'gsc_art' | 'bing' | 'meta_ad' | 'youtube'; dim: string; name: string; metrics: Metrics }
type Fetch = typeof fetch
/** 아트리어 홈페이지 것으로 적는다 — 더위클리 숫자와 섞이지 않게 source 를 나눔 */
export const asArt = (rows: Row[]): Row[] => rows.map(r => ({ ...r, source: r.source === 'ga4' ? 'ga4_art' : 'gsc_art' }))

/** 연결 · 권한 때문에 못 받은 것. fix 는 사람이 열 주소 */
export class SourceError extends Error {
  fix?: string
  constructor(message: string, fix?: string) { super(message); this.fix = fix }
}
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0 }
export const addDays = (day: string, k: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10) }
export const kstDay = (now = new Date()) => new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)

// ── 구글 공통
type GoogleFault = { error?: { code?: number; message?: string; status?: string; details?: { reason?: string; metadata?: { activationUrl?: string } }[]; errors?: { reason?: string }[] } }
async function google<T>(token: string, url: string, body: unknown, f: Fetch, name: string): Promise<T> {
  const r = await f(url, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000) })
  if (r.ok) return await r.json() as T
  const e = ((await r.json().catch(() => ({}))) as GoogleFault).error
  const why = [...(e?.details ?? []), ...(e?.errors ?? [])].map(x => x.reason ?? '').join(' ')
  if (/SERVICE_DISABLED|accessNotConfigured/.test(why)) throw new SourceError(`${name}: 구글 클라우드에서 API를 켜야 합니다.`, e?.details?.find(d => d.metadata?.activationUrl)?.metadata?.activationUrl)
  if (/SCOPE_INSUFFICIENT|insufficientPermissions/.test(why)) throw new SourceError(`${name}: 읽기 권한이 없습니다. 다시 연결해 주세요.`)
  if (r.status === 403) throw new SourceError(`${name}: 연결한 구글 계정이 이 자료를 볼 수 없습니다.`)
  throw new SourceError(`${name} 오류 ${r.status}: ${(e?.message ?? '').slice(0, 200)}`)
}

// ── 구글 애널리틱스 4
type GaRow = { dimensionValues?: { value: string }[]; metricValues: { value: string }[] }
export async function ga4(token: string, property: string, day: string, f: Fetch = fetch): Promise<Row[]> {
  const metrics = ['screenPageViews', 'activeUsers', 'sessions'], keys = ['views', 'visitors', 'sessions']
  const report = (dimension: string | null) => google<{ rows?: GaRow[] }>(token, `https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`, {
    dateRanges: [{ startDate: day, endDate: day }], metrics: metrics.map(name => ({ name })), limit: 100,
    ...(dimension ? { dimensions: [{ name: dimension }], orderBys: [{ metric: { metricName: dimension === 'sessionSourceMedium' ? 'sessions' : 'screenPageViews' }, desc: true }] } : {}),
  }, f, '구글 애널리틱스')
  const out: Row[] = []
  for (const [dim, d] of [['total', null], ['channel', 'sessionSourceMedium'], ['page', 'pagePath']] as const)
    for (const r of (await report(d)).rows ?? []) out.push({ day, source: 'ga4', dim, name: d ? (r.dimensionValues?.[0]?.value ?? '') : '전체', metrics: Object.fromEntries(keys.map((k, i) => [k, n(r.metricValues[i]?.value)])) })
  return out
}

/** 홈페이지에 심긴 측정 번호(G-…)로 그 애널리틱스의 속성 번호를 찾는다. 연결한 구글 계정이 볼 수 있는 것 안에서만 찾고, 없으면 null */
export async function findProperty(token: string, measurementId: string, f: Fetch = fetch): Promise<string | null> {
  const API = 'https://analyticsadmin.googleapis.com/v1beta', name = '구글 애널리틱스 찾기'
  const pages = async <T extends { nextPageToken?: string }>(path: string): Promise<T[]> => {
    const out: T[] = []
    for (let i = 0, next = ''; i < 20; i++) {
      const b = await google<T>(token, `${API}/${path}?pageSize=200${next ? `&pageToken=${encodeURIComponent(next)}` : ''}`, null, f, name)
      out.push(b)
      if (!(next = b.nextPageToken ?? '')) break
    }
    return out
  }
  type Accounts = { nextPageToken?: string; accountSummaries?: { propertySummaries?: { property: string }[] }[] }
  type Streams = { nextPageToken?: string; dataStreams?: { webStreamData?: { measurementId?: string } }[] }
  for (const { property } of (await pages<Accounts>('accountSummaries')).flatMap(b => b.accountSummaries ?? []).flatMap(a => a.propertySummaries ?? []))
    if ((await pages<Streams>(`${property}/dataStreams`)).some(b => b.dataStreams?.some(d => d.webStreamData?.measurementId === measurementId))) return property.replace('properties/', '')
  return null
}

// ── 구글 서치 콘솔 (값은 이틀쯤 늦게 나온다)
const LANG: Record<string, string> = { en: '영어', ja: '일본어', 'zh-tw': '중국어 번체', 'zh-cn': '중국어 간체' }
export function pickSite(sites: { siteUrl: string; permissionLevel?: string }[], host: string): string | null {
  const mine = sites.filter(s => s.permissionLevel !== 'siteUnverifiedUser').map(s => s.siteUrl)
  const bare = host.replace(/^www\./, '')
  return [`sc-domain:${bare}`, `https://${host}/`, `https://${bare}/`].find(x => mine.includes(x)) ?? null
}
export async function gsc(token: string, host: string, from: string, to: string, f: Fetch = fetch): Promise<Row[]> {
  const API = 'https://www.googleapis.com/webmasters/v3/sites', name = '구글 서치 콘솔'
  const site = pickSite((await google<{ siteEntry?: { siteUrl: string; permissionLevel?: string }[] }>(token, API, null, f, name)).siteEntry ?? [], host)
  if (!site) throw new SourceError(`${name}: 연결한 구글 계정에 ${host} 사이트가 없습니다.`)
  type R = { keys?: string[]; clicks: number; impressions: number; position: number }
  const ask = async (body: object) => (await google<{ rows?: R[] }>(token, `${API}/${encodeURIComponent(site)}/searchAnalytics/query`, body, f, name)).rows ?? []
  const row = (day: string, dim: string, key: string, r: R): Row => ({ day, source: 'gsc', dim, name: key.slice(0, 300), metrics: { clicks: n(r.clicks), impressions: n(r.impressions), position: Math.round(n(r.position) * 10) / 10 } })
  const days = await ask({ startDate: from, endDate: to, dimensions: ['date'] })
  const out = days.map(r => row(r.keys![0], 'total', '전체', r))
  for (const { day } of [...out]) for (const dim of ['query', 'page', 'country'] as const)
    for (const r of await ask({ startDate: day, endDate: day, dimensions: [dim], rowLimit: dim === 'country' ? 20 : 50 })) out.push(row(day, dim, r.keys![0], r))
  // 외국어 페이지(주소에 ln=)는 하루 상위 50개 페이지에 잘 들지 않아 언어별로 따로 모은다
  const sum = new Map<string, R & { day: string; lang: string }>()
  for (const r of await ask({ startDate: from, endDate: to, dimensions: ['date', 'page'], rowLimit: 5000, dimensionFilterGroups: [{ filters: [{ dimension: 'page', operator: 'contains', expression: 'ln=' }] }] })) {
    const lang = LANG[/[?&]ln=([\w-]+)/.exec(r.keys![1])?.[1].toLowerCase() ?? '']
    if (!lang) continue
    const k = `${r.keys![0]}|${lang}`, x = sum.get(k) ?? { day: r.keys![0], lang, clicks: 0, impressions: 0, position: 0 }
    const all = x.impressions + r.impressions
    x.position = all ? (x.position * x.impressions + r.position * r.impressions) / all : 0
    x.clicks += r.clicks; x.impressions = all
    sum.set(k, x)
  }
  for (const x of sum.values()) out.push(row(x.day, 'lang', x.lang, x))
  return out
}

// ── 빙 웹마스터 도구 (검색어 · 페이지 자료는 빙이 주 단위 묶음으로 준다)
const bingDay = (v: string) => { const m = /Date\((-?\d+)/.exec(v); return m ? new Date(Number(m[1])).toISOString().slice(0, 10) : null }
export async function bing(key: string, host: string, from: string, f: Fetch = fetch): Promise<Row[]> {
  const ask = async <T>(method: string): Promise<T[]> => {
    const r = await f(`https://ssl.bing.com/webmaster/api.svc/json/${method}?${new URLSearchParams({ siteUrl: `https://${host}/`, apikey: key })}`, { signal: AbortSignal.timeout(30_000) }).catch(() => null)
    const b = await r?.json().catch(() => null) as { d?: T[]; Message?: string; ErrorCode?: number } | null
    // 열쇠가 주소에 들어가므로 주소나 원래 오류를 그대로 옮기지 않는다
    if (!r?.ok || !Array.isArray(b?.d)) throw new SourceError(b?.ErrorCode === 3 ? '빙: 열쇠가 맞지 않습니다.' : `빙 오류 ${r?.status ?? '연결 끊김'}${b?.ErrorCode ? ` (${b.ErrorCode})` : ''}`)
    return b.d
  }
  type T = { Date: string; Clicks: number; Impressions: number; Query?: string; AvgImpressionPosition?: number }
  const out: Row[] = []
  const put = (dim: string, r: T) => { const day = bingDay(r.Date); if (day && day >= from) out.push({ day, source: 'bing', dim, name: (r.Query ?? '전체').slice(0, 300), metrics: { clicks: n(r.Clicks), impressions: n(r.Impressions), ...(r.AvgImpressionPosition != null && r.AvgImpressionPosition > 0 ? { position: n(r.AvgImpressionPosition) } : {}) } }) }
  for (const r of await ask<T>('GetRankAndTrafficStats')) put('total', r)
  for (const r of await ask<T>('GetQueryStats')) put('query', r)
  return out
}

// ── 유튜브 상세 (YouTube Analytics · 값은 이틀쯤 늦게 나온다)
const CAME: Record<string, string> = { SHORTS: '쇼츠 피드', SUBSCRIBER: '홈 · 구독', YT_SEARCH: '유튜브 검색', YT_CHANNEL: '채널 페이지', RELATED_VIDEO: '추천 영상', EXT_URL: '바깥 사이트', NO_LINK_OTHER: '직접 · 알 수 없음', YT_OTHER_PAGE: '유튜브의 다른 화면', PLAYLIST: '재생목록', NOTIFICATION: '알림', ADVERTISING: '유튜브 광고', HASHTAGS: '해시태그', SOUND_PAGE: '소리 페이지', NO_LINK_EMBEDDED: '바깥 사이트에 넣은 영상', END_SCREEN: '끝 화면' }
export async function youtube(token: string, from: string, to: string, f: Fetch = fetch): Promise<Row[]> {
  type T = { columnHeaders: { name: string }[]; rows?: (string | number)[][] }
  const ask = async (p: Record<string, string>) => google<T>(token, `https://youtubeanalytics.googleapis.com/v2/reports?${new URLSearchParams({ ids: 'channel==MINE', ...p })}`, null, f, '유튜브 분석')
  const out: Row[] = []
  const KEY: Record<string, string> = { views: 'views', averageViewDuration: 'avg_watch_sec', averageViewPercentage: 'avg_watch_pct', likes: 'likes', comments: 'comments', shares: 'shares', subscribersGained: 'subscribers' }
  const add = (day: string, dim: string, t: T) => {
    // '그 밖'이 여럿이면 하루 한 줄만 남도록 이름을 모아 둔다
    const other = (t.rows ?? []).filter(r => dim === 'source' && !CAME[String(r[0])])
    const rows = other.length > 1 ? [...t.rows!.filter(r => !other.includes(r)), ['', other.reduce((a, r) => a + n(r[1]), 0)]] : t.rows ?? []
    for (const r of rows) out.push({ day, source: 'youtube', dim, name: dim === 'total' ? '전체' : dim === 'source' ? CAME[String(r[0])] ?? '그 밖' : String(r[0]), metrics: Object.fromEntries(t.columnHeaders.map((h, i) => [KEY[h.name], n(r[i])] as const).filter(([k]) => k)) })
  }
  const all = 'views,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained'
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const span = { startDate: day, endDate: day }
    const total = await ask({ ...span, metrics: all })
    if (!total.rows?.length) continue // 아직 안 나온 날
    add(day, 'total', total)
    add(day, 'video', await ask({ ...span, metrics: all, dimensions: 'video', sort: '-views', maxResults: '50' }))
    add(day, 'source', await ask({ ...span, metrics: 'views', dimensions: 'insightTrafficSourceType' }))
  }
  return out
}

// ── 메타 광고: 인스타그램 게시물별 (앱의 '홍보하기'도 광고 계정에 남는다)
export async function metaAds(token: string, account: string, from: string, to: string, f: Fetch = fetch): Promise<{ rows: Row[]; active: number }> {
  const G = 'https://graph.facebook.com/v21.0'
  const all = async <T>(path: string, params: Record<string, string>): Promise<T[]> => {
    const out: T[] = []
    let url: string | undefined = `${G}/${path}?${new URLSearchParams(params)}`
    for (let i = 0; url && i < 10; i++) {
      const r: Response = await f(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) })
      const b = await r.json().catch(() => ({})) as { data?: T[]; paging?: { next?: string }; error?: { message?: string; code?: number } }
      if (!r.ok || b.error) throw new SourceError(b.error?.code === 190 ? '메타 광고: 열쇠가 만료됐습니다.' : `메타 광고 오류: ${(b.error?.message ?? String(r.status)).slice(0, 200)}`)
      out.push(...(b.data ?? []))
      url = b.paging?.next
    }
    return out
  }
  type Ad = { id: string; name: string; effective_status?: string; creative?: { instagram_permalink_url?: string } }
  type In = { ad_id: string; date_start: string; impressions?: string; reach?: string; clicks?: string; spend?: string }
  const days = await all<In>(`act_${account}/insights`, { level: 'ad', time_increment: '1', limit: '500', time_range: JSON.stringify({ since: from, until: to }), fields: 'ad_id,impressions,reach,clicks,spend' })
  const ads = await all<Ad>(`act_${account}/ads`, { fields: 'id,name,effective_status,creative{instagram_permalink_url}', limit: '200' })
  const byId = new Map(ads.map(a => [a.id, a])), sum = new Map<string, Row>()
  for (const d of days) {
    const a = byId.get(d.ad_id), link = a?.creative?.instagram_permalink_url
    const name = link ?? a?.name ?? d.ad_id, k = `${d.date_start}|${name}`
    const x = sum.get(k) ?? { day: d.date_start, source: 'meta_ad' as const, dim: link ? 'media' : 'ad', name: name.slice(0, 300), metrics: { impressions: 0, reach: 0, clicks: 0, spend: 0 } }
    x.metrics.impressions += n(d.impressions); x.metrics.clicks += n(d.clicks); x.metrics.spend += Math.round(n(d.spend))
    // 도달은 사람 수라 광고끼리 더하면 겹친다 — 큰 값만
    x.metrics.reach = Math.max(x.metrics.reach, n(d.reach))
    sum.set(k, x)
  }
  return { rows: [...sum.values()], active: ads.filter(a => a.effective_status === 'ACTIVE').length }
}

export interface AdDay { date: string; platform: 'ChatGPT'; campaign: string; impressions: number; clicks: number; cost: number; conversions: null; note: string }
/** ChatGPT 광고: 캠페인별 하루 노출 · 클릭 · 비용 (읽기만). 표 ad_daily 는 원 단위라 계정 통화가 원이 아니면 받지 않는다. 나간 적 없는 날은 줄이 없다 */
export async function chatgptAds(key: string, from: string, to: string, f: Fetch = fetch): Promise<AdDay[]> {
  type Item = { readable_time?: string; campaign_id?: string; campaign_name?: string | null; impressions?: number; clicks?: number; spend?: number }
  const get = async <T>(path: string): Promise<T> => {
    const r = await f(`https://api.ads.openai.com/v1/${path}`, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000) })
    if (r.status === 401 || r.status === 403) throw new SourceError('ChatGPT 광고: 열쇠가 맞지 않거나 볼 권한이 없습니다. 열쇠를 다시 만들어 넣어 주세요.')
    if (!r.ok) throw new SourceError(`ChatGPT 광고 오류 ${r.status}`)
    return await r.json() as T
  }
  if ((await get<{ currency_code?: string }>('ad_account')).currency_code !== 'KRW') throw new SourceError('ChatGPT 광고: 계정 통화가 원이 아니라 비용을 적지 못합니다.')
  const q = new URLSearchParams({ aggregation_level: 'campaign', time_granularity: 'daily', limit: '500', 'time_ranges[]': JSON.stringify({ type: 'date_range', since: from, until: to, timezone: 'Asia/Seoul' }) })
  for (const x of ['metadata.readable_time', 'campaign.id', 'campaign.name', 'campaign.impressions', 'campaign.clicks', 'campaign.spend']) q.append('fields[]', x)
  const sum = new Map<string, AdDay>()
  for (let i = 0; i < 10; i++) {
    const b = await get<{ data?: Item[]; has_more?: boolean; last_id?: string }>(`ad_account/insights?${q}`)
    for (const d of b.data ?? []) {
      // 값이 빠진 줄을 0 으로 적지 않는다
      if (!/^\d{4}-\d\d-\d\d$/.test(d.readable_time ?? '') || d.impressions == null || d.clicks == null || d.spend == null) throw new SourceError('ChatGPT 광고: 답의 모양이 바뀌어 읽지 못했습니다.')
      const campaign = (d.campaign_name || d.campaign_id || '이름 없음').slice(0, 300), k = `${d.readable_time}|${campaign}`
      const x = sum.get(k) ?? { date: d.readable_time!, platform: 'ChatGPT' as const, campaign, impressions: 0, clicks: 0, cost: 0, conversions: null, note: 'chatgpt · 자동 받기' }
      x.impressions += d.impressions; x.clicks += d.clicks; x.cost += d.spend
      sum.set(k, x)
    }
    if (!b.has_more || !b.last_id) return [...sum.values()].map(x => ({ ...x, cost: Math.round(x.cost) }))
    q.set('after', b.last_id)
  }
  throw new SourceError('ChatGPT 광고: 줄이 너무 많아 다 받지 못했습니다.')
}
