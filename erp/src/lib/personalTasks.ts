// 할 일 가운데 개인 업무 (2026-12-28 대표 '할일 중 개인업무는 외부에 노출안되게 만들어')
// 팀이 함께 보는 tasks 에 표시만 달지 않고 본인만 읽는 personal_events 에 둔다 — 대시보드 · 달력 · 검색 · 보고 · 비서 어디에도 나가지 않음
import type { PersonalEvent, Task } from './types'

/** 개인 할 일 제목 길이 (personal_events.title) */
export const PERSONAL_TITLE_MAX = 200

/** 바로 '개인으로' 바꿀 수 있는 할 일: 내 담당이고, 다른 사람이 지시한 일이 아닌 것 */
export function canMakePersonal(t: Pick<Task, 'assignee_id' | 'created_by'>, meId: string, creatorIsAgent: boolean): boolean {
  return t.assignee_id === meId && (!t.created_by || t.created_by === meId || creatorIsAgent)
}

/** 내 할 일에 보일 개인 업무: 끝나지 않은 것을 날짜 순으로. until 까지 시작하는 것은 now, 그 뒤는 later */
export function openPersonal(events: readonly PersonalEvent[], until: string): { now: PersonalEvent[]; later: PersonalEvent[] } {
  const open = events.filter(e => !e.done).sort((a, b) => a.end_date.localeCompare(b.end_date) || (a.start_time ?? '99').localeCompare(b.start_time ?? '99'))
  return { now: open.filter(e => e.start_date <= until), later: open.filter(e => e.start_date > until) }
}

/** 진행 중인 할 일을 맨 위로 (나머지 순서는 그대로) */
export function doingFirst<T extends Pick<Task, 'status'>>(list: readonly T[]): T[] {
  return [...list.filter(t => t.status === '진행 중'), ...list.filter(t => t.status !== '진행 중')]
}
