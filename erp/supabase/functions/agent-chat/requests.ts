// Leave and work-plan requests filed by a personal assistant for its owner.
// Pure rules only (no network), shared with the node tests.

export const LEAVE_KINDS = ['연차', '반차', '병가', '경조사', '기타'] as const
export const PLAN_KINDS = ['외근', '재택', '현장 직출'] as const
export type LeaveKind = (typeof LEAVE_KINDS)[number]
export type PlanKind = (typeof PLAN_KINDS)[number]

const DATE = /^\d{4}-\d{2}-\d{2}$/
const real = (d: string) => DATE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d
const plus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

/** Weekdays in the range, minus the given public holidays. */
export function workdays(start: string, end: string, holidays: string[] = []): number {
  const off = new Set(holidays)
  let n = 0
  for (let d = start, i = 0; d <= end && i < 400; d = plus(d, 1), i++) {
    const w = new Date(`${d}T00:00:00Z`).getUTCDay()
    if (w !== 0 && w !== 6 && !off.has(d)) n++
  }
  return n
}

export type LeaveDraft = { kind: LeaveKind; start_date: string; end_date: string; days: number; reason: string | null }

/** Validates the tool input. Throws a Korean message the assistant can relay. */
export function leaveDraft(input: Record<string, unknown>, today: string, holidays: string[] = []): LeaveDraft {
  const kind = String(input.kind ?? '연차') as LeaveKind
  if (!LEAVE_KINDS.includes(kind)) throw new Error(`휴가 종류는 ${LEAVE_KINDS.join(' · ')} 중 하나입니다.`)
  const start = String(input.start_date ?? '')
  if (!real(start)) throw new Error('start_date 는 YYYY-MM-DD 입니다.')
  const end = kind === '반차' ? start : String(input.end_date ?? start)
  if (!real(end) || end < start) throw new Error('end_date 는 시작일과 같거나 뒤의 YYYY-MM-DD 입니다.')
  if (end < today) throw new Error('이미 지난 휴가는 비서가 넣지 않습니다. 업무·근태 › 휴가에서 지난 기록으로 적어 주세요.')
  const days = kind === '반차' ? 0.5 : workdays(start, end, holidays)
  if (!(days > 0)) throw new Error('그 기간에는 근무일이 없습니다 (주말 · 공휴일). 날짜를 확인해 주세요.')
  if (days > 60) throw new Error('한 번에 60일까지 신청할 수 있습니다.')
  const reason = String(input.reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 500) || null
  return { kind, start_date: start, end_date: end, days, reason }
}

export type PlanDraft = { kind: PlanKind; day: string; place: string | null; reason: string | null }

export function planDraft(input: Record<string, unknown>, today: string): PlanDraft {
  const kind = String(input.kind ?? '') as PlanKind
  if (!PLAN_KINDS.includes(kind)) throw new Error(`종류는 ${PLAN_KINDS.join(' · ')} 중 하나입니다.`)
  const day = String(input.day ?? '')
  if (!real(day)) throw new Error('day 는 YYYY-MM-DD 입니다.')
  if (day < today) throw new Error('지난 날짜는 신청할 수 없습니다.')
  if (day > plus(today, 62)) throw new Error('두 달 안의 날짜만 신청할 수 있습니다.')
  const place = String(input.place ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) || null
  const reason = String(input.reason ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) || null
  if (kind === '외근' && !place) throw new Error('외근은 어디로 가는지(place)를 적어야 합니다.')
  return { kind, day, place, reason }
}

/** One line the assistant shows the owner after filing. */
export const leaveLine = (d: LeaveDraft) => `${d.kind} ${d.start_date}${d.end_date !== d.start_date ? ` ~ ${d.end_date}` : ''} · ${d.days}일`
export const planLine = (d: PlanDraft) => `${d.kind} ${d.day}${d.place ? ` · ${d.place}` : ''}`
