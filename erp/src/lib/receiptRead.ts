// 영수증 읽기 (2026-12-13 대표 지시 '쿠팡 및 운영비 등은 영수증 첨부하면 자동으로 기입되도록 만들어')
//  - 사진 · 스캔 PDF 는 이 브라우저 안 글자 인식(lib/pdfOcr — 무료 · 파일을 밖으로 보내지 않음), 글자가 든 PDF 는 그대로 읽음
//  - 읽는 것: 날짜 · 가게(상호) · 합계 금액 · 부가세 · 품목 한 줄. AI 없음 — 규칙으로만 찾고, 못 찾으면 넣지 않음(지어내지 않음)
//  - 글자 인식은 틀릴 수 있어 넣은 줄에 '영수증 자동 기입' 표시를 남김 → 사람이 한 번 확인

export interface Receipt {
  date: string | null
  store: string | null
  total: number
  vat: number
  title: string
  /** 합계라고 적힌 줄에서 읽었으면 true · 가장 큰 금액으로 어림했으면 false */
  sure: boolean
}

const AMOUNT = /(?<![\d.])(\d{1,3}(?:[,.]\d{3})+|\d{3,9})(?![\d.]*\d)/g
const toNum = (s: string) => Number(s.replace(/[^\d]/g, ''))
/** 금액처럼 보이는 숫자들 (전화 · 사업자번호 · 카드번호 · 날짜 · 시각은 뺌) */
function amountsOf(text: string): number[] {
  const clean = text
    .replace(/\d{2,4}[-.]\d{3,4}[-.]\d{4}/g, ' ') // 전화
    .replace(/\d{3}-\d{2}-\d{5}/g, ' ') // 사업자번호
    .replace(/\d{4}[-\s*]{1,3}[\d*]{4}[-\s*]{1,3}[\d*]{4}[-\s*]{1,3}[\d*]{3,4}/g, ' ') // 카드번호
    .replace(/(?:19|20)\d{2}\s*[./년-]\s*\d{1,2}\s*[./월-]\s*\d{1,2}\s*일?/g, ' ') // 날짜
    .replace(/\b\d{2}[./-]\d{1,2}[./-]\d{1,2}\b/g, ' ')
    .replace(/\d{1,2}:\d{2}(?::\d{2})?/g, ' ') // 시각
  const out: number[] = []
  for (const m of clean.matchAll(AMOUNT)) {
    const raw = m[1]
    // '12.900' 처럼 점으로 읽힌 천 단위는 금액으로 보되, 쉼표 · 점 없는 숫자는 3자리 이상만
    const n = toNum(raw)
    if (n >= 100 && n < 1_000_000_000) out.push(n)
  }
  return out
}

const pad = (n: number) => String(n).padStart(2, '0')
function dateIn(text: string, today: string): string | null {
  const year = Number(today.slice(0, 4))
  const ok = (y: number, m: number, d: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < year - 3 || y > year) return null
    const k = `${y}-${pad(m)}-${pad(d)}`
    return k <= today ? k : null
  }
  const full = /((?:19|20)\d{2})\s*[./년-]\s*(\d{1,2})\s*[./월-]\s*(\d{1,2})/.exec(text)
  if (full) return ok(Number(full[1]), Number(full[2]), Number(full[3]))
  const short = /(?<!\d)(\d{2})[./-](\d{1,2})[./-](\d{1,2})(?!\d)/.exec(text)
  if (short) return ok(2000 + Number(short[1]), Number(short[2]), Number(short[3]))
  return null
}

const TOTAL_KEYS: RegExp[] = [
  /총\s*결제\s*금액|최종\s*결제\s*금액|실\s*결제\s*금액/,
  /결제\s*금액|승인\s*금액|거래\s*금액|합계\s*금액|청구\s*금액|받을\s*금액/,
  /총\s*합계|총\s*액|총\s*금액|합\s*계|TOTAL/i,
]
const NOT_TOTAL = /부가|세액|과세|면세|공급|할인|포인트|적립|잔액|거스름|받은|봉사료|배송비/
const VAT_KEY = /부가\s*가치\s*세|부가\s*세|세\s*액|VAT/i
const STORE_KEY = /(?:상\s*호|가맹점\s*명?|판매자\s*(?:상호)?|매장\s*명?|사업자\s*명|업체\s*명)\s*[:：]?\s*(.+)/
const TITLE_KEY = /(?:상품\s*명|품\s*명|품\s*목|구매\s*상품|주문\s*상품)\s*[:：]?\s*(.+)/
const BRANDS: [RegExp, string][] = [
  [/쿠팡|coupang/i, '쿠팡'],
  [/네이버\s*페이|네이버\s*파이낸셜|NAVER\s*PAY/i, '네이버페이'],
  [/11번가|11st/i, '11번가'],
  [/G마켓|지마켓|gmarket/i, 'G마켓'],
  [/옥션|auction/i, '옥션'],
  [/SSG\.COM|쓱닷컴/i, 'SSG'],
  [/알리익스프레스|aliexpress/i, '알리익스프레스'],
  [/테무|temu/i, '테무'],
  [/다이소|DAISO/i, '다이소'],
  [/이마트|emart/i, '이마트'],
  [/홈플러스/, '홈플러스'],
  [/롯데마트/, '롯데마트'],
  [/코스트코|COSTCO/i, '코스트코'],
  [/오늘의집|버킷플레이스/, '오늘의집'],
  [/배달의민족|우아한형제들/, '배달의민족'],
]
const tidy = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s:：\-·|]+|[\s:：\-·|]+$/g, '').trim()

/** 글자 줄(칸 묶음)에서 영수증 내용을 찾음 · 합계 금액을 못 찾으면 null */
export function parseReceipt(lines: string[][], today: string): Receipt | null {
  const rows = lines.map(l => tidy(l.join(' '))).filter(Boolean)
  if (!rows.length) return null
  const all = rows.join('\n')

  // 날짜: '거래일 · 결제일 · 승인일 · 주문일 · 일시' 줄 먼저, 없으면 처음 나오는 날짜
  let date: string | null = null
  for (const r of rows) if (/거래\s*일|결제\s*일|승인\s*일|주문\s*일|구매\s*일|일\s*시|발행\s*일|판매\s*일/.test(r) && (date = dateIn(r, today))) break
  if (!date) for (const r of rows) if ((date = dateIn(r, today))) break

  // 합계: 낱말 우선순위대로 · 그 줄에 금액이 없으면 다음 줄
  let total = 0
  let sure = false
  outer: for (const key of TOTAL_KEYS) {
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i]
      if (!key.test(r) || NOT_TOTAL.test(r.replace(key, ''))) continue
      const here = amountsOf(r.slice(r.search(key)))
      const got = here.length ? here : i + 1 < rows.length && !NOT_TOTAL.test(rows[i + 1]) ? amountsOf(rows[i + 1]) : []
      if (got.length) {
        total = Math.max(...got)
        sure = true
        break outer
      }
    }
  }
  if (!total) {
    const every = rows.filter(r => !/승인\s*번호|주문\s*번호|사업자|전화|TEL|카드\s*번호|일련|단말/i.test(r)).flatMap(amountsOf)
    if (every.length) total = Math.max(...every)
  }
  if (!total) return null

  let vat = 0
  for (const r of rows) {
    if (!VAT_KEY.test(r) || /과세\s*물품|면세/.test(r.replace(VAT_KEY, ''))) continue
    const a = amountsOf(r.slice(r.search(VAT_KEY)))
    if (a.length && a[a.length - 1] < total) {
      vat = a[a.length - 1]
      break
    }
  }

  let store: string | null = BRANDS.find(([re]) => re.test(all))?.[1] ?? null
  if (!store)
    for (const r of rows) {
      const m = STORE_KEY.exec(r)
      const name = m ? tidy(m[1].replace(/대표자?.*|사업자.*|\d{3}-\d{2}-\d{5}.*/g, '')) : ''
      if (name && name.length <= 24 && /[가-힣A-Za-z]/.test(name)) {
        store = name
        break
      }
    }
  if (!store) {
    // 맨 위쪽의 글자 줄 (영수증 머리의 가게 이름) — '영수증 · 매출전표' 같은 제목 줄은 뺌
    const head = rows.slice(0, 4).find(r => /[가-힣]{2,}/.test(r) && !/\d{3,}/.test(r) && !/영\s*수\s*증|전표|매출|고객용|가맹점용|신용카드|카드\s*매출|거래\s*명세/.test(r) && r.length <= 20)
    store = head ?? null
  }

  let title = ''
  for (const r of rows) {
    const m = TITLE_KEY.exec(r)
    const t = m ? tidy(m[1].replace(/\s+\d{1,3}(?:,\d{3})+\s*원?$/, '')) : ''
    if (t && t.length >= 2) {
      title = t.slice(0, 60)
      break
    }
  }
  if (!title) title = store ? `${store} 영수증` : '영수증'
  return { date, store, total, vat, title, sure }
}

const IMAGE = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i
export const RECEIPT_ACCEPT = '.pdf,image/*,.heic,.heif'

/** 파일 → 글자 줄 (사진 · PDF) */
export async function receiptLines(file: File, say?: (msg: string) => void): Promise<string[][]> {
  const name = file.name
  if (IMAGE.test(name) || file.type.startsWith('image/')) return (await import('./pdfOcr')).ocrLines(file, say)
  if (/\.pdf$/i.test(name) || file.type === 'application/pdf') {
    const data = await file.arrayBuffer()
    const text = await (await import('./pdfGrid')).pdfLines(data, name).catch(e => {
      if (/비밀번호/.test(e instanceof Error ? e.message : '')) throw e
      return [] as string[][]
    })
    if (text.flat().join('').replace(/\s/g, '').length >= 20) return text
    return (await import('./pdfOcr')).ocrLines(file, say)
  }
  throw new Error('영수증은 사진이나 PDF 로 올려 주세요.')
}
