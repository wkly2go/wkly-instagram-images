// 밀린 할 일 정리 (2026-12-19 대표 '너의 제안을 모두 실행해' — 끝나지 않은 할 일 56건 중 40건이 기한을 넘겨
// '지연' 표시가 경고 구실을 못 하던 것). 한 화면에 모아 한 번에 날짜를 옮기거나 끝냄. 계산만 · AI 없음.
import type { Task } from './types'

export type OverdueScope = 'mine' | 'sent' | 'all'

const dayMs = 86400000
const at = (key: string) => Date.parse(`${key}T00:00:00Z`)
export const addDays = (key: string, n: number) => new Date(at(key) + n * dayMs).toISOString().slice(0, 10)
export const daysBetween = (a: string, b: string) => Math.round((at(b) - at(a)) / dayMs)

/** 다음 주 월요일 (오늘이 월요일이면 일주일 뒤) */
export function nextMonday(today: string): string {
  const dow = new Date(at(today)).getUTCDay() // 0 일 … 6 토
  return addDays(today, ((8 - dow) % 7) || 7)
}

/** 기한이 지난 끝나지 않은 할 일 · 오래 밀린 것부터 */
export function overdueTasks(tasks: Task[], today: string, scope: OverdueScope, me: string): Task[] {
  return tasks
    .filter(t => t.status !== '완료' && !!t.due_date && t.due_date < today)
    .filter(t => scope === 'all' ? true : scope === 'mine' ? (t.assignee_id ?? t.created_by) === me : t.created_by === me && t.assignee_id !== me)
    .sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? '') || a.title.localeCompare(b.title, 'ko'))
}

/** 얼마나 밀렸는지 묶음 — 정리할 때 오래된 것을 먼저 보게 */
export function lateBucket(due: string, today: string): '한 달 넘게' | '1~4주' | '일주일 안' {
  const d = daysBetween(due, today)
  return d > 30 ? '한 달 넘게' : d > 7 ? '1~4주' : '일주일 안'
}

/** 마감을 target 으로 옮김. 하루짜리 일(시작 = 마감)이나 새 마감보다 늦은 시작일은 시작일도 같이, 알람은 옮긴 날수만큼 */
export function movePatch(t: Pick<Task, 'due_date' | 'start_date' | 'remind_at'>, target: string): Partial<Task> {
  const out: Partial<Task> = { due_date: target }
  if (t.start_date && (t.start_date === t.due_date || t.start_date > target)) out.start_date = target
  if (t.remind_at && t.due_date) {
    const shift = daysBetween(t.due_date, target)
    const moved = Date.parse(t.remind_at) + shift * dayMs
    // 옮긴 알람이 이미 지난 시각이면 새 마감일 아침 9시(KST)로
    out.remind_at = new Date(moved > Date.now() ? moved : at(target)).toISOString()
  }
  return out
}
