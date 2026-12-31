// 계약 뒤 준비 (2026-12-31) — 매출 계약 금액 → 받을 회차 → 세금계산서 할 일. 계산만 · AI 없음 · 저장은 사람이 누를 때만
//  회차 이름과 부가세는 결제 대장(PayGroups · PaymentForm)과 같은 뜻: amount = 부가세 포함 · vat 따로 · 공급가 합 = 매출 계약 금액(부가세 별도)
import { inflowOf, quoteSum } from './moneyCheck.ts'
import { isOpsProject } from './monthlyPay.ts'
import type { DocVersion } from './submitDocs'
import type { Payment, Project, Task } from './types'

export interface ReceiptRow { stage: string; amount: number; vat: number; due_date: string | null }
export interface AfterContractApi {
  /** 받을 회차와 세금계산서 할 일을 한 번에 (회차가 이미 있거나 계약 금액이 화면과 다르면 거절) → 만든 회차 수 */
  createReceipts(projectId: string, contract: number, rows: ReceiptRow[]): Promise<number>
  /** 아직 끊지 않은 회차 가운데 할 일이 없는 것만 → 만든 수 */
  addInvoiceTasks(projectId: string): Promise<number>
}

/** 화면에서 고르는 나누기 (선금 · 중도금 · 잔금) */
export const SPLITS: readonly number[][] = [[30, 40, 30], [50, 50], [100]]
export const MAX_PARTS = 12

/** 회차 이름 — PayGroups.stageLabel 과 같은 말 (시험이 확인) */
export const partLabel = (i: number, n: number): string => (n <= 1 ? '일시불' : i === 0 ? '계약금' : i === n - 1 ? '잔금' : n === 3 ? '중도금' : `중도금 ${i}차`)

/** '30, 40, 30' · '30/40/30' → 숫자. 합이 100 이 아니거나 이상하면 까닭 */
export function readRatio(text: string): { ratio: number[]; problem: string | null } {
  const ratio = text.split(/[\s,/·%]+/).filter(Boolean).map(Number)
  if (!ratio.length) return { ratio: [], problem: '비율을 적어 주세요. 예: 30, 40, 30' }
  if (ratio.some(n => !Number.isFinite(n) || n <= 0 || Math.round(n * 10) !== n * 10)) return { ratio: [], problem: '비율은 0보다 큰 숫자로 적어 주세요.' }
  if (ratio.length > MAX_PARTS) return { ratio: [], problem: `회차는 ${MAX_PARTS}개까지 나눌 수 있습니다.` }
  const sum = Math.round(ratio.reduce((a, b) => a + b, 0) * 10) / 10
  return sum === 100 ? { ratio, problem: null } : { ratio: [], problem: `비율의 합이 ${sum}% 입니다. 100% 로 맞춰 주세요.` }
}

/** 공급가를 비율로 나눔 — 끝전은 마지막 회차가 받아 공급가 · 부가세 합이 계약과 꼭 같음 */
export function splitReceipts(contract: number, ratio: readonly number[], due: readonly (string | null)[] = []): ReceiptRow[] {
  const vatAll = Math.round(contract / 10)
  let left = contract, vatLeft = vatAll
  return ratio.map((r, i) => {
    const last = i === ratio.length - 1
    const supply = last ? left : Math.round((contract * r) / 100)
    const vat = last ? vatLeft : Math.min(vatLeft, Math.round(supply / 10))
    left -= supply
    vatLeft -= vat
    return { stage: `${partLabel(i, ratio.length)} · ${r}%`, amount: supply + vat, vat, due_date: due[i] || null }
  })
}

/** 세금계산서 할 일이 있어야 하는 회차 — DB private.invoice_tasks 와 같은 조건 */
export const invoiceDue = (payments: readonly Payment[]): Payment[] => inflowOf(payments).filter(p => p.amount > 0 && p.status !== '완료' && p.tax_invoice === '미발행')

export interface AfterState { amount: boolean; receipts: boolean; invoices: boolean; /** 할 일이 없는 회차 수 */ missing: number }
export function afterState(contract: number | null, payments: readonly Payment[], tasks: readonly Pick<Task, 'origin_ref'>[]): AfterState {
  const receipts = inflowOf(payments).length > 0
  const have = new Set(tasks.map(t => t.origin_ref))
  const missing = invoiceDue(payments).filter(p => !have.has(`invoice:${p.id}`)).length
  return { amount: !!contract, receipts, invoices: receipts && !missing, missing }
}
export const afterDone = (s: AfterState): boolean => s.amount && s.receipts && s.invoices

/** 계약 뒤 준비를 보일 프로젝트 — 끝났거나 멈춘 것 · 매달 정기 업무는 아님 */
export const afterWanted = (p: Pick<Project, 'status' | 'code'>): boolean => !['완료', 'NIC', '보류'].includes(p.status) && !isOpsProject(p.code)

/** 매출 계약 금액으로 넣을 만한 금액 (공급가) — 확정 견적 합 · 하나뿐인 확정 계약서. 사람이 보고 누를 때만 넣음 */
export function amountChoices(docs: readonly DocVersion[]): { label: string; amount: number }[] {
  const quote = quoteSum(docs)
  const deals = docs.filter(d => d.kind === '계약서' && d.status === '확정' && d.is_latest)
  const deal = deals.length === 1 ? deals[0].amount_supply : null
  return [...(deal ? [{ label: '확정 계약서', amount: deal }] : []), ...(quote && quote !== deal ? [{ label: '확정 견적', amount: quote }] : [])]
}
