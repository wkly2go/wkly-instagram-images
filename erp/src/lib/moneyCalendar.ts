// 돈 달력 (장부 › 세무 · 결산 › 자금 계획) — 날짜별 입금 예정 · 지급 예정 · 세금 기한
//  - 입금 예정: 결제 대장 수금(예정 · 청구)의 예정일. 미수 계산서는 결제 대장 수금과 이어져 있으면 그 날짜에 '계산서 발행'으로 표시
//  - 지급 예정: 결제 대장 지급(대기 · 예정) — 노무비는 따로 구분. 예정일이 없으면 다가오는 월요일(오늘이 월요일이면 오늘 · 결제 대장 규칙) — 늘 앞으로 7일 안
//  - 세금 기한: 부가세 1 · 4 · 7 · 10월 25일, 원천세 · 4대보험 매달 10일 — 주말이면 다음 평일(공휴일은 모름)
//  - 숫자를 지어내지 않는다: 날짜 없는 미수 계산서 · 수금은 달력에 넣지 않고 따로 센다
import type { Payment, TaxInvoice } from './types'
import { daysBetween } from './acct.ts'
import { addDays } from './date.ts'

export type MoneyKind = '입금' | '지급' | '노무비'
export type MoneyItem = {
  date: string
  kind: MoneyKind
  label: string
  who: string
  amount: number
  /** 예정일이 오늘보다 앞 */
  overdue: boolean
  note: string | null
}
export type TaxDeadline = { date: string; label: string; /** 주말이라 뒤로 밀린 날짜면 법에 적힌 날 */ moved: string | null }
export type MoneyDay = { date: string; items: MoneyItem[]; tax: TaxDeadline[]; inSum: number; outSum: number }
export type Undated = { count: number; amount: number }

const OPEN_IN = ['예정', '청구']
const OPEN_OUT = ['대기', '예정']
const pad = (n: number) => String(n).padStart(2, '0')
const dow = (key: string) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** 주말이면 다음 월요일 */
export function nextWeekday(key: string): string {
  const w = dow(key)
  return w === 6 ? addDays(key, 2) : w === 0 ? addDays(key, 1) : key
}

/** 예정일 없는 지급을 놓는 날 — 다가오는 월요일, 오늘이 월요일이면 오늘 (늘 오늘 ~ 오늘 + 6일 안이라 7일 순현금에 빠지지 않음) */
export function undatedPayDay(today: string): string {
  return addDays(today, (8 - dow(today)) % 7)
}

/** 그 달에 '보이는' 세금 기한 — 밀려서 이 달에 들어온 것 포함, 밀려 나간 것 제외 */
export function taxDeadlines(month: string): TaxDeadline[] {
  const [y, m] = month.split('-').map(Number)
  const base: { date: string; label: string }[] = [
    { date: `${y}-${pad(m)}-10`, label: '원천세' },
    { date: `${y}-${pad(m)}-10`, label: '4대보험' },
  ]
  if ([1, 4, 7, 10].includes(m)) base.push({ date: `${y}-${pad(m)}-25`, label: '부가세' })
  // 10일 · 25일은 주말이어도 같은 달 안에서 끝남 (최대 +2일)
  return base.map(b => {
    const date = nextWeekday(b.date)
    return { date, label: b.label, moved: date === b.date ? null : b.date }
  })
}

const isLabor = (p: Payment) => p.category === '노무비' || p.labor != null

/** 결제 대장 · 계산서 → 날짜 붙은 돈 줄 + 날짜 없는 것 */
export function moneyItems(input: { today: string; payments: Payment[]; invoices: TaxInvoice[] }): { items: MoneyItem[]; undatedIn: Undated; undatedInvoices: Undated } {
  const { today } = input
  const items: MoneyItem[] = []
  const undatedIn: Undated = { count: 0, amount: 0 }
  const undatedInvoices: Undated = { count: 0, amount: 0 }
  // 아직 못 받은 매출 계산서 (수정 발행 · 완료 · 음수 제외)
  const open = input.invoices.filter(inv => {
    if (inv.direction !== '매출' || inv.total <= 0 || inv.done) return false
    if ((inv.settle_how ?? '').includes('수정 발행')) return false
    return inv.total - Math.min(inv.total, Math.max(0, inv.settled ?? 0)) > 0
  })
  const invoiced = new Set(open.map(i => i.payment_id).filter(Boolean) as string[])
  const byId = new Map(input.payments.map(p => [p.id, p]))

  for (const p of input.payments) {
    const amount = Math.round(Number(p.amount))
    if (!Number.isFinite(amount) || amount <= 0) continue
    const who = (p.payee ?? '').trim()
    if (p.direction === '수금' && OPEN_IN.includes(p.status)) {
      const date = p.due_date ?? p.requested_date
      if (!date) {
        undatedIn.count++
        undatedIn.amount += amount
        continue
      }
      const notes = [invoiced.has(p.id) || p.tax_invoice_date ? '계산서 발행' : null, date < today ? `${daysBetween(date, today)}일 지남` : null, p.is_estimate ? '예상' : null].filter(Boolean)
      items.push({ date, kind: '입금', label: p.title, who, amount, overdue: date < today, note: notes.length ? notes.join(' · ') : null })
    } else if (p.direction === '지급' && OPEN_OUT.includes(p.status)) {
      const raw = p.due_date ?? p.requested_date
      const date = raw ?? undatedPayDay(today)
      const notes = [!raw ? (date === today ? '예정일 없음 · 오늘(월요일)로 봄' : '예정일 없음 · 다가오는 월요일로 봄') : null, raw && raw < today ? `${daysBetween(raw, today)}일 지남` : null, p.is_estimate ? '예상' : null].filter(Boolean)
      items.push({ date, kind: isLabor(p) ? '노무비' : '지급', label: p.title, who, amount, overdue: !!raw && raw < today, note: notes.length ? notes.join(' · ') : null })
    }
  }
  // 이 회사 결제 대장 수금과 안 이어진 미수 계산서 — 이어진 결제가 없거나, 넘겨받은 결제 대장(이 회사 것)에 없거나(다른 회사 결제), 취소된 수금 · 지급 줄에 이어진 것. 받을 날을 모르므로 달력에 안 넣음
  for (const inv of open) {
    const p = inv.payment_id ? byId.get(inv.payment_id) : undefined
    if (p && (p.status === '완료' || (OPEN_IN.includes(p.status) && (p.due_date ?? p.requested_date)))) continue
    if (p && OPEN_IN.includes(p.status)) continue // 날짜 없는 수금으로 이미 셈
    undatedInvoices.count++
    undatedInvoices.amount += inv.total - Math.min(inv.total, Math.max(0, inv.settled ?? 0))
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount)
  return { items, undatedIn, undatedInvoices }
}

/** 한 달의 날짜별 묶음 (1일 ~ 말일 모두) */
export function monthDays(month: string, items: MoneyItem[]): MoneyDay[] {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const tax = taxDeadlines(month)
  const out: MoneyDay[] = []
  for (let d = 1; d <= last; d++) {
    const date = `${month}-${pad(d)}`
    const mine = items.filter(i => i.date === date)
    out.push({
      date,
      items: mine,
      tax: tax.filter(t => t.date === date),
      inSum: mine.filter(i => i.kind === '입금').reduce((n, i) => n + i.amount, 0),
      outSum: mine.filter(i => i.kind !== '입금').reduce((n, i) => n + i.amount, 0),
    })
  }
  return out
}

/** 달력 격자 (일요일 시작 · 앞뒤 빈 칸은 null) */
export function monthGrid(days: MoneyDay[]): (MoneyDay | null)[][] {
  if (!days.length) return []
  const cells: (MoneyDay | null)[] = [...Array(dow(days[0].date)).fill(null), ...days]
  while (cells.length % 7) cells.push(null)
  const weeks: (MoneyDay | null)[][] = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

/** 앞으로 7일(오늘 ~ 오늘 + 6일) 순현금 = 입금 예정 − 지급 예정. 예정일이 지난 것은 넣지 않고 따로 센다 */
export function next7(items: MoneyItem[], today: string): { from: string; to: string; inSum: number; outSum: number; net: number; overdueIn: Undated; overdueOut: Undated } {
  const to = addDays(today, 6)
  const r = { from: today, to, inSum: 0, outSum: 0, net: 0, overdueIn: { count: 0, amount: 0 }, overdueOut: { count: 0, amount: 0 } }
  for (const i of items) {
    if (i.date < today) {
      const o = i.kind === '입금' ? r.overdueIn : r.overdueOut
      o.count++
      o.amount += i.amount
    } else if (i.date <= to) {
      if (i.kind === '입금') r.inSum += i.amount
      else r.outSum += i.amount
    }
  }
  r.net = r.inSum - r.outSum
  return r
}
