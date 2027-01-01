// 네이버 · 구글 캘린더가 주는 일정 파일(ICS) → 화면에 필요한 것만. 되풀이 일정은 그 기간에 걸리는 날만 펼침 (서버와 시험이 같이 씀)
import { slim, type Found, type GEvent } from './rules.ts'
import { NAVER_CAL } from './dav.ts'

// ical.js 는 서버(npm:)와 시험(node_modules)이 부르는 이름이 달라 밖에서 받음
// deno-lint-ignore no-explicit-any
type Any = any

/** 되풀이를 거슬러 세는 끝 — 아주 오래된 매일 일정도 지금까지 오게 넉넉히 */
const STEPS = 20000

export function icsEvents(ICAL: Any, ics: string, account: string, from: string, to: string, link: string = NAVER_CAL): Found[] {
  const roots = parts(ICAL, ics)
  // 파일에 든 시간대를 먼저 올려야 '서울 9시'가 9시로 읽힘
  for (const z of roots[0]?.getAllSubcomponents('vtimezone') ?? []) {
    const tz = new ICAL.Timezone(z)
    if (tz.tzid && !ICAL.TimezoneService.has(tz.tzid)) ICAL.TimezoneService.register(tz)
  }
  const all: Any[] = roots.flatMap(r => r.getAllSubcomponents('vevent')).map((c: Any) => new ICAL.Event(c, { strictExceptions: true, exceptions: [] }))
  // 하루만 옮기거나 지운 회차는 따로 옴 — 원래 날은 건너뛰고 바뀐 것을 그대로 넣음
  const changed = all.filter(e => e.isRecurrenceException())
  const moved = new Set(changed.map(x => `${x.uid}|${x.recurrenceId.toJSDate().getTime()}`))
  const out: GEvent[] = []
  // 시간대가 없는 시각(떠 있는 시각)은 한국 시각으로 봄
  const at = (t: Any) => t.isDate ? { date: t.toString().slice(0, 10) } : { dateTime: t.zone === ICAL.Timezone.localTimezone ? `${t.toString().slice(0, 19)}+09:00` : t.toJSDate().toISOString() }
  const put = (e: Any, start: Any, end: Any, tag: string) => {
    const status = String(e.component.getFirstPropertyValue('status') ?? '').toLowerCase()
    // 내가 거절한 초대는 내 일정이 아님
    const mine = (e.attendees ?? []).find((p: Any) => String(p.getFirstValue()).toLowerCase() === `mailto:${account.toLowerCase()}`)
    if (String(mine?.getParameter('partstat') ?? '').toUpperCase() === 'DECLINED') return
    out.push({ id: `${e.uid}${tag}`, iCalUID: e.uid ? String(e.uid) : undefined, summary: e.summary ?? '', description: e.description ?? undefined, status: status === 'cancelled' ? 'cancelled' : undefined, location: e.location ?? undefined, start: at(start), end: end ? at(end) : undefined })
  }
  // 한 일정을 못 읽어도 나머지는 보이게
  for (const e of all) try {
    if (!e.startDate) continue
    if (e.isRecurrenceException()) { put(e, e.startDate, e.endDate, `:${e.recurrenceId}`); continue }
    if (!e.isRecurring()) { put(e, e.startDate, e.endDate, ''); continue }
    // 네이버는 시각이 있는 되풀이에도 끝을 날짜로만 줌(UNTIL=20270115) — 그날 일정까지 들어가게
    for (const p of e.component.getAllProperties('rrule')) {
      const r = p.getFirstValue()
      if (r.until?.isDate && !e.startDate.isDate) {
        const u = e.startDate.clone()
        Object.assign(u, { year: r.until.year, month: r.until.month, day: r.until.day, hour: 23, minute: 59, second: 59 })
        r.until = u
      }
    }
    const it = e.iterator()
    for (let i = 0; i < STEPS; i++) {
      const n = it.next()
      // 시간대 차이를 넉넉히 하루 더 보고, 기간 밖은 아래에서 거름
      if (!n || n.toString().slice(0, 10) > shift(to, 1)) break
      if (moved.has(`${e.uid}|${n.toJSDate().getTime()}`)) continue
      const end = n.clone()
      end.addDuration(e.duration)
      if (end.toString().slice(0, 10) < shift(from, -1)) continue
      put(e, n, end, `:${n}`)
    }
  } catch { console.warn('일정 하나를 읽지 못함') }
  return slim(out, account).filter(e => e.to >= from && e.from <= to).map(e => ({ ...e, link }))
}
/** 파일을 통째로 읽고, 어느 한 줄 때문에 안 되면 일정마다 따로 읽는다 */
function parts(ICAL: Any, ics: string): Any[] {
  try { return [new ICAL.Component(ICAL.parse(ics))] } catch { /* 아래에서 하나씩 */ }
  const pick = (name: string) => ics.match(new RegExp(`^BEGIN:${name}\\r?\\n[\\s\\S]*?^END:${name}\\r?\\n?`, 'gm')) ?? []
  const zones = pick('VTIMEZONE').join('')
  const out = pick('VEVENT').flatMap(e => { try { return [new ICAL.Component(ICAL.parse(`BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${zones}${e.trimEnd()}\r\nEND:VCALENDAR\r\n`))] } catch { console.warn('일정 하나를 읽지 못함'); return [] } })
  if (!out.length) throw new Error('일정 파일을 읽지 못했습니다.')
  return out
}
const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
