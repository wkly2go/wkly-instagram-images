/**
 * 견적 '내부용 보기' 계산 — 견적 줄마다 원가 · 이윤 · 이윤율, 아래 합계(매출 · 원가 · 이윤 · 이윤율).
 * 원가는 실행 단가(관리자만 읽을 수 있는 표)에서 같은 공종 · 품목 · 규격 · 단위로 찾는다.
 * 실행 단가가 없는 줄은 이윤을 '모름'으로 둔다(원가 0 으로 쳐서 이윤율 100% 로 보이게 하지 않음).
 * 화면을 열 때 계산만 하고 아무것도 저장하지 않는다.
 */

export interface MarginLineIn {
  id: string
  trade_code: string
  item: string
  spec: string | null
  unit: string | null
  qty: number
  unit_price: number | null
  amount: number | null
}

export interface MarginCostIn {
  trade_code: string
  item: string
  spec: string | null
  unit: string | null
  cost_price: number
  vendor_id: string | null
  effective_date: string
  approved: boolean
}

export interface MarginLine {
  id: string
  /** 견적 금액 (단가가 없으면 null) */
  revenue: number | null
  /** 실행 단가 (못 찾으면 null) */
  cost_price: number | null
  /** 수량 × 실행 단가 */
  cost: number | null
  /** 견적 금액 − 원가 (둘 중 하나라도 모르면 null) */
  margin: number | null
  /** 이윤 ÷ 견적 금액 (0~1 · 모르거나 견적 금액이 0 이면 null) */
  rate: number | null
  vendor_id: string | null
}

export interface MarginTotals {
  /** 견적 줄 금액을 모두 더한 값 */
  revenue: number
  /** 원가를 아는 줄만 더한 견적 금액 — 이윤 · 이윤율의 바탕 */
  knownRevenue: number
  cost: number
  margin: number | null
  rate: number | null
  /** 실행 단가를 못 찾은 줄 수 */
  unknown: number
  /** 이윤이 0 보다 작은 줄 수 */
  negative: number
}

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, '').toLowerCase()

export const marginKey = (r: { trade_code: string; item: string; spec: string | null; unit: string | null }) =>
  [r.trade_code, norm(r.item), norm(r.spec), norm(r.unit)].join('|')

/**
 * 품목마다 쓸 실행 단가 하나 — 승인된 것만 · 업체마다 가장 최근 기준일 · 그중 가장 싼 곳
 * (단가 탭 '협력사 단가 비교'의 '최저'와 같은 기준).
 */
export function pickCosts(costs: MarginCostIn[]): Map<string, { cost_price: number; vendor_id: string | null }> {
  const latest = new Map<string, Map<string, MarginCostIn>>()
  for (const c of costs) {
    if (!c.approved || !Number.isFinite(c.cost_price) || c.cost_price < 0) continue
    const key = marginKey(c)
    const byVendor = latest.get(key) ?? new Map<string, MarginCostIn>()
    const v = c.vendor_id ?? ''
    const prev = byVendor.get(v)
    if (!prev || c.effective_date > prev.effective_date) byVendor.set(v, c)
    latest.set(key, byVendor)
  }
  const out = new Map<string, { cost_price: number; vendor_id: string | null }>()
  for (const [key, byVendor] of latest) {
    let low: MarginCostIn | null = null
    for (const c of byVendor.values()) if (!low || c.cost_price < low.cost_price) low = c
    if (low) out.set(key, { cost_price: low.cost_price, vendor_id: low.vendor_id })
  }
  return out
}

export function lineMargin(line: MarginLineIn, cost: { cost_price: number; vendor_id: string | null } | undefined): MarginLine {
  const revenue = line.amount != null ? line.amount : line.unit_price != null ? Math.round(line.qty * line.unit_price) : null
  const cost_price = cost ? cost.cost_price : null
  const total = cost_price != null ? Math.round(line.qty * cost_price) : null
  const margin = revenue != null && total != null ? revenue - total : null
  const rate = margin != null && revenue != null && revenue > 0 ? margin / revenue : null
  return { id: line.id, revenue, cost_price, cost: total, margin, rate, vendor_id: cost ? cost.vendor_id : null }
}

export function estimateMargins(lines: MarginLineIn[], costs: MarginCostIn[]): { lines: MarginLine[]; totals: MarginTotals } {
  const picked = pickCosts(costs)
  const rows = lines.map(l => lineMargin(l, picked.get(marginKey(l))))
  return { lines: rows, totals: marginTotals(rows) }
}

/** 합계 — 이윤 · 이윤율은 원가를 아는 줄끼리만 (모르는 줄을 원가 0 으로 치지 않음) */
export function marginTotals(rows: MarginLine[]): MarginTotals {
  let revenue = 0, knownRevenue = 0, cost = 0, known = 0, unknown = 0, negative = 0
  for (const r of rows) {
    revenue += r.revenue ?? 0
    if (r.margin == null) { unknown += 1; continue }
    known += 1
    knownRevenue += r.revenue ?? 0
    cost += r.cost ?? 0
    if (r.margin < 0) negative += 1
  }
  const margin = known ? knownRevenue - cost : null
  return { revenue, knownRevenue, cost, margin, rate: margin != null && knownRevenue > 0 ? margin / knownRevenue : null, unknown, negative }
}

/** 이윤율 글자 — 모르면 '–' · 소수 한 자리 · 음수는 '−' */
export function rateText(rate: number | null | undefined): string {
  if (rate == null || !Number.isFinite(rate)) return '–'
  const v = Math.round(rate * 1000) / 10
  return `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`
}
