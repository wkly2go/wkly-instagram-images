/** Monthly payment columns for company-operations projects (CEO 2026-11-30 '경영업무의 입금은 매달 정기적이니 월별로').
 *  Projects coded XX0000 (AR0000 아트리어 경영업무 · TW0000 더위클리 경영업무) use one column per month instead of 선금 · 중도금 · 잔금. */
import type { Payment } from './types'

export const isOpsProject = (code?: string | null) => !!code && /^[A-Z]{2}0000$/.test(code)

export const monthKey = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`
export const monthStage = (key: string) => `${Number(key.slice(0, 4))}년 ${Number(key.slice(5, 7))}월`

/** month a payment belongs to: '2026년 12월' stage first, otherwise its date (due → paid → requested → created) */
export function monthOf(p: Pick<Payment, 'stage' | 'due_date' | 'paid_date' | 'requested_date' | 'created_at'>): string {
  const m = /(\d{4})\s*년\s*(\d{1,2})\s*월/.exec(p.stage ?? '')
  if (m) return monthKey(Number(m[1]), Number(m[2]))
  return (p.due_date ?? p.paid_date ?? p.requested_date ?? p.created_at).slice(0, 7)
}

export function shiftMonth(key: string, n: number): string {
  const y = Number(key.slice(0, 4))
  const m = Number(key.slice(5, 7)) - 1 + n
  return monthKey(y + Math.floor(m / 12), (((m % 12) + 12) % 12) + 1)
}

/** same day next month(s), clamped to the month's last day */
export function shiftDate(date: string, n: number): string {
  const key = shiftMonth(date.slice(0, 7), n)
  const last = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0).getDate()
  return `${key}-${String(Math.min(Number(date.slice(8, 10)), last)).padStart(2, '0')}`
}

/** first live, positive payment per month */
export function byMonth(items: Payment[], live: (p: Payment) => boolean): Record<string, Payment> {
  const out: Record<string, Payment> = {}
  const list = items.filter(p => live(p) && p.amount > 0).sort((a, b) => a.created_at.localeCompare(b.created_at))
  for (const p of list) {
    const k = monthOf(p)
    if (!out[k]) out[k] = p
  }
  return out
}
