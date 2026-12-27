// 한 주 콘텐츠에서 사람이 할 일만 골라 냄 (2026-12-27 대표 '제작소의 사용을 간소화하고 … 손쉽게 클릭만으로'). 저절로 채워지는 것은 넣지 않음
import type { AutoSlot } from './autoWeekApi.ts'
import { allSlots } from './model.ts'
import { lineName } from './weekPlan.ts'

export interface Todo { key: string; what: 'permit' | 'photo' | 'meal' | 'interview'; name: string; text: string; slot?: AutoSlot }
export const emptyPhotos = (s: Pick<AutoSlot, 'studio'>): string[] => (s.studio ? allSlots(s.studio.series, s.studio.doc).filter(x => !s.studio!.doc.photos[x]) : [])
/** 아직 올릴 수 있는 '확인 대기' (날짜가 지난 것은 서버가 받지 않음) */
export const waiting = <T extends Pick<AutoSlot, 'status' | 'day'>>(slots: T[], today: string): T[] => slots.filter(s => s.status === '확인 대기' && s.day >= today)
/** 처음 열 주: 토 · 일에는 다음 주를 열되, 이번 주에 오늘부터 올릴 '확인 대기'가 남았으면 이번 주 (2026-12-27 대표 '오늘편이 제작소에 없어') */
export const openWeek = (here: string, next: string, left: AutoSlot[] | null, today: string): string => (here === next || !left || waiting(left, today).length ? here : next)
export function weekTodo(slots: AutoSlot[], today: string): Todo[] {
  const open = slots.filter(s => s.status === '자료 기다림' && s.day >= today), tour = open.filter(s => s.line === 'tour' && s.wait.some(w => w.includes('허락')))
  const out: Todo[] = tour.length ? [{ key: 'permit', what: 'permit', name: `팝업순례 ${tour.map(s => s.form).join(' · ')}`, text: '이미지를 써도 된다고 답한 팝업을 지역마다 세 곳 고르기' }] : []
  for (const s of open) {
    const name = s.title || lineName(s.line, s.form), n = emptyPhotos(s).length
    if (s.line === 'tour') continue
    if (s.line === 'route') { if (!s.meal) out.push({ key: s.id, what: 'meal', name: `ROUTE ${s.form}`, text: '다녀온 맛집 적기', slot: s }); continue }
    if (s.line === 'interview' && s.wait.some(w => w.includes('허락'))) out.push({ key: s.id, what: 'interview', name, text: '이미지 사용 허락 확인하기', slot: s })
    else if (n) out.push({ key: s.id, what: 'photo', name, text: `사진 ${n}장 넣기`, slot: s })
  }
  return out
}

/** 만드는 프로그램이 완성본에 남긴 말(날짜 · 방문객 얼굴 · 물건을 다시 확인하지 못함)을 한 문장씩. 확인하고 배포를 누르기 전에 보여 준다 */
export function filmNotes(plan: unknown): string[] {
  const note = (plan as { voice_note?: unknown } | null | undefined)?.voice_note
  return typeof note === 'string' ? [...new Set(note.split(/(?<=[.!?])\s+/).map(v => v.trim()).filter(Boolean))] : []
}
