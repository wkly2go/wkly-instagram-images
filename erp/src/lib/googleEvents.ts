// 내 구글 일정을 달력에 보이고 고칠 때 쓰는 계산 (2027-01-01 · 화면과 시험이 같이 씀)
import type { MyEvent } from '../../supabase/functions/my-calendar/rules'
import type { EventForm } from '../../supabase/functions/my-calendar/edit'
import type { PersonalEvent, Task } from './types'

/** 업무 · 개인 일정 창의 '구글 캘린더에 추가'로 넣은 복사본은, 원래 것이 달력에 보일 때만 숨김 (두 번 보이지 않게).
 *  구글에서 제목이나 날짜를 바꿨으면 다른 일정으로 보고 그대로 둠 */
export function withoutCopies(events: MyEvent[], tasks: Pick<Task, 'title' | 'start_date' | 'due_date'>[], personal: Pick<PersonalEvent, 'title' | 'start_date' | 'end_date' | 'start_time'>[]): MyEvent[] {
  if (!events.some(e => e.copy)) return events
  const key = (title: string, from: string, to: string) => `${from}|${to < from ? from : to}|${title.trim().slice(0, 200)}`
  const here = new Set([
    ...tasks.flatMap(t => { const s = t.start_date ?? t.due_date, e = t.due_date ?? t.start_date; return s && e ? [key(t.title, s, e)] : [] }),
    ...personal.map(p => key(`${p.start_time ? `${p.start_time.slice(0, 5)} ` : ''}${p.title}`, p.start_date, p.end_date)),
  ])
  // 단추는 하루 종일로만 넣으므로, 시각이 있으면 구글에서 고친 것
  return events.filter(e => !e.copy || e.time !== null || !here.has(key(e.title, e.from, e.to)))
}

/** 새 일정의 처음 값 — 하루짜리, 하루 종일 */
export const newForm = (day: string): EventForm => ({ title: '', from: day, to: day, start: null, end: null, place: '', memo: '' })

/** 날짜 칸이 받는 범위 — 연도를 치는 동안의 0002 · 0020 같은 값을 거름 */
export const DAY_MIN = '2000-01-01', DAY_MAX = '2099-12-31'
const okDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= DAY_MIN && d <= DAY_MAX
const mins = (d: string, t: string | null) => Date.parse(`${d}T${t || '00:00'}:00Z`) / 60_000
/** 일정의 길이(분). 아직 다 적지 않았으면 null */
export function spanOf(f: EventForm): number | null {
  if (!okDay(f.from) || !okDay(f.to) || (f.start !== null && (!f.start || !f.end))) return null
  const n = mins(f.to, f.end) - mins(f.from, f.start)
  return n < 0 ? null : n
}
/** 시작을 옮기면 길이(span · 마지막으로 온전했던 때의 것)를 지킨 채 끝도 함께. 치는 중인 값이면 끝은 그대로 */
export function moveStart(f: EventForm, from: string, start: string | null, span: number): EventForm {
  const next = { ...f, from, start }
  if (!okDay(from) || start === '') return next
  const end = new Date((mins(from, start) + span) * 60_000).toISOString()
  return { ...next, to: end.slice(0, 10), end: start === null ? null : end.slice(11, 16) }
}
/** 하루 종일을 끄면 앞에 있던 시각으로, 없었으면 오전 9시부터 한 시간 */
export const setAllDay = (f: EventForm, on: boolean, times?: { start: string; end: string } | null): EventForm => (on ? { ...f, start: null, end: null } : { ...f, ...(times ?? { start: '09:00', end: f.from === f.to ? '10:00' : '18:00' }) })

/** 저장하기 전에 화면에서 먼저 알려 줄 것 (서버가 다시 확인). was 가 있으면 원래 그랬던 것은 탓하지 않음 */
export function formProblem(f: EventForm, was?: EventForm): string | null {
  if (!f.title.trim() && was?.title !== '') return '제목을 적어 주세요.'
  if (was && f.from === was.from && f.to === was.to && f.start === was.start && f.end === was.end) return null
  if (!okDay(f.from) || !okDay(f.to)) return '날짜를 확인해 주세요.'
  if (f.to < f.from) return '끝나는 날이 시작하는 날보다 빠릅니다.'
  if (f.start !== null && (!f.start || !f.end)) return '시작 시각과 끝나는 시각을 적어 주세요.'
  if (f.start && f.end && f.from === f.to && f.end < f.start) return '끝나는 시각이 시작 시각보다 빠릅니다.'
  return null
}
type Text = Pick<EventForm, 'title' | 'place' | 'memo'>
/** '이 날만 · 반복 전체'를 바꿀 때: 내가 고친 글은 지키고, 손대지 않은 칸은 그 범위의 글로 */
export const swapText = (f: EventForm, old: Text, next: Text): EventForm => ({ ...f, title: f.title === old.title ? next.title : f.title, place: f.place === old.place ? next.place : f.place, memo: f.memo === old.memo ? next.memo : f.memo })
export const sameForm = (a: EventForm, b: EventForm) => a.title.trim() === b.title.trim() && a.place.trim() === b.place.trim() && a.memo.trim() === b.memo.trim() && a.from === b.from && a.to === b.to && a.start === b.start && a.end === b.end
/** 번호를 화면이 정해, 답이 늦어 다시 눌러도 같은 일정이 두 개가 되지 않게 */
export const newEventId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
