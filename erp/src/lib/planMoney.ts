// 경영 계획 2단계 계산 (2027-01-02) — 매출 달성 · 수금 예정 · 계획 항목. 서버 plan_money 가 관리자에게만 준 집계로 셈한다 · AI 없음
//  매출 = 세금계산서 공급가(부가세 별도). 합산은 두 회사 사이 하도급을 뺀 것(대표 2027-01-02 '하도급 15억 포함' — 이 화면의 합산만, 다른 화면은 여전히 회사별로만)
//  그해 계산서가 한 장도 없는 회사는 0 이 아니라 '확인 안 됨'
export type Co = 'AR' | 'TW'
export type ItemKind = '아이템' | '신사업' | '인허가' | '투자' | '결정'
export const ITEM_KINDS: ItemKind[] = ['아이템', '신사업', '인허가', '투자', '결정']
export const ADMIN_KINDS: ItemKind[] = ['투자', '결정']
export const STAGES: Record<ItemKind, string[]> = {
  아이템: ['구상', '검증', '시험', '판매', '멈춤'], 신사업: ['구상', '검증', '시험', '판매', '멈춤'], 인허가: ['예정', '진행', '완료', '멈춤'],
  투자: ['준비', '접촉', '미팅', '조건 협의', '계약', '납입', '멈춤'], 결정: ['대기', '결정함'],
}
export interface PlanItem { id: string; kind: ItemKind; company: Co | null; title: string; stage: string; start_on: string | null; due_on: string | null; owner_id: string | null; project_id: string | null; blocked: string | null; note: string | null; amount: number | null; /** 켜면 투자 · 결정이 아니어도 관리자만 */ admin_only: boolean; updated_at: string }
export type PlanItemDraft = Omit<PlanItem, 'id' | 'updated_at'>
export const itemDone = (i: Pick<PlanItem, 'stage'>) => ['판매', '완료', '납입', '결정함'].includes(i.stage)
export const itemStopped = (i: Pick<PlanItem, 'stage'>) => i.stage === '멈춤'
/** 저장하기 전에 걸리는 것 (DB 제약과 같은 규칙) */
export function itemProblem(d: PlanItemDraft): string | null {
  if (!d.title.trim()) return '제목을 적어 주세요.'
  if (d.title.trim().length > 120) return '제목은 120자까지 적을 수 있습니다.'
  if (!STAGES[d.kind].includes(d.stage)) return '단계를 골라 주세요.'
  if (d.start_on && d.due_on && d.start_on > d.due_on) return '마감일이 시작일보다 빠릅니다.'
  if ((d.blocked ?? '').length > 300 || (d.note ?? '').length > 500) return '글이 너무 깁니다.'
  return d.amount != null && d.kind !== '투자' ? '금액은 투자 항목에만 적습니다.' : null
}

export interface PlanMoney {
  year: number
  sales: { co: Co; m: number; sum: number; inner: number }[]
  files: { co: Co; n: number; last: string | null; put: string | null }[]
  paid: { co: Co | null; m: number; sum: number; n: number }[]
  deals: { co: Co | null; m: number; n: number; sum: number; blank: number }[]
  open: { co: Co | null; dir: '수금' | '지급'; due: string | null; n: number; sum: number }[]
}
export interface PlanGoals { wkly_revenue_krw?: number; arterior_revenue_krw?: number; inner_revenue_krw?: number; wkly_quarters?: number[]; arterior_quarters?: number[]; inner_quarters?: number[]; /** 관리자가 분기 배분을 저장했는지 — 아니면 '제안' */ quarters_set?: boolean }

const add = (list: readonly number[]) => list.reduce((a, b) => a + b, 0)
/** 한 해 목표를 네 분기로: 적어 둔 배분이 합계와 맞을 때만, 아니면 똑같이 나눔 */
export function quartersOf(total: number | undefined, q: number[] | undefined): number[] | null {
  if (total == null) return null
  return q?.length === 4 && add(q) === total ? q : Array(4).fill(total / 4)
}
/** 그 달 끝까지의 목표 (분기 안에서는 석 달에 똑같이) */
export function goalUntil(quarters: number[] | null, month: number): number | null {
  if (!quarters) return null
  const q = Math.floor((month - 1) / 3)
  return add(quarters.slice(0, q)) + (quarters[q] * (((month - 1) % 3) + 1)) / 3
}

export interface MoneyRow { key: Co | 'ALL'; /** 기간 목표 · 매출 · 비율 */ goal: number | null; sales: number | null; rate: number | null; paid: number | null; dealN: number | null; dealSum: number | null; dealBlank: number; last: string | null; quarters: { goal: number | null; sales: number | null }[] }
/** from ~ to 달(1~12)의 회사별 줄과 합산 줄 */
export function moneyRows(m: PlanMoney, g: PlanGoals, from: number, to: number): MoneyRow[] {
  const inside = (x: { m: number }) => x.m >= from && x.m <= to
  const goalQ: Record<Co, number[] | null> = { TW: quartersOf(g.wkly_revenue_krw, g.wkly_quarters), AR: quartersOf(g.arterior_revenue_krw, g.arterior_quarters) }
  const innerQ = quartersOf(g.inner_revenue_krw, g.inner_quarters)
  const span = (q: number[] | null) => (q ? goalUntil(q, to)! - (from > 1 ? goalUntil(q, from - 1)! : 0) : null)
  const known = (co: Co) => !!m.files.find(f => f.co === co && f.n > 0)
  const rate = (s: number | null, goal: number | null) => (s == null || !goal ? null : s / goal)
  const rows = (['TW', 'AR'] as Co[]).map((co): MoneyRow => {
    const mine = m.sales.filter(x => x.co === co), sales = known(co) ? add(mine.filter(inside).map(x => x.sum)) : null, goal = span(goalQ[co])
    const deals = m.deals.filter(x => x.co === co && inside(x))
    return {
      key: co, goal, sales, rate: rate(sales, goal), paid: add(m.paid.filter(x => x.co === co && inside(x)).map(x => x.sum)),
      dealN: add(deals.map(x => x.n)), dealSum: add(deals.map(x => x.sum)), dealBlank: add(deals.map(x => x.blank)), last: m.files.find(f => f.co === co)?.last ?? null,
      quarters: [0, 1, 2, 3].map(q => ({ goal: goalQ[co]?.[q] ?? null, sales: known(co) ? add(mine.filter(x => Math.floor((x.m - 1) / 3) === q).map(x => x.sum)) : null })),
    }
  })
  // 합산: 두 회사 자료와 목표가 다 있을 때만. 두 회사 사이 계산서(inner)와 하도급 목표를 뺀다
  const both = (f: (r: MoneyRow) => number | null, minus: number | null): number | null => { const v = rows.map(f); return v.some(x => x == null) || minus == null ? null : add(v as number[]) - minus }
  const goal = both(r => r.goal, span(innerQ)), sales = both(r => r.sales, add(m.sales.filter(inside).map(x => x.inner)))
  return [...rows, {
    key: 'ALL', goal, sales, rate: rate(sales, goal), paid: null, dealN: null, dealSum: null, dealBlank: 0, last: null,
    quarters: [0, 1, 2, 3].map(q => ({ goal: both(r => r.quarters[q].goal, innerQ?.[q] ?? null), sales: both(r => r.quarters[q].sales, add(m.sales.filter(x => Math.floor((x.m - 1) / 3) === q).map(x => x.inner))) })),
  }]
}

export interface CashLine { key: 'late' | 'span' | 'nodate' | 'pay' | 'paylate'; label: string; n: number; sum: number; late: boolean }
/** 수금 · 지급 예정 (부가세 포함) — 지난 것은 오늘 기준, 나머지는 보는 기간 */
export function cashLines(m: PlanMoney, co: Co | null, from: string, to: string, today: string): CashLine[] {
  const pick = (dir: '수금' | '지급', f: (due: string | null) => boolean) => { const r = m.open.filter(x => x.dir === dir && (!co || x.co === co) && f(x.due)); return { n: add(r.map(x => x.n)), sum: add(r.map(x => x.sum)) } }
  const late = (d: string | null) => !!d && d < today, span = (d: string | null) => !!d && d >= today && d >= from && d <= to
  return [
    { key: 'late', label: '기한이 지난 수금', late: true, ...pick('수금', late) },
    { key: 'span', label: '이 기간 수금 예정', late: false, ...pick('수금', span) },
    { key: 'nodate', label: '날짜가 없는 수금', late: false, ...pick('수금', d => !d) },
    { key: 'paylate', label: '기한이 지난 지급', late: true, ...pick('지급', late) },
    { key: 'pay', label: '이 기간 지급 예정', late: false, ...pick('지급', span) },
  ]
}

export type PlanRates = Record<Co | 'ALL', number | null>
export interface PlanApi {
  listPlanItems(): Promise<PlanItem[]>
  savePlanItem(id: string | null, d: PlanItemDraft): Promise<void>
  removePlanItem(id: string): Promise<void>
  /** 관리자만 */
  planMoney(year: number): Promise<PlanMoney>
  /** 팀원도 봄 — 연간 달성 비율(%)만 */
  planRates(year: number): Promise<PlanRates>
  planGoals(year: number): Promise<PlanGoals>
  savePlanGoals(year: number, g: PlanGoals): Promise<void>
}
