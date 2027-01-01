// 개인 지메일 일정: 구글 캘린더의 'iCal 형식의 비공개 주소'로 읽기 (2027-01-01 대표 화면 '액세스 차단됨: 조직 내에서만')
// 회사 구글 로그인 연결은 회사 계정만 받도록 등록돼 있어 개인 계정은 로그인 창이 막힘 → 구글이 주는 읽기 전용 주소를 씀.
// 주소 자체가 열쇠라 금고에만 두고 화면 · 기록 · 오류 글에 넣지 말 것.
const SHAPE = /^https:\/\/calendar\.google\.com\/calendar\/ical\/([^/?#]+)\/private-[0-9a-f]{20,64}\/basic\.ics$/

/** 붙여 넣은 글이 비공개 주소면 주소와 계정. 공개 주소나 다른 글이면 null */
export function icalOf(text: unknown): { url: string; account: string } | null {
  const url = typeof text === 'string' ? text.trim() : '', m = SHAPE.exec(url)
  if (!m) return null
  try { const account = decodeURIComponent(m[1]).toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account) ? { url, account } : null } catch { return null }
}

/** 로그인 창 없이 넣은 구글 계정의 열쇠: 일정 주소들(캘린더마다 하나)과 메일 앱 비밀번호를 한 줄로 (둘 중 하나만 있을 수 있음) */
export interface Kept { feeds: string[]; pass?: string }
export function keptOf(secret: unknown): Kept | null {
  if (typeof secret !== 'string' || !secret.startsWith('{')) return null
  try { const v = JSON.parse(secret) as { feed?: unknown; feeds?: unknown; pass?: unknown }; return { feeds: [...(Array.isArray(v.feeds) ? v.feeds : []), v.feed].map(f => icalOf(f)?.url).filter((u): u is string => !!u), pass: typeof v.pass === 'string' && v.pass ? v.pass : undefined } } catch { return null }
}
/** 새 일정 주소를 더한다. 같은 캘린더면 바꾸고, 다른 캘린더면 앞의 것과 함께 (한 주소는 캘린더 하나만 담음) */
export function addFeed(old: string[], url: string): string[] {
  const mine = icalOf(url)?.account
  return [...old.filter(u => icalOf(u)?.account !== mine), url]
}
/** 구글 앱 비밀번호: 영문 소문자 16자 (구글은 네 자씩 띄워 보여 줌) */
export function appPass(text: unknown): string | null {
  const p = typeof text === 'string' ? text.replace(/\s+/g, '') : ''
  return /^[a-z]{16}$/i.test(p) ? p.toLowerCase() : null
}

const days = (d: string) => Date.parse(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T00:00:00Z`) / 86400_000
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10).replaceAll('-', '')
/** 몇 해 치가 한 파일로 와서, 그 기간에 걸릴 수 있는 일정만 남기고 읽는다 */
export function near(ics: string, from: string, to: string): string {
  const a = shift(from, -1), b = shift(to, 1)
  return ics.replace(/^BEGIN:VEVENT\r?\n[\s\S]*?^END:VEVENT\r?\n/gm, e => {
    const start = /^DTSTART[^:\r\n]*:(\d{8})/m.exec(e)?.[1]
    if (!start || start > b) return /^RECURRENCE-ID/m.test(e) ? e : ''
    if (/^(RECURRENCE-ID|RDATE|DURATION)/m.test(e)) return e
    const last = /^DTEND[^:\r\n]*:(\d{8})/m.exec(e)?.[1] ?? start
    const rule = /^RRULE:(.*(?:\r?\n[ \t].*)*)/m.exec(e)?.[1]
    if (rule) { const until = /UNTIL=(\d{8})/.exec(rule.replace(/\r?\n[ \t]/g, ''))?.[1]; return until && days(until) + days(last) - days(start) < days(a) ? '' : e }
    return last < a ? '' : e
  })
}

const MAX = 20_000_000
export async function readIcal(url: string, send: typeof fetch = fetch): Promise<string> {
  const again = "'구글 추가'를 눌러 새 주소를 붙여 넣어 주세요."
  let r: Response
  try { r = await send(url, { redirect: 'error', signal: AbortSignal.timeout(20000) }) } catch { throw new Error('구글 캘린더가 잠시 답하지 않습니다.') }
  if (!r.ok) { await r.body?.cancel(); throw new Error(r.status >= 500 || r.status === 429 ? '구글 캘린더가 잠시 답하지 않습니다.' : `비공개 일정 주소가 바뀌었거나 꺼졌습니다. ${again}`) }
  const text = await r.text()
  if (text.length > MAX) throw new Error('일정 파일이 너무 커서 읽지 못했습니다.')
  if (!text.startsWith('BEGIN:VCALENDAR')) throw new Error(`일정이 아닌 내용이 왔습니다. ${again}`)
  return text
}
/** 넣어 둔 주소를 모두 읽는다. 하나가 막혀도 나머지 일정은 보이게 하고 까닭을 함께 돌려준다 */
export async function readFeeds<T>(feeds: string[], use: (ics: string, url: string) => T[], send: typeof fetch = fetch): Promise<{ events: T[]; error: string | null }> {
  const got = await Promise.all(feeds.map(async u => { try { return { events: use(await readIcal(u, send), u), error: null } } catch (e) { return { events: [] as T[], error: e instanceof Error ? e.message : '일정을 읽지 못했습니다.' } } }))
  return { events: got.flatMap(g => g.events), error: got.find(g => g.error)?.error ?? null }
}
