// 개인 구글 캘린더 일정 고르기 · 줄이기 (서버와 시험이 같이 씀 · 2026-12-28 대표 '켈린더에 개인 메일 사용가능하게 만들어')
interface When { date?: string | null; dateTime?: string | null; timeZone?: string | null }
export interface GEvent {
  id?: string
  etag?: string
  iCalUID?: string
  summary?: string
  description?: string
  status?: string
  location?: string
  htmlLink?: string
  eventType?: string
  locked?: boolean
  privateCopy?: boolean
  recurringEventId?: string
  recurrence?: string[]
  start?: When
  end?: When
  organizer?: { email?: string; self?: boolean }
  attendees?: { self?: boolean; responseStatus?: string }[]
  attendeesOmitted?: boolean
}
/** 고칠 수 있는 구글 일정의 자리 — 본인 계정인지, 지금도 고칠 수 있는지는 서버가 누를 때마다 다시 확인 */
export interface EventRef { account: string; calendar: string; event: string }
export interface MyEvent {
  key: string
  title: string
  /** 시작 · 끝나는 날(그날 포함) */
  from: string
  to: string
  /** 'HH:MM' — 하루 종일이면 null */
  time: string | null
  place: string | null
  link: string | null
  account: string
  /** 인트라넷에서 고치고 지울 수 있는 일정에만 */
  ref?: EventRef
  /** 인트라넷 '구글 캘린더에 추가' 단추로 넣은 복사본 — 원래 일정이 달력에 있으면 화면이 숨김 */
  copy?: true
}
/** 겹친 일정을 거르는 동안만 쓰는 값까지 (화면에는 보내지 않음) */
export interface Found extends MyEvent { uid?: string; cal?: string }

const DAY = 86400_000
const kst = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString()
const dayBefore = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - DAY).toISOString().slice(0, 10)
/** 인트라넷이 내보낸 일정(calendar-feed 의 UID) 가운데 달력이 이미 그리는 것 — 외근(plan) · 공정(design)은 달력에 따로 없어 그대로 보임 */
const OURS = /^(task|project|leave|personal)-.*@wkly-erp$/i
const COPY = /(^|\n|<br>)\s*WKLY DESK\s*$/

/** 한 번에 읽는 기간: 달력 한 장(넉넉히 45일)까지만 */
export function checkRange(from: unknown, to: unknown): { from: string; to: string } | null {
  const ok = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d))
  if (!ok(from) || !ok(to) || to < from || Date.parse(to) - Date.parse(from) > 45 * DAY) return null
  return { from, to }
}

/** 화면에 필요한 것만 남김 — 취소 · 내가 거절한 일정 · 인트라넷이 내보낸 일정은 뺌 · 메모와 참석자는 보내지 않음 */
export function slim(items: GEvent[], account: string): Found[] {
  const out: Found[] = []
  for (const e of items) {
    if (e.status === 'cancelled' || e.attendees?.some(a => a.self && a.responseStatus === 'declined') || OURS.test(e.iCalUID ?? '')) continue
    const s = e.start?.date ?? (e.start?.dateTime ? kst(e.start.dateTime) : null)
    if (!s) continue
    const from = s.slice(0, 10)
    let to = from
    // 끝나는 때는 '그 전까지'라 종일은 하루 전, 자정에 끝나면 전날까지
    if (e.end?.date) to = dayBefore(e.end.date)
    else if (e.end?.dateTime) to = new Date(Date.parse(kst(e.end.dateTime)) - 1).toISOString().slice(0, 10)
    out.push({
      key: `${account}:${e.id ?? `${s}${e.summary ?? ''}`}`,
      title: (e.summary ?? '').trim().slice(0, 200) || '(제목 없음)',
      from,
      to: to < from ? from : to,
      time: e.start?.date ? null : s.slice(11, 16),
      place: e.location?.slice(0, 200) ?? null,
      link: e.htmlLink?.startsWith('https://www.google.com/calendar/') || e.htmlLink?.startsWith('https://calendar.google.com/') ? e.htmlLink : null,
      account,
      ...(COPY.test(e.description ?? '') ? { copy: true as const } : {}),
      ...(e.iCalUID ? { uid: e.iCalUID } : {}),
    })
  }
  return out
}

/** 여러 계정 · 캘린더에 같은 일정이 있으면 하나만.
 *  ① 로그인으로 읽은 캘린더(live)와 같은 캘린더를 비공개 주소로도 넣어 두었으면 주소 쪽을 모두 뺌 — 주소는 몇 시간 늦어 방금 고친 일정의 옛 시각이 따로 보임
 *  ② 일정 번호(UID)와 날짜 · 시각이 같으면 하나 — 고칠 수 있는 것을 남김 */
export function merge(list: Found[], live: Set<string>): MyEvent[] {
  const best = new Map<string, Found>()
  for (const e of list) {
    if (!e.ref && e.cal?.startsWith('feed:') && live.has(e.cal.slice(5))) continue
    const k = e.uid ? `${e.uid}|${e.from}|${e.to}|${e.time}` : `#${best.size}`
    const had = best.get(k)
    if (!had || (!had.ref && e.ref)) best.set(k, e)
  }
  return [...best.values()].map(({ uid: _u, cal: _c, ...e }) => e)
}
