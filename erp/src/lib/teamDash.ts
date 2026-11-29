// 업무·근태 대시보드 계산 (2026-11-29 대표 '인트라넷 홈과 같은 디자인으로 업무근태에 대시보드 만들어') — 순수 규칙 · AI 없음
// 이미 있는 자료(근태 · 외근/재택 신청 · 휴가 · 업무 일지 · 할 일)만 셈 · 시험 tests/team-dash.test.ts
import { addDays } from './date.ts'

export interface TdPerson { id: string; name: string; title?: string | null }
export interface TdAttendance { user_id: string; day: string; first_at: string; kind?: string | null }
export interface TdPlan { user_id: string; day: string; kind: string; status: string }
export interface TdLeave { profile_id: string; kind: string; start_date: string; end_date: string; status: string }
export interface TdLog { user_id: string | null; log_date: string; minutes?: number | null }
export interface TdTask { assignee_id: string | null; due_date: string | null; status: string }

export type TdState = '출근' | '외근' | '재택' | '현장 직출' | '휴가' | '미출근'
const OUT = ['외근', '재택', '현장 직출']
const onLeave = (leave: readonly TdLeave[], id: string, day: string) => leave.find(l => l.profile_id === id && l.status === '승인' && l.start_date <= day && day <= l.end_date)
const planOf = (plans: readonly TdPlan[], id: string, day: string) => plans.find(p => p.user_id === id && p.day === day && p.status === '승인')

/** 그날 한 사람의 상태: 휴가 → 근태 기록의 종류 → 승인된 외근/재택 신청 → 출근 기록 → 미출근 */
export function stateOf(id: string, day: string, att: readonly TdAttendance[], plans: readonly TdPlan[], leave: readonly TdLeave[]): TdState {
  const a = att.find(x => x.user_id === id && x.day === day)
  if (!a && onLeave(leave, id, day)) return '휴가'
  const kind = (a?.kind && OUT.includes(a.kind) ? a.kind : planOf(plans, id, day)?.kind) as TdState | undefined
  if (kind && OUT.includes(kind) && (a || planOf(plans, id, day))) return kind
  return a ? '출근' : '미출근'
}

export interface TdRow { id: string; name: string; title: string; state: TdState; firstAt: string | null; logs: number; minutes: number; open: number; late: number }
/** 오늘 팀원 한 줄씩: 상태 · 출근 시각 · 오늘 일지 · 남은 할 일 · 지연. 미출근 → 지연 많은 순 */
export function todayRows(people: readonly TdPerson[], att: readonly TdAttendance[], plans: readonly TdPlan[], leave: readonly TdLeave[], logs: readonly TdLog[], tasks: readonly TdTask[], today: string): TdRow[] {
  const rank: Record<TdState, number> = { 미출근: 0, 휴가: 1, 외근: 2, '현장 직출': 2, 재택: 2, 출근: 3 }
  return people.map(p => {
    const mine = logs.filter(l => l.user_id === p.id && l.log_date === today)
    const open = tasks.filter(t => t.assignee_id === p.id && t.status !== '완료')
    return {
      id: p.id, name: p.name, title: p.title ?? '', state: stateOf(p.id, today, att, plans, leave),
      firstAt: att.find(a => a.user_id === p.id && a.day === today)?.first_at ?? null,
      logs: mine.length, minutes: mine.reduce((n, l) => n + (l.minutes ?? 0), 0),
      open: open.length, late: open.filter(t => !!t.due_date && t.due_date < today).length,
    }
  }).sort((a, b) => rank[a.state] - rank[b.state] || b.late - a.late || a.name.localeCompare(b.name, 'ko'))
}

export interface TdKpis { total: number; present: number; out: number; leave: number; absent: number; logged: number; pending: number }
export function teamKpis(rows: readonly TdRow[], plans: readonly TdPlan[], leave: readonly TdLeave[]): TdKpis {
  const n = (...s: TdState[]) => rows.filter(r => s.includes(r.state)).length
  return {
    total: rows.length, present: n('출근'), out: n('외근', '재택', '현장 직출'), leave: n('휴가'), absent: n('미출근'),
    logged: rows.filter(r => r.logs > 0).length,
    pending: plans.filter(p => p.status === '대기').length + leave.filter(l => l.status === '신청').length,
  }
}

export interface TdDay { date: string; office: number; out: number; leave: number }
/** 지난 14일(오늘 포함) 날마다 사무실 출근 · 외근/재택 · 휴가 인원 */
export function attendanceFlow(people: readonly TdPerson[], att: readonly TdAttendance[], plans: readonly TdPlan[], leave: readonly TdLeave[], today: string, days = 14): TdDay[] {
  return Array.from({ length: days }, (_, i) => addDays(today, i - days + 1)).map(date => {
    const s = people.map(p => stateOf(p.id, date, att, plans, leave))
    return { date, office: s.filter(x => x === '출근').length, out: s.filter(x => OUT.includes(x)).length, leave: s.filter(x => x === '휴가').length }
  })
}

export interface TdLogRow { id: string; name: string; count: number; minutes: number; days: number }
/** 이번 주(월~오늘) 업무 일지: 사람마다 건수 · 시간 · 적은 날 수 */
export function weekLogs(people: readonly TdPerson[], logs: readonly TdLog[], weekStart: string, today: string): TdLogRow[] {
  return people.map(p => {
    const mine = logs.filter(l => l.user_id === p.id && l.log_date >= weekStart && l.log_date <= today)
    return { id: p.id, name: p.name, count: mine.length, minutes: mine.reduce((n, l) => n + (l.minutes ?? 0), 0), days: new Set(mine.map(l => l.log_date)).size }
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'))
}

export interface TdAhead { date: string; items: { who: string; label: string; pending: boolean }[] }
/** 앞으로 7일: 휴가 · 외근/재택/현장 직출 (승인 + 대기) */
export function aheadWeek(people: readonly TdPerson[], plans: readonly TdPlan[], leave: readonly TdLeave[], today: string): TdAhead[] {
  const name = (id: string) => people.find(p => p.id === id)?.name ?? ''
  return Array.from({ length: 7 }, (_, i) => addDays(today, i)).map(date => ({
    date,
    items: [
      ...leave.filter(l => l.status !== '반려' && l.start_date <= date && date <= l.end_date && name(l.profile_id)).map(l => ({ who: name(l.profile_id), label: l.kind || '휴가', pending: l.status !== '승인' })),
      ...plans.filter(p => p.status !== '반려' && p.day === date && name(p.user_id)).map(p => ({ who: name(p.user_id), label: p.kind, pending: p.status !== '승인' })),
    ],
  }))
}

/** 그 주 월요일 (YYYY-MM-DD) */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`).getUTCDay()
  return addDays(day, d === 0 ? -6 : 1 - d)
}
