// 발주 리스트 (2026-12-03 대표 '견적서를 저장하면 표로 자동 저장되도록' · 2026-12-17 '현장발주가 아니라 발주리스트로 변경해')
//  견적서(엑셀 표 · PDF 줄)에서 품목 줄을 읽어 '실행집행 내역서' 모양의 표로 만든다.
//  - 엑셀: 머리 줄(수량 + 단가/금액)을 찾아 칸을 맞춤. 머리 줄이 두 줄(재료비 · 노무비 … 아래 단가 · 금액)이면 맨 끝 '합계' 쌍을 씀
//  - PDF: 칸이 어긋나므로 한 줄 안에서 수량 × 단가 = 금액이 맞는 숫자 셋을 찾음
//  - 소계 · 합계 · 부가세 줄은 뺌. 구분 칸이 비면 윗줄 구분을 이어 씀
export type GridCell = string | number | boolean | null | undefined

export interface OrderRow {
  section: string | null
  code: string | null
  item: string
  spec: string | null
  unit: string | null
  qty: number | null
  est_price: number | null
  est_amount: number | null
  cost_price: number | null
  cost_source: string | null
  vendor_name: string | null
  note: string | null
}

const text = (c: GridCell) => (c == null ? '' : String(c).replace(/\s+/g, ' ').trim())
/** '1,210,000' · '₩340,000' · '34.0' → 숫자. 숫자가 아니면 null */
export function num(c: GridCell): number | null {
  if (typeof c === 'number') return Number.isFinite(c) ? c : null
  const s = text(c).replace(/[,₩\\원\s]/g, '')
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null
  return Number(s)
}
const TOTAL = /소\s*계|합\s*계|총\s*계|총\s*액|부가\s*세|VAT|공급\s*가\s*액|견적\s*금액|^계$/i
/** 견적서 머리말 · 꼬리말 — 구분 제목으로 보지 않음 */
const NOT_SECTION = /견\s*적\s*서|공급|사업자|전화|주소|대표|귀하|귀중|담당|[:：]|\d{4}|^[^가-힣]*$/
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s)
const orNull = (s: string, n = 300) => (s ? clip(s, n) : null)

function fromGrid(rows: GridCell[][]): OrderRow[] {
  const headAt = rows.findIndex(r => r.some(c => /^수\s*량/.test(text(c))))
  if (headAt < 0) return []
  let h = rows[headAt].map(text)
  let start = headAt + 1
  const priceLike = (s: string) => /단\s*가|금\s*액/.test(s)
  const next = (rows[headAt + 1] ?? []).map(text)
  // 머리 줄이 두 줄: 윗줄에 '재료비 · 노무비 · 합계', 아랫줄에 '단가 · 금액'
  if (next.filter(priceLike).length >= 2 && next.every(s => !s || priceLike(s) || s.length <= 6) && !next.some(s => num(s) != null)) {
    let group = ''
    const width = Math.max(h.length, next.length)
    h = Array.from({ length: width }, (_, i) => {
      if (h[i]) group = h[i]
      return next[i] ? `${priceLike(h[i] ?? '') ? '' : group} ${next[i]}`.trim() : (h[i] ?? '')
    })
    start = headAt + 2
  }
  const find = (re: RegExp, skip?: RegExp) => h.findIndex(s => re.test(s) && !(skip && skip.test(s)))
  const findLast = (re: RegExp, skip?: RegExp) => {
    for (let i = h.length - 1; i >= 0; i--) if (re.test(h[i]) && !(skip && skip.test(h[i]))) return i
    return -1
  }
  const first = (...xs: number[]) => xs.find(i => i >= 0) ?? -1
  const qty = find(/^수\s*량/)
  const unit = find(/^단\s*위/)
  const costPrice = find(/실행\s*단\s*가/)
  const price = first(find(/견적\s*단\s*가/), findLast(/단\s*가/, /실행/))
  const amount = first(find(/견적\s*금\s*액/), findLast(/금\s*액|공급\s*가/, /실행/))
  const section = find(/^(구\s*분|공\s*종|분\s*류|위\s*치|구\s*역|공\s*간)$/)
  const code = find(/^(코\s*드|품\s*번)/)
  let item = first(find(/품\s*명/), find(/품\s*목|항\s*목|내\s*역|내\s*용|명\s*칭|공\s*사\s*명|기자재|물품/, /실행|비\s*고/))
  const spec = find(/규\s*격|사\s*양/)
  const source = find(/원가\s*출처/)
  const vendor = find(/발주처|업체|거래처|구매처/)
  const note = find(/근거|비\s*고|메모/)
  if (item < 0) item = h.findIndex((s, i) => !!s && i !== qty && i !== unit && i !== section && !/^(no\.?|번호|순번)$/i.test(s))
  if (item < 0) return []
  const out: OrderRow[] = []
  let lastSection: string | null = null
  for (const r of rows.slice(start)) {
    const name = text(r[item])
    const sec = section >= 0 ? text(r[section]) : ''
    if (TOTAL.test(name) || TOTAL.test(sec) || r.some((c, i) => i < item && TOTAL.test(text(c)))) continue
    if (sec) lastSection = clip(sec, 80)
    const q = qty >= 0 ? num(r[qty]) : null
    let p = price >= 0 ? num(r[price]) : null
    let a = amount >= 0 ? num(r[amount]) : null
    if (!name) continue
    if (q == null && p == null && a == null) {
      // 숫자 없는 줄 = 구분 제목 (구분 칸이 따로 없을 때)
      if (section < 0 && name.length <= 60 && r.filter(c => text(c)).length <= 2) lastSection = name
      continue
    }
    if (a == null && q != null && p != null) a = Math.round(q * p)
    if (p == null && q && a != null) p = Math.round(a / q)
    const cp = costPrice >= 0 ? num(r[costPrice]) : null
    out.push({
      section: lastSection,
      code: code >= 0 ? orNull(text(r[code]), 40) : null,
      item: clip(name, 300),
      spec: spec >= 0 ? orNull(text(r[spec]), 500) : null,
      unit: unit >= 0 ? orNull(text(r[unit]), 20) : null,
      qty: q,
      est_price: p != null ? Math.round(p) : null,
      est_amount: a != null ? Math.round(a) : null,
      cost_price: cp != null && cp >= 0 ? Math.round(cp) : null,
      cost_source: source >= 0 ? orNull(text(r[source]), 40) : null,
      vendor_name: vendor >= 0 ? orNull(text(r[vendor]), 80) : null,
      note: note >= 0 ? orNull(text(r[note]), 500) : null,
    })
  }
  return out
}

/** 엑셀 통합 문서(시트마다 줄 · 칸) → 품목 줄. 품목이 가장 많이 읽힌 시트를 씀 */
export function orderRowsFromSheets(sheets: GridCell[][][]): OrderRow[] {
  let best: OrderRow[] = []
  for (const s of sheets) {
    const rows = fromGrid(s)
    if (rows.length > best.length) best = rows
  }
  return best
}

/**
 * PDF 줄(칸이 어긋남) → 품목 줄: 수량 × 단가 = 금액이 맞는 숫자 셋이 있는 줄만.
 * loose(글자 인식 결과): 숫자 하나가 잘못 읽혀 곱이 안 맞아도, 줄 끝이 금액처럼 생겼으면 받음
 *  - 끝 두 숫자가 같음 = 수량 1 (단가 = 금액) · 작은 수 + 금액 = 수량 + 금액 (단가는 나눠서)
 */
export function orderRowsFromLines(lines: string[][], loose = false): OrderRow[] {
  const out: OrderRow[] = []
  let lastSection: string | null = null
  for (const raw of lines) {
    const cells = raw.map(text).filter(Boolean)
    // 글자 인식: 품명 앞에 붙은 번호 · 선 자국('5 ' · 'h ')은 뗌
    if (loose && cells.length) cells[0] = cells[0].replace(/^(?:[A-Za-z0-9]{1,2}|[^0-9A-Za-z가-힣]+)\s+(?=.*[가-힣]{2})/, '') || cells[0]
    if (!cells.length) continue
    const nums = cells.map(num)
    let at = -1
    for (let i = cells.length - 3; i >= 0; i--) {
      const [q, p, a] = [nums[i], nums[i + 1], nums[i + 2]]
      if (q != null && p != null && a != null && q > 0 && p > 0 && Math.abs(q * p - a) <= Math.max(1, a * 0.001)) {
        at = i
        break
      }
    }
    if (at < 0 && loose && !TOTAL.test(cells.join(' ')) && /[가-힣A-Za-z]{2}/.test(cells[0] + (cells[1] ?? ''))) {
      // 줄 끝의 숫자들 (뒤에 붙은 비고 글자는 건너뜀)
      let end = cells.length - 1
      while (end > 0 && nums[end] == null) end--
      const a = nums[end], b = end > 0 ? nums[end - 1] : null, c = end > 1 ? nums[end - 2] : null
      const money = (n: number | null): n is number => n != null && n >= 1000 && n % 10 === 0
      let q: number | null = null, p: number | null = null, first = -1
      if (money(a) && b != null) {
        if (money(b) && c != null && c > 0 && c < 100000) { q = c; p = b; first = end - 2 } // 셋 다 있는데 한 자리가 틀림 → 금액을 믿음
        else if (b === a) { q = 1; p = a; first = end - 1 }
        else if (b > 0 && b < 1000) { q = b; p = Math.round(a / b); first = end - 1 }
      }
      if (q != null && p != null && first > 0) {
        let before = cells.slice(0, first)
        if (before.length > 1 && /^\d{1,3}$/.test(before[0])) before = before.slice(1)
        if (before.length && num(before[0]) == null) {
          let unit: string | null = null
          if (before.length > 1 && before[before.length - 1].length <= 3 && num(before[before.length - 1]) == null) unit = before.pop() ?? null
          out.push({ section: lastSection, code: null, item: clip(before[0], 300), spec: orNull(before.slice(1).join(' · '), 500), unit, qty: q, est_price: p, est_amount: a as number,
            cost_price: null, cost_source: null, vendor_name: null, note: orNull(['글자 인식 · 금액 확인 필요', ...cells.slice(end + 1)].join(' '), 500) })
          continue
        }
      }
    }
    if (at < 0) {
      const head = cells.join(' ')
      if (cells.length <= 2 && nums.every(n => n == null) && head.length <= 30 && !TOTAL.test(head) && !NOT_SECTION.test(head)) lastSection = head
      continue
    }
    let before = cells.slice(0, at)
    if (before.length > 1 && /^\d{1,3}$/.test(before[0])) before = before.slice(1)
    if (!before.length || TOTAL.test(before[0])) continue
    let unit: string | null = null
    if (before.length > 1 && before[before.length - 1].length <= 3 && num(before[before.length - 1]) == null) unit = before.pop() ?? null
    const tail = cells.slice(at + 3).filter(c => num(c) == null)
    out.push({
      section: lastSection, code: null, item: clip(before[0], 300), spec: orNull(before.slice(1).join(' · '), 500), unit,
      qty: nums[at], est_price: Math.round(nums[at + 1]!), est_amount: Math.round(nums[at + 2]!),
      cost_price: null, cost_source: null, vendor_name: null, note: orNull(tail.join(' '), 500),
    })
  }
  return out
}

/** 발주 리스트로 읽는 견적서 파일 (2026-12-04 '모든 파일') */
export const ORDER_LIST_FILE = /\.(xlsx?|xlsm|xlsb|ods|csv|tsv|txt|pdf|hwpx?|docx?|zip|jpe?g|png|webp|gif|bmp|avif|tiff?|heic|heif)$/i

/** 표(한글 · 워드 · 글 파일)에서 나온 줄 · 칸 → 품목 줄: 머리 줄이 있는 표로 먼저 읽고, 곱이 맞는 줄 찾기와 견주어 많이 읽힌 쪽 */
export function orderRowsFromTable(lines: string[][]): OrderRow[] {
  const a = orderRowsFromSheets([lines]), b = orderRowsFromLines(lines)
  return b.length > a.length ? b : a
}

/** 업체에게 받은 견적서: 그 업체의 견적 금액 그대로 · 업체명은 그 업체
 *  (2026-12-17 대표 '실행은 필요없어' — 예전엔 실행 원가 칸으로 옮겼으나 발주 리스트에 실행 칸이 없어짐. 실행 단가만 적힌 표는 그 값을 견적으로) */
export function asVendorRows(rows: OrderRow[], vendor: string): OrderRow[] {
  return rows.map(r => {
    const price = r.est_price ?? r.cost_price
    const amount = r.est_amount ?? (price != null ? Math.round((r.qty ?? 1) * price) : null)
    return { ...r, est_price: price, est_amount: amount, cost_price: null, cost_source: r.cost_source ?? '업체견적', vendor_name: vendor.trim() || r.vendor_name }
  })
}

export interface OrderSums { est: number; adj: number; cost: number; profit: number; margin: number | null }
/** 이익 계산에 쓰는 매출 금액: 조정 금액이 있으면 그것, 없으면 견적 금액 */
export const saleAmount = (r: { est_amount: number | null; adj_amount?: number | null }) => r.adj_amount ?? r.est_amount
export const costAmount = (r: { qty: number | null; cost_price: number | null }) => (r.cost_price != null ? Math.round((r.qty ?? 1) * r.cost_price) : null)
/** 견적 · 실행 합계. 이익 · 마진율은 견적과 실행이 둘 다 있는 줄만으로 계산 */
export function orderSums(rows: { qty: number | null; est_amount: number | null; cost_price: number | null; adj_amount?: number | null }[]): OrderSums {
  let est = 0, adj = 0, cost = 0, both = 0, profit = 0
  for (const r of rows) {
    const c = costAmount(r)
    const sale = saleAmount(r)
    est += r.est_amount ?? 0
    adj += sale ?? 0
    cost += c ?? 0
    if (sale != null && c != null) {
      both += sale
      profit += sale - c
    }
  }
  return { est, adj, cost, profit, margin: both > 0 ? profit / both : null }
}
