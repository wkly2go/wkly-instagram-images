// 금액 자동 대조 (2026-12-31) — 계약 금액을 확정 견적 · 수금 회차 · 받은 돈 · 세금계산서와 견줘 다른 것만 알림. 계산만 · AI 없음 · 저장은 사람이 누를 때만.
//  모두 공급가(부가세 별도). 모르는 값은 0 으로 보지 않고 견주지 않는다
import type { Payment, Project, TaxInvoice } from './types'
import { companyOfProject, type CompanyKey } from './company.ts'
import { isOpsProject } from './monthlyPay.ts'
import { confirmedQuoteTotal, type DocVersion } from './submitDocs.ts'

/** ten 약 10배 · vat 부가세가 섞임 · over 계약보다 더 받음(발행함) · diff 다름 · none 계약 금액 없음(조용히) */
export type MoneySeverity = 'ten' | 'vat' | 'over' | 'diff' | 'none'
export interface MoneyFinding {
  severity: MoneySeverity
  contract: number | null
  /** 견준 값의 이름과 금액 (공급가) */
  label: string
  other: number
  why: string
  /** 눌러서 계약 금액을 바꾸는 단추 — 어느 쪽이 맞는지 알 수 없으면 null */
  fix: { label: string; amount: number } | null
}
type CheckProject = Pick<Project, 'code' | 'status'>
export interface MoneyInput {
  project: CheckProject
  contract: number | null | undefined
  payments: readonly Payment[]
  quotes?: readonly DocVersion[]
  invoices?: readonly TaxInvoice[]
}

const NO_VAT = '부가세 칸이 빈 회차가 있습니다.'
/** 부가세 칸이 빈 회차 (공급가인지 부가세를 더한 금액인지 알 수 없음) */
const vatBlank = (rows: readonly Payment[]) => rows.some(p => p.amount !== 0 && !p.vat)
const RANK: Record<MoneySeverity, number> = { ten: 0, vat: 1, over: 2, diff: 3, none: 4 }
const WHY: Record<MoneySeverity, string> = {
  ten: '약 10배 차이입니다. 0이 하나 더 있거나 빠진 것 같습니다.',
  vat: '부가세가 섞인 것 같습니다.',
  over: '계약보다 많습니다.',
  diff: '계약과 다릅니다.',
  none: '계약 금액 없음',
}
/** 끝자리를 자르거나 부가세를 반올림한 차이는 같은 금액으로 (1,000 까지 · 작은 계약은 0.5%) */
const tol = (n: number) => Math.max(10, Math.min(1000, Math.abs(n) * 0.005))
const same = (a: number, b: number) => Math.abs(a - b) <= tol(b)

const supply = (p: Payment) => p.amount - (p.vat ?? 0)
const sum = (list: readonly Payment[]) => list.reduce((n, p) => n + supply(p), 0)
/** 살아 있는 수금 줄 (취소 · 예상 제외) */
export const inflowOf = (payments: readonly Payment[]) => payments.filter(p => p.direction === '수금' && !p.is_estimate && p.status !== '취소')

/** 확정 견적 합계 — 확정이 없거나 금액을 모르는 확정이 섞여 있으면 null */
export function quoteSum(quotes: readonly DocVersion[] | undefined): number | null {
  const ok = (quotes ?? []).filter(q => q.kind === '견적서' && q.status === '확정')
  if (!ok.length || ok.some(q => q.amount_supply == null)) return null
  return confirmedQuoteTotal(ok) || null
}

/** 두 금액의 다른 모양 — 같으면 null */
function gap(other: number, contract: number): 'ten' | 'vat' | 'diff' | null {
  if (same(other, contract)) return null
  const r = other / contract
  if ((r >= 9 && r <= 11.5) || (r >= 1 / 11.5 && r <= 1 / 9)) return 'ten'
  return same(other, contract * 1.1) || same(other * 1.1, contract) ? 'vat' : 'diff'
}

/** 프로젝트 하나 — 견줄 것이 없는 상태(NIC · 보류)와 매달 받는 경영업무는 보지 않는다 */
export function moneyFindings({ project, contract, payments, quotes, invoices }: MoneyInput): MoneyFinding[] {
  if (project.status === 'NIC' || project.status === '보류' || isOpsProject(project.code)) return []
  const rows = inflowOf(payments)
  const total = sum(rows)
  // 회차가 다 적혔는지: 완료 프로젝트 · 일시불 · 잔금까지 두 줄 이상 — 선금만(잔금만) 적은 현장을 '모자람'으로 알리지 않게
  const has = (re: RegExp) => rows.some(p => re.test(p.stage ?? ''))
  const whole = rows.length > 0 && (project.status === '완료' || has(/일시불/) || (rows.length > 1 && has(/잔금/)))
  const quote = quoteSum(quotes)
  if (!contract) {
    const known = quote ?? (whole && total > 0 ? total : null)
    if (known == null) return []
    const label = quote != null ? '확정 견적' : '회차 합'
    const unsure = quote == null && vatBlank(rows)
    return [{ severity: 'none', contract: null, label, other: known, why: unsure ? `${WHY.none} · ${NO_VAT}` : WHY.none, fix: unsure ? null : { label: `${label}으로 넣기`, amount: known } }]
  }
  const out: MoneyFinding[] = []
  const add = (severity: MoneySeverity, label: string, other: number, fix: MoneyFinding['fix'] = null) => out.push({ severity, contract, label, other, why: WHY[severity], fix })

  const extra = sum(rows.filter(p => (p.stage ?? '').includes('추가')))
  const got = sum(rows.filter(p => p.status === '완료'))
  const g = total > 0 ? gap(total, contract) : null
  const kind = whole || total > contract || g === 'vat' ? g : null
  // 부가세 칸이 빈 회차가 있으면 틀린 쪽은 회차일 수 있어 계약을 바꾸는 단추를 주지 않는다
  const mixed = total > contract && vatBlank(rows)
  const byRows = mixed ? null : { label: '회차 합으로 바꾸기', amount: total }
  if (kind === 'ten' || kind === 'vat') {
    add(kind, '회차 합', total, byRows)
  } else if (got - extra > contract && !same(got - extra, contract)) add('over', '받은 돈', got, byRows && !same(got, total) ? { ...byRows, label: `회차 합 ${total.toLocaleString('ko-KR')}으로 바꾸기` } : byRows) // 줄에 보이는 금액과 다르면 바뀔 금액을 단추에
  else if (kind) add('diff', '회차 합', total, byRows)
  if (mixed && out[0]) out[0].why += ` ${NO_VAT}`
  else if (kind === 'diff' && extra > 0 && out[0]?.severity === 'diff' && same(total - extra, contract)) out[0].why = '추가 회차가 계약 금액에 들어 있지 않습니다.'

  if (quote != null) {
    const q = gap(quote, contract)
    // 회차 합과 같은 금액이면 한 줄로
    if (q && out[0] && same(quote, total)) out[0].label = out[0].severity === 'over' ? out[0].label : '회차 합 · 확정 견적'
    else if (q) add(q, '확정 견적', quote, q === 'vat' && quote > contract ? null : { label: '확정 견적으로 바꾸기', amount: quote })
  }
  const billed = (invoices ?? []).filter(x => x.direction === '매출').reduce((n, x) => n + x.supply, 0)
  if (billed > contract && !same(billed, contract) && !out.some(f => same(billed, f.other))) add(gap(billed, contract) === 'ten' ? 'ten' : 'over', '세금계산서', billed)
  return out.sort((a, b) => RANK[a.severity] - RANK[b.severity])
}

export interface MoneyRow<P> { project: P; findings: MoneyFinding[] }
/** 회사마다 '금액 확인 필요' 목록 — 급한 것(ten · vat · over) 먼저, 그다음 차이가 큰 것 · 계약 금액 없음은 넣지 않음 */
export function moneyCheckList<P extends CheckProject & Pick<Project, 'id' | 'division' | 'name'>>(
  projects: readonly P[],
  d: { finances: readonly { project_id: string; contract_amount: number | null }[]; payments: readonly Payment[]; quotes?: readonly DocVersion[]; invoices?: readonly TaxInvoice[] },
): { company: CompanyKey | null; rows: MoneyRow<P>[] }[] {
  const group = <T extends { project_id: string | null }>(list: readonly T[] | undefined) => {
    const m = new Map<string, T[]>()
    for (const x of list ?? []) if (x.project_id) m.set(x.project_id, [...(m.get(x.project_id) ?? []), x])
    return m
  }
  const [pay, quo, inv] = [group(d.payments), group(d.quotes), group(d.invoices)]
  const fin = new Map(d.finances.map(f => [f.project_id, f.contract_amount]))
  const rows = projects
    .map(project => ({ project, findings: moneyFindings({ project, contract: fin.get(project.id), payments: pay.get(project.id) ?? [], quotes: quo.get(project.id), invoices: inv.get(project.id) }).filter(f => f.severity !== 'none') }))
    .filter(r => r.findings.length)
  const size = (r: MoneyRow<P>) => Math.abs(r.findings[0].other - (r.findings[0].contract ?? 0))
  rows.sort((a, b) => RANK[a.findings[0].severity] - RANK[b.findings[0].severity] || size(b) - size(a))
  return ([...(['AR', 'TW'] as const), null] as const).map(company => ({ company, rows: rows.filter(r => companyOfProject(r.project) === company) })).filter(g => g.rows.length)
}

export interface CompanySlice<P> { projects: P[]; payments: Payment[] }
/** 두 회사를 나눔 — 더한 금액을 만들지 않게 화면은 이 결과만 쓴다. 회사를 모르는 프로젝트와 프로젝트 없는 결제는 none(건수만 보임) */
export function byCompany<P extends Pick<Project, 'id' | 'code' | 'division'>>(projects: readonly P[], payments: readonly Payment[]): Record<CompanyKey | 'none', CompanySlice<P>> {
  const out: Record<CompanyKey | 'none', CompanySlice<P>> = { AR: { projects: [], payments: [] }, TW: { projects: [], payments: [] }, none: { projects: [], payments: [] } }
  const where = new Map<string, CompanyKey | 'none'>()
  for (const p of projects) {
    const c = companyOfProject(p) ?? 'none'
    where.set(p.id, c)
    out[c].projects.push(p)
  }
  for (const p of payments) out[(p.project_id && where.get(p.project_id)) || 'none'].payments.push(p)
  return out
}
