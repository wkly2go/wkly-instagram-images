// 자금 계획 '가정해 보기' — 받을 돈 한 건을 며칠 미루거나, 한 번 나갈 돈을 더했을 때 30 · 60 · 90일 뒤 잔액
//  - 계산은 자금 계획과 같은 함수(acctCash cashBuckets)로 — 여기서는 들고 나는 돈 목록만 바꿈
//  - 아무것도 저장하지 않는다 (화면에서만 보는 값)
import { cashBuckets, type CashBucket, type Flow } from './acctCash.ts'
import { addDays } from './date.ts'

export type CashScenario = {
  /** 미룰 받을 돈 — flows 안의 자리(index) · 며칠 */
  shift?: { index: number; days: number } | null
  /** 한 번 나갈 돈 */
  extra?: { date: string; amount: number; label?: string } | null
}

export type ScenarioRow = {
  label: string
  to: string
  /** 기대 (거래처 평균 지연을 넣은 값) */
  baseExp: number
  scenExp: number
  diffExp: number
  /** 늦으면 (낮은 값) */
  baseLow: number
  scenLow: number
  diffLow: number
}

export type ScenarioResult = {
  rows: ScenarioRow[]
  /** 가정이 하나라도 들어갔는지 */
  changed: boolean
  /** 미룬 받을 돈이 실제로 들어갔는지 */
  shiftApplied: boolean
  /** 더한 나갈 돈이 90일 안에 들어갔는지 */
  extraApplied: boolean
  /** 계산에 못 넣은 까닭 (화면에 그대로 보여 줌) */
  notes: string[]
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const push = (d: string | null, days: number) => (d ? addDays(d, days) : null)

/** 미룰 수 있는 받을 돈 (flows 안의 자리와 함께) — 90일 안에 들어올 날짜가 하나라도 있는 것만 */
export function shiftable(flows: Flow[]): { index: number; flow: Flow }[] {
  return flows.map((flow, index) => ({ index, flow })).filter(x => x.flow.kind === '받을 돈' && !!(x.flow.exp ?? x.flow.high ?? x.flow.low))
}

/** 가정을 넣은 들고 나는 돈 목록 (원래 목록은 그대로 둠) */
export function scenarioFlows(flows: Flow[], sc: CashScenario, today: string): { flows: Flow[]; shiftApplied: boolean; extraApplied: boolean; notes: string[] } {
  const notes: string[] = []
  let next = flows
  let shiftApplied = false
  let extraApplied = false
  const sh = sc.shift
  if (sh && Number.isFinite(sh.days) && Math.round(sh.days) > 0) {
    const days = Math.round(sh.days)
    const f = flows[sh.index]
    if (!f || f.kind !== '받을 돈') notes.push('미룰 받을 돈을 골라 주세요.')
    else {
      next = flows.map((x, i) => (i === sh.index ? { ...x, low: push(x.low, days), exp: push(x.exp, days), high: push(x.high, days), note: `가정: ${days}일 미룸` } : x))
      shiftApplied = true
    }
  }
  const ex = sc.extra
  if (ex && Number.isFinite(ex.amount) && Math.round(ex.amount) > 0) {
    const amount = Math.round(ex.amount)
    if (!DATE_RE.test(ex.date)) notes.push('나갈 날짜를 넣어 주세요.')
    else if (ex.date <= today) notes.push('나갈 날짜는 내일부터 넣을 수 있습니다.')
    else if (ex.date > addDays(today, 90)) notes.push('나갈 날짜가 90일 밖이라 표에는 안 들어갑니다.')
    else {
      next = [...next, { kind: '낼 돈', label: ex.label?.trim() || '가정 지출', who: '', amount, date: ex.date, low: ex.date, exp: ex.date, high: ex.date, source: '결제 대장', overdue: false, note: '가정: 한 번 나갈 돈' }]
      extraApplied = true
    }
  }
  return { flows: next, shiftApplied, extraApplied, notes }
}

const rowOf = (b: CashBucket, s: CashBucket): ScenarioRow => ({ label: b.label, to: b.to, baseExp: b.endExp, scenExp: s.endExp, diffExp: s.endExp - b.endExp, baseLow: b.endLow, scenLow: s.endLow, diffLow: s.endLow - b.endLow })

/** 기준 · 가정 · 차이 — 30 · 60 · 90일 뒤 잔액 */
export function cashScenario(input: { today: string; opening: number; flows: Flow[]; vat?: { expected: number; high: number } | null; scenario: CashScenario }): ScenarioResult {
  const { today, opening, flows, vat } = input
  const base = cashBuckets({ today, opening, flows, vat })
  const sc = scenarioFlows(flows, input.scenario, today)
  const scen = cashBuckets({ today, opening, flows: sc.flows, vat })
  return { rows: base.map((b, i) => rowOf(b, scen[i])), changed: sc.shiftApplied || sc.extraApplied, shiftApplied: sc.shiftApplied, extraApplied: sc.extraApplied, notes: sc.notes }
}
