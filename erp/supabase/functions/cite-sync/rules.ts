// 인용 찾기 규칙 — 서버 함수와 시험이 같이 씀 (2026-12-26)
export class CiteError extends Error {}
export type How = '링크' | '이름만'
export interface Looked { url: string; media: string; title: string; abroad: boolean; how: How | null }
export interface Found { url: string; media: string; title: string | null; abroad: boolean; how: How | null; found_by: '기사 검색' | '방문 기록'; seen_on: string | null }

/** 공개된 https 주소만 (connect/mcp.ts safeUrl 과 같은 막음) */
export function safeUrl(raw: string): URL {
  let u: URL
  try { u = new URL(raw.trim()) } catch { throw new CiteError('주소를 확인해 주세요.') }
  const h = u.hostname
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !h.includes('.') || h.endsWith('.') || h.startsWith('[') || /^[\d.]+$/.test(h) || /\.(local|localhost|internal|lan|home|arpa|test)$/.test(h))
    throw new CiteError('https로 시작하는 공개 주소만 확인할 수 있습니다.')
  u.hash = ''
  return u
}
const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
export const plain = (t: string) => t.replace(/<[^>]*>/g, ' ').replace(/&(#\d{1,6}|#x[0-9a-f]{1,6}|[a-z]{2,6});/gi, (all, c: string) => {
  if (c[0] !== '#') return ENTITY[c.toLowerCase()] ?? all
  const n = /^#x/i.test(c) ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10)
  return n > 31 && n < 0x110000 && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' '
}).replace(/\s+/g, ' ').trim()

const LINK = /https?:\/\/(?:www\.)?thewklyn\.com/i
/** 'The Weekly' 는 다른 잡지에도 흔한 이름이라 이름만으로는 세지 않는다 */
const NAME = /더위클리|thewklyn|\bTHE WKLY\b/i
export function howCited(html: string): How | null {
  if (LINK.test(html)) return '링크'
  return NAME.test(plain(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' '))) ? '이름만' : null
}
const meta = (html: string, name: string) => {
  const tag = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, 'i'))?.[0]
  return tag ? plain(tag.match(/content=(["'])([\s\S]*?)\1/i)?.[2] ?? '') : ''
}
export const isAbroad = (host: string, html = '') => !/\.kr$/.test(host) && !/<html[^>]+lang=["']ko/i.test(html)
export function readPage(url: string, html: string): Looked {
  const host = new URL(url).hostname.replace(/^(www|m)\./, '')
  return {
    url, media: (meta(html, 'og:site_name') || host).slice(0, 80),
    title: (meta(html, 'og:title') || plain(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')).slice(0, 300),
    abroad: isAbroad(host, html), how: howCited(html),
  }
}

/** 검색 · SNS · AI · 메일 · 회사 안쪽 · 앱은 인용한 곳이 아님. 블로그 서비스는 주소만으로 누구 글인지 알 수 없어 뺌 */
const NOT_MEDIA = /(^|\.)(thewklyn\.com|imweb\.me|naver\.com|navercorp\.com|naver\.me|google\.[a-z.]+|googlequicksearchbox|bing\.com|daum\.net|kakao\.com|yahoo\.[a-z.]+|zum\.com|nate\.com|baidu\.com|yandex\.[a-z.]+|ya\.ru|duckduckgo\.com|ecosia\.org|chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|liner\.com|meta\.ai|microsoft|microsoft\.com|office\.com|instagram\.com|facebook\.com|threads\.(com|net)|youtube\.com|youtu\.be|tiktok\.com|twitter\.com|x\.com|t\.co|pinterest\.[a-z.]+|telegram\.org|linkedin\.com|slack\.com|notion\.(so|site)|saramin\.co\.kr|jobkorea\.co\.kr|wkly-erp\.pages\.dev|tistory\.com|blogspot\.com|supabase\.co)$/
export const isMediaHost = (h: string) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) && !/^(com|net|org|io)\./.test(h) && !NOT_MEDIA.test(h)
export function fromRefs(refs: { host: string; n: number; last: string }[]): Found[] {
  return refs.filter(r => isMediaHost(r.host)).map(r => ({ url: `https://${r.host}/`, media: r.host.replace(/^(www|m)\./, '').slice(0, 80), title: null, abroad: isAbroad(r.host), how: '링크', found_by: '방문 기록', seen_on: r.last }))
}
export const NEWS_WORDS = ['더위클리 팝업', '더위클리컴퍼니', 'thewklyn']
/** 기사 제목이나 요약에 이름이 그대로 있을 때만. 사람이 열어 확인하기 전에는 '확인 필요' */
export function fromNews(body: unknown): Found[] {
  const items = (body as { items?: unknown })?.items
  if (!Array.isArray(items)) throw new CiteError('네이버 기사 검색 답을 읽지 못했습니다.')
  return (items as Record<string, unknown>[]).flatMap(x => {
    const title = plain(String(x.title ?? '')), text = `${title} ${plain(String(x.description ?? ''))}`, url = String(x.originallink || x.link || ''), at = Date.parse(String(x.pubDate ?? ''))
    if (!/더위클리|thewklyn/i.test(text) || !/^https?:\/\//.test(url) || url.length > 1000 || !URL.canParse(url)) return []
    const host = new URL(url).hostname
    return host.endsWith('thewklyn.com') ? [] : [{ url, media: host.replace(/^(www|m|news)\./, '').slice(0, 80), title: title.slice(0, 300), abroad: isAbroad(host), how: null, found_by: '기사 검색' as const, seen_on: Number.isFinite(at) ? new Date(at + 9 * 3600_000).toISOString().slice(0, 10) : null }]
  })
}
