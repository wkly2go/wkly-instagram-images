/** 업체별 결제 표의 '계약' 금액 (2026-12-11 대표 '계약금과 잔금 표시가 잘못됐어')
 *  - 매출: 발주처가 한 곳이면 프로젝트 매출 계약(부가세 별도) · 여러 곳이면 그 발주처에 잡힌 입금 합계(공급가)
 *          — 예전엔 발주처마다 프로젝트 전체 계약을 되풀이해 합계가 곱절로 나오고 다 받은 곳에도 잔금이 남았음
 *  - 매입: 실행 예산 줄의 계약(부가세 포함) · 없으면 그 업체에 잡힌 결제 합계
 *  받은 · 준 돈(paid)과 같은 기준이라 잔금 = 계약 − paid 가 맞아떨어짐 */
export type ContractItem = { amount: number; vat?: number | null }

export function ownTotal(dir: '수금' | '지급', items: ContractItem[]): number {
  return items.reduce((n, p) => n + (dir === '수금' ? p.amount - (p.vat ?? 0) : p.amount), 0)
}

export function vendorContract(o: { dir: '수금' | '지급'; salesVendors: number; projectContract: number | null | undefined; lineContract: number | null | undefined; items: ContractItem[] }): number | null {
  const own = ownTotal(o.dir, o.items)
  if (o.dir === '수금') {
    if (o.salesVendors <= 1 && o.projectContract) return o.projectContract
    return own > 0 ? own : null
  }
  if (o.lineContract != null) return Math.round(o.lineContract * 1.1)
  return own > 0 ? own : null
}
