/** 계약금(선금) · 중도금 비율 → 금액 자동 기입, 잔금 = 계약 − 선금 − 중도금 자동 계산
 *  (2026-12-17 대표 '자동으로 잔금이 계산되는 방식으로 · 계약금 퍼센트를 만들면 자동으로 기입').
 *
 *  '계약 기준'은 업체별 결제 표의 계약 칸에 보이는 숫자와 같은 기준이다.
 *  - 매출(수금): 공급가(부가세 별도) — 결제의 공급가(amount − vat)로 셈
 *  - 매입(지급): 부가세 포함 — 결제의 합계(amount)로 셈
 *  단계 칸 금액 입력은 부가세 방식(포함 · 별도 · 없음)에 따라 읽히므로, 계약 기준 금액을 그 칸에 칠 숫자로 바꿔 준다. */
import type { VatMode } from './vatMode.ts'
import { inclFromSupply, supplyFromIncl } from './vendorContract.ts'

export type Dir = '수금' | '지급'
export type StagePay = { amount: number; vat?: number | null }

/** 결제 한 건을 계약 기준 금액으로 */
export const basisOf = (dir: Dir, p: StagePay | undefined | null): number => (p ? (dir === '수금' ? p.amount - (p.vat ?? 0) : p.amount) : 0)

/** 계약의 pct% (원 단위 반올림 · 0~100 밖은 null) */
export function pctAmount(contract: number, pct: number): number | null {
  if (!(contract > 0) || !Number.isFinite(pct) || pct <= 0 || pct > 100) return null
  return Math.round((contract * pct) / 100)
}

/** 계약 기준 금액 → 그 단계 칸에 칠 숫자 (부가세 방식에 맞춰) */
export function typedFor(dir: Dir, basis: number, mode: VatMode): number {
  if (basis <= 0) return 0
  if (dir === '수금') return mode === '포함' ? inclFromSupply(basis) : basis // 계약 = 공급가
  return mode === '별도' ? supplyFromIncl(basis) : basis // 계약 = 부가세 포함
}

/** 결제가 계약의 몇 % 인지 (소수 한 자리 · 계약 없으면 null) */
export function pctOf(contract: number | null | undefined, basis: number): number | null {
  if (!contract || contract <= 0 || basis <= 0) return null
  return Math.round((basis / contract) * 1000) / 10
}

/** 잔금 = 계약 − 선금 − 중도금 (0 아래로 안 내려감) · 비율로 나눈 끝전은 잔금이 받음 */
export function balanceBasis(contract: number, others: number[]): number {
  return Math.max(0, contract - others.reduce((n, x) => n + Math.max(0, x), 0))
}

/** 잔금을 자동으로 맞출지: 계약이 실제로 정해져 있고 잔금이 아직 결제되지 않았을 때만 */
export function balanceAutoOk(o: { contractFixed: boolean; contract: number | null | undefined; balDone: boolean }): boolean {
  return o.contractFixed && !!o.contract && o.contract > 0 && !o.balDone
}
