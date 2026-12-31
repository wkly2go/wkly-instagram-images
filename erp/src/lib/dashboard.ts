// 홈 대시보드 계산 (2026-11-28 대표 지시 '홈은 대시보드로 만들어') — 순수 규칙 · AI 없음 · 시험 tests/dashboard.test.ts
// 홈 = 회사 전체를 보는 대시보드, 개인 일은 '개인 업무'(/my)로 나눔
import { addDays } from './date.ts'

interface DashTask { id: string; title: string; project_id: string | null; assignee_id: string | null; due_date: string | null; start_date?: string | null; status: string }
interface DashProject { id: string; name: string; code?: string | null; status: string; division?: string | null; start_date: string | null; end_date: string | null }
type Div = 'AR' | 'TW' | 'RS'
export const divOf = (p: Pick<DashProject, 'code' | 'division'>): Div => (p.division as Div | undefined) ?? (p.code?.startsWith('TW') ? 'TW' : p.code?.startsWith('RS') ? 'RS' : 'AR')

interface DashKpis { active: number; inquiry: number; dueToday: number; late: number; week: number; doneWeek: number }
/** 숫자 띠: 진행 · 문의 프로젝트 · 오늘 마감 · 지연 · 7일 안 마감 · 지난 7일 끝낸 일 */
export function dashKpis(tasks: readonly (DashTask & { completed_at?: string | null })[], projects: readonly DashProject[], today: string): DashKpis {
  const open = tasks.filter(t => t.status !== '완료')
  const weekEnd = addDays(today, 6), weekAgo = addDays(today, -6)
  return {
    active: projects.filter(p => p.status === '진행').length,
    inquiry: projects.filter(p => p.status === '문의' || p.status === '제안 · 견적').length,
    dueToday: open.filter(t => t.due_date === today).length,
    late: open.filter(t => !!t.due_date && t.due_date < today).length,
    week: open.filter(t => !!t.due_date && t.due_date >= today && t.due_date <= weekEnd).length,
    doneWeek: tasks.filter(t => t.status === '완료' && !!t.completed_at && t.completed_at.slice(0, 10) >= weekAgo).length,
  }
}

interface DivRow { div: Div; active: number; inquiry: number; done: number; other: number; total: number }
/** 구분별 프로젝트 수 (진행 · 문의 · 완료 · 그 밖) */
export function byDivision(projects: readonly DashProject[]): DivRow[] {
  return (['AR', 'TW', 'RS'] as Div[]).map(div => {
    const list = projects.filter(p => divOf(p) === div)
    const n = (s: string) => list.filter(p => p.status === s).length
    const active = n('진행'), inquiry = n('문의') + n('제안 · 견적'), done = n('완료')
    return { div, active, inquiry, done, other: list.length - active - inquiry - done, total: list.length }
  })
}

interface LoadRow { id: string; name: string; open: number; late: number; today: number }
/** 팀원별 업무량: 안 끝난 일 · 지연 · 오늘 마감 (많은 순 · 일 없는 사람도 보임) */
export function teamLoad(tasks: readonly DashTask[], people: readonly { id: string; name: string }[], today: string): LoadRow[] {
  return people.map(p => {
    const mine = tasks.filter(t => t.assignee_id === p.id && t.status !== '완료')
    return { id: p.id, name: p.name, open: mine.length, late: mine.filter(t => !!t.due_date && t.due_date < today).length, today: mine.filter(t => t.due_date === today).length }
  }).sort((a, b) => b.open - a.open || a.name.localeCompare(b.name, 'ko'))
}

interface DayCell { date: string; items: { id: string; kind: 'task' | 'start' | 'end'; title: string; late?: boolean; projectId?: string | null }[] }
/** 오늘부터 7일: 마감인 할 일 · 시작하는 프로젝트 · 끝나는 프로젝트 */
export function weekAhead(tasks: readonly DashTask[], projects: readonly DashProject[], today: string, days = 7): DayCell[] {
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i)
    const items: DayCell['items'] = []
    for (const p of projects) {
      if (p.status === '완료' || p.status === 'NIC' || p.status === '보류') continue
      if (p.end_date === date) items.push({ id: `e${p.id}`, kind: 'end', title: p.name, projectId: p.id })
      if (p.start_date === date) items.push({ id: `s${p.id}`, kind: 'start', title: p.name, projectId: p.id })
    }
    for (const t of tasks) if (t.status !== '완료' && t.due_date === date) items.push({ id: t.id, kind: 'task', title: t.title, projectId: t.project_id })
    return { date, items }
  })
}

interface DeadlineRow { id: string; name: string; code: string; div: Div; daysLeft: number; progress: number; openTasks: number; lateTasks: number }
/** 마감이 가까운 진행 프로젝트 (끝나는 날 순 · 지난 것도 보임) — 진행률은 할 일 완료 비율 */
export function nearDeadlines(tasks: readonly DashTask[], projects: readonly DashProject[], today: string, limit = 6): DeadlineRow[] {
  const day = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000)
  return projects.filter(p => p.status === '진행' && !!p.end_date).sort((a, b) => a.end_date!.localeCompare(b.end_date!)).slice(0, limit).map(p => {
    const mine = tasks.filter(t => t.project_id === p.id)
    const open = mine.filter(t => t.status !== '완료')
    return { id: p.id, name: p.name, code: p.code ?? '', div: divOf(p), daysLeft: day(p.end_date!, today), progress: mine.length ? Math.round(((mine.length - open.length) / mine.length) * 100) : 0, openTasks: open.length, lateTasks: open.filter(t => !!t.due_date && t.due_date < today).length }
  })
}

interface FlowDay { date: string; done: number; due: number; late: number }
/** 업무 흐름: 지난 back 일 ~ 앞으로 ahead 일. done = 그날 끝낸 일 · due = 그날 마감인 안 끝난 일(지난 날이면 late 로) */
export function dayFlow(tasks: readonly (DashTask & { completed_at?: string | null })[], today: string, back = 13, ahead = 14): FlowDay[] {
  const out: FlowDay[] = []
  for (let i = -back; i <= ahead; i++) {
    const date = addDays(today, i)
    let done = 0, due = 0, late = 0
    for (const t of tasks) {
      if (t.status === '완료') { if (t.completed_at && t.completed_at.slice(0, 10) === date) done++ }
      else if (t.due_date === date) { if (date < today) late++; else due++ }
    }
    out.push({ date, done, due, late })
  }
  return out
}
/** 작은 막대용: 값들을 0~1 로 (모두 0 이면 0) */
export const sparkOf = (values: readonly number[]) => { const m = Math.max(0, ...values); return values.map(v => (m ? v / m : 0)) }

/** 2026-11-30 대표 '사람 팀원의 요청사항들도 대시보드에 포함시켜': what people (not AI) are waiting on — reports for sign-off,
 *  leave and outside-work requests, and tasks a person handed to me that are still open. Newest first. */
type TeamRequest = { kind: '결재' | '휴가' | '근무' | '업무 지시'; id: string; who: string; title: string; at: string; to: string; due?: string }
export function teamRequests(
  input: {
    approvals: readonly { id: string; title: string; status: string; requested_by: string | null; created_at: string; due?: string | null }[]
    leave: readonly { id: string; profile_id: string; kind: string; start_date: string; days: number; status: string; created_at?: string }[]
    plans: readonly { id: string; user_id: string; day: string; kind: string; status: string; created_at?: string }[]
    tasks: readonly { id: string; title: string; status: string; assignee_id: string | null; created_by: string | null; created_at: string; due_date: string | null }[]
  },
  people: readonly { id: string; name: string }[],
  meId: string,
  limit = 8,
): { rows: TeamRequest[]; total: number } {
  const name = new Map(people.map(p => [p.id, p.name]))
  const human = (id: string | null | undefined): id is string => !!id && name.has(id)
  const rows: TeamRequest[] = []
  for (const a of input.approvals) if (a.status === '대기' && human(a.requested_by) && a.requested_by !== meId) rows.push({ kind: '결재', id: a.id, who: name.get(a.requested_by)!, title: a.title, at: a.created_at, to: `/approvals?id=${a.id}`, ...(a.due ? { due: a.due } : {}) })
  for (const l of input.leave) if (l.status === '신청' && human(l.profile_id) && l.profile_id !== meId) rows.push({ kind: '휴가', id: l.id, who: name.get(l.profile_id)!, title: `${l.kind} ${l.start_date.slice(5).replace('-', '.')} · ${l.days}일`, at: l.created_at ?? l.start_date, to: '/team' })
  for (const p of input.plans) if (p.status === '대기' && human(p.user_id) && p.user_id !== meId) rows.push({ kind: '근무', id: p.id, who: name.get(p.user_id)!, title: `${p.kind} ${p.day.slice(5).replace('-', '.')}`, at: p.created_at ?? p.day, to: '/team' })
  for (const t of input.tasks) if (t.status !== '완료' && t.assignee_id === meId && human(t.created_by) && t.created_by !== meId) rows.push({ kind: '업무 지시', id: t.id, who: name.get(t.created_by)!, title: t.title, at: t.created_at, to: "/my" })
  // 마감이 있는 대표 확인 요청이 먼저(급한 순), 나머지는 새것부터
  rows.sort((x, y) => (x.due && y.due ? Date.parse(x.due) - Date.parse(y.due) : x.due ? -1 : y.due ? 1 : y.at.localeCompare(x.at)))
  return { rows: rows.slice(0, limit), total: rows.length }
}
