// 내 구글 일정 만들기 · 고치기 · 지우기 (2027-01-01 대표 '연결된 본인 구글 캘린더의 일정을 조회 · 생성 · 수정 · 삭제')
//   본인이 화면에서 누를 때만 씀 — 예약 · 트리거 · 비서 · AI 가 부르는 길을 만들지 말 것.
//   계정은 부른 사람의 목록(my_personal_accounts)에서만 찾고, 권한 · 캘린더 · 일정을 누를 때마다 구글에서 다시 확인한다.
//   누구에게도 안내 메일이 나가지 않게 참석자가 있는 일정은 손대지 않는다. 일정 내용은 저장하거나 기록에 남기지 않는다.
//   구글과 말하는 길(access · send)은 밖에서 받아 시험이 가짜 구글로 돌려 본다.
import type { EventRef, GEvent } from './rules.ts'

export const READ = 'https://www.googleapis.com/auth/calendar.readonly'
export const WRITE = 'https://www.googleapis.com/auth/calendar.events'
const SEOUL = 'Asia/Seoul'
const API = 'https://www.googleapis.com/calendar/v3/'

export interface Account { id: string; provider: string; email: string }
/** token 이 null 이면 비공개 주소 · 앱 비밀번호로 넣은 계정 (읽기만 됨) */
export interface Grant { token: string | null; scope: string }
export interface Deps { accounts: Account[]; access: (a: Account) => Promise<Grant>; send?: typeof fetch }
/** 화면에서 적는 값 — 날짜와 시각은 모두 한국 시간. start · end 가 null 이면 하루 종일 */
export interface EventForm { title: string; from: string; to: string; start: string | null; end: string | null; place: string; memo: string }
export interface EventDetail {
  form: EventForm
  etag: string
  link: string | null
  calendar: string
  /** 한국이 아닌 시간대로 잡힌 일정이면 그 이름 */
  zone: string | null
  /** 구글에서 글자를 꾸민 메모 — 여기서 고치면 꾸밈이 사라져 그대로 둠 */
  rich: boolean
  /** 나에게 공유된 남의 캘린더인지 — 공유한 사람들도 봄 */
  shared: boolean
  /** 반복 일정의 하루인지 */
  repeats: boolean
  /** 반복 전체를 여기서 고칠 수 있으면 그 확인값과 원본의 글 (연 날의 글과 다를 수 있음) */
  series: { etag: string; title: string; place: string; memo: string; rich: boolean } | null
}
export interface WriteCalendar { account: string; email: string; calendar: string; name: string; primary: boolean; shared: boolean }
export type Code = 'bad' | 'not_found' | 'no_write' | 'locked' | 'gone' | 'conflict' | 'exists' | 'busy' | 'unsure' | 'google'

const STATUS: Record<Code, number> = { bad: 400, not_found: 404, no_write: 403, locked: 403, gone: 404, conflict: 409, exists: 409, busy: 503, unsure: 502, google: 502 }
export class Stop extends Error {
  code: Code
  constructor(code: Code, message: string) { super(message); this.code = code }
  get status() { return STATUS[this.code] }
}
const BUSY = '구글 캘린더가 잠시 답하지 않습니다. 조금 뒤 다시 해 주세요.'
const CONFLICT = '그사이 구글에서 바뀐 일정입니다. 최신 내용을 불러온 뒤 다시 고쳐 주세요.'
const GONE = '구글에서 이미 지워진 일정입니다.'
const UNSURE = '처리됐는지 확인하지 못했습니다. 구글 캘린더에서 본 뒤 다시 해 주세요.'

// ── 글과 날짜 ────────────────────────────────────────────────
const day = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v
const hm = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
const plus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
const seoul = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString()
const iso = (d: string, t: string) => `${d}T${t}:00+09:00`
const lines = (s: string) => s.replace(/\r\n?/g, '\n')

/** 적은 값 확인 — 잘못됐으면 까닭을 말하고 멈춤. was 를 주면 바뀐 칸만 봄 (제목 없는 일정 · 긴 메모도 시각은 고칠 수 있게) */
export function checkForm(v: unknown, was?: EventForm): EventForm {
  const f = (v ?? {}) as Record<string, unknown>
  const bad = (m: string): never => { throw new Stop('bad', m) }
  const text = (x: unknown, max: number, name: string, old?: string) => {
    const s = typeof x === 'string' ? lines(x).trim() : x == null ? '' : bad(`${name}을 확인해 주세요.`)
    return s !== old && s.length > max ? bad(`${name}은 ${max.toLocaleString()}자까지 적을 수 있습니다.`) : s
  }
  const title = text(f.title, 1000, '제목', was?.title), place = text(f.place, 1000, '장소 글', was?.place), memo = text(f.memo, 8000, '메모 글', was?.memo)
  if (!title && was?.title !== '') bad('제목을 적어 주세요.')
  if (was && TIMES.every(k => (f[k] ?? null) === was[k])) return { ...was, title, place, memo }
  const { from, to } = f
  if (!day(from) || !day(to) || from < '2000-01-01' || to > '2099-12-31') return bad('날짜를 확인해 주세요.')
  if (to < from) bad('끝나는 날이 시작하는 날보다 빠릅니다.')
  if (Date.parse(to) - Date.parse(from) > 366 * 86400_000) bad('일정은 1년까지 잡을 수 있습니다.')
  const allDay = f.start == null && f.end == null
  if (allDay) return { title, place, memo, from, to, start: null, end: null }
  const { start, end } = f
  if (!hm(start) || !hm(end)) return bad('시작 시각과 끝나는 시각을 모두 적어 주세요.')
  if (from === to && end < start) bad('끝나는 시각이 시작 시각보다 빠릅니다.')
  return { title, place, memo, from, to, start, end }
}

/** 구글 일정 → 화면에서 고치는 값 */
export function formOf(e: GEvent): EventForm {
  const text = { title: (e.summary ?? '').trim(), place: lines(e.location ?? '').trim(), memo: lines(e.description ?? '').trim() }
  if (e.start?.date) { const from = e.start.date, last = e.end?.date ? plus(e.end.date, -1) : from; return { ...text, from, to: last < from ? from : last, start: null, end: null } }
  const a = seoul(e.start?.dateTime ?? ''), b = seoul(e.end?.dateTime ?? e.start?.dateTime ?? '')
  return { ...text, from: a.slice(0, 10), to: b.slice(0, 10), start: a.slice(11, 16), end: b.slice(11, 16) }
}
const TIMES = ['from', 'to', 'start', 'end'] as const
const textOf = ({ title, place, memo }: EventForm) => ({ title, place, memo })
const sameTime = (a: EventForm, b: EventForm) => TIMES.every(k => a[k] === b[k])
const same = (a: EventForm, b: EventForm) => sameTime(a, b) && a.title === b.title && a.place === b.place && a.memo === b.memo
/** 종일 ↔ 시각을 바꿀 때 앞의 값을 비워야 구글이 받음. 고치는 일정은 원래 시간대를 지킴 */
function times(f: EventForm, old?: GEvent) {
  const nul = old ? null : undefined
  if (f.start === null) return { start: { date: f.from, dateTime: nul, timeZone: nul }, end: { date: plus(f.to, 1), dateTime: nul, timeZone: nul } }
  const zone = old?.start?.timeZone ?? SEOUL
  return { start: { date: nul, dateTime: iso(f.from, f.start), timeZone: zone }, end: { date: nul, dateTime: iso(f.to, f.end!), timeZone: old?.end?.timeZone ?? zone } }
}
const isRich = (e: GEvent) => /<\/?[a-z][^>]*>|&(?:[a-z]+|#\d+);/i.test(e.description ?? '')
/** 바뀐 칸만 — 알림 · 화상 회의 · 색 같은 나머지는 구글에 있는 그대로 남음 */
export function changes(now: GEvent, want: EventForm): Record<string, unknown> {
  const was = formOf(now), out: Record<string, unknown> = {}
  if (want.title !== was.title) out.summary = want.title
  if (want.place !== was.place) out.location = want.place
  if (want.memo !== was.memo) {
    if (isRich(now)) throw new Stop('locked', '구글에서 꾸민 메모는 구글 캘린더에서 고쳐 주세요.')
    out.description = want.memo
  }
  if (!sameTime(want, was)) Object.assign(out, times(want, now))
  return out
}

/** 여기서 고치면 안 되는 일정이면 그 까닭 */
export function lockOf(e: GEvent, calendar: string): string | null {
  if (e.eventType && e.eventType !== 'default') return '생일 · 부재중 · 지메일에서 온 일정은 구글 캘린더에서 고쳐 주세요.'
  if (e.attendeesOmitted || e.attendees?.some(a => !a.self)) return '참석자가 있는 일정은 안내 메일이 나갈 수 있어 구글 캘린더에서 고쳐 주세요.'
  if (e.locked || e.privateCopy || (e.organizer && !e.organizer.self && e.organizer.email?.toLowerCase() !== calendar.toLowerCase())) return '다른 사람이 만든 일정은 구글 캘린더에서 고쳐 주세요.'
  return null
}

// ── 구글과 말하기 ─────────────────────────────────────────────
interface Answer<T> { status: number; b: T }
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
/** 답이 없으면 status 0 — 쓰기에서는 됐는지 모르는 것이라 부른 쪽이 다시 확인 */
export async function ask<T>(send: typeof fetch, token: string, method: Method, path: string, body?: unknown, etag?: string): Promise<Answer<T>> {
  try {
    const r = await send(API + path, {
      method, signal: AbortSignal.timeout(15000), redirect: 'error',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(etag ? { 'If-Match': etag } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const b = (await r.json().catch(() => null)) as T | null
    // 읽는 중에 끊긴 답을 '일정이 없음'으로 보지 않게 — 읽기에서는 답이 없는 것과 같음
    return { status: b === null && method === 'GET' && r.ok ? 0 : r.status, b: b ?? ({} as T) }
  } catch { return { status: 0, b: {} as T } }
}
/** 구글 오류 → 사람이 할 일(reading = 달력을 읽는 중). 구글이 보낸 글은 그대로 옮기지 않음 */
export function whyNot({ status, b }: Answer<unknown>, reading = false): Stop {
  const e = (b as { error?: { errors?: { reason?: string }[]; details?: { reason?: string }[] } } | null)?.error
  const why = [...(e?.errors ?? []), ...(e?.details ?? [])].map(x => x?.reason ?? '').join(' ')
  if (status === 0 || status === 429 || status >= 500 || /ratelimit|quota/i.test(why)) return new Stop('busy', BUSY)
  if (/accessNotConfigured|SERVICE_DISABLED/.test(why)) return new Stop('google', '회사 구글 설정에서 캘린더 기능이 꺼져 있습니다. 관리자에게 알려 주세요.')
  if (reading && (status === 401 || status === 403)) return new Stop('no_write', "캘린더를 읽을 권한이 없습니다. '구글 추가'를 눌러 다시 연결해 주세요.")
  if (status === 401) return new Stop('no_write', "구글 연결이 끊겼습니다. '구글 추가'에서 그 계정으로 다시 로그인해 주세요.")
  if (/insufficientPermissions|SCOPE_INSUFFICIENT/i.test(why)) return new Stop('no_write', NO_WRITE)
  if (status === 403) return new Stop('locked', '이 일정을 고칠 권한이 없습니다. 구글 캘린더에서 확인해 주세요.')
  if (status === 404 || status === 410) return new Stop('gone', GONE)
  if (status === 412) return new Stop('conflict', CONFLICT)
  return new Stop('google', `구글이 받지 않았습니다. (${status})`)
}
const NO_WRITE = "이 계정은 일정 보기만 허용돼 있습니다. '구글 추가'에서 회사 계정으로 다시 로그인하고 일정 수정을 허용해 주세요."
const canWrite = (scope: string) => scope.split(' ').includes(WRITE)

export interface CalRow { id: string; summary?: string; summaryOverride?: string; primary?: boolean; selected?: boolean; hidden?: boolean; deleted?: boolean; accessRole?: string }
const nameOf = (c: CalRow) => (c.summaryOverride ?? c.summary ?? c.id).slice(0, 100)
const mineToo = (c: CalRow) => !c.deleted && !c.hidden && (c.accessRole === 'owner' || c.accessRole === 'writer') && !c.id.endsWith('@import.calendar.google.com')

/** 달력에 보일 캘린더: 보기만 허용했으면 예전처럼 내 것만, 수정까지 허용했으면 나에게 '일정 변경'으로 공유된 것도 */
export async function shownCalendars(send: typeof fetch, g: { token: string; scope: string }): Promise<CalRow[]> {
  const write = canWrite(g.scope)
  const r = await ask<{ items?: CalRow[] }>(send, g.token, 'GET', `users/me/calendarList?minAccessRole=${write ? 'writer' : 'owner'}&maxResults=250`)
  if (r.status !== 200) throw whyNot(r, true)
  const rank = (c: CalRow) => (c.primary ? 0 : c.accessRole === 'owner' ? 1 : 2)
  return (r.b.items ?? []).filter(c => (c.primary || c.selected) && !c.id.endsWith('@import.calendar.google.com')).sort((a, b) => rank(a) - rank(b)).slice(0, 8)
}
/** 목록의 일정에 '고칠 수 있음' 표시 */
export const refOf = (a: Account, c: CalRow, e: GEvent, scope: string): EventRef | undefined => (canWrite(scope) && e.id && mineToo(c) && !lockOf(e, c.id) ? { account: a.id, calendar: c.id, event: e.id } : undefined)

const str = (v: unknown) => (typeof v === 'string' ? v : '')

async function grantOf(d: Deps, account: unknown): Promise<{ a: Account; token: string }> {
  // 부른 사람의 목록에 없는 번호는 있는지 없는지도 알려 주지 않음
  const a = d.accounts.find(x => x.id === account && x.provider === 'google')
  if (!a) throw new Stop('not_found', '내 계정에서 찾지 못했습니다. 새로고침한 뒤 다시 해 주세요.')
  const g = await d.access(a)
  if (!g.token || !canWrite(g.scope)) throw new Stop('no_write', NO_WRITE)
  return { a, token: g.token }
}
async function rows(send: typeof fetch, token: string): Promise<CalRow[]> {
  const r = await ask<{ items?: CalRow[] }>(send, token, 'GET', 'users/me/calendarList?minAccessRole=writer&maxResults=250')
  if (r.status !== 200) throw whyNot(r)
  return (r.b.items ?? []).filter(mineToo)
}
/** 계정 → 권한 → 그 계정이 고칠 수 있는 캘린더인지까지 */
async function open(d: Deps, body: Record<string, unknown>) {
  const send = d.send ?? fetch
  const { token } = await grantOf(d, body.account)
  const cal = (await rows(send, token)).find(c => c.id === body.calendar)
  if (!cal) throw new Stop('not_found', '고칠 수 있는 캘린더가 아닙니다. 구글 캘린더의 공유 설정을 확인해 주세요.')
  const at = (id: string, q = '') => `calendars/${encodeURIComponent(cal.id)}/events${id ? `/${encodeURIComponent(id)}` : ''}${q}`
  const get = (id: string) => ask<GEvent>(send, token, 'GET', at(id))
  return { cal, at, get, call: <T>(m: Method, path: string, b?: unknown, etag?: string) => ask<T>(send, token, m, path, b, etag) }
}
type Opened = Awaited<ReturnType<typeof open>>

const eventId = (v: unknown) => { const id = str(v); if (!/^[A-Za-z0-9_-]{5,1024}$/.test(id)) throw new Stop('bad', '일정을 찾지 못했습니다. 새로고침한 뒤 다시 해 주세요.'); return id }
async function load(o: Opened, id: string): Promise<GEvent & { etag: string }> {
  const r = await o.get(id)
  if (r.status !== 200) throw whyNot(r)
  if (r.b.status === 'cancelled') throw new Stop('gone', GONE)
  if (!r.b.etag || !(r.b.start?.date || r.b.start?.dateTime)) throw new Stop('google', '일정 내용을 읽지 못했습니다.')
  const lock = lockOf(r.b, o.cal.id)
  if (lock) throw new Stop('locked', lock)
  return r.b as GEvent & { etag: string }
}
const safeLink = (v?: string) => (v && /^https:\/\/(www\.google\.com\/calendar|calendar\.google\.com)\//.test(v) ? v : null)
/** 반복 가운데 따로 고친 날까지 봄 — 하루에만 초대한 손님이 있으면 전체를 고치거나 지우지 않게 */
async function seriesOf(o: Opened, id: string): Promise<GEvent & { etag: string }> {
  const goal = await load(o, id)
  if (!goal.iCalUID) throw new Stop('locked', SERIES)
  const r = await o.call<{ items?: GEvent[]; nextPageToken?: string }>('GET', o.at('', `?${new URLSearchParams({ iCalUID: goal.iCalUID, singleEvents: 'false', maxResults: '2500' })}`))
  if (r.status !== 200) throw whyNot(r)
  const days = (r.b.items ?? []).filter(e => e.recurringEventId === id && e.status !== 'cancelled')
  if (!r.b.items?.some(e => e.id === id)) throw new Stop('busy', BUSY)
  if (r.b.nextPageToken || days.some(e => lockOf(e, o.cal.id))) throw new Stop('locked', SERIES)
  return goal
}
const SERIES = '참석자가 있거나 다른 사람이 만든 날이 섞여 있어, 반복 전체는 구글 캘린더에서 고쳐 주세요.'
const detail = (o: Opened, e: GEvent & { etag: string }, master: (GEvent & { etag: string }) | null): EventDetail => ({
  form: formOf(e), etag: e.etag, link: safeLink(e.htmlLink), calendar: nameOf(o.cal), rich: isRich(e),
  zone: e.start?.dateTime && e.start.timeZone && e.start.timeZone !== SEOUL ? e.start.timeZone : null,
  shared: o.cal.accessRole !== 'owner', repeats: !!e.recurringEventId,
  series: master && (({ title, place, memo }) => ({ etag: master.etag, title, place, memo, rich: isRich(master) }))(formOf(master)),
})
const needEtag = (v: unknown) => { const t = str(v); if (!t || t.length > 200 || t === '*' || /[\r\n]/.test(t)) throw new Stop('bad', '일정을 다시 연 뒤 해 주세요.'); return t }

/** 고칠 대상: 그날만이면 그날, 전체면 반복의 원본. 화면이 본 것과 달라졌으면 여기서 멈춤 */
async function target(o: Opened, body: Record<string, unknown>) {
  const now = await load(o, eventId(body.event))
  if (now.etag !== needEtag(body.etag)) throw new Stop('conflict', CONFLICT)
  if (now.recurrence?.length) throw new Stop('bad', '반복 일정은 달력에 보이는 날을 눌러 고쳐 주세요.')
  if (body.all !== true) return { now, goal: now }
  if (!now.recurringEventId) throw new Stop('bad', '반복 일정이 아닙니다.')
  const goal = await seriesOf(o, now.recurringEventId)
  if (goal.etag !== needEtag(body.series)) throw new Stop('conflict', CONFLICT)
  return { now, goal }
}

/** 부른 사람이 본인 화면에서 누른 일 하나 */
export async function edit(d: Deps, action: string, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const send = d.send ?? fetch
  if (action === 'calendars') {
    const calendars: WriteCalendar[] = [], errors: { account: string; error: string }[] = []
    await Promise.all(d.accounts.filter(a => a.provider === 'google').map(async a => {
      try {
        const g = await d.access(a)
        if (!g.token || !canWrite(g.scope)) return
        // 달력에 보이는 캘린더만 — 안 보이는 곳에 저장하면 안 된 줄 알고 또 넣게 됨
        for (const c of (await shownCalendars(send, { token: g.token, scope: g.scope })).filter(mineToo)) calendars.push({ account: a.id, email: a.email, calendar: c.id, name: nameOf(c), primary: !!c.primary, shared: c.accessRole !== 'owner' })
      } catch (e) { errors.push({ account: a.email, error: e instanceof Error ? e.message : BUSY }) }
    }))
    const rank = (c: WriteCalendar) => `${c.email}|${c.primary ? 0 : c.shared ? 2 : 1}|${c.name}`
    return { calendars: calendars.sort((a, b) => rank(a).localeCompare(rank(b))), errors }
  }

  if (action === 'event') {
    const o = await open(d, body), e = await load(o, eventId(body.event))
    let master: (GEvent & { etag: string }) | null = null
    // 원본을 못 읽거나 고칠 수 없으면 '그날만'으로
    if (e.recurringEventId) try { master = await seriesOf(o, e.recurringEventId) } catch { /* 그날만 */ }
    return { event: detail(o, e, master) }
  }

  if (action === 'create') {
    const want = checkForm(body.form), id = str(body.id)
    // 화면이 정한 번호로 만들어, 답이 늦어 다시 눌러도 두 개가 되지 않게
    if (!/^[0-9a-f]{32}$/.test(id)) throw new Stop('bad', '새 일정 창을 다시 연 뒤 해 주세요.')
    const o = await open(d, body)
    const r = await o.call<GEvent>('POST', o.at('', '?sendUpdates=none'), { id, summary: want.title, location: want.place || undefined, description: want.memo || undefined, ...times(want) })
    if (r.status === 200 || r.status === 201) return { ok: true }
    if (r.status === 409 || r.status === 0 || r.status >= 500) {
      const had = await o.get(id)
      if (had.status === 200 && had.b.status !== 'cancelled' && had.b.start) { if (same(formOf(had.b), want)) return { ok: true }; throw new Stop('exists', '앞에서 누른 내용으로 이미 저장됐습니다. 달력에서 그 일정을 열어 고쳐 주세요.') }
      if (r.status === 409) throw new Stop('exists', '이미 쓴 번호입니다. 새 일정 창을 다시 연 뒤 해 주세요.')
      throw had.status === 404 ? new Stop('busy', BUSY) : new Stop('unsure', UNSURE)
    }
    throw whyNot(r)
  }

  if (action === 'update') {
    const o = await open(d, body), { now, goal } = await target(o, body)
    const all = goal !== now, was = formOf(now)
    // 전체를 고칠 때 글은 원본과 견줌 — 그날만 다르게 적어 둔 글이 모든 날로 퍼지지 않게
    const want = checkForm(body.form, all ? { ...was, ...textOf(formOf(goal)) } : was)
    if (all && !sameTime(want, was)) throw new Stop('bad', "반복 전체의 날짜와 시각은 구글 캘린더에서 고쳐 주세요. 여기서는 '이 날만' 옮길 수 있습니다.")
    const patch = changes(goal, all ? { ...formOf(goal), ...textOf(want) } : want)
    if (!Object.keys(patch).length) return { ok: true, same: true }
    const r = await o.call<GEvent>('PATCH', o.at(goal.id!, '?sendUpdates=none'), patch, goal.etag)
    if (r.status === 200) return { ok: true }
    if (r.status === 0 || r.status >= 500) {
      const after = await o.get(goal.id!)
      if (after.status !== 200) throw new Stop('unsure', UNSURE)
      if (after.b.etag === goal.etag) throw new Stop('busy', BUSY)
      if (after.b.status !== 'cancelled' && after.b.start && Object.keys(changes(after.b, all ? { ...formOf(after.b), ...textOf(want) } : want)).length === 0) return { ok: true }
      throw new Stop('conflict', CONFLICT)
    }
    throw whyNot(r)
  }

  if (action === 'delete') {
    const o = await open(d, body)
    let goal: GEvent & { etag: string }
    try { goal = (await target(o, body)).goal } catch (e) { if (e instanceof Stop && e.code === 'gone' && body.all !== true) return { ok: true, gone: true }; throw e }
    const r = await o.call('DELETE', o.at(goal.id!, '?sendUpdates=none'), undefined, goal.etag)
    if (r.status === 200 || r.status === 204 || r.status === 404 || r.status === 410) return { ok: true }
    if (r.status === 0 || r.status >= 500) {
      const after = await o.get(goal.id!)
      if (after.status === 404 || after.status === 410 || (after.status === 200 && after.b.status === 'cancelled')) return { ok: true }
      throw after.status === 200 && after.b.etag === goal.etag ? new Stop('busy', BUSY) : new Stop('unsure', UNSURE)
    }
    throw whyNot(r)
  }
  throw new Stop('bad', '모르는 요청입니다.')
}
