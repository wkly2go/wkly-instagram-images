// 협력업체 기억 (순수 · 시험 tests/payee-memory.test.ts)
import type { Payment } from './types.ts'

const norm = (s: string) => s.replace(/\s|㈜|\(주\)|주식회사/g, '').toLowerCase()
/** 업체 기억의 키 — DB private.payee_key 와 같은 규칙 */
export const payeeKey = (s: string | null | undefined) => (s ? norm(s) : '')
const samePayee = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && norm(a) === norm(b)

/** 협력업체 기억 (대표 지시 2026-12-10 '계좌번호등 기본 사항들은 기억해서 자동 입력')
 *  같은 업체(띄어쓰기 · (주) · ㈜ · 주식회사 무시)의 가장 최근 결제에서 계좌 · 계약 형태 · 공사구분 · 거래처.
 *  DB 트리거(payments_fill_from_book)도 같은 규칙으로 빈 칸을 채움 — 화면은 미리 보여 주려고 같은 일을 함 */
export function payeeMemory(all: Payment[], payee: string | null | undefined, excludeId?: string): Partial<Payment> {
  if (!payee?.trim()) return {}
  const prev = all.filter(p => p.id !== excludeId && samePayee(p.payee, payee)).sort((a, b) => (b.updated_at || b.created_at).localeCompare(a.updated_at || a.created_at))
  const out: Partial<Payment> = {}
  const acc = prev.find(p => p.account_no)
  if (acc) Object.assign(out, { bank_name: acc.bank_name, account_no: acc.account_no, account_holder: acc.account_holder })
  const pay = prev.find(p => p.direction !== '수금') ?? null
  if (pay) Object.assign(out, { contract_type: pay.contract_type, category: pay.category })
  if (prev[0]?.client_id) out.client_id = prev[0].client_id
  return out
}

