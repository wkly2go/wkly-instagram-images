import { addDays, mondayOf, timeLabel, toDateKey, todayKey } from '../date.ts'
import { newsSeed } from './newsSeed.ts'

export { newsSeed }

export const scheduleStatuses = {
  tentative: '미확정', confirmed: '확정', done: '완료', cancelled: '취소',
} as const

export interface NewsEvent {
  id: string
  title: string
  starts_at: string
  ends_at: string
  location: string
  details: string
  assignee: string
  status: keyof typeof scheduleStatuses
  article_id: string | null
  updated_at?: string
}

export const scheduleLimits = { title: 160, location: 180, assignee: 80, details: 3000 }

/** 취소한 제안도 같은 ID로 덮어 써서 새로 고침 후 다시 나타나지 않게 한다. */
export function mergeNewsEvents(saved: readonly NewsEvent[], seed: readonly NewsEvent[] = newsSeed): NewsEvent[] {
  const rows = new Map(seed.map(row => [row.id, row]))
  for (const row of saved) rows.set(row.id, row)
  return [...rows.values()].sort(byStart)
}

function byStart(a: NewsEvent, b: NewsEvent) {
  return Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.id.localeCompare(b.id)
}

/** 이번 주가 비어 있으면 다음 취재일로 시작한다. */
export function firstScheduleDay(events: readonly NewsEvent[], today = todayKey()): string {
  const monday = mondayOf(today)
  const nextWeek = addDays(monday, 7)
  const start = Date.parse(monday + 'T00:00:00+09:00')
  const next = events.filter(e => e.status !== 'cancelled' && Date.parse(e.ends_at) > start).sort(byStart)[0]
  return next && toDateKey(next.starts_at) >= nextWeek ? toDateKey(next.starts_at) : today
}

export type ScheduleFilter = NewsEvent['status'] | 'linked' | 'unlinked' | ''

/** 날짜를 비우면 전 기간. 주 경계에 걸친 일정은 양쪽에, 월요일 0시에 끝나면 지난 주에만 표시. */
export function filterNewsEvents(events: readonly NewsEvent[], day: string, status: ScheduleFilter = '', query = '') {
  const monday = day ? mondayOf(day) : ''
  const start = day ? Date.parse(monday + 'T00:00:00+09:00') : -Infinity
  const end = day ? Date.parse(addDays(monday, 7) + 'T00:00:00+09:00') : Infinity
  const q = query.trim().toLowerCase()
  return events.filter(e => {
    if (Date.parse(e.starts_at) >= end || Date.parse(e.ends_at) <= start) return false
    if (status === 'linked') { if (!e.article_id) return false }
    else if (status === 'unlinked') { if (e.article_id) return false }
    else if (status && e.status !== status) return false
    return !q || [e.title, e.assignee, e.location, e.details].some(t => t.toLowerCase().includes(q))
  }).sort(byStart)
}

export function scheduleInput(instant: string): string {
  return toDateKey(instant) + 'T' + timeLabel(instant)
}

function fromKoreaTime(input: string): string {
  const parsed = new Date(input + ':00+09:00')
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(input) || !Number.isFinite(parsed.getTime()) ||
      scheduleInput(parsed.toISOString()) !== input) throw new Error('날짜와 시각을 확인해 주세요.')
  return parsed.toISOString()
}

/** 화면의 한국 시각 입력을 서버 시각으로 변환한다. 편집을 시작할 때 받은 updated_at을 유지한다. */
export function saveableSchedule(event: NewsEvent, start: string, end: string): NewsEvent {
  const starts_at = fromKoreaTime(start)
  const ends_at = fromKoreaTime(end)
  if (Date.parse(ends_at) <= Date.parse(starts_at)) throw new Error('종료 시각은 시작 시각보다 늦어야 합니다.')
  if (!event.title.trim()) throw new Error('일정 제목을 입력해 주세요.')
  for (const [field, limit] of Object.entries(scheduleLimits)) {
    if (event[field as keyof typeof scheduleLimits].length > limit) throw new Error('입력할 수 있는 글자 수를 초과했습니다.')
  }
  if (!Object.hasOwn(scheduleStatuses, event.status)) throw new Error('일정 상태를 확인해 주세요.')
  return {
    ...event, starts_at, ends_at, title: event.title.trim(), location: event.location.trim(),
    assignee: event.assignee.trim(), details: event.details.trim(),
  }
}

/** PDF 키워드에는 제안만 받는다. 기존 기사 연결·확정 상태·수정 시각은 서버가 관리한다. */
export function parseNewsPlan(keywords: string): NewsEvent[] {
  const marker = 'WKLY_SCHEDULE_V1:'
  const encoded = keywords.split(marker)[1]?.split(/[\s,;]/)[0]
  if (!encoded || encoded.length > 2_000_000) throw new Error('편집안의 일정 정보를 찾지 못했습니다.')
  try {
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
    const rows: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 500) throw new Error()
    const ids = new Set<string>()
    return rows.map(row => {
      const { id, title, starts_at, ends_at, location, details, assignee } = row
      if (![id, title, starts_at, ends_at, location, details, assignee].every(s => typeof s === 'string') ||
          !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) || ids.has(id) ||
          row.status !== 'tentative' || row.article_id !== null) throw new Error()
      ids.add(id)
      for (const date of [starts_at, ends_at]) {
        // 시간대가 없는 문자열과 자동 보정되는 잘못된 날짜를 거부한다.
        if (new Date(date).toISOString().replace('.000Z', 'Z') !== date.replace('.000Z', 'Z')) throw new Error()
      }
      const event: NewsEvent = { id, title, starts_at, ends_at, location, details, assignee, status: 'tentative', article_id: null }
      saveableSchedule(event, scheduleInput(starts_at), scheduleInput(ends_at))
      return event
    })
  } catch {
    throw new Error('편집안의 일정 형식을 확인할 수 없습니다. 원본 파일을 확인해 주세요.')
  }
}
