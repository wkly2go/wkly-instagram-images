// 견적서 · 계약서에서 공급가(부가세 별도) 합계 읽기 (2026-12-31 · '올리면 차수까지')
//  - 표 줄(엑셀 · PDF · 한글 · 워드)에서 '공급가액 · 합계 · 총액 · 견적금액' 옆의 금액만 봄 · AI 없음
//  - 믿는 순서: ① 공급가 × 1.1 = 총액(또는 공급가 + 부가세 = 총액)이 맞는 짝 ② '공급가액' · '합계(부가세 별도)' ③ '부가세 포함' 총액 ÷ 1.1
//  - 값이 둘 이상 남거나 부가세가 든 금액인지 모르면 null — 짐작하지 않음 (화면 '금액 확인 안 됨')
//  - 할인 · 네고 · 확정 · 협의 금액이 읽은 값과 다르거나, 단위가 천원 · 만원(1,000원 · 10,000원)이거나, 외국 돈이면 null
import { num, type GridCell } from './orderList.ts'

export interface QuoteTotal {
  /** 공급가 (부가세 별도) */
  supply: number
  /** 어떻게 알았는지 (화면 도움말) */
  how: string
}

type Kind = 'supply' | 'gross' | 'vat' | 'plain' | 'sub'
interface Found { kind: Kind; n: number; /** 네고 · 할인 뒤 금액이거나 '최종' 금액 */ final?: boolean }

const VAT = '(?:부가\\s*(?:가치)?\\s*세|V\\.?\\s*A\\.?\\s*T\\.?)'
const EXCL = new RegExp(`${VAT}[^가-힣A-Za-z0-9]{0,3}(?:10%)?[^가-힣A-Za-z0-9]{0,3}(?:별도|제외|미포함|불포함)`, 'i')
const INCL = new RegExp(`${VAT}[^가-힣A-Za-z0-9]{0,3}(?:10%)?[^가-힣A-Za-z0-9]{0,3}포함`, 'i')
const VAT_ONLY = new RegExp(`${VAT}|세\\s*액`, 'i')
const SUPPLY = /공급\s*가/
const SUB = /소\s*계/
const PLAIN = /합\s*계|총\s*계|총\s*액|(?:견적|계약|도급|용역|제안|최종|조정|네고)\s*금\s*액|총\s*공사\s*(?:비|금액)|(?:할인|네고|절사)\s*후|^\s*계\s*$/
const CUT = /할인|네고|절사|단수\s*(?:정리|조정)|D\s*\/?\s*C\b/i
const FINAL = /할인|네고|절사|조정|최종|확정|협의|합의|결정|제안\s*가(?![가-힣])|(?<![A-Za-z])D\s*\/?\s*C(?![A-Za-z])/i
/** 나눠 내는 돈 ('잔금: 최종 검수 후 …') — 마지막 금액이 아님 */
const PART = /계약금(?!\s*액)|선\s*금|착수금|중도금|잔\s*금|잔액|기성/
const isEnd = (t: string) => FINAL.test(t) && !PART.test(t) && !QTY.test(t)
/** 돈이 아닌 합계 (수량 · 면적 · 사람 수) */
const QTY = /수량|물량|면적|인원|(?<![A-Za-z])EA(?![A-Za-z])|㎡|m²|(?<![A-Za-z])m2(?!\d)|(?<![가-힣])평(?![가-힣])/i
/** '단위: 천원' · '금액(천원)' · '단위: 1,000원' · 'Unit: KRW 1,000' — '천원 단위 절사'는 아님 */
const SCALED = /(?:(?:단\s*위|(?<![A-Za-z])Units?)[^\n가-힣]{0,8}|\(\s*)[천千만십백억]+\s*원(?!\s*(?:단위|미만|이하|절사))|(?:단\s*위|(?<![A-Za-z])Units?)[^\n가-힣A-Za-z0-9₩￦]{0,8}(?:(?:KRW|[₩￦])\s*10{0,2}(?:,?000){1,2}(?![\d,.]*\d)|10{0,2}(?:,?000){1,2}\s*(?:원|KRW))(?!\s*(?:단위|미만|이하|절사))/i
const FOREIGN = /(?<![A-Za-z])(?:USD|EUR|JPY|CNY|RMB|HKD)(?![A-Za-z])|[$€¥£]|달러|엔화|위안/i
/** 콤마가 든 금액 · '4,500만' 처럼 뒤에 단위 글자가 오는 숫자는 뺌 */
const MONEY = /(?<![\d,.\-−])\d{1,3}(?:,\d{3})+(?:\.0+)?(?![\d,.]*\d)(?!\s*[천만억%])/g

const cellText = (c: GridCell) => (c == null ? '' : String(c).replace(/\s+/g, ' ').trim())
const near = (a: number, b: number) => Math.abs(a - b) <= 10

/** 줄에 적힌 콤마 든 숫자 모두 (빼는 금액 '-1,000,000' 포함) */
const numsOf = (line: string, row: GridCell[]) => [...[...line.matchAll(/\d{1,3}(?:,\d{3})+/g)].map(m => Number(m[0].replace(/,/g, ''))), ...row.flatMap(c => (typeof c === 'number' && Math.abs(c) >= 1000 ? [Math.abs(c)] : []))]

/** 이 글이 어떤 금액의 이름인지 (이름이 아니면 null) */
function kindOf(t: string): Kind | null {
  if (QTY.test(t)) return null
  const [ex, inc] = [EXCL.test(t), INCL.test(t)]
  const named = SUPPLY.test(t) || PLAIN.test(t)
  if (inc && !ex) return 'gross'
  if (ex && !inc && named) return 'supply'
  if (SUPPLY.test(t)) return 'supply'
  if (SUB.test(t)) return 'sub'
  if (PLAIN.test(t)) return 'plain'
  return VAT_ONLY.test(t) && !ex ? 'vat' : null
}

/** 한 줄 → 금액마다 앞 이름(+ 마지막 금액 뒤 · 괄호 안 글)을 붙임 */
function moneyOf(row: GridCell[]): { n: number; label: string }[] {
  // 숫자 칸(엑셀) · 콤마 없는 숫자 글은 콤마를 넣어 글과 같은 모양으로
  const line = row
    .map(c => {
      const n = num(c)
      return n != null && n >= 1000 ? Math.round(n).toLocaleString('en-US') : cellText(c)
    })
    .filter(Boolean)
    .join(' | ')
  const hits = [...line.matchAll(MONEY)]
  return hits.map((m, i) => {
    const from = i ? hits[i - 1].index + hits[i - 1][0].length : 0
    const to = i + 1 < hits.length ? hits[i + 1].index : line.length
    const tail = line.slice(m.index + m[0].length, to)
    // 다음 금액이 있으면 바로 뒤 괄호 글만 이 금액의 것
    const own = i + 1 < hits.length ? /^\s*원?\s*(\([^)|]*\))/.exec(tail)?.[1] ?? '' : tail
    const before = line.slice(from, m.index).replace(/^\s*원?\s*\([^)|]*\)/, i ? '' : '$&')
    return { n: Number(m[0].replace(/,/g, '')), label: `${before} ${own}`.replace(/[|₩\\]/g, ' ').replace(/\s+/g, ' ').trim() }
  })
}

/** 이름 하나에 금액이 여럿 (표의 합계 줄): 공급가 · 세액 · 합계 셋이거나, 끝이 앞의 합이거나, 모두 같을 때만 */
function group(kind: Kind, ns: number[]): Found[] {
  const uniq = [...new Set(ns)]
  if (uniq.length === 1) return [{ kind, n: uniq[0] }]
  const t = triple(ns)
  if (t) return t
  const last = ns[ns.length - 1]
  return near(ns.slice(0, -1).reduce((a, b) => a + b, 0), last) ? [{ kind, n: last }] : []
}
function triple(ns: number[]): Found[] | null {
  if (ns.length < 3) return null
  const [s, v, t] = ns.slice(-3)
  return near(s * 0.1, v) && near(s + v, t) ? [{ kind: 'supply', n: s }, { kind: 'vat', n: v }, { kind: 'gross', n: t }] : null
}

/** 표 하나(또는 여럿)의 줄 → 공급가 합계 */
export function quoteTotal(rows: GridCell[][]): QuoteTotal | null {
  const found: Found[] = []
  const texts: string[] = []
  let cut = false
  /** 합계 뒤에 온 할인 · 네고 · 확정 금액 (그 뒤에 합계가 다시 나오면 비움) */
  let loose: number[] = []
  /** 이름만 있는 줄 — 금액이 바로 아랫줄에 오는 꼴 */
  let above = ''
  for (const row of rows) {
    const line = row.map(cellText).filter(Boolean).join(' ')
    if (!line) continue
    texts.push(line)
    if (CUT.test(line) && row.some(c => /\d/.test(cellText(c)))) cut = true
    const ms = moneyOf(row)
    const from = found.length
    if (CUT.test(line)) loose.push(...numsOf(line, row))
    if (!ms.length) {
      const minus = isEnd(above) ? numsOf(line, row) : []
      loose.push(...minus)
      above = !minus.length && (kindOf(line) || isEnd(line)) && line.length <= 60 ? line : ''
      continue
    }
    if (above && !/[가-힣A-Za-z]{2}/.test(ms[0].label.replace(EXCL, '').replace(INCL, '').replace(/원정?|일?금액?/g, ''))) {
      const t = triple(ms.map(m => m.n))
      if (t) found.push(...t)
      else if (ms.length === 1) {
        const one = kindOf(`${above} ${ms[0].label}`)
        // 아랫줄 금액이 하나인데 윗줄 이름이 여럿(공급가액 · 세액 · 합계)이면 어느 것인지 모름
        if (one && !(SUPPLY.test(above) && /합\s*계|총/.test(above))) found.push({ kind: one, n: ms[0].n, final: FINAL.test(above) })
      }
      if (found.length > from) loose = []
      else if (isEnd(above)) loose.push(...ms.map(m => m.n))
      above = ''
      continue
    }
    above = ''
    let kind: Kind | null = null
    let ns: number[] = []
    let final = false
    /** 이 줄에서 합계 뒤에 온 '확정금액' 같은 것 */
    let ends: number[] = []
    const flush = () => {
      if (kind && ns.length) {
        found.push(...group(kind, ns).map(f => ({ ...f, final })))
        if (kind !== 'vat') ends = []
      } else if (final) ends.push(...ns)
      ns = []
    }
    for (const m of ms) {
      const k = kindOf(m.label)
      if (k || /[가-힣A-Za-z]{2}/.test(m.label)) {
        flush()
        kind = k
        final = isEnd(m.label)
      }
      ns.push(m.n)
    }
    flush()
    if (found.slice(from).some(f => f.kind !== 'vat')) loose = []
    loose.push(...ends)
  }
  const text = texts.join('\n')
  if (SCALED.test(text) || FOREIGN.test(text)) return null
  const got = pickTotal(found, text, cut)
  // 할인 · 네고 뒤 금액이 따로 있는데 읽은 값과 다르면 어느 쪽이 마지막인지 모름
  const ends = [...found.filter(f => f.final && f.kind !== 'vat').map(f => f.n), ...loose]
  return got && ends.some(n => !near(n, got.supply) && !near(n, got.supply * 1.1)) ? null : got
}

const uniqOf = (found: Found[], ...kinds: Kind[]) => [...new Set(found.filter(f => kinds.includes(f.kind)).map(f => f.n))]
/** 값 하나, 또는 나머지를 더한 값이 되는 하나(공종별 공급가 + 전체 공급가) */
function only(ns: number[]): number | null {
  if (ns.length === 1) return ns[0]
  if (ns.length < 3) return null
  const top = Math.max(...ns)
  return near(ns.reduce((a, b) => a + b, 0) - top, top) ? top : null
}

function pickTotal(found: Found[], text: string, cut: boolean): QuoteTotal | null {
  const supply = uniqOf(found, 'supply')
  const vat = uniqOf(found, 'vat')
  const tops = uniqOf(found, 'gross', 'plain')
  // ① 서로 맞는 짝
  const base = uniqOf(found, 'supply', 'plain', 'sub')
  const pairs = base.filter(s => tops.some(t => near(s * 1.1, t) || vat.some(v => near(s * 0.1, v) && near(s + v, t))))
  const pair = pairs.length ? only(pairs) : null
  if (pairs.length && pair == null) return null
  if (pair != null) {
    // '공급가액'이라 적힌 값과 다르면: 할인 · 절사 뒤 금액일 때만 믿음 (공종별 공급가는 전체보다 작음)
    const more = supply.filter(n => n > pair + 10)
    return more.length && !cut ? null : { supply: pair, how: '공급가와 부가세 포함 총액이 서로 맞음' }
  }
  const plain = uniqOf(found, 'plain')
  // ② 공급가라고 적힌 값
  if (supply.length) {
    const s = only(supply)
    if (s == null || plain.some(n => (cut ? !near(n, s) : n > s + 10))) return null
    // 총액이 따로 적혀 있는데 1.1 배가 아니면 믿지 않음
    if (uniqOf(found, 'gross').length) return null
    return { supply: s, how: "'공급가(부가세 별도)'라고 적힌 금액" }
  }
  const [ex, inc] = [EXCL.test(text), INCL.test(text)]
  if (vat.length || (ex && inc)) return null
  // ③ 부가세 포함 총액
  const gross = uniqOf(found, 'gross', ...(inc ? (['plain'] as const) : []))
  if (gross.length) {
    const t = only(gross)
    return t == null ? null : { supply: Math.round(t / 1.1), how: '부가세 포함 금액을 1.1 로 나눔' }
  }
  if (!ex || !plain.length) return null
  const p = only(plain)
  return p == null ? null : { supply: p, how: "합계 · 문서에 '부가세 별도'라고 적힘" }
}

/** 시트마다 읽어 하나로 — 값이 서로 다르면 가장 큰 것이 나머지의 합일 때만 */
export function quoteTotalOfSheets(sheets: GridCell[][][]): QuoteTotal | null {
  const got = sheets.map(quoteTotal).filter((x): x is QuoteTotal => !!x)
  const n = got.length ? only([...new Set(got.map(g => g.supply))]) : null
  return n == null ? null : (got.find(g => g.supply === n) ?? null)
}

/** 파일에서 바로 (PC 에 든 파일 · 글자가 없는 스캔 · 사진은 null) */
export async function quoteTotalOfFile(file: File): Promise<QuoteTotal | null> {
  const { readTables } = await import('./orderListFile')
  return quoteTotalOfSheets(await readTables(file.name, await file.arrayBuffer()))
}
