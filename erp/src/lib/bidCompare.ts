/**
 * 협력사 단가 비교 (2026-12-22 · 설계·견적 리서치 14번: 견적 비교표 bid leveling)
 * 같은 품목 · 규격 · 단위를 둘 이상 업체가 낸 실행 단가끼리 한 줄로 — 가장 싼 곳과 차이 %.
 * 업체마다 가장 최근 기준일 단가 하나만 씀.
 */
import type { UnitCost } from './design.ts'

export interface BidRow {
  key: string
  trade_code: string
  item: string
  spec: string
  unit: string
  /** 싼 순서 */
  bids: { vendor_id: string; cost_price: number; effective_date: string; over: number }[]
  /** 가장 비싼 곳 ÷ 가장 싼 곳 − 1 */
  spread: number
}

const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase()

export function bidRows(costs: UnitCost[]): BidRow[] {
  const groups = new Map<string, UnitCost[]>()
  for (const c of costs) {
    if (!c.vendor_id || !(c.cost_price > 0)) continue
    const key = [c.trade_code, norm(c.item), norm(c.spec ?? ''), norm(c.unit ?? '')].join('|')
    groups.set(key, [...(groups.get(key) ?? []), c])
  }
  const out: BidRow[] = []
  for (const [key, list] of groups) {
    const latest = new Map<string, UnitCost>()
    for (const c of list) {
      const prev = latest.get(c.vendor_id!)
      if (!prev || c.effective_date > prev.effective_date) latest.set(c.vendor_id!, c)
    }
    if (latest.size < 2) continue
    const sorted = [...latest.values()].sort((a, b) => a.cost_price - b.cost_price)
    const low = sorted[0].cost_price
    out.push({
      key,
      trade_code: sorted[0].trade_code,
      item: sorted[0].item,
      spec: sorted[0].spec,
      unit: sorted[0].unit,
      bids: sorted.map(c => ({ vendor_id: c.vendor_id!, cost_price: c.cost_price, effective_date: c.effective_date, over: c.cost_price / low - 1 })),
      spread: sorted[sorted.length - 1].cost_price / low - 1,
    })
  }
  return out.sort((a, b) => b.spread - a.spread)
}
