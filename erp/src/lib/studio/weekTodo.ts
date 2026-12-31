// 한 주 콘텐츠에서 사람이 할 일만 골라 냄 (2026-12-27 대표 '제작소의 사용을 간소화하고 … 손쉽게 클릭만으로'). 저절로 채워지는 것은 넣지 않음
import type { AutoSlot } from './autoWeekApi.ts'
import type { Review } from '../contentReview.ts'
import { allSlots, missing } from './model.ts'
import { lineName } from './weekPlan.ts'

type Some = Pick<AutoSlot, 'status' | 'day'>
const STEPS: [string, AutoSlot['status'][]][] = [['자료 기다림', ['자료 기다림']], ['만드는 중', ['만드는 중']], ['확인 대기', ['확인 대기']], ['배포 예약', ['승인', '올리는 중']], ['올림', ['올림']], ['문제', ['실패', '확인 필요']], ['쉼', ['쉼']]]
/** 한 주가 어디까지 왔는지. 없는 단계는 적지 않음 */
export const steps = (slots: Some[]) => STEPS.map(([name, st]) => ({ name, n: slots.filter(s => st.includes(s.status)).length })).filter(x => x.n > 0)
/** 요일 일곱 칸: 그날 몇 편이고 사람이 무엇을 하면 되는지 */
export function dayBoard(week: string, slots: Some[]): { day: string; n: number; say: string }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.parse(`${week}T00:00:00Z`) + i * 86400_000).toISOString().slice(0, 10), mine = slots.filter(s => s.day === day && s.status !== '쉼')
    const has = (name: string) => steps(mine).find(x => x.name === name)?.n ?? 0, first = ['문제', '확인 대기', '자료 기다림', '만드는 중', '배포 예약'].find(has)
    return { day, n: mine.length, say: !mine.length ? '쉬는 날' : first ? `${first} ${has(first)}` : '모두 올림' }
  })
}

export interface Todo { key: string; what: 'photo' | 'meal' | 'interview' | 'pins' | 'script' | 'draft'; name: string; text: string; slot?: AutoSlot }
export const emptyPhotos = (s: Pick<AutoSlot, 'studio'>): string[] => (s.studio ? allSlots(s.studio.series, s.studio.doc).filter(x => !s.studio!.doc.photos[x]) : [])
/** 앞 주의 팝업 아이템이 다 올라오기를 기다리는 HOW TO (autoMake.ts makeWeekly 의 말) */
export const gathering = (s: { wait?: string[] }): boolean => !!s.wait?.some(w => w.includes('아이템을 모으는 중'))
/** HOW TO: 사진은 다 있고 번호 1 · 2 · 3 자리만 비었는지. 사진마다 어디를 짚을지는 보고 눌러야 안다. 위클리로 바뀌기를 기다리는 예전 판은 묻지 않음 */
export const needsPins = (s: Pick<AutoSlot, 'line' | 'studio'> & { wait?: string[] }): boolean => s.line === 'howto' && !gathering(s) && !!s.studio && !emptyPhotos(s).length && missing(s.studio.series, s.studio.doc).some(x => x.text.includes('번호 자리'))
/** 고치기에서 다 채워 이제 확인만 하면 되는 HOW TO */
export const filled = (s: Pick<AutoSlot, 'line' | 'status' | 'studio'>): boolean => s.line === 'howto' && s.status === '자료 기다림' && !!s.studio && !missing(s.studio.series, s.studio.doc).length
/** 아직 올릴 수 있는 '확인 대기' (날짜가 지난 것은 서버가 받지 않음) */
export const waiting = <T extends Pick<AutoSlot, 'status' | 'day'>>(slots: T[], today: string): T[] => slots.filter(s => s.status === '확인 대기' && s.day >= today)
/** 처음 열 주: 토 · 일에는 다음 주를 열되, 이번 주에 오늘부터 올릴 '확인 대기'가 남았으면 이번 주 (2026-12-27 대표 '오늘편이 제작소에 없어') */
export const openWeek = (here: string, next: string, left: AutoSlot[] | null, today: string): string => (here === next || !left || waiting(left, today).length ? here : next)
export function weekTodo(slots: AutoSlot[], today: string): Todo[] {
  const open = slots.filter(s => s.status === '자료 기다림' && s.day >= today)
  const out: Todo[] = [], drafts = open.filter(s => s.line === 'trend' && !s.studio && s.wait.some(w => w.includes('맡겨')))
  // AI 를 저절로 쓰지 않는 동안에는 릴스 멘트를 사람이 확인해야 만들기 시작한다
  for (const s of slots) if (s.status === '만드는 중' && s.day >= today && s.job?.status === '멘트 확인') out.push({ key: s.id, what: 'script', name: s.title || lineName(s.line, s.form), text: '멘트 확인하기', slot: s })
  if (drafts.length) out.push({ key: 'drafts', what: 'draft', name: `TREND NOW ${drafts.length}편`, text: '원고 쓰거나 AI에게 맡기기' })
  for (const s of open) {
    const name = s.title || lineName(s.line, s.form), n = emptyPhotos(s).length
    if (s.line === 'tour') continue
    if (s.line === 'route') { if (!s.meal) out.push({ key: s.id, what: 'meal', name: `ROUTE ${s.form}`, text: '다녀온 맛집 적기', slot: s }); continue }
    if (s.line === 'interview' && s.wait.some(w => w.includes('허락'))) out.push({ key: s.id, what: 'interview', name, text: '이미지 사용 허락 확인하기', slot: s })
    else if (needsPins(s)) out.push({ key: s.id, what: 'pins', name, text: '사진에서 번호 자리 누르기', slot: s })
    else if (n && !gathering(s)) out.push({ key: s.id, what: 'photo', name, text: `사진 ${n}장 넣기`, slot: s })
    // 빈 답을 다른 답으로 채우지 않고 사람에게 알림(2026-12-30 대표 '답변 없을 시 나에게 보고해')
    else if (s.line === 'interview' && s.wait.some(w => w.includes('질문의 답변'))) out.push({ key: s.id, what: 'interview', name, text: '답이 없는 질문 확인하기', slot: s })
  }
  return out
}

/** 승인한 뒤에 글이나 사진을 고쳤는가. 올라가는 그림은 승인할 때 만든 사본이라, 고쳤으면 다시 만들어야 한다 */
export function editedAfterOk(savedAt: string | undefined, r: Pick<Review, 'status' | 'notes'> | undefined): boolean {
  if (!savedAt || r?.status !== '승인') return false
  const ok = Math.max(...r.notes.filter(n => n.kind === '승인').map(n => Date.parse(n.created_at)))
  return Number.isFinite(ok) && Date.parse(savedAt) > ok
}

/** 만드는 프로그램이 완성본에 남긴 말(날짜 · 방문객 얼굴 · 물건을 다시 확인하지 못함)을 한 문장씩. 확인하고 배포를 누르기 전에 보여 준다 */
export function filmNotes(plan: unknown): string[] {
  const note = (plan as { voice_note?: unknown } | null | undefined)?.voice_note
  return typeof note === 'string' ? [...new Set(note.split(/(?<=[.!?])\s+/).map(v => v.trim()).filter(Boolean))] : []
}
