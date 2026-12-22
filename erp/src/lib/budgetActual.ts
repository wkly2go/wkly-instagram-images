// 예산 대비 실적 (공사 구분별 · 프로젝트 하나) — 화면이 열릴 때 계산만 함 (저장 · 예약 없음)
//  모든 금액은 공급가(VAT 별도) — 실행 예산 · 업체 계약이 공급가로 저장돼 있어 같은 기준으로 맞춤.
//   계약     = 그 공사 구분 예산 줄의 업체 계약 합 (없으면 null)
//   실행 예산 = 예산 줄의 예산 합 (예산 줄이 없으면 null)
//   약정     = 아직 안 나간 결제(예정 · 청구 · 대기 · 보류) + 예상 비용
//   실지급   = 완료된 결제 (인력사무소 대행 노무비도 결제 한 건을 한 번만 셈 — 완료된 것은 대장에 적힌 결제 금액 그대로)
//   예상 최종 원가 = 예산 줄(업체)마다 계약과 (실지급 + 약정) 중 큰 쪽을 더한 값 + 어느 줄에도 못 붙인 결제
//                  — 계약한 금액은 결제가 아직 안 잡혀도 나갈 돈 · 한 업체의 남은 계약이 다른 업체 지출을 가리지 않게 줄마다 따로 봄
//                  결제를 붙이는 줄: 예산 줄 연결 → 업체 이름(빈칸 무시) → 그 공사 구분에 줄이 하나뿐이면 그 줄
//   남은 금액 = 예상 최종 원가 − 실지급 (앞으로 나갈 돈)
//   차액     = 실행 예산 − 예상 최종 원가 (음수 = 예산 초과). 예산 줄이 있는 프로젝트에서 예산에 없는 공사 구분은 전부 초과.
import { agencyOf, rowsOfPayment } from './laborPay.ts'
import type { BudgetLine, Payment } from './types.ts'

export interface BudgetActualRow {
  key: string
  category: string
  /** 업체 이름들 (예산 줄 + 결제) */
  payees: string[]
  contract: number | null
  budget: number | null
  committed: number
  actual: number
  remain: number
  forecast: number
  /** 실행 예산 − 예상 최종 원가 (비교할 예산이 없으면 null) */
  variance: number | null
  over: boolean
}

export interface BudgetActual {
  rows: BudgetActualRow[]
  total: Omit<BudgetActualRow, 'key' | 'category' | 'payees'>
  /** 예산 줄이 하나라도 있는지 */
  hasBudget: boolean
}

const catKey = (s: string | null | undefined) => (s ?? '').replace(/\s/g, '')

const isCost = (p: Payment) => p.direction === '지급' && p.status !== '취소'
const isDone = (p: Payment) => !p.is_estimate && p.status === '완료'

/** 비용 한 건의 금액 (공급가). 인력사무소 대행은 사람들 입금액 합 — 명세가 비어 있거나 이미 완료된 결제는 대장의 결제 금액 그대로 */
export function costAmount(p: Payment): number {
  const a = agencyOf(p)
  if (a && a.workers.length && !isDone(p)) return rowsOfPayment(p).reduce((n, r) => n + r.amount, 0)
  return p.amount - (p.vat ?? 0)
}

/** payments · lines 는 그 프로젝트 것만 (취소는 빼고 · 완료가 아닌 결제와 예상 비용은 약정) */
export function budgetActual(lines: BudgetLine[], payments: Payment[]): BudgetActual {
  const hasBudget = lines.length > 0
  type G = { key: string; category: string; lines: BudgetLine[]; pays: Payment[] }
  const groups = new Map<string, G>()
  const group = (key: string, category: string) => {
    let g = groups.get(key)
    if (!g) groups.set(key, (g = { key, category, lines: [], pays: [] }))
    return g
  }
  for (const l of [...lines].sort((a, b) => a.sort_order - b.sort_order)) group(catKey(l.category) || '미분류', l.category?.trim() || '미분류').lines.push(l)
  const lineCat = new Map(lines.map(l => [l.id, catKey(l.category) || '미분류']))
  for (const p of payments) {
    if (!isCost(p)) continue
    const k = (p.budget_line_id && lineCat.get(p.budget_line_id)) || catKey(p.category) || '미분류'
    group(k, p.category?.trim() || '미분류').pays.push(p)
  }
  const rows: BudgetActualRow[] = []
  for (const g of groups.values()) {
    const contracts = g.lines.map(l => l.contract_amount).filter((n): n is number => n != null)
    const contract = contracts.length ? contracts.reduce((a, b) => a + b, 0) : null
    const budget = g.lines.length ? g.lines.reduce((n, l) => n + (l.budget_amount || 0), 0) : null
    let actual = 0
    let committed = 0
    // 예산 줄마다 나간 돈 + 나갈 돈 (어느 줄에도 못 붙인 결제는 unassigned)
    const spend = new Map<string, number>(g.lines.map(l => [l.id, 0]))
    let unassigned = 0
    for (const p of g.pays) {
      const v = costAmount(p)
      if (isDone(p)) actual += v
      else committed += v
      const pk = catKey(p.payee)
      const l =
        g.lines.find(x => x.id === p.budget_line_id) ??
        (pk ? g.lines.find(x => catKey(x.payee) === pk) : undefined) ??
        (g.lines.length === 1 ? g.lines[0] : undefined)
      if (l) spend.set(l.id, (spend.get(l.id) ?? 0) + v)
      else unassigned += v
    }
    if (budget == null && contract == null && actual === 0 && committed === 0) continue
    const forecast = g.lines.reduce((n, l) => n + Math.max(l.contract_amount ?? 0, spend.get(l.id) ?? 0), 0) + unassigned
    const variance = budget != null ? budget - forecast : hasBudget ? -forecast : null
    const payees = [...new Set([...g.lines.map(l => l.payee), ...g.pays.map(p => p.payee)].map(s => s?.trim()).filter((s): s is string => !!s))]
    rows.push({ key: g.key, category: g.category, payees, contract, budget, committed, actual, remain: forecast - actual, forecast, variance, over: variance != null && variance < 0 })
  }
  const add = (f: (r: BudgetActualRow) => number | null) => rows.reduce((n, r) => n + (f(r) ?? 0), 0)
  const forecast = add(r => r.forecast)
  const budget = hasBudget ? add(r => r.budget) : null
  const variance = budget != null ? budget - forecast : null
  return {
    rows,
    hasBudget,
    total: {
      contract: rows.some(r => r.contract != null) ? add(r => r.contract) : null,
      budget,
      committed: add(r => r.committed),
      actual: add(r => r.actual),
      remain: add(r => r.remain),
      forecast,
      variance,
      over: variance != null && variance < 0,
    },
  }
}

/** 업체 이름 줄임 ('가, 나 외 2') */
export function payeeLabel(payees: string[], max = 2): string {
  return payees.length > max ? `${payees.slice(0, max).join(', ')} 외 ${payees.length - max}` : payees.join(', ')
}
