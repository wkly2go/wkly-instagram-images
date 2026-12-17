// 구매 리스트 읽기 (2026-12-13 대표 '영수증이나 구매리스트 끌어다 놓기 할 수 있게 만들어')
//  쇼핑몰 주문 목록 · 카드 이용 내역 · 손으로 만든 구매 목록(엑셀 · CSV)을 줄마다 날짜 · 구매처 · 품목 · 금액으로 읽음 — AI 없음 · 이 브라우저 안에서만
//  날짜와 금액을 못 읽은 줄은 넣지 않음(지어내지 않음) · 취소 · 반품 · 환불 줄과 합계 줄은 뺌
import { netStoreName } from './vendorList.ts'

export type Cell = string | number | boolean | null | undefined
export interface PurchaseLine {
  date: string
  /** 표에 적힌 구매처 · 판매처 (없으면 null — 파일 이름의 쇼핑몰 이름을 대신 씀) */
  store: string | null
  title: string
  amount: number
}

export const PURCHASE_LIST_FILE = /\.(xlsx?|xlsm|xlsb|ods|csv|tsv)$/i
export const PURCHASE_LIST_ACCEPT = '.xlsx,.xls,.xlsm,.xlsb,.ods,.csv,.tsv'
export const PURCHASE_MAX_LINES = 300

const H_DATE = /주문\s*일|결제\s*일|구매\s*일|거래\s*일|승인\s*일|이용\s*일|매출\s*일|날짜|일자|일시|date/i
const H_TITLE = /상품\s*명|품\s*명|품목|상품\s*정보|주문\s*상품|상품|내용|내역|적요|item|product|description/i
const H_STORE = /구매처|판매처|쇼핑몰|사이트|스토어|가맹점|이용\s*하신\s*곳|사용처|상호|store|merchant|seller/i
const H_STATE = /상태|구분|처리/i
const H_QTY = /수량|qty|quantity/i
/** 금액 칸 — 앞에 있을수록 먼저 (실제 낸 돈 → 주문 금액 → 그냥 금액 → 단가) */
const H_AMOUNT: RegExp[] = [/결제\s*금액|최종\s*결제|실\s*결제|승인\s*금액|이용\s*금액/i, /주문\s*금액|구매\s*금액|총\s*금액|합계|총액|total/i, /금액|amount/i, /판매가|단가|가격|price/i]
const H_NOT_AMOUNT = /할인|쿠폰|배송|적립|포인트|수수료|잔액|부가|세액|공급/
const DROP_STATE = /취소|반품|환불|철회|실패/
const TOTAL_ROW = /^\s*(합\s*계|총\s*계|소\s*계|총\s*합|total|sum)\b/i

const text = (c: Cell) => (c == null ? '' : String(c).replace(/\s+/g, ' ').trim())
const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (y: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : null)

/** 칸 → 날짜 'YYYY-MM-DD' (엑셀 날짜 숫자 · 2026-12-10 · 26.12.10 · 12/10 · 2026년 12월 10일 · 20261210) */
export function cellDate(c: Cell, today: string): string | null {
  if (typeof c === 'number') {
    if (c > 30000 && c < 80000) {
      const d = new Date(Math.round((c - 25569) * 86400000))
      return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
    }
    if (c > 20000101 && c < 21000101 && Number.isInteger(c)) return ymd(Math.floor(c / 10000), Math.floor(c / 100) % 100, c % 100)
    return null
  }
  const s = text(c)
  if (!s) return null
  let m = s.match(/(20\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/)
  if (m) return ymd(+m[1], +m[2], +m[3])
  m = s.match(/^(20\d{2})(\d{2})(\d{2})(?!\d)/)
  if (m) return ymd(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{2})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})(?!\d)/)
  if (m) return ymd(2000 + +m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?(?![\d.])/)
  if (m) {
    // 연도가 없으면 올해 — 오늘보다 한 달 넘게 앞선 날짜가 되면 지난해
    const y = +today.slice(0, 4)
    const d = ymd(y, +m[1], +m[2])
    if (!d) return null
    const ahead = (Date.parse(d) - Date.parse(today)) / 86400000
    return ahead > 31 ? ymd(y - 1, +m[1], +m[2]) : d
  }
  return null
}

/** 칸 → 금액 (원 · 콤마 · 빈칸 허용 · 숫자가 아니면 null) */
export function cellAmount(c: Cell): number | null {
  if (typeof c === 'number') return Number.isFinite(c) ? Math.round(c) : null
  const s = text(c).replace(/[,\s원₩]/g, '').replace(/^[−–]/, '-')
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null
  return Math.round(Number(s))
}

interface Cols { date: number; title: number; amount: number; store: number; state: number; qty: number; unit: boolean }

function headerCols(row: Cell[]): Cols | null {
  const h = row.map(text)
  const find = (re: RegExp, skip: number[] = []) => h.findIndex((t, i) => !!t && t.length <= 20 && re.test(t) && !skip.includes(i))
  const date = find(H_DATE)
  if (date < 0) return null
  let amount = -1
  let unit = false
  for (const [rank, re] of H_AMOUNT.entries()) {
    amount = h.findIndex((t, i) => !!t && t.length <= 20 && i !== date && re.test(t) && !H_NOT_AMOUNT.test(t))
    if (amount >= 0) {
      unit = rank === 3
      break
    }
  }
  if (amount < 0) return null
  const store = find(H_STORE, [date, amount])
  const title = find(H_TITLE, [date, amount, store])
  return { date, amount, title, store, state: find(H_STATE, [date, amount, store, title]), qty: find(H_QTY, [date, amount]), unit }
}

/** 표 한 장(줄 × 칸) → 구매 줄 */
export function parsePurchaseRows(rows: Cell[][], today: string): PurchaseLine[] {
  const at = rows.slice(0, 20).findIndex(r => !!headerCols(r))
  const out: PurchaseLine[] = []
  if (at >= 0) {
    const c = headerCols(rows[at])!
    let lastDate: string | null = null
    for (const r of rows.slice(at + 1)) {
      if (!r || !r.some(x => text(x))) continue
      if (r.some(x => TOTAL_ROW.test(text(x)))) continue
      if (c.state >= 0 && DROP_STATE.test(text(r[c.state]))) continue
      // 주문 한 건에 상품이 여러 줄이면 날짜 칸이 첫 줄에만 있음 → 위 줄 날짜를 이어 씀
      const date: string | null = cellDate(r[c.date], today) ?? (text(r[c.date]) ? null : lastDate)
      if (date) lastDate = date
      let amount = cellAmount(r[c.amount])
      if (amount != null && c.unit && c.qty >= 0) amount *= Math.max(1, cellAmount(r[c.qty]) ?? 1)
      const title = c.title >= 0 ? text(r[c.title]) : ''
      const store = c.store >= 0 ? text(r[c.store]) || null : null
      if (!date || amount == null || amount <= 0 || date > today) continue
      if (!title && !store) continue
      out.push({ date, store, title: (title || `${store} 구매`).slice(0, 120), amount })
    }
    return out
  }
  // 머리 줄이 없는 목록: 날짜 칸 하나 + 금액 칸(마지막 숫자) + 가장 긴 글 칸
  for (const r of rows) {
    if (!r || r.some(x => TOTAL_ROW.test(text(x)))) continue
    const di = r.findIndex(x => typeof x !== 'number' && !!cellDate(x, today))
    if (di < 0) continue
    const nums = r.map((x, i) => (i === di ? null : cellAmount(x))).map((n, i) => ({ n, i })).filter(x => x.n != null && x.n! >= 100)
    const words = r.map((x, i) => ({ t: text(x), i })).filter(x => x.i !== di && x.t && cellAmount(x.t) == null && !cellDate(x.t, today))
    if (!nums.length || !words.length) continue
    if (words.some(w => DROP_STATE.test(w.t) && w.t.length <= 8)) continue
    const date = cellDate(r[di], today)!
    if (date > today) continue
    const title = [...words].sort((a, b) => b.t.length - a.t.length)[0].t
    out.push({ date, store: null, title: title.slice(0, 120), amount: nums[nums.length - 1].n! })
  }
  return out
}

/** 줄의 구매처 이름: 표의 구매처가 쇼핑몰이면 그 이름 → 파일 이름의 쇼핑몰 → 표에 적힌 이름 */
export const purchaseStore = (line: PurchaseLine, fileName: string): string | null => netStoreName(line.store) ?? netStoreName(fileName) ?? line.store

/** 파일(엑셀 · CSV) → 구매 줄 (시트 여러 장이면 줄이 가장 많이 읽힌 시트) */
export async function purchaseLinesFromFile(file: File, today: string): Promise<PurchaseLine[]> {
  if (!PURCHASE_LIST_FILE.test(file.name)) return []
  const XLSX = await import('xlsx')
  let data: ArrayBuffer | string = await file.arrayBuffer()
  if (/\.(csv|tsv)$/i.test(file.name)) {
    // 한글 CSV 는 EUC-KR 인 것이 많음 — UTF-8 로 깨지면 다시 읽음
    const u = new Uint8Array(data)
    let s = new TextDecoder('utf-8').decode(u)
    if (s.includes('�')) s = new TextDecoder('euc-kr').decode(u)
    data = s
  }
  const wb = typeof data === 'string' ? XLSX.read(data, { type: 'string', raw: true }) : XLSX.read(data, { type: 'array', cellDates: false })
  let best: PurchaseLine[] = []
  for (const n of wb.SheetNames) {
    const got = parsePurchaseRows(XLSX.utils.sheet_to_json<Cell[]>(wb.Sheets[n], { header: 1, raw: true, defval: null }), today)
    if (got.length > best.length) best = got
  }
  return best.slice(0, PURCHASE_MAX_LINES)
}
