// 연 결산 · 새해 시작 (2027-01-01 대표 지시 '26년 결산과 27년 새로 시작하게 만들어')
//  회사 하나의 한 해를 모아 ① 빠진 자료 ② 손익(부가세 뺀 금액 · 계산서 기준) ③ 연말 잔액 ④ 결산 때 더할 것을 보여 준다.
//  여기서 나온 숫자는 세무대리인에게 줄 준비 자료다 — 세무조정 · 신고 · 납부는 사람이 한다. 두 회사를 더한 숫자는 만들지 않는다.
import type { LedgerEntry, Payment, TaxInvoice } from './types'
import { COMPANIES, companyOfInvoice, type CompanyKey } from './company.ts'
import { balDelta, lastBalanceRow, sumOf } from './acct.ts'
import { agingTable, openInvoices } from './acctAging.ts'
import { REFUND, salesRefunds, taxKinds } from './taxKind.ts'
import { buildJournal, journalRows, trialBalance, type JournalEntry, type TbRow } from './acctJournal.ts'
import type { Sheet } from './acctExport.ts'

export const MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']
const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()

/** 통장 · 카드 하나가 한 해 가운데 어느 달까지 들어왔는지 */
export type AccountYear = {
  account: string
  method: '계좌' | '카드'
  /** 01~12월 줄 수 */
  months: number[]
  first: string
  last: string
  /** 처음 · 마지막 거래 사이에서 비어 있는 달, 그리고 마지막 거래 뒤로 비어 있는 달 */
  missing: string[]
  /** 연말 잔액 (통장 · 잔액이 적힌 마지막 줄) */
  end: number | null
  /** 첫 줄에서 거꾸로 계산한 연초 잔액 */
  start: number | null
  /** 한쪽(입금만 · 출금만)만 들어 있음 → 읽기가 빠졌을 수 있음 */
  oneWay: '입금만' | '출금만' | null
}

/** 잔액이 적힌 같은 거래가 두 번 들어간 줄 (파일을 두 번 읽으며 생김) — 지우지 않고 합계에서만 뺌 */
export function repeatedRows(rows: LedgerEntry[]): Set<number> {
  const seen = new Map<string, LedgerEntry>()
  const out = new Set<number>()
  const better = (a: LedgerEntry, b: LedgerEntry) => Number(!!b.evidence) - Number(!!a.evidence) || a.id - b.id
  for (const r of [...rows].sort(better)) {
    if (r.method !== '계좌' || r.balance_after == null) continue
    const key = `${r.company ?? ''}|${r.entry_date}|${r.direction}|${r.amount}|${r.balance_after}`
    if (seen.has(key)) out.add(r.id)
    else seen.set(key, r)
  }
  return out
}

/**
 * 카드 명세서와 홈택스 '사업용 카드' 목록에 같이 들어 있는 사용 (2027-01-01 — 사업용 카드로 등록한 우리카드가 6월부터 두 번 잡혀 있었음).
 * 같은 달에 두 목록이 30% 넘게 겹칠 때만(우연히 같은 금액이 아닌 때만) 날짜 · 금액이 같은 것끼리 하나씩 짝지어 카드 명세서 쪽을 뺌.
 */
const HOMETAX_CARD = '사업용 카드'
export function repeatedCards(rows: LedgerEntry[]): Set<number> {
  const out = new Set<number>()
  const cards = rows.filter(r => r.method === '카드')
  const day = (s: string) => Math.round(Date.parse(`${s}T00:00:00Z`) / 864e5)
  const group = new Map<string, LedgerEntry[]>()
  for (const r of cards) {
    const k = `${r.company ?? 'AR'}|${r.account}|${r.entry_date.slice(0, 7)}`
    group.set(k, [...(group.get(k) ?? []), r])
  }
  for (const [k, list] of group) {
    const [co, account, month] = k.split('|')
    if (account === HOMETAX_CARD) continue
    const other = group.get(`${co}|${HOMETAX_CARD}|${month}`)
    if (!other) continue
    const pool = new Map<string, LedgerEntry[]>()
    for (const r of other) pool.set(`${r.direction}|${r.amount}`, [...(pool.get(`${r.direction}|${r.amount}`) ?? []), r])
    const hit: number[] = []
    // 같은 날부터 짝짓고, 남은 것은 하루 차이까지 (승인일 · 매입일)
    for (const gap of [0, 1])
      for (const r of list) {
        if (hit.includes(r.id)) continue
        const c = pool.get(`${r.direction}|${r.amount}`)
        const i = c?.findIndex(x => Math.abs(day(x.entry_date) - day(r.entry_date)) === gap) ?? -1
        if (i < 0) continue
        c?.splice(i, 1)
        hit.push(r.id)
      }
    if (hit.length >= 5 && hit.length >= Math.min(list.length, other.length) * 0.3) for (const id of hit) out.add(id)
  }
  return out
}
/** 두 번 들어간 줄 모두 (통장 · 카드) */
export function countedTwice(rows: LedgerEntry[]): Set<number> {
  return new Set([...repeatedRows(rows), ...repeatedCards(rows)])
}

/**
 * 우리 회사끼리 주고받은 계산서는 번호가 하나라 먼저 올린 회사 것으로만 저장된다 → 상대 회사 쪽에서는 방향을 뒤집어 봄.
 * 두 회사 사이 통장 이동은 그 계산서들을 갚은(돌려받은) 것으로 짝지음.
 */
export function withMirror(all: TaxInvoice[], company: CompanyKey, ledger: LedgerEntry[]): TaxInvoice[] {
  const own = all.filter(i => companyOfInvoice(i) === company)
  const back = all
    .filter(i => companyOfInvoice(i) !== company && OTHER[company === 'AR' ? 'TW' : 'AR'].re.test(i.partner_name))
    .map(i => ({ ...i, direction: i.direction === '매출' ? '매입' as const : '매출' as const, our_biz_no: COMPANIES[company].biz, our_name: COMPANIES[company].full, partner_name: i.our_name ?? OTHER[company].name, partner_biz_no: i.our_biz_no, ledger_ids: null as number[] | null, settled: 0 }))
    .sort((a, b) => a.write_date.localeCompare(b.write_date))
  if (!back.length) return own
  const years = new Set(back.map(i => i.write_date.slice(0, 4)))
  const moves = ledger.filter(r => r.method === '계좌' && !r.is_transfer && years.has(r.entry_date.slice(0, 4)) && OTHER[company].re.test(`${r.counterparty ?? ''} ${r.memo ?? ''}`))
  const pay = back[0].direction === '매입' ? '출금' : '입금'
  let left = sumOf(moves, r => (r.direction === pay ? r.amount : -r.amount))
  for (const i of back) {
    const use = Math.max(0, Math.min(i.total, left))
    i.settled = use
    left -= use
  }
  back[0].ledger_ids = moves.map(r => r.id)
  return [...own, ...back]
}

/** 그 해 마지막 달이 아직 안 끝났으면 이번 달까지만 */
export const monthsUntil = (year: number, today: string) => (Number(today.slice(0, 4)) > year ? 12 : Number(today.slice(0, 4)) < year ? 0 : Number(today.slice(5, 7)))

export function accountYears(rows: LedgerEntry[], year: number, today: string): AccountYear[] {
  const upto = monthsUntil(year, today)
  const m = new Map<string, LedgerEntry[]>()
  for (const r of rows) {
    if ((r.method !== '계좌' && r.method !== '카드') || !r.account || !r.entry_date.startsWith(String(year))) continue
    const k = `${r.method}|${r.account}`
    m.set(k, [...(m.get(k) ?? []), r])
  }
  return [...m.values()]
    .map(list => {
      const months = MONTHS.map(x => list.filter(r => r.entry_date.slice(5, 7) === x).length)
      const days = list.map(r => r.entry_date).sort()
      const from = Number(days[0].slice(5, 7)) - 1
      const bal = list.filter(r => r.method === '계좌' && r.balance_after != null)
      const endRow = bal.length ? lastBalanceRow(bal) : null
      let start: number | null = null
      if (bal.length) {
        // 첫날 줄 가운데 다른 줄에서 이어지지 않는 것 = 그날 첫 거래
        const day = bal.filter(r => r.entry_date === bal.map(x => x.entry_date).sort()[0])
        const head = day.find(r => !day.some(o => o !== r && o.balance_after === (r.balance_after as number) - balDelta(r))) ?? day[0]
        start = (head.balance_after as number) - balDelta(head)
      }
      const inn = list.filter(r => r.direction === '입금' && r.amount >= 100_000).length
      const out = list.filter(r => r.direction === '출금' && r.amount >= 100_000).length
      return {
        account: list[0].account as string,
        method: list[0].method as '계좌' | '카드',
        months,
        first: days[0],
        last: days[days.length - 1],
        missing: MONTHS.filter((_, i) => i >= from && i < upto && !months[i]),
        end: endRow ? (endRow.balance_after as number) : null,
        start,
        oneWay: list[0].method === '계좌' && inn + out >= 3 ? (!out ? '입금만' as const : !inn ? '출금만' as const : null) : null,
      }
    })
    .sort((a, b) => a.method.localeCompare(b.method, 'ko') || b.months.reduce((n, v) => n + v, 0) - a.months.reduce((n, v) => n + v, 0))
}

export type YearLine = { account: string; amount: number }
export type YearTodo = { key: string; title: string; detail: string; who: '자료 올리기' | '대표 확인' | '세무대리인'; count?: number }
export type MonthPl = { month: string; sales: number; cost: number }

export type YearReport = {
  year: number
  company: CompanyKey
  accounts: AccountYear[]
  repeated: LedgerEntry[]
  repeatedSum: number
  /** 계산서 · 장부로 만든 손익 (부가세 뺀 금액) */
  revenue: YearLine[]
  expense: YearLine[]
  revenueTotal: number
  expenseTotal: number
  profit: number
  months: MonthPl[]
  invoices: { sales: { count: number; supply: number; vat: number; last: string | null }; buys: { count: number; supply: number; vat: number; last: string | null } }
  cash: number
  receivable: number
  payable: number
  /** 대표와 오간 돈 · 다른 우리 회사와 오간 돈 */
  owner: { out: number; in: number; net: number }
  sister: { name: string; out: number; in: number; bill: number }
  review: LedgerEntry[]
  noEvidence: LedgerEntry[]
  entertainLimit: number
  todos: YearTodo[]
  /** 자료가 12월까지 모두 있음 */
  complete: boolean
  journal: JournalEntry[]
  tb: TbRow[]
}

const OTHER: Record<CompanyKey, { re: RegExp; name: string }> = {
  AR: { re: /더위클리/, name: COMPANIES.TW.label },
  TW: { re: /아트리어|아크리어/, name: COMPANIES.AR.label },
}
/** 사람이 '잘못 읽은 줄'이라고 적어 둔 것 (거래가 아님) */
const MISREAD = /잘못 읽은 줄/
const EXEMPT = ['인건비', '세금 · 공과금', '이자 · 금융비용', '보험료', '카드대금', '내 통장 이체', '대표 가지급 · 가수', '수수료', REFUND]

export function yearReport(input: { year: number; company: CompanyKey; today: string; ledger: LedgerEntry[]; invoices: TaxInvoice[]; payments: Payment[] }): YearReport {
  const { year, company, today } = input
  const from = `${year}-01-01`
  const to = `${year}-12-31`
  const mine = input.ledger.filter(r => (r.company ?? 'AR') === company && r.entry_date >= from && r.entry_date <= to && !MISREAD.test(r.memo ?? ''))
  const dup = countedTwice(mine)
  const repeated = mine.filter(r => dup.has(r.id))
  const ledger = mine.filter(r => !dup.has(r.id))
  const invoices = withMirror(input.invoices, company, ledger)
  const accounts = accountYears(ledger, year, today)

  const journal = buildJournal({ from, to, ledger, invoices, company })
  const t = trialBalance(journal)
  const pick = (g: TbRow['group'], sign: 1 | -1) => t.rows.filter(r => r.group === g && r.balance).map(r => ({ account: r.account, amount: sign * r.balance })).sort((a, b) => b.amount - a.amount)
  const revenue = pick('수익', -1)
  const expense = pick('비용', 1)
  const months = MONTHS.map(x => {
    const r = trialBalance(journal.filter(e => e.date.slice(5, 7) === x))
    return { month: `${year}-${x}`, sales: r.revenue, cost: r.expense }
  })

  const inYear = invoices.filter(i => i.write_date >= from && i.write_date <= to)
  const inv = (d: '매출' | '매입') => {
    const list = inYear.filter(i => i.direction === d)
    return { count: list.length, supply: sumOf(list, i => i.supply), vat: sumOf(list, i => i.vat), last: list.map(i => i.write_date).sort().at(-1) ?? null }
  }
  const sales = inv('매출')
  const buys = inv('매입')
  const until = today < to ? today : to
  const receivable = agingTable(openInvoices(inYear, '매출', until, company)).total
  const payable = agingTable(openInvoices(inYear, '매입', until, company)).total

  const own = ledger.filter(r => r.category === '대표 가지급 · 가수')
  const ownOut = sumOf(own.filter(r => r.direction === '출금'), r => r.amount)
  const ownIn = sumOf(own.filter(r => r.direction === '입금'), r => r.amount)
  const o = OTHER[company]
  const bank = ledger.filter(r => r.method === '계좌' && r.balance_after != null && o.re.test(`${r.counterparty ?? ''} ${r.memo ?? ''}`))
  const sisOut = sumOf(bank.filter(r => r.direction === '출금'), r => r.amount)
  const sisIn = sumOf(bank.filter(r => r.direction === '입금'), r => r.amount)
  const bill = sumOf(inYear.filter(i => o.re.test(i.partner_name)), i => i.total)

  const review = ledger.filter(r => r.needs_review)
  const linked = new Set(invoices.flatMap(i => i.ledger_ids ?? []))
  const refunds = salesRefunds(ledger, invoices.filter(i => i.direction === '매입').map(i => i.partner_name))
  const noEvidence = ledger.filter(r => !refunds.has(r.id) && r.direction === '출금' && !r.is_transfer && r.method !== '카드' && r.amount > 30_000 && !EXEMPT.includes(r.category) && !(r.evidence ?? '').trim() && !linked.has(r.id))

  const todos: YearTodo[] = []
  const upto = monthsUntil(year, today)
  const need = upto ? `${year}-${MONTHS[upto - 1]}` : ''
  const mLabel = (x: string) => `${Number(x)}월`
  if (!ledger.length) todos.push({ key: 'empty', who: '자료 올리기', title: '장부에 이 해 거래가 없습니다', detail: "통장 · 카드 거래내역 엑셀을 '회계 자료'에 올려 주세요." })
  for (const a of accounts) {
    // 이자만 들어오는 통장처럼 거래가 뜸한 것은 마지막 거래 뒤로 비어 있을 때만
    const tail = a.missing.filter(x => x > a.last.slice(5, 7))
    if (tail.length) todos.push({ key: `miss:${a.account}`, who: '자료 올리기', title: `${a.account} ${tail.length > 1 ? `${mLabel(tail[0])}~${mLabel(tail[tail.length - 1])}` : mLabel(tail[0])} 자료`, detail: `장부에는 ${Number(a.last.slice(5, 7))}월 ${Number(a.last.slice(8))}일까지 있습니다.` })
    else if (a.method === '계좌' && a.last < `${need}-20` && upto === 12) todos.push({ key: `miss:${a.account}`, who: '자료 올리기', title: `${a.account} 12월 끝까지`, detail: `장부에는 12월 ${Number(a.last.slice(8))}일까지 있습니다. 거래가 더 없었으면 그대로 두셔도 됩니다.` })
    if (a.oneWay) todos.push({ key: `way:${a.account}`, who: '자료 올리기', title: `${a.account} — ${a.oneWay} 들어 있음`, detail: '나가거나 들어온 돈 한쪽이 통째로 없습니다. 같은 기간 파일을 다시 올리면 빠진 줄만 들어갑니다.' })
  }
  for (const [d, x] of [['매출', sales], ['매입', buys]] as const)
    if (upto && (x.last ?? '') < `${need}-01`) todos.push({ key: `inv:${d}`, who: '자료 올리기', title: `홈택스 ${d} 세금계산서 목록`, detail: x.last ? `${Number(x.last.slice(5, 7))}월 ${Number(x.last.slice(8))}일 발행분까지 있습니다. 홈택스에서 그 뒤 목록 엑셀을 받아 올려 주세요.` : '이 해 목록이 하나도 없습니다.' })
  if (review.length) todos.push({ key: 'review', who: '대표 확인', title: '무엇에 쓴 돈인지 정할 줄', detail: "장부 › '회계 자료' 아래 확인 필요 목록에서 분류를 고르면 됩니다.", count: review.length })
  if (noEvidence.length) todos.push({ key: 'evidence', who: '대표 확인', title: '3만 원 넘는데 증빙을 못 찾은 지출', detail: `${sumOf(noEvidence, r => r.amount).toLocaleString('ko-KR')} — 계산서 · 현금영수증을 찾거나, 사람에게 준 돈이면 원천세 신고분인지 확인합니다 (증빙불비 가산세 2%).`, count: noEvidence.length })
  const kinds = taxKinds(ledger)
  const tax = ledger.filter(r => r.category === '세금 · 공과금' && r.direction === '출금' && r.method === '계좌' && r.amount >= 100_000 && !kinds.get(r.id)?.kind)
  if (tax.length) todos.push({ key: 'tax', who: '대표 확인', title: '종류를 알 수 없는 세금', detail: `${sumOf(tax, r => r.amount).toLocaleString('ko-KR')} — 날짜와 금액으로 알 수 없어 지금은 비용에 들어 있습니다. 장부의 그 줄 메모에 부가세 · 원천세 · 법인세 가운데 하나를 적으면 나뉩니다.`, count: tax.length })
  const guessed = ledger.filter(r => kinds.get(r.id)?.kind && !kinds.get(r.id)?.sure)
  const part = (k: string) => sumOf(guessed.filter(r => kinds.get(r.id)?.kind === k), r => r.amount)
  if (guessed.length) todos.push({ key: 'taxguess', who: '세무대리인', title: '날짜와 금액으로 나눈 세금', detail: `부가세 ${part('부가세').toLocaleString('ko-KR')} · 원천세 ${part('원천세').toLocaleString('ko-KR')} — 납부서와 맞는지 확인합니다.`, count: guessed.length })
  const back = ledger.filter(r => refunds.has(r.id))
  if (back.length) todos.push({ key: 'refund', who: '세무대리인', title: '돌려준 매출', detail: `${sumOf(back, r => r.amount).toLocaleString('ko-KR')} — 받은 매출에서 뺐습니다. 계산서를 고쳐 발행했는지 확인합니다.`, count: back.length })
  if (ownOut || ownIn) todos.push({ key: 'owner', who: '대표 확인', title: '대표와 오간 돈 정리', detail: `나간 돈 ${ownOut.toLocaleString('ko-KR')} · 들어온 돈 ${ownIn.toLocaleString('ko-KR')}. 나간 쪽이 남으면 인정이자(연 4.6%)와 상여 처분 위험이 있습니다.` })
  if (sisOut || sisIn) {
    const net = company === 'AR' ? sisIn - sisOut : sisOut - sisIn
    const short = todos.some(x => x.key.startsWith('miss:'))
    if (net !== bill) todos.push({ key: 'sister', who: '대표 확인', title: `${o.name}와 오간 돈과 계산서`, detail: `통장 순액 ${net.toLocaleString('ko-KR')} · 계산서 합계 ${bill.toLocaleString('ko-KR')} — ${short ? '빠진 통장 자료가 들어오면 다시 맞춰 봅니다. 그래도 남는 차이는' : ''} ${Math.abs(net - bill).toLocaleString('ko-KR')}${short ? '(지금 기준)' : ''} — 무슨 돈인지 정해야 합니다.`.replace('—  ', '— ') })
  }
  for (const x of CLOSING_ENTRIES) todos.push({ ...x, who: '세무대리인' })

  return {
    year, company, accounts, repeated,
    repeatedSum: sumOf(repeated.filter(r => !r.is_transfer), r => r.amount),
    revenue, expense, revenueTotal: t.revenue, expenseTotal: t.expense, profit: t.revenue - t.expense, months,
    invoices: { sales, buys },
    cash: sumOf(accounts.filter(a => a.end != null), a => a.end as number),
    receivable, payable,
    owner: { out: ownOut, in: ownIn, net: ownOut - ownIn },
    sister: { name: o.name, out: sisOut, in: sisIn, bill },
    review, noEvidence,
    entertainLimit: 36_000_000 + Math.floor(Math.max(0, t.revenue) * 0.003),
    todos,
    complete: !todos.some(x => x.who === '자료 올리기'),
    journal, tb: t.rows,
  }
}

/** 결산 때 장부에 넣어야만 비용이 되는 것들 (신고서에서 나중에 더할 수 없음) + 세무대리인이 정할 것 */
export const CLOSING_ENTRIES: Omit<YearTodo, 'who'>[] = [
  { key: 'dep', title: '감가상각비', detail: '차량 · 비품 · 인테리어 자산 목록으로 계산해 결산에 넣습니다 (법인세법 제23조 · 결산에 넣어야 비용).' },
  { key: 'accrue', title: '12월 급여 · 보험료 · 이자 · 미지급 비용', detail: '12월에 쓰고 1월에 낸 돈을 2026년 비용으로 옮길지 정합니다.' },
  { key: 'wip', title: '끝나지 않은 공사 · 용역의 매출 시기', detail: '해를 넘긴 프로젝트의 매출과 외주비를 어느 해에 넣을지 정합니다.' },
  { key: 'bad', title: '못 받는 돈', detail: '받기로 한 날에서 2년이 지난 외상은 대손으로 넣을 수 있습니다 (관계회사 제외).' },
  { key: 'car', title: '업무용 승용차', detail: '운행기록부와 업무전용보험을 확인합니다 (차량마다 감가상각 연 8,000,000까지).' },
  { key: 'loss', title: '지난 해 결손금 · 세액감면', detail: '이월결손금과 중소기업 특별세액감면(2028년까지)을 적용할 수 있는지 확인합니다.' },
]

/** 새해 기초 잔액으로 넘길 줄 — 연말까지 자료가 있는 통장만 '확정', 나머지는 이유와 함께 보류 */
export type CarryRow = { account: string; amount: number; ready: boolean; why: string }
export function carryOver(r: Pick<YearReport, 'accounts' | 'year'>): CarryRow[] {
  return r.accounts
    .filter(a => a.method === '계좌' && a.end != null)
    .map(a => {
      const late = a.last >= `${r.year}-12-${String(lastDay(`${r.year}-12`) - 15)}`
      return { account: a.account, amount: a.end as number, ready: late, why: late ? `${Number(a.last.slice(5, 7))}월 ${Number(a.last.slice(8))}일 잔액` : `${Number(a.last.slice(5, 7))}월 ${Number(a.last.slice(8))}일까지만 있음 — 12월 자료를 올린 뒤 넘깁니다` }
    })
}

type Cell = string | number | null
/** 세무대리인에게 줄 한 해 묶음 (엑셀) */
export function yearSheets(r: YearReport, disclaimer: string, today: string): Sheet[] {
  const name = COMPANIES[r.company].full
  const head = (t: string): Cell[][] => [[disclaimer], [`${name} · ${r.year}년 결산 준비 · ${t}`], [`기준일 ${today} · 인트라넷 장부와 홈택스 목록 기준 · 부가세 뺀 금액`], []]
  const line = (x: LedgerEntry): Cell[] => [x.entry_date, x.direction, x.counterparty, x.category, x.amount, x.account ?? null, x.evidence ?? '', x.memo]
  const cols = ['날짜', '입출금', '상대방', '분류', '금액', '통장 · 카드', '증빙', '내용']
  const w = [12, 8, 26, 16, 14, 18, 12, 50]
  return [
    {
      name: '요약',
      rows: [
        ...head('요약'), ['항목', '금액', '설명'],
        ['매출', r.revenueTotal, `세금계산서 ${r.invoices.sales.count}건과 계산서 없는 입금`],
        ['비용', r.expenseTotal, '결산 때 더할 것(감가상각 등) 넣기 전'],
        ['결산 전 이익', r.profit, '세무조정 전 · 확정 아님'],
        ['통장 잔액', r.cash, '통장마다 마지막 줄 잔액'],
        ['대출로 들어온 돈', -(r.tb.find(x => x.account === '차입금')?.balance ?? 0), '갚은 원금을 뺀 이 해의 변화'],
        ['받을 돈 (미수)', r.receivable, '매출 계산서 가운데 입금과 안 맞은 것'],
        ['줄 돈 (미지급)', r.payable, '매입 계산서 가운데 지급과 안 맞은 것'],
        ['대표에게 나간 돈', r.owner.out, ''], ['대표가 넣은 돈', r.owner.in, ''],
        [`${r.sister.name}에 나간 돈`, r.sister.out, ''], [`${r.sister.name}에서 들어온 돈`, r.sister.in, ''], [`${r.sister.name}와의 계산서 합계`, r.sister.bill, '부가세 포함'],
        ['두 번 들어가 뺀 줄', r.repeated.length, '장부에는 남아 있고 이 자료에서만 뺌'],
      ], widths: [28, 18, 50],
    },
    { name: '손익', rows: [...head('계정별 손익'), ['구분', '계정과목', '금액'], ...r.revenue.map(x => ['수익', x.account, x.amount] as Cell[]), ['', '수익 합계', r.revenueTotal], ...r.expense.map(x => ['비용', x.account, x.amount] as Cell[]), ['', '비용 합계', r.expenseTotal], ['', '결산 전 이익', r.profit]], widths: [8, 40, 18] },
    { name: '월별', rows: [...head('월별 손익'), ['월', '수익', '비용', '차이'], ...r.months.map(m => [m.month, m.sales, m.cost, m.sales - m.cost] as Cell[])], widths: [10, 16, 16, 16] },
    { name: '자료 상태', rows: [...head('통장 · 카드마다 들어온 달'), ['통장 · 카드', ...MONTHS.map(m => `${Number(m)}월`), '처음', '마지막', '연초 잔액', '연말 잔액'], ...r.accounts.map(a => [a.account, ...a.months, a.first, a.last, a.start, a.end] as Cell[])], widths: [20, ...MONTHS.map(() => 6), 12, 12, 16, 16] },
    { name: '확인할 줄', rows: [...head('분류가 안 정해진 줄'), cols, ...r.review.map(line)], widths: w },
    { name: '증빙 없는 지출', rows: [...head('3만 원 넘는데 증빙을 못 찾은 지출'), cols, ...r.noEvidence.map(line)], widths: w },
    { name: '시산표', rows: [...head('시산표 (기초 잔액 넣기 전)'), ['구분', '계정과목', '차변', '대변', '잔액'], ...r.tb.map(x => [x.group, x.account, x.debit, x.credit, x.balance] as Cell[])], widths: [8, 40, 18, 18, 18] },
    { name: '분개장', rows: [...head('분개 초안'), ['전표번호', '일자', '계정과목', '차변', '대변', '거래처', '적요', '증빙', '근거', '확인'], ...journalRows(r.journal).map(x => Object.values(x) as Cell[])], widths: [14, 12, 30, 14, 14, 22, 30, 12, 18, 40] },
    { name: '남은 일', rows: [...head('결산을 끝내려면'), ['누가', '할 일', '설명', '건수'], ...r.todos.map(x => [x.who, x.title, x.detail, x.count ?? ''] as Cell[])], widths: [14, 36, 80, 8] },
  ]
}

/** 그 해부터 달라진 세무 · 급여 기준 (2027-01-01 확인 · 근거는 .claude/skills/year-end-tax-close/references) */
export const NEW_YEAR_RULES: Record<number, { title: string; detail: string; sure: boolean }[]> = {
  2027: [
    { title: '프리랜서 원천징수 2.2%', detail: '2027년에 주는 돈부터 3.3%가 아니라 2.2%를 뗍니다 (소득세법 제129조). 12월에 일한 것도 1월에 주면 2.2%입니다. 결제 화면이 지급일로 저절로 고릅니다.', sure: true },
    { title: '고용보험 근로자 몫 1.0%', detail: '0.9%에서 올랐습니다 (보험료징수법 시행령 제12조 · 1월 일한 것부터).', sure: true },
    { title: '급여 간이지급명세서를 매달 제출', detail: '반기마다 내던 것이 1월 급여분부터 다음 달 말일까지로 바뀝니다. 첫 기한은 3월 2일입니다.', sure: true },
    { title: '국민연금 10% · 건강보험 7.19% · 최저임금 시간당 10,700', detail: '1월 급여부터 적용합니다. 급여 계산을 맡긴 곳에 확인해 주세요.', sure: true },
    { title: '접대비 증빙 기준 3만 원 → 5만 원', detail: '시행령이 아직 공포되지 않았습니다. 그때까지는 3만 원이 넘으면 지금처럼 증빙을 챙깁니다.', sure: false },
  ],
}
