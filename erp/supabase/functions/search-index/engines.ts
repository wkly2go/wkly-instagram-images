// 검색 엔진에 묻고 알리는 곳 (2026-12-25) — 공식 API 만, 무료
//  구글: URL 검사 API 로 결과만 조회(사이트마다 하루 2,000건). '색인 생성 요청'은 API 가 없다. Indexing API 는 채용 공고 · 실시간 방송 전용이라 쓰지 말 것
//  빙: 웹마스터 API 로 주소 제출(남은 한도 안)과 읽어 간 날 조회. 야후 검색은 빙 색인을 쓴다
//  네이버: IndexNow 로 새 글 주소를 알린다(받은 것만 알 수 있고 색인 결과는 안 알려 줌 · 함께 쓰는 다른 검색 엔진에도 전해짐). 아임웹은 맨 위 폴더에 파일을 못 두므로 열쇠 한 줄만 app-ads.txt(앱 광고용 · 안 쓰던 빈 파일)에 두고 그 자리를 keyLocation 으로 알린다
type Fetch = typeof fetch
export type GoogleState = 'indexed' | 'waiting' | 'skipped' | 'problem'
export interface Found { url: string; google_state?: GoogleState; google_note?: string; google_crawled_at?: string; google_checked_at?: string; google_link?: string; bing_sent_at?: string; bing_crawled_at?: string; bing_checked_at?: string; naver_sent_at?: string }
/** 화면에 그대로 보여도 되는 까닭. stop 이면 이번 차례에 그 엔진은 그만 */
export class EngineError extends Error { stop: boolean; constructor(m: string, stop = false) { super(m); this.stop = stop } }

export function pickSite(sites: { siteUrl: string; permissionLevel?: string }[], host: string): string | null {
  const mine = sites.filter(s => s.permissionLevel !== 'siteUnverifiedUser').map(s => s.siteUrl), bare = host.replace(/^www\./, '')
  return [`sc-domain:${bare}`, `https://${host}/`, `https://${bare}/`].find(x => mine.includes(x)) ?? null
}
async function google<T>(token: string, url: string, body: unknown, f: Fetch): Promise<T> {
  const r = await f(url, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(40_000) })
  if (r.ok) return await r.json() as T
  if (r.status === 429) throw new EngineError('구글: 오늘 조회 한도를 다 썼습니다. 내일 이어서 확인합니다.', true)
  if (r.status === 401 || r.status === 403) throw new EngineError('구글: 서치 콘솔을 볼 권한이 없습니다. 외부 연결에서 다시 연결해 주세요.', true)
  throw new EngineError(`구글 오류 ${r.status}`)
}
const API = 'https://www.googleapis.com/webmasters/v3/sites'
export async function googleSite(token: string, host: string, f: Fetch = fetch): Promise<string> {
  const site = pickSite((await google<{ siteEntry?: { siteUrl: string; permissionLevel?: string }[] }>(token, API, null, f)).siteEntry ?? [], host)
  if (!site) throw new EngineError(`구글: 연결한 계정에 ${host} 사이트가 없습니다.`, true)
  return site
}
/** 구글이 사이트맵을 마지막으로 읽은 때 */
export async function googleSitemaps(token: string, site: string, f: Fetch = fetch): Promise<{ path: string; read_at: string | null; pending: boolean; errors: number; urls: number }[]> {
  type S = { path: string; lastDownloaded?: string; isPending?: boolean; errors?: string; contents?: { type?: string; submitted?: string }[] }
  return ((await google<{ sitemap?: S[] }>(token, `${API}/${encodeURIComponent(site)}/sitemaps`, null, f)).sitemap ?? []).map(s => ({
    path: s.path, read_at: s.lastDownloaded ?? null, pending: !!s.isPending, errors: Number(s.errors) || 0, urls: (s.contents ?? []).filter(c => c.type !== 'image').reduce((a, c) => a + (Number(c.submitted) || 0), 0) }))
}

// 구글이 주는 상태 문장(영어) → 화면 말. 모르는 문장은 그대로 보인다
const SAY: [RegExp, GoogleState, string][] = [
  [/unknown to google/i, 'waiting', '구글이 아직 모르는 글'],
  [/^discovered/i, 'waiting', '찾았지만 아직 읽지 않음'],
  [/^crawled/i, 'skipped', '읽었지만 검색에 넣지 않음'],
  [/duplicate|alternate page/i, 'skipped', '같은 내용의 다른 주소로 묶임'],
  [/redirect/i, 'problem', '다른 주소로 넘어감'],
  [/noindex/i, 'problem', '색인을 막는 표시가 있음'],
  [/robots\.txt/i, 'problem', 'robots.txt가 막음'],
  [/soft 404|not found|404/i, 'problem', '없는 페이지로 보임'],
  [/server error|5xx/i, 'problem', '읽을 때 서버 오류'],
  [/forbidden|unauthorized|401|403|4xx/i, 'problem', '읽을 때 접근이 막힘'],
]
export function readGoogle(url: string, r: { inspectionResultLink?: string; indexStatusResult?: { verdict?: string; coverageState?: string; lastCrawlTime?: string } } | undefined, now: string): Found {
  const s = r?.indexStatusResult
  if (!s?.verdict || s.verdict === 'VERDICT_UNSPECIFIED') throw new EngineError('구글: 결과가 비어 있습니다.')
  const said = s.coverageState ?? '', hit = s.verdict === 'PASS' ? ([/./, 'indexed', '검색에 나옴'] as const) : SAY.find(([re]) => re.test(said))
  return { url, google_state: hit?.[1] ?? (s.verdict === 'FAIL' ? 'problem' : 'skipped'), google_note: (hit?.[2] ?? (said || '까닭을 받지 못함')).slice(0, 200), google_checked_at: now,
    ...(s.lastCrawlTime ? { google_crawled_at: s.lastCrawlTime } : {}), ...(r?.inspectionResultLink?.startsWith('https://search.google.com/') ? { google_link: r.inspectionResultLink } : {}) }
}
export async function inspect(token: string, site: string, url: string, f: Fetch = fetch): Promise<Found> {
  const b = await google<{ inspectionResult?: Parameters<typeof readGoogle>[1] }>(token, 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', { inspectionUrl: url, siteUrl: site, languageCode: 'en-US' }, f)
  return readGoogle(url, b.inspectionResult, new Date().toISOString())
}

// ── 빙. 열쇠가 주소에 들어가므로 주소나 원래 오류를 기록 · 답에 옮기지 않는다
export const BING_SLOW = '빙: 잠시 쉬었다가 다시 묻습니다.'
async function bing<T>(key: string, method: string, params: Record<string, string>, body: unknown, f: Fetch): Promise<T> {
  const r = await f(`https://ssl.bing.com/webmaster/api.svc/json/${method}?${new URLSearchParams({ ...params, apikey: key })}`, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json; charset=utf-8' } : {}, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000) }).catch(() => null)
  const b = await r?.json().catch(() => null) as { d?: T; ErrorCode?: number } | null
  if (r?.ok && b && 'd' in b) return b.d as T
  // 3 열쇠 · 4 · 5 잦은 요청 (빙 웹마스터 API 오류 번호)
  const code = b?.ErrorCode
  throw new EngineError(code === 3 ? '빙: 열쇠가 맞지 않습니다.' : code === 4 || code === 5 ? BING_SLOW : `빙 오류 ${r?.status ?? '연결 끊김'}${code ? ` (${code})` : ''}`, code === 3 || code === 4 || code === 5 || r?.status === 429)
}
const when = (v: unknown) => { const m = /Date\((-?\d+)/.exec(String(v ?? '')), d = m ? new Date(Number(m[1])) : null; return d && d.getUTCFullYear() > 2000 ? d.toISOString() : null }
export async function bingLeft(key: string, host: string, f: Fetch = fetch): Promise<number> {
  const q = await bing<{ DailyQuota?: number; MonthlyQuota?: number }>(key, 'GetUrlSubmissionQuota', { siteUrl: `https://${host}/` }, null, f)
  return Math.max(0, Math.min(Number(q?.DailyQuota) || 0, Number(q?.MonthlyQuota) || 0))
}
export async function bingSend(key: string, host: string, urls: string[], f: Fetch = fetch): Promise<void> {
  await bing(key, 'SubmitUrlbatch', {}, { siteUrl: `https://${host}/`, urlList: urls }, f)
}
export async function bingInfo(key: string, host: string, url: string, f: Fetch = fetch): Promise<Found> {
  const d = await bing<{ LastCrawledDate?: string } | null>(key, 'GetUrlInfo', { siteUrl: `https://${host}/`, url }, null, f), at = when(d?.LastCrawledDate)
  return { url, bing_checked_at: new Date().toISOString(), ...(at ? { bing_crawled_at: at } : {}) }
}

/** IndexNow 로 새 주소를 알린다. 202 는 '받았고 열쇠는 확인하는 중' */
async function indexNow(name: string, at: string, key: string, host: string, urls: string[], f: Fetch): Promise<number> {
  const r = await f(at, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host, key, keyLocation: `https://${host}/app-ads.txt`, urlList: urls }), signal: AbortSignal.timeout(30_000) }).catch(() => null)
  if (r?.status === 200 || r?.status === 202) return r.status
  throw new EngineError(r?.status === 403 || r?.status === 422 ? `${name}: 홈페이지에 둔 열쇠를 확인하지 못했습니다. (${r.status})` : r?.status === 429 ? `${name}: 한 번에 너무 많이 보냈습니다. 다음 차례에 다시 보냅니다.` : `${name} 오류 ${r?.status ?? '연결 끊김'}`, true)
}
export const naverSend = (key: string, host: string, urls: string[], f: Fetch = fetch) => indexNow('네이버', 'https://searchadvisor.naver.com/indexnow', key, host, urls, f)
/** 빙에 IndexNow 로 — 웹마스터 API 의 하루 한도와 따로다. 일본 · 대만에서 쓰는 야후 · 빙과 얀덱스 등 함께 쓰는 곳에 전해진다 */
export const bingNow = (key: string, host: string, urls: string[], f: Fetch = fetch) => indexNow('빙', 'https://www.bing.com/indexnow', key, host, urls, f)

/** 여러 개를 나란히. 한 건의 오류는 건너뛰고, stop 이면 남은 것을 그만둔다. until 이 지나도 그만. gap 은 한 건마다 쉬는 시간(ms) */
export async function each<T>(list: string[], width: number, until: number, work: (url: string) => Promise<T>, gap = 0): Promise<{ done: T[]; error?: string }> {
  const done: T[] = [], rest = [...list]
  let error: string | undefined, stop = false
  await Promise.all(Array.from({ length: width }, async () => {
    while (!stop && rest.length && Date.now() < until) {
      try { done.push(await work(rest.shift()!)) } catch (e) { error = e instanceof EngineError ? e.message : '답을 받지 못했습니다.'; if (e instanceof EngineError && e.stop) stop = true }
      if (gap && !stop) await new Promise(r => setTimeout(r, gap))
    }
  }))
  return { done, ...(error ? { error } : {}) }
}
