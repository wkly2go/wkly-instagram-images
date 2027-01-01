// 노무비 공제 자동 계산 (2026-12-21 대표 지시 '근로자사업소득 엑셀처럼 몇 가지 항목을 직접 입력하면 자동으로 공제액 계산되어 얼마 입금해야 하는지')
//  회사 양식 '[아트리어]근로자사업소득_MM월.xlsx' 사업소득대장의 수식을 그대로 옮김:
//   사업소득 — 소득세 = ROUNDDOWN(지급액×3%, -1) · 주민세 = ROUNDDOWN(소득세×10%, -1)
//              2027-01-01 이후 '지급'하는 것부터 소득세 2%(주민세 더해 2.2%) — 일한 날이 아니라 돈을 주는 날 기준 (소득세법 제129조 · 부칙 제16조, 2026-12-22 공포)
//   일용근로      — 고용보험 = ROUNDDOWN(지급액×0.9%, -1) · 2027-01-01 이후 지급분부터 1.0%
//                    하루 소득세 = ROUNDDOWN(MAX(단가-150,000, 0)×2.7%, -1) (1,000원 미만이면 0) × 일수
//                    주민세 = ROUNDDOWN(하루 소득세×10%, -1) × 일수
//   공제 계 = 고용보험 + 소득세 + 주민세 + 기타 공제 · 지급액 = 사업소득 − 공제 계 · 입금액 = 지급액 + 잡비(식대 · 주차 등)
//  주민등록번호 · 주소는 인트라넷에 적지 않음(대화 규칙 · 주민번호 저장 금지) — 신고용 원본은 드라이브 근로자사업소득 엑셀에.
import type { Payment } from './types.ts'
import { todayKey } from './date.ts'

export type LaborKind = '일용' | '사업'
export const LABOR_KINDS: LaborKind[] = ['일용', '사업']
/** 회사 기준: 일용으로 이만큼 넘게 일하면 사업소득으로 바꿈 (12월 양식 '*7일이상 근무 시 사업소득 전환') */
export const DAILY_SWITCH_DAYS = 7
/** 일용근로 하루 비과세 기준 */
export const DAILY_FREE = 150_000

/** 지급일이 2027년부터면 새 세율 (날짜를 모르면 오늘 지급하는 것으로 봄) */
export const RATE_CHANGE = '2027-01-01'
const isNew = (paidOn?: string | null) => (paidOn || todayKey()) >= RATE_CHANGE
/** 사업소득 소득세율 % (지방소득세 10% 는 따로) */
export const bizRate = (paidOn?: string | null) => (isNew(paidOn) ? 2 : 3)
/** 화면 글 '2.2%' · '3.3%' */
export const bizLabel = (paidOn?: string | null) => (isNew(paidOn) ? '2.2%' : '3.3%')
/** 일용 고용보험 근로자 몫 (천분율) — 보험료는 '일한 달' 기준이라, 12월에 일하고 1월에 받는 것은 예전 요율 */
export function insRate(paidOn?: string | null, dates = ''): number {
  const pay = paidOn || todayKey()
  const m = Number(dates.match(/(\d{1,2})\s*(?:\/|월|\.)/)?.[1] ?? 0)
  const year = Number(pay.slice(0, 4)) - (m > Number(pay.slice(5, 7)) && m <= 12 ? 1 : 0)
  return year >= 2027 ? 10 : 9
}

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
export function laborCalc(i: Pick<LaborInput, 'kind' | 'days' | 'rate' | 'other' | 'misc'> & { dates?: string }, paidOn?: string | null): LaborCalc {
  const days = Math.max(0, int(i.days))
  const rate = Math.max(0, int(i.rate))
  const gross = days * rate
  let ins = 0
  let tax = 0
  let local = 0
  if (i.kind === '사업') {
    tax = down10(gross, bizRate(paidOn), 100)
    local = down10(tax, 10, 100)
  } else {
    ins = down10(gross, insRate(paidOn, i.dates), 1000)
    const perDay = down10(Math.max(rate - DAILY_FREE, 0), 27, 1000)
    const dayTax = perDay < 1000 ? 0 : perDay
    tax = days * dayTax
    local = days * down10(dayTax, 10, 100)
  }
  const deduct = ins + tax + local + int(i.other)
  const net = gross - deduct
  return { gross, ins, tax, local, deduct, net, total: net + int(i.misc) }
}

export function laborInfo(i: LaborInput, paidOn?: string | null): LaborInfo {
  return { ...i, dates: i.dates.trim(), job: i.job.trim(), agency: i.agency.trim(), ...laborCalc(i, paidOn) }
}

/** 주민등록번호처럼 보이는 글 — 저장하지 않음 */
export const RRN_RE = /\d{6}\s*-?\s*[1-8]\d{6}/
export const hasRrn = (s: string) => RRN_RE.test(s)

type LaborPay = Pick<Payment, 'labor'> & Partial<Pick<Payment, 'paid_date' | 'due_date' | 'requested_date' | 'created_at' | 'status' | 'amount'>>
/** 공제율을 정하는 날 = 지급한 날 · 아직이면 지급 예정일 */
export const rateDate = (p: LaborPay): string => p.paid_date ?? p.due_date ?? p.requested_date ?? p.created_at?.slice(0, 10) ?? todayKey()
/** 이미 지급한 줄은 실제로 나간 금액과 맞는 세율을 씀 (지급일만 나중에 고쳐도 지난 공제가 바뀌지 않게) */
function rateFor(p: LaborPay, total: (on: string) => number): string {
  const on = rateDate(p)
  if (!(p.paid_date || p.status === '완료') || p.amount == null || total(on) === p.amount) return on
  const other = on >= RATE_CHANGE ? '2026-12-31' : RATE_CHANGE
  return total(other) === p.amount ? other : on
}

/** 결제 한 건의 노무비 정보 (예전에 금액만 적은 줄은 null) */
export function laborOf(p: LaborPay): LaborInfo | null {
  const l = p.labor as Partial<LaborInfo> | null | undefined
  if (!l || typeof l !== 'object' || (l as { mode?: string }).mode === 'agency' || (l.kind !== '일용' && l.kind !== '사업')) return null
  const input: LaborInput = { kind: l.kind, dates: String(l.dates ?? ''), job: String(l.job ?? ''), days: int(l.days), rate: int(l.rate), other: int(l.other), misc: int(l.misc), agency: String(l.agency ?? '') }
  return { ...input, ...laborCalc(input, rateFor(p, on => laborCalc(input, on).total)) }
}

export const contractOf = (k: LaborKind): Payment['contract_type'] => (k === '사업' ? '사업소득(3.3%)' : '일용근로')
export const kindOfContract = (c: Payment['contract_type'] | null | undefined): LaborKind => (c === '사업소득(3.3%)' ? '사업' : '일용')

/** 내용 칸 글 (예: '목공 12/7-12/17 · 6일') */
export const laborTitle = (l: LaborInput) => [l.job.trim() || (l.kind === '사업' ? '사업소득' : '일용'), l.dates.trim(), l.days ? `${l.days}일` : ''].filter(Boolean).join(' ')

/** 사람이 고친 값 → 저장할 결제 칸 (금액 = 입금액) */
export function laborPatch(i: LaborInput, paidOn?: string | null): Partial<Payment> {
  const info = laborInfo(i, paidOn)
  return { labor: info, amount: info.total, vat: 0, contract_type: contractOf(i.kind), tax_invoice: '해당 없음', title: laborTitle(i) }
}

// ───────── 인력사무소 대행 (2026-12-21 대표 '노무비 합산해서 인력업체에 입금 · 어디 업체 · 계좌 기록하고 결제 올릴 수 있게') ─────────
//  인력사무소가 대행하면 실제로 돈이 나가는 곳은 인력사무소 한 곳 → 결제(payments) 한 건 = 인력사무소 입금
//  (payee = 인력사무소 · 계좌 = 인력사무소 계좌 · amount = 사람들 입금액 합계). 사람마다 공제 명세는 그 결제의 labor.workers 에.
//  그래서 결제 대장 · 장부 · 이번 주 지급은 다른 업체 결제처럼 '인력사무소 한 줄'로 보이고 돈이 두 번 잡히지 않음.

export interface Worker extends LaborInfo {
  /** 줄 구분용 (화면이 만듦) */
  id: string
  name: string
}
export interface AgencyLabor {
  mode: 'agency'
  agency: string
  workers: Worker[]
}

const wid = () => Math.random().toString(36).slice(2, 10)

/** 사람 한 명 (적은 값 → 계산까지) */
export function makeWorker(name: string, i: LaborInput, id = wid(), paidOn?: string | null): Worker {
  return { ...laborInfo({ ...i, agency: '' }, paidOn), id, name: name.trim() }
}

/** 인력사무소 대행 결제면 그 명세 (공제는 지금 규칙으로 다시 계산) */
export function agencyOf(p: LaborPay & Pick<Payment, 'payee'>): AgencyLabor | null {
  const l = p.labor as Partial<AgencyLabor> | null | undefined
  if (!l || typeof l !== 'object' || l.mode !== 'agency') return null
  const read = (on: string) => (Array.isArray(l.workers) ? l.workers : []).map(w => {
    const x = w as Partial<Worker>
    const input: LaborInput = { kind: x.kind === '사업' ? '사업' : '일용', dates: String(x.dates ?? ''), job: String(x.job ?? ''), days: int(x.days), rate: int(x.rate), other: int(x.other), misc: int(x.misc), agency: '' }
    return makeWorker(String(x.name ?? ''), input, String(x.id ?? wid()), on)
  })
  const workers = read(rateFor(p, on => read(on).reduce((n, w) => n + w.total, 0)))
  return { mode: 'agency', agency: String(l.agency ?? p.payee ?? ''), workers }
}

/** 인력사무소 결제 칸 (금액 = 사람들 입금액 합계) */
export function agencyPatch(agency: string, workers: Worker[]): Partial<Payment> {
  const name = agencyName(agency)
  const total = workers.reduce((n, w) => n + w.total, 0)
  const kinds = new Set(workers.map(w => w.kind))
  return {
    labor: { mode: 'agency', agency: name, workers } satisfies AgencyLabor,
    payee: name,
    amount: total,
    vat: 0,
    contract_type: kinds.size === 1 && kinds.has('사업') ? '사업소득(3.3%)' : '일용근로',
    tax_invoice: '해당 없음',
    title: `${name} 노무비 ${workers.length}명`,
  }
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
  /** 사람 이름 (인력사무소 대행이면 명세의 이름) */
  name: string
  /** 이 사람 입금액 (대행이면 명세의 입금액 · 아니면 결제 금액) */
  amount: number
  paid: boolean
  /** 대행 인력사무소 (직접 지급이면 '') */
  agency: string
  key: string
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
    s.total += r.amount
    if (r.paid) s.paid += r.amount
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
export const personKey = (r: LaborRow) => r.name.replace(/\s+/g, '') || '이름 없음'

/** 결제 한 건 → 모아 보기 줄 (대행 결제는 사람마다 한 줄) */
export function rowsOfPayment(p: Payment): LaborRow[] {
  const date = laborDate(p)
  const paid = p.status === '완료' || !!p.paid_date
  const a = agencyOf(p)
  if (a) return a.workers.map(w => ({ p, info: { ...w, agency: a.agency }, date, name: w.name, amount: w.total, paid, agency: a.agency, key: `${p.id}:${w.id}` }))
  const info = laborOf(p)
  return [{ p, info, date, name: p.payee ?? '', amount: p.amount, paid, agency: info?.agency ?? '', key: p.id }]
}
