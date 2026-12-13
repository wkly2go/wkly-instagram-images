/** 업체별 결제 표의 '계약' 금액 (2026-12-11 대표 '계약금과 잔금 표시가 잘못됐어')
 *  - 매출: 발주처가 한 곳이면 프로젝트 매출 계약(부가세 별도) · 여러 곳이면 그 발주처에 잡힌 입금 합계(공급가)
 *          — 예전엔 발주처마다 프로젝트 전체 계약을 되풀이해 합계가 곱절로 나오고 다 받은 곳에도 잔금이 남았음
 *  - 매입: 실행 예산 줄의 계약(부가세 포함) · 없으면 그 업체에 잡힌 결제 합계
 *  받은 · 준 돈(paid)과 같은 기준이라 잔금 = 계약 − paid 가 맞아떨어짐 */
export type ContractItem = { amount: number; vat?: number | null }

export function ownTotal(dir: '수금' | '지급', items: ContractItem[]): number {
  return items.reduce((n, p) => n + (dir === '수금' ? p.amount - (p.vat ?? 0) : p.amount), 0)
}

/** 부가세 포함 금액 → 저장하는 공급가 (실행 예산 줄의 계약은 공급가로 저장) */
export const supplyFromIncl = (incl: number) => Math.round(incl / 1.1)

/** 저장된 공급가 → 화면의 부가세 포함 계약 금액.
 *  600,000 을 적으면 공급가 545,455 로 저장되는데, 그냥 × 1.1 하면 600,000.5 → 600,001 이 되어 잔금이 1원 남았음
 *  (2026-12-13 대표 '1원이 남는 이유는 뭐야 수정해'). 같은 공급가로 저장되는 금액(±1원) 가운데
 *  ① 실제 주고받은 결제 합계와 같은 것 ② 끝자리 0 이 많은 것(사람이 적은 금액) ③ × 1.1 에 가까운 것 순으로 고름 */
export function inclFromSupply(supply: number, paidTotal?: number): number {
  const base = Math.round(supply * 1.1)
  const fits = [base - 1, base, base + 1].filter(n => supplyFromIncl(n) === supply)
  if (!fits.length) return base
  if (paidTotal != null && fits.includes(paidTotal)) return paidTotal
  const zeros = (n: number) => { let z = 0; while (n !== 0 && n % 10 === 0) { n /= 10; z++ } return z }
  return [...fits].sort((x, y) => zeros(y) - zeros(x) || Math.abs(x - supply * 1.1) - Math.abs(y - supply * 1.1))[0]
}

export function vendorContract(o: { dir: '수금' | '지급'; salesVendors: number; projectContract: number | null | undefined; lineContract: number | null | undefined; items: ContractItem[] }): number | null {
  const own = ownTotal(o.dir, o.items)
  if (o.dir === '수금') {
    if (o.salesVendors <= 1 && o.projectContract) return o.projectContract
    return own > 0 ? own : null
  }
  if (o.lineContract != null) return inclFromSupply(o.lineContract, own)
  return own > 0 ? own : null
}
