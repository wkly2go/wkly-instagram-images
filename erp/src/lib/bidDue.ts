// 제출 마감 (2026-12-31) — 프로젝트 화면 '제출 · 계약 자료' 맨 위 한 줄. 날짜 말과 단계 상태만 · 할 일을 만들고 끝내는 곳은 DB(project_bid_save · bid_docs_sync)
import type { ProjectBid } from './docConfirm'

export type BidStep = ProjectBid['steps'][number]
export const BID_STEPS: readonly { step: BidStep['step']; label: string }[] = [
  { step: 'proposal', label: '제안서' },
  { step: 'quote', label: '견적서' },
  { step: 'confirm', label: '대표 확인' },
  { step: 'submit', label: '제출' },
]
export const BID_TIME = '14:00'

const kst = (ms: number) => new Date(ms + 9 * 3600e3).toISOString()
/** 화면 입력 칸 값 (한국 시각) */
export const bidInput = (due: string): { day: string; time: string } => { const k = kst(Date.parse(due)); return { day: k.slice(0, 10), time: k.slice(11, 16) } }
/** 입력 칸 → 저장 값 · 날짜가 없거나 잘못되면 null */
export function bidIso(day: string, time: string): string | null {
  const t = Date.parse(`${day}T${time || BID_TIME}:00+09:00`)
  return day && !Number.isNaN(t) ? new Date(t).toISOString() : null
}

/** '01.05 (화) 14:00' */
export function bidWhen(due: string): string {
  const { day, time } = bidInput(due)
  return `${day.slice(5).replace('-', '.')} (${'일월화수목금토'[new Date(`${day}T00:00:00Z`).getUTCDay()]}) ${time}`
}

/** 남은 날은 달력 날짜로 셈 · 제출까지 끝났으면 '제출함' */
export function bidLeft(b: Pick<ProjectBid, 'due_at' | 'steps'>, now = Date.now()): { text: string; soon: boolean } {
  if (b.steps.find(s => s.step === 'submit')?.status === '완료') return { text: '제출함', soon: false }
  const due = Date.parse(b.due_at)
  if (due <= now) return { text: '마감 지남', soon: true }
  const n = Math.round((Date.parse(kst(due).slice(0, 10)) - Date.parse(kst(now).slice(0, 10))) / 864e5)
  return { text: n === 0 ? '오늘 마감' : `${n}일 남음`, soon: due - now < 864e5 }
}

/** '제출했습니다' 단추를 보일지: 아직 제출 전이고, 남은 것이 제출뿐이거나 마감 날이 되었을 때 */
export function bidReady(b: Pick<ProjectBid, 'due_at' | 'steps'>, now = Date.now()): BidStep | null {
  const submit = b.steps.find(s => s.step === 'submit')
  if (!submit || submit.status === '완료') return null
  const rest = b.steps.filter(s => s.step !== 'submit')
  return (rest.length > 0 && rest.every(s => s.status === '완료')) || kst(now).slice(0, 10) >= bidInput(b.due_at).day ? submit : null
}

/** 업무일로 n일 앞 — DB private.bid_day 와 같은 셈 (체험 모드는 공휴일 표가 없어 주말만) */
export function bidDay(day: string, back: number, holidays: ReadonlySet<string> = new Set()): string {
  let t = Date.parse(`${day}T00:00:00Z`)
  for (let n = 0; n < back; ) {
    t -= 864e5
    const k = new Date(t).toISOString().slice(0, 10)
    if (![0, 6].includes(new Date(t).getUTCDay()) && !holidays.has(k)) n++
  }
  return new Date(t).toISOString().slice(0, 10)
}

/** 제출 준비 · 세금계산서처럼 저절로 만든 할 일 — 프로젝트의 끝나는 날을 짐작하는 데 쓰지 않음 */
export const isSideTask = (ref: string | null | undefined): boolean => /^(bid|bidpast|invoice|docfix):/.test(ref ?? '')
