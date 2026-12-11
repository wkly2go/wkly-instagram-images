// 중도금 차수 = 입금 일정 순 (2026-12-11 대표 '입금 일정에 맞춰서 중도금 차수 수정해')
// 날짜는 입금 예정일 → 결제일 순으로 보고, 날짜가 없는 것은 뒤로(그 안에서는 적힌 차수 · 만든 순서)

export interface MidLike {
  id: string
  stage?: string | null
  due_date?: string | null
  paid_date?: string | null
  created_at?: string
}

export const midDate = (p: MidLike) => p.due_date || p.paid_date || ''
const midNo = (p: MidLike) => Number(/중도금\s*(\d+)/.exec(p.stage ?? '')?.[1] ?? 99)

export function sortMids<T extends MidLike>(mids: T[]): T[] {
  return [...mids].sort((a, b) => {
    const da = midDate(a), db = midDate(b)
    if (da && db && da !== db) return da.localeCompare(db)
    if (!!da !== !!db) return da ? -1 : 1
    return midNo(a) - midNo(b) || (a.created_at ?? '').localeCompare(b.created_at ?? '')
  })
}

/** 순서와 단계 글이 어긋난 것만(단계 글이 '중도금 …'인 결제만 고침 — 다른 글은 그대로): [{ id, stage: '중도금 n차' }] */
export function midRenames(sorted: MidLike[]): { id: string; stage: string }[] {
  return sorted.map((p, i) => ({ id: p.id, stage: `중도금 ${i + 1}차`, was: p.stage ?? '' })).filter(x => /중도금/.test(x.was) && x.was !== x.stage).map(({ id, stage }) => ({ id, stage }))
}
