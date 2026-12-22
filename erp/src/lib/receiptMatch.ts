// 영수증 ↔ 카드 · 통장 출금 짝 제안 + 중복 의심 (화면을 열 때 계산 · 저절로 붙이지 않음 — 사람이 '확인'을 눌러야 저장)
//  짝 조건: 금액이 같고 날짜가 ±3일 안 · 출금 · 카드나 계좌 · 내 통장끼리 이체 아님 · 아직 영수증이 안 붙은 줄
//  고르는 순서: 가게 이름이 맞는 줄 → 날짜가 가까운 줄 → 카드 줄. 장부 한 줄에는 영수증 한 장만.
//  붙였다는 표시는 장부 줄 메모 끝의 '영수증#<결제 id 앞 8자>' — 따로 표를 두지 않음(DB 변경 없음)

export interface ReceiptIn {
  /** 결제(payments) id */
  id: string
  date: string
  amount: number
  vendor: string | null
}
export interface EntryIn {
  id: number
  entry_date: string
  direction: string
  method: string
  amount: number
  counterparty: string | null
  memo: string | null
  is_transfer?: boolean
}
export interface MatchProposal<R extends ReceiptIn = ReceiptIn, E extends EntryIn = EntryIn> {
  receipt: R
  entry: E
  /** 날짜 차이 (일) */
  gap: number
  sameVendor: boolean
}

export const MATCH_DAYS = 3
const DAY = 864e5
const TAG = '영수증#'
const MEMO_MAX = 500

/** 가게 이름 비교용: 빈칸 · 기호 · (주) · 주식회사를 뺀 소문자 */
export function vendorKey(s: string | null | undefined): string {
  return (s ?? '')
    .replace(/\(.*?\)|（.*?）/g, '')
    .replace(/주식회사|유한회사/g, '')
    .replace(/[^0-9A-Za-z가-힣]/g, '')
    .toLowerCase()
}

const tagId = (id: string) => id.replace(/[^0-9A-Za-z]/g, '').slice(0, 8) || id
/** 장부 메모에 남기는 표시 */
export const receiptTag = (receiptId: string) => `${TAG}${tagId(receiptId)}`
/** 메모에 적힌 영수증 표시들 */
export function memoTags(memo: string | null | undefined): string[] {
  return (memo ?? '').match(/영수증#[0-9A-Za-z]+/g) ?? []
}
/** 표시를 붙인 메모 (500자 제한 — 앞 글을 줄이고 표시는 남김) */
export function memoWithTag(memo: string | null | undefined, receiptId: string): string {
  const tag = receiptTag(receiptId)
  const base = (memo ?? '').trim()
  if (memoTags(base).includes(tag)) return base
  if (!base) return tag
  const tail = ` · ${tag}`
  return `${base.slice(0, MEMO_MAX - tail.length)}${tail}`
}

const shiftDay = (key: string, n: number) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** 화면이 받을 범위: 영수증은 그 달 ±days, 장부 줄은 ±days 의 두 배.
 *  달 끝 영수증(예: 11-30)은 사흘 더 앞의 줄(11-27)에 이미 붙어 있을 수 있어, 그 줄을 못 보면 다음 달 화면이 같은 영수증을 다른 줄에 또 제안함 */
export function matchWindows(monthStart: string, monthEnd: string, days = MATCH_DAYS) {
  return {
    from: shiftDay(monthStart, -days),
    to: shiftDay(monthEnd, days),
    ledgerFrom: shiftDay(monthStart, -days * 2),
    ledgerTo: shiftDay(monthEnd, days * 2),
  }
}

/** 이 영수증 표시가 이미 적힌 장부 줄 (없으면 undefined) — '확인'을 누를 때 한 번 더 봄 */
export function attachedEntry<E extends Pick<EntryIn, 'id' | 'memo'>>(entries: E[], receiptId: string): E | undefined {
  const tag = receiptTag(receiptId)
  return entries.find(e => memoTags(e.memo).includes(tag))
}

/** '확인'을 눌러도 되는지: 영수증이 어느 줄에도 안 붙어 있고, 붙일 줄에 다른 영수증 표시가 없어야 함 */
export function canAttach<E extends Pick<EntryIn, 'id' | 'memo'>>(entries: E[], receiptId: string, entryId: number): boolean {
  if (attachedEntry(entries, receiptId)) return false
  const target = entries.find(e => e.id === entryId)
  return !!target && memoTags(target.memo).length === 0
}

const dayGap = (a: string, b: string) => Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / DAY)

/** 가게 이름 앞 세 글자가 장부 줄의 거래처 · 메모에 있거나, 거래처 앞 세 글자가 가게 이름에 있으면 같은 가게 (한 글자는 보지 않음) */
export function vendorHit(vendor: string | null, entry: Pick<EntryIn, 'counterparty' | 'memo'>): boolean {
  const v = vendorKey(vendor)
  const p = v.slice(0, 3)
  if (p.length < 2) return false
  if (vendorKey(`${entry.counterparty ?? ''}${(entry.memo ?? '').replace(/영수증#[0-9A-Za-z]+/g, '')}`).includes(p)) return true
  const q = vendorKey(entry.counterparty).slice(0, 3)
  return q.length >= 2 && v.includes(q)
}

const candidate = (e: EntryIn) => e.direction === '출금' && (e.method === '카드' || e.method === '계좌') && !e.is_transfer && e.amount > 0

export interface MatchResult<R extends ReceiptIn, E extends EntryIn> {
  /** 짝 제안 (확인 전) */
  proposals: MatchProposal<R, E>[]
  /** 이미 확인해 붙인 영수증 */
  done: { receipt: R; entry: E }[]
  /** 맞는 출금 줄을 못 찾은 영수증 */
  unmatched: R[]
}

export function proposeMatches<R extends ReceiptIn, E extends EntryIn>(receipts: R[], entries: E[], days = MATCH_DAYS): MatchResult<R, E> {
  const done: { receipt: R; entry: E }[] = []
  const taken = new Set<number>()
  const settled = new Set<string>()
  const byTag = new Map<string, E>()
  for (const e of entries) {
    const tags = memoTags(e.memo)
    if (tags.length) taken.add(e.id)
    for (const t of tags) if (!byTag.has(t)) byTag.set(t, e)
  }
  for (const r of receipts) {
    const e = byTag.get(receiptTag(r.id))
    if (e) {
      done.push({ receipt: r, entry: e })
      settled.add(r.id)
    }
  }
  const pairs: MatchProposal<R, E>[] = []
  for (const r of receipts) {
    if (settled.has(r.id) || !(r.amount > 0) || !r.date) continue
    for (const e of entries) {
      if (taken.has(e.id) || !candidate(e) || e.amount !== r.amount) continue
      const gap = dayGap(e.entry_date, r.date)
      if (!(gap <= days)) continue
      pairs.push({ receipt: r, entry: e, gap, sameVendor: vendorHit(r.vendor, e) })
    }
  }
  pairs.sort(
    (a, b) =>
      Number(b.sameVendor) - Number(a.sameVendor) ||
      a.gap - b.gap ||
      Number(b.entry.method === '카드') - Number(a.entry.method === '카드') ||
      a.receipt.date.localeCompare(b.receipt.date) ||
      a.entry.entry_date.localeCompare(b.entry.entry_date) ||
      a.entry.id - b.entry.id ||
      a.receipt.id.localeCompare(b.receipt.id),
  )
  const proposals: MatchProposal<R, E>[] = []
  for (const p of pairs) {
    if (settled.has(p.receipt.id) || taken.has(p.entry.id)) continue
    settled.add(p.receipt.id)
    taken.add(p.entry.id)
    proposals.push(p)
  }
  proposals.sort((a, b) => a.receipt.date.localeCompare(b.receipt.date) || a.receipt.id.localeCompare(b.receipt.id))
  return { proposals, done, unmatched: receipts.filter(r => !settled.has(r.id)) }
}

/** 중복 의심: 금액 · 날짜 · 가게가 모두 같은 영수증 묶음 (2장 이상) */
export function duplicateReceipts<R extends ReceiptIn>(receipts: R[]): R[][] {
  const groups = new Map<string, R[]>()
  for (const r of receipts) {
    if (!(r.amount > 0) || !r.date) continue
    const k = `${r.date}|${r.amount}|${vendorKey(r.vendor)}`
    const g = groups.get(k)
    if (g) g.push(r)
    else groups.set(k, [r])
  }
  return [...groups.values()].filter(g => g.length > 1)
}
