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
  /** 원가로 쓴 실행 단가의 기준일 (못 찾으면 null) */
  cost_date: string | null
}

/** 품목마다 뽑힌 실행 단가 하나 */
export interface PickedCost { cost_price: number; vendor_id: string | null; effective_date: string }

export interface MarginTotals {
  /** 견적 줄 금액을 모두 더한 값 */
  revenue: number
  /** 원가를 아는 줄만 더한 견적 금액 — 이윤 · 이윤율의 바탕 */
  knownRevenue: number
  cost: number
  margin: number | null
  rate: number | null
  /** 이윤을 못 낸 줄 수 — 실행 단가를 못 찾았거나 견적 단가가 없는 줄 */
  unknown: number
  /** 이윤이 0 보다 작은 줄 수 */
  negative: number
}

const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, '').toLowerCase()

export const marginKey = (r: { trade_code: string; item: string; spec: string | null; unit: string | null }) =>
  [r.trade_code, norm(r.item), norm(r.spec), norm(r.unit)].join('|')

/**
 * 품목마다 쓸 실행 단가 하나 — 승인된 것만 · 업체마다 가장 최근 기준일 · 그중 가장 싼 곳.
 * 단가 탭 '협력사 단가 비교'와는 바탕이 다르다: 여기는 승인된 단가만 본다(승인 전 단가로 이윤을 내지 않음).
 * 0 원 · 음수 · 숫자가 아닌 단가는 '모름'으로 친다(원가 0 = 이윤율 100% 로 보이지 않게).
 */
export function pickCosts(costs: MarginCostIn[]): Map<string, PickedCost> {
  const latest = new Map<string, Map<string, MarginCostIn>>()
  for (const c of costs) {
    if (!c.approved || !Number.isFinite(c.cost_price) || c.cost_price <= 0) continue
    const key = marginKey(c)
    const byVendor = latest.get(key) ?? new Map<string, MarginCostIn>()
    const v = c.vendor_id ?? ''
    const prev = byVendor.get(v)
    // 같은 업체 · 같은 기준일이 둘이면 더 싼 쪽(받는 순서에 따라 결과가 달라지지 않게)
    if (!prev || c.effective_date > prev.effective_date || (c.effective_date === prev.effective_date && c.cost_price < prev.cost_price)) byVendor.set(v, c)
    latest.set(key, byVendor)
  }
  const out = new Map<string, PickedCost>()
  for (const [key, byVendor] of latest) {
    let low: MarginCostIn | null = null
    for (const c of byVendor.values()) if (!low || c.cost_price < low.cost_price) low = c
    if (low) out.set(key, { cost_price: low.cost_price, vendor_id: low.vendor_id, effective_date: low.effective_date })
  }
  return out
}

export function lineMargin(line: MarginLineIn, cost: PickedCost | undefined): MarginLine {
  const revenue = line.amount != null ? line.amount : line.unit_price != null ? Math.round(line.qty * line.unit_price) : null
  const cost_price = cost ? cost.cost_price : null
  const total = cost_price != null ? Math.round(line.qty * cost_price) : null
  const margin = revenue != null && total != null ? revenue - total : null
  const rate = margin != null && revenue != null && revenue > 0 ? margin / revenue : null
  return { id: line.id, revenue, cost_price, cost: total, margin, rate, vendor_id: cost ? cost.vendor_id : null, cost_date: cost ? cost.effective_date : null }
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

export interface TotalCell { label: string; value: number | null; rate?: boolean }

/**
 * 합계 칸 — 늘 '매출 − 원가 = 이윤'이 맞게 보이도록 한다.
 * 모든 줄의 원가를 알면 매출 · 원가 · 이윤 · 이윤율, 모르는 줄이 섞이면 전체 매출을 따로 두고
 * '원가 아는 줄 매출' · 원가 · 이윤 · 이윤율(모두 원가를 아는 줄끼리)을 보여 준다.
 */
export function totalCells(t: MarginTotals): TotalCell[] {
  const known = t.margin != null
  const tail: TotalCell[] = [
    { label: '원가', value: known ? t.cost : null },
    { label: '이윤', value: t.margin },
    { label: '이윤율', value: t.rate, rate: true },
  ]
  if (t.unknown === 0) return [{ label: '매출', value: t.revenue }, ...tail]
  return [{ label: '전체 매출', value: t.revenue }, { label: '원가 아는 줄 매출', value: known ? t.knownRevenue : null }, ...tail]
}

/** 실행 단가를 품목 이름으로 다시 찾을 때 쓸 낱말 — 기호 · 빈칸에서 끊은 것 중 가장 긴 것 (없으면 '') */
export function searchWord(item: string): string {
  let best = ''
  for (const w of item.split(/[^\p{L}\p{N}]+/u)) if (w.length > best.length) best = w
  return best
}

/**
 * 견적 줄에 견줄 실행 단가 모두 받기. 서버는 한 번에 page 줄까지만 주므로(공종 하나에 그보다 많으면 말없이 잘림),
 * 꽉 찬 공종은 그 공종의 견적 품목 이름으로 하나씩 다시 받아 합친다.
 * cut = 이름으로 받은 것도 꽉 차서(또는 찾을 낱말이 없어서) 일부만 받음 · refined = 이름으로 다시 받은 공종이 있음.
 */
export async function loadCosts<C extends MarginCostIn & { id?: string }>(
  lines: { trade_code: string; item: string }[],
  list: (search: string, trade: string) => Promise<C[]>,
  page = 400,
): Promise<{ costs: C[]; cut: boolean; refined: boolean }> {
  const trades = [...new Set(lines.map(l => l.trade_code))].sort()
  const first = await Promise.all(trades.map(t => list('', t)))
  const seen = new Set<string>()
  const costs: C[] = []
  const add = (rows: C[]) => {
    for (const c of rows) {
      const k = c.id ?? [marginKey(c), c.vendor_id, c.effective_date, c.cost_price, c.approved].join('|')
      if (seen.has(k)) continue
      seen.add(k)
      costs.push(c)
    }
  }
  let cut = false, refined = false
  const again: { trade: string; word: string }[] = []
  trades.forEach((t, i) => {
    add(first[i])
    if (first[i].length < page) return
    refined = true
    const words = new Set<string>()
    for (const l of lines) {
      if (l.trade_code !== t) continue
      const w = searchWord(l.item)
      if (w) words.add(w); else cut = true
    }
    for (const word of words) again.push({ trade: t, word })
  })
  for (let i = 0; i < again.length; i += 6) {
    const got = await Promise.all(again.slice(i, i + 6).map(a => list(a.word, a.trade)))
    for (const rows of got) {
      add(rows)
      if (rows.length >= page) cut = true
    }
  }
  return { costs, cut, refined }
}
