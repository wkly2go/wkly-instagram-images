// 노무비 공제 자동 계산 (2026-12-21 대표 지시 '근로자사업소득 엑셀처럼 몇 가지 항목을 직접 입력하면 자동으로 공제액 계산되어 얼마 입금해야 하는지')
//  회사 양식 '[아트리어]근로자사업소득_MM월.xlsx' 사업소득대장의 수식을 그대로 옮김:
//   사업소득(3.3%) — 소득세 = ROUNDDOWN(지급액×3%, -1) · 주민세 = ROUNDDOWN(소득세×10%, -1)
//   일용근로      — 고용보험 = ROUNDDOWN(지급액×0.9%, -1)
//                    하루 소득세 = ROUNDDOWN(MAX(단가-150,000, 0)×2.7%, -1) (1,000원 미만이면 0) × 일수
//                    주민세 = ROUNDDOWN(하루 소득세×10%, -1) × 일수
//   공제 계 = 고용보험 + 소득세 + 주민세 + 기타 공제 · 지급액 = 사업소득 − 공제 계 · 입금액 = 지급액 + 잡비(식대 · 주차 등)
//  주민등록번호 · 주소는 인트라넷에 적지 않음(대화 규칙 · 주민번호 저장 금지) — 신고용 원본은 드라이브 근로자사업소득 엑셀에.
import type { Payment } from './types.ts'

export type LaborKind = '일용' | '사업'
export const LABOR_KINDS: LaborKind[] = ['일용', '사업']
/** 회사 기준: 일용으로 이만큼 넘게 일하면 사업소득으로 바꿈 (12월 양식 '*7일이상 근무 시 사업소득 전환') */
export const DAILY_SWITCH_DAYS = 7
/** 일용근로 하루 비과세 기준 */
export const DAILY_FREE = 150_000

/** 사람이 적는 값 */
export interface LaborInput {
  kind: LaborKind
  /** 근무일자 (예: 12/7-12/17 · 12월 8일) */
  dates: string
  /** 업무 (목공 · 전기 · 철거 · 일용 …) */
  job: string
  /** 일수 (사업소득은 건수 · 1) */
  days: number
  /** 단가 (하루 · 한 건) */
  rate: number
  /** 기타 공제 (지난번 공제 누락분 등) */
  other: number
  /** 식대 · 주차 · 잡비 (공제 없이 더해 줌) */
  misc: number
  /** 인력사무소 대행 (예: 일가인력 · 제일인력) — 비우면 직접 지급 */
  agency: string
}

/** 계산한 값 */
export interface LaborCalc {
  gross: number
  ins: number
  tax: number
  local: number
  deduct: number
  net: number
  /** 입금액 = 지급액 + 잡비 (결제 금액 amount 가 이 값) */
  total: number
}

export type LaborInfo = LaborInput & LaborCalc

const int = (n: unknown) => {
  const v = Math.round(Number(n))
  return Number.isFinite(v) ? v : 0
}
/** ROUNDDOWN(x × 분자/분모, -1) — 소수 오차 없이 정수로 */
const down10 = (x: number, num: number, den: number) => Math.floor((x * num) / den / 10) * 10

/** 엑셀 수식과 같은 계산 */
export function laborCalc(i: Pick<LaborInput, 'kind' | 'days' | 'rate' | 'other' | 'misc'>): LaborCalc {
  const days = Math.max(0, int(i.days))
  const rate = Math.max(0, int(i.rate))
  const gross = days * rate
  let ins = 0
  let tax = 0
  let local = 0
  if (i.kind === '사업') {
    tax = down10(gross, 3, 100)
    local = down10(tax, 10, 100)
  } else {
    ins = down10(gross, 9, 1000)
    const perDay = down10(Math.max(rate - DAILY_FREE, 0), 27, 1000)
    const dayTax = perDay < 1000 ? 0 : perDay
    tax = days * dayTax
    local = days * down10(dayTax, 10, 100)
  }
  const deduct = ins + tax + local + int(i.other)
  const net = gross - deduct
  return { gross, ins, tax, local, deduct, net, total: net + int(i.misc) }
}

export function laborInfo(i: LaborInput): LaborInfo {
  return { ...i, dates: i.dates.trim(), job: i.job.trim(), agency: i.agency.trim(), ...laborCalc(i) }
}

/** 주민등록번호처럼 보이는 글 — 저장하지 않음 */
export const RRN_RE = /\d{6}\s*-?\s*[1-8]\d{6}/
export const hasRrn = (s: string) => RRN_RE.test(s)

/** 결제 한 건의 노무비 정보 (예전에 금액만 적은 줄은 null) */
export function laborOf(p: Pick<Payment, 'labor'>): LaborInfo | null {
  const l = p.labor as Partial<LaborInfo> | null | undefined
  if (!l || typeof l !== 'object' || (l.kind !== '일용' && l.kind !== '사업')) return null
  const input: LaborInput = { kind: l.kind, dates: String(l.dates ?? ''), job: String(l.job ?? ''), days: int(l.days), rate: int(l.rate), other: int(l.other), misc: int(l.misc), agency: String(l.agency ?? '') }
  return { ...input, ...laborCalc(input) }
}

export const contractOf = (k: LaborKind): Payment['contract_type'] => (k === '사업' ? '사업소득(3.3%)' : '일용근로')
export const kindOfContract = (c: Payment['contract_type'] | null | undefined): LaborKind => (c === '사업소득(3.3%)' ? '사업' : '일용')

/** 내용 칸 글 (예: '목공 12/7-12/17 · 6일') */
export const laborTitle = (l: LaborInput) => [l.job.trim() || (l.kind === '사업' ? '사업소득' : '일용'), l.dates.trim(), l.days ? `${l.days}일` : ''].filter(Boolean).join(' ')

/** 사람이 고친 값 → 저장할 결제 칸 (금액 = 입금액) */
export function laborPatch(i: LaborInput): Partial<Payment> {
  const info = laborInfo(i)
  return { labor: info, amount: info.total, vat: 0, contract_type: contractOf(i.kind), tax_invoice: '해당 없음', title: laborTitle(i) }
}

/** 일용 일수가 회사 기준을 넘음 → 사업소득 전환 안내 */
export const shouldSwitch = (l: Pick<LaborInput, 'kind' | 'days'>) => l.kind === '일용' && l.days >= DAILY_SWITCH_DAYS

/** 대행 이름 다듬기 ('*일가인력 위임' → '일가인력') */
export function agencyName(s: string | null | undefined): string {
  const t = (s ?? '').replace(/[*＊]/g, '').replace(/\s*(위임|대행|지급)\s*$/u, '').trim()
  return t
}

// ───────── 모아 보기 (아트리어 근로자사업소득 관리) ─────────

export interface LaborRow {
  p: Payment
  info: LaborInfo | null
  /** 지급 · 예정 날짜 (YYYY-MM-DD) — 집행일 */
  date: string
}

export const laborDate = (p: Payment) => p.paid_date ?? p.due_date ?? p.requested_date ?? p.created_at.slice(0, 10)

export interface LaborSum {
  n: number
  days: number
  gross: number
  ins: number
  tax: number
  local: number
  other: number
  misc: number
  total: number
  paid: number
  /** 공제 정보 없이 금액만 적힌 예전 줄 수 */
  legacy: number
}

export function sumRows(rows: LaborRow[]): LaborSum {
  const s: LaborSum = { n: 0, days: 0, gross: 0, ins: 0, tax: 0, local: 0, other: 0, misc: 0, total: 0, paid: 0, legacy: 0 }
  for (const r of rows) {
    s.n++
    s.total += r.p.amount
    if (r.p.status === '완료' || r.p.paid_date) s.paid += r.p.amount
    if (!r.info) { s.legacy++; continue }
    s.days += r.info.days
    s.gross += r.info.gross
    s.ins += r.info.ins
    s.tax += r.info.tax
    s.local += r.info.local
    s.other += r.info.other
    s.misc += r.info.misc
  }
  return s
}

/** 묶기 (월 · 사람 · 프로젝트 · 대행) */
export function groupRows<K extends string>(rows: LaborRow[], key: (r: LaborRow) => K): { key: K; rows: LaborRow[]; sum: LaborSum }[] {
  const m = new Map<K, LaborRow[]>()
  for (const r of rows) {
    const k = key(r)
    const a = m.get(k)
    if (a) a.push(r)
    else m.set(k, [r])
  }
  return [...m.entries()].map(([k, rs]) => ({ key: k, rows: rs, sum: sumRows(rs) }))
}

/** 사람별 — 같은 이름(띄어쓰기 무시)을 한 사람으로 */
export const personKey = (r: LaborRow) => (r.p.payee ?? '').replace(/\s+/g, '') || '이름 없음'
