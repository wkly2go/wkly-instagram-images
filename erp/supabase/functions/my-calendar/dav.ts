// 네이버 캘린더 읽기 (CalDAV · 2027-01-01 대표 '개인 메일과 스케줄 연동시켜') — 메일과 같은 애플리케이션 비밀번호로 일정도 읽음
// 읽기만: PROPFIND(목록) · REPORT(일정) 두 가지만 보낸다. PUT · DELETE 를 넣지 말 것.
// 주소는 서버가 알려 주는 것을 따라가되 네이버 캘린더 서버 안에서만(비밀번호가 다른 곳으로 나가지 않게).
import type { MyEvent } from './rules.ts'

export const NAVER_DAV = 'https://caldav.calendar.naver.com'
export const NAVER_CAL = 'https://calendar.naver.com/'
/** 로그인 거절 — 이 글로 시작하면 다시 연결할 때까지 읽지 않음(틀린 비밀번호로 계속 두드리면 계정이 막힐 수 있음) */
export const NAVER_REFUSED = '네이버 캘린더가 로그인을 거절했습니다.'

const unescape = (s: string) => s
  .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, (_, c: string) => c.replace(/&/g, '&amp;'))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n: string) => { const c = n[0] === 'x' || n[0] === 'X' ? parseInt(n.slice(1), 16) : Number(n); return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : '' })
  .replace(/&amp;/g, '&')
/** 이름 공간 앞글자(d: · D: · C:)와 상관없이 그 칸의 안쪽 */
export const inner = (xml: string, name: string): string[] =>
  [...xml.matchAll(new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*[^/>])?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'gi'))].map(m => m[1])
const has = (xml: string, name: string) => new RegExp(`<(?:[\\w-]+:)?${name}[\\s/>]`, 'i').test(xml)
const href = (xml: string) => { const h = inner(xml, 'href')[0]; return h ? unescape(h).trim() : null }

/** 서버가 준 주소를 네이버 캘린더 서버 안의 주소로만 */
export function davUrl(path: string | null): string | null {
  if (!path) return null
  try { const u = new URL(path, NAVER_DAV); return u.origin === NAVER_DAV ? u.href : null } catch { return null }
}
export const principalOf = (xml: string) => davUrl(href(inner(xml, 'current-user-principal')[0] ?? ''))
export const homeOf = (xml: string) => davUrl(href(inner(xml, 'calendar-home-set')[0] ?? ''))

/** 목록 답에서 일정이 든 캘린더만 (할 일 목록 · 폴더 자체는 뺌) */
export function calendarsOf(xml: string): string[] {
  const out: string[] = []
  for (const r of inner(xml, 'response')) {
    const url = davUrl(href(r))
    if (!url || !has(inner(r, 'resourcetype')[0] ?? '', 'calendar')) continue
    const kinds = inner(r, 'supported-calendar-component-set')[0]
    if (kinds && !/name=["']VEVENT["']/i.test(kinds)) continue
    if (!out.includes(url)) out.push(url)
  }
  return out
}
export const icsOf = (xml: string) => inner(xml, 'calendar-data').map(unescape).filter(s => s.includes('BEGIN:VCALENDAR'))

const stamp = (d: string) => new Date(Date.parse(`${d}T00:00:00+09:00`)).toISOString().replace(/[-:]|\.\d+/g, '')
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10)
export const reportBody = (from: string, to: string) => `<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${stamp(from)}" end="${stamp(nextDay(to))}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`

/** 로그인 아이디: '@naver.com' 은 떼고 */
export const davId = (email: string) => email.replace(/@naver\.com$/i, '')

export async function readNaver(email: string, pass: string, from: string, to: string, parse: (ics: string) => MyEvent[], send: typeof fetch = fetch): Promise<MyEvent[]> {
  const id = davId(email)
  const auth = `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(`${id}:${pass}`)))}`
  const ask = async (method: 'PROPFIND' | 'REPORT', url: string, depth: '0' | '1', body: string) => {
    const r = await send(url, { method, redirect: 'manual', headers: { Authorization: auth, Depth: depth, 'Content-Type': 'application/xml; charset=utf-8' }, body, signal: AbortSignal.timeout(15000) })
    const text = await r.text()
    if (r.status === 401) throw new Error(`${NAVER_REFUSED} 애플리케이션 비밀번호를 새로 만들어 다시 연결해 주세요.`)
    return { ok: r.status === 207 || r.status === 200, status: r.status, text }
  }
  const prop = (p: string) => `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop>${p}</d:prop></d:propfind>`
  // 하나씩 차례로: 비밀번호가 틀렸으면 첫 물음에서 멈춤
  const root = await ask('PROPFIND', `${NAVER_DAV}/`, '0', prop('<d:current-user-principal/>'))
  const principal = principalOf(root.text) ?? `${NAVER_DAV}/principals/users/${encodeURIComponent(id)}`
  const who = await ask('PROPFIND', principal, '0', prop('<c:calendar-home-set/>'))
  const home = homeOf(who.text) ?? `${NAVER_DAV}/caldav/${encodeURIComponent(id)}/calendar/`
  const list = await ask('PROPFIND', home, '1', prop('<d:resourcetype/><c:supported-calendar-component-set/>'))
  if (!list.ok) throw new Error(`네이버 캘린더 목록을 읽지 못했습니다. (${list.status})`)
  const urls = calendarsOf(list.text).slice(0, 12)
  if (!urls.length) throw new Error('네이버 캘린더에서 읽을 일정표를 찾지 못했습니다.')
  // 일정표 하나가 막혀도 나머지는 보임 — 모두 막혔을 때만 오류(로그인은 위에서 이미 확인됨)
  const got = await Promise.allSettled(urls.map(async u => {
    const r = await ask('REPORT', u, '1', reportBody(from, to))
    if (!r.ok) throw new Error(`네이버 캘린더 일정을 읽지 못했습니다. (${r.status})`)
    return icsOf(r.text).flatMap(parse)
  }))
  const good = got.flatMap(r => r.status === 'fulfilled' ? [r.value] : [])
  if (!good.length) throw (got[0] as PromiseRejectedResult).reason
  if (good.length < got.length) console.warn(`네이버 일정표 ${got.length - good.length}개를 읽지 못함`)
  const seen = new Set<string>()
  return good.flat().filter(e => !seen.has(e.key) && !!seen.add(e.key))
}
