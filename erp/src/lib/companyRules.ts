// 회사 자료실 순수 규칙 (시험 tests/company.test.ts) — 화면 · 저장 쪽은 companyApi.ts
export const COMPANIES = ['공통', '아트리어', '더위클리'] as const
export type CompanyName = typeof COMPANIES[number]
export const CYCLES = ['월', '연', '기타'] as const
export const DOC_KINDS = ['자료', '양식'] as const
export type DocKind = typeof DOC_KINDS[number]
/** 분류 고르기에 먼저 보이는 이름 (직접 적어도 됨) */
export const DOC_CATEGORIES: Record<DocKind, string[]> = {
  자료: ['사업자등록증', '통장 사본', '회사 소개서', '포트폴리오', '인증 · 확인서', '로고 · 브랜드', '계약서', '기타'],
  양식: ['견적서', '계약서', '제안서', '발주서', '보고서', '인사 · 근태', '공문 · 메일', '기타'],
}
export const MAX_FILE = 50 * 1024 * 1024

export interface CompanySub {
  id: string; name: string; company: CompanyName; plan: string; amount: number; currency: 'KRW' | 'USD'; cycle: typeof CYCLES[number]
  renew_on: string | null; account: string; pay_with: string; used_by: string; url: string; memo: string; active: boolean; updated_at: string
  /** 아래는 자동 갱신(서버)이 적는 칸 — 화면은 읽기만 */
  last_paid_on?: string | null; last_paid_amount?: number | null; last_paid_currency?: 'KRW' | 'USD' | null
  renew_source?: '직접' | '메일' | '계산'; ends_on?: string | null; check_note?: string; merged_into?: string | null
}
export type CompanySubInput = Pick<CompanySub, 'name' | 'company' | 'plan' | 'amount' | 'currency' | 'cycle' | 'renew_on' | 'account' | 'pay_with' | 'used_by' | 'url' | 'memo' | 'active'>
export interface CompanyDoc {
  id: string; kind: DocKind; category: string; company: CompanyName; title: string; note: string
  file_path: string; file_name: string; file_size: number; mime: string; admin_only: boolean; created_by: string | null; created_at: string
  drive_file_id?: string | null; drive_url?: string | null
}
export interface CompanyDocInput { kind: DocKind; category: string; company: CompanyName; title: string; note: string; admin_only: boolean }


/** 오늘부터 갱신일까지 남은 날 (지났으면 음수) */
export function daysLeft(renewOn: string | null, today: string): number | null {
  if (!renewOn) return null
  return Math.round((Date.parse(`${renewOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000)
}
/** 한 달 기준 합계 — 통화별로 따로 (환율로 섞지 않음). 연 구독은 12로 나눔, '기타'는 빼고 건수만 */
export function monthlyTotals(subs: readonly CompanySub[]): { KRW: number; USD: number; yearlyKRW: number; yearlyUSD: number; active: number; other: number } {
  const t = { KRW: 0, USD: 0, yearlyKRW: 0, yearlyUSD: 0, active: 0, other: 0 }
  for (const s of subs) {
    if (!s.active) continue
    t.active++
    if (s.cycle === '기타') { t.other++; continue }
    const month = s.cycle === '연' ? s.amount / 12 : s.amount
    t[s.currency] += month
    t[s.currency === 'KRW' ? 'yearlyKRW' : 'yearlyUSD'] += month * 12
  }
  return t
}
export const money = (n: number, currency: 'KRW' | 'USD') =>
  currency === 'KRW' ? `${Math.round(n).toLocaleString('ko-KR')}원` : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const fileSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`)
/** 보관함 경로: 한글 이름은 넣지 않고 확장자만 남김 */
export function docPath(adminOnly: boolean, fileName: string, rand = Math.random().toString(36).slice(2, 10), at = Date.now()): string {
  const ext = (/\.([A-Za-z0-9]{1,8})$/.exec(fileName)?.[1] ?? 'bin').toLowerCase()
  return `${adminOnly ? 'admin' : 'team'}/${at}-${rand}.${ext}`
}
/** 넣기 전 확인 — 문제가 있으면 그 이유 */
export function subProblem(v: CompanySubInput): string | null {
  if (!v.name.trim()) return '프로그램 이름을 적어 주세요.'
  if (!Number.isFinite(v.amount) || v.amount < 0) return '금액을 숫자로 적어 주세요.'
  if (/비밀번호|password|passwd|pw\s*[:=]/i.test(`${v.account} ${v.memo}`)) return '비밀번호는 적지 않습니다. 계정(아이디)만 적어 주세요.'
  if (/\b(?:\d[ -]?){13,16}\b/.test(`${v.pay_with} ${v.memo}`)) return '카드 번호 전체는 적지 않습니다. 끝 네 자리만 적어 주세요.'
  return null
}
export function docsFilter(docs: readonly CompanyDoc[], f: { kind: DocKind | '전체'; company: CompanyName | '전체'; q: string }): CompanyDoc[] {
  const q = f.q.trim().toLowerCase()
  return docs.filter(d => (f.kind === '전체' || d.kind === f.kind) && (f.company === '전체' || d.company === f.company)
    && (!q || `${d.title} ${d.category} ${d.file_name} ${d.note}`.toLowerCase().includes(q)))
}


/** 드라이브에도 저장할 자료인가 — '관리자만 보기'는 보관함에만 (드라이브는 팀원 화면이 회사 계정으로 읽을 수 있음) */
export const driveWanted = (d: Pick<CompanyDoc, 'admin_only' | 'drive_file_id'>): boolean => !d.admin_only && !d.drive_file_id
