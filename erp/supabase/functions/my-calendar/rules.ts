// 개인 구글 캘린더 일정 고르기 · 줄이기 (서버와 시험이 같이 씀 · 2026-12-28 대표 '켈린더에 개인 메일 사용가능하게 만들어')
export interface GEvent {
  id?: string
  summary?: string
  status?: string
  location?: string
  htmlLink?: string
  start?: { date?: string; dateTime?: string }
  end?: { date?: string; dateTime?: string }
  attendees?: { self?: boolean; responseStatus?: string }[]
}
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
}

const DAY = 86400_000
const kst = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString()
const dayBefore = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - DAY).toISOString().slice(0, 10)

/** 한 번에 읽는 기간: 달력 한 장(넉넉히 45일)까지만 */
export function checkRange(from: unknown, to: unknown): { from: string; to: string } | null {
  const ok = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d))
  if (!ok(from) || !ok(to) || to < from || Date.parse(to) - Date.parse(from) > 45 * DAY) return null
  return { from, to }
}

/** 화면에 필요한 것만 남김 — 취소 · 내가 거절한 일정은 뺌 · 메모와 참석자는 보내지 않음 */
export function slim(items: GEvent[], account: string): MyEvent[] {
  const out: MyEvent[] = []
  for (const e of items) {
    if (e.status === 'cancelled' || e.attendees?.some(a => a.self && a.responseStatus === 'declined')) continue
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
    })
  }
  return out
}
