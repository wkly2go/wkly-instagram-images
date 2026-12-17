// 업체별 결제 표: 칸 머리를 눌러 분류(정렬) — 2026-12-13 대표 '모든 항목을 열을 만들어서 분류가능하게'
//  - 처음 누르면 그 칸에서 가장 쓸모 있는 순서, 다시 누르면 거꾸로, 세 번째는 기본 순서로
//  - 값이 빈 줄은 어느 방향이든 맨 뒤 · 매출(발주처) 줄은 '구분'으로 분류할 때 말고는 늘 맨 위

export interface VendorSort {
  key: string
  desc: boolean
}

export interface StageSortValue {
  /** 0 연체 · 1 오늘 · 2 예정 · 3 완료 */
  rank: number
  date: string
}

export interface VendorSortRow {
  dir: '수금' | '지급'
  payee: string
  category: string
  title: string
  ctype: string
  bank: string
  /** 견적서 개수 */
  est: number
  /** 계산서: 아직 없는 건수 · 계산서가 필요한 결제 건수 (0 이면 해당 없음) */
  taxMissing: number
  taxTotal: number
  cardCount?: number
  contract: number | null
  remain: number | null
  stage: Record<string, StageSortValue | undefined>
}

/** 처음 눌렀을 때 큰 것 · 빠진 것이 위로 오는 칸 */
const DESC_FIRST = new Set(['contract', 'remain', 'tax', 'card'])

export function nextSort(cur: VendorSort | null, key: string): VendorSort | null {
  const first = DESC_FIRST.has(key)
  if (!cur || cur.key !== key) return { key, desc: first }
  if (cur.desc === first) return { key, desc: !first }
  return null
}

const text = (a: string, b: string) => a.localeCompare(b, 'ko')

/** [빈 값인가, 비교 함수] — 빈 값은 방향과 상관없이 뒤로 */
function comparer(key: string): { empty: (r: VendorSortRow) => boolean; cmp: (a: VendorSortRow, b: VendorSortRow) => number } {
  const str = (pick: (r: VendorSortRow) => string) => ({ empty: (r: VendorSortRow) => !pick(r).trim(), cmp: (a: VendorSortRow, b: VendorSortRow) => text(pick(a), pick(b)) })
  const num = (pick: (r: VendorSortRow) => number | null) => ({ empty: (r: VendorSortRow) => pick(r) == null, cmp: (a: VendorSortRow, b: VendorSortRow) => (pick(a) ?? 0) - (pick(b) ?? 0) })
  if (key === 'dir') return { empty: () => false, cmp: (a, b) => (a.dir === b.dir ? 0 : a.dir === '수금' ? -1 : 1) }
  if (key === 'payee') return str(r => r.payee)
  if (key === 'category') return str(r => r.category)
  if (key === 'title') return str(r => r.title)
  if (key === 'ctype') return str(r => r.ctype)
  if (key === 'account') return str(r => r.bank)
  if (key === 'est') return { empty: () => false, cmp: (a, b) => a.est - b.est }
  if (key === 'card') return { empty: r => !r.cardCount, cmp: (a, b) => (a.cardCount ?? 0) - (b.cardCount ?? 0) }
  if (key === 'tax') return { empty: r => r.taxTotal === 0, cmp: (a, b) => a.taxMissing - b.taxMissing || a.taxTotal - b.taxTotal }
  if (key === 'contract') return num(r => r.contract)
  if (key === 'remain') return num(r => r.remain)
  if (key.startsWith('stage:')) {
    const k = key.slice(6)
    return { empty: r => !r.stage[k], cmp: (a, b) => a.stage[k]!.rank - b.stage[k]!.rank || text(a.stage[k]!.date || '9999', b.stage[k]!.date || '9999') }
  }
  return { empty: () => false, cmp: () => 0 }
}

/** rows 는 기본 순서로 받은 것 — 같은 값이면 그 순서를 지킴 */
export function sortVendors<T>(rows: T[], get: (t: T) => VendorSortRow, sort: VendorSort | null): T[] {
  if (!sort) return rows
  const { empty, cmp } = comparer(sort.key)
  return rows
    .map((t, i) => ({ t, i, r: get(t) }))
    .sort((a, b) => {
      if (sort.key !== 'dir' && a.r.dir !== b.r.dir) return a.r.dir === '수금' ? -1 : 1
      const ea = empty(a.r)
      const eb = empty(b.r)
      if (ea !== eb) return ea ? 1 : -1
      if (ea) return a.i - b.i
      const c = cmp(a.r, b.r)
      return (sort.desc ? -c : c) || a.i - b.i
    })
    .map(x => x.t)
}

const KEY = 'wkly-vendor-sort'

export function loadVendorSort(): VendorSort | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as VendorSort | null
    return v && typeof v.key === 'string' && typeof v.desc === 'boolean' ? v : null
  } catch {
    return null
  }
}

export function saveVendorSort(v: VendorSort | null) {
  try {
    if (v) localStorage.setItem(KEY, JSON.stringify(v))
    else localStorage.removeItem(KEY)
  } catch {
    /* 저장 못 해도 화면은 그대로 */
  }
}

/** 긴 구분 글이 낱말 중간에서 끊기지 않게: & · / · , 뒤에서만 줄을 바꿀 수 있게 함 */
export const softBreaks = (s: string) => s.replace(/([&/,·(])/g, c => (c === '(' ? `\u200b${c}` : `${c}\u200b`))

/** 잔금까지 다 끝난 줄은 아래로 — 2026-12-17 대표 '잔금 마무리된것들은 아래로 이동시켜'
 *  순서: 남은 업체 → 남은 누적 묶음 → 끝난 업체 → 끝난 누적 묶음 (각 묶음 안 순서는 그대로) */
export function settledLast<V, G>(vendors: V[], groups: G[], vDone: (v: V) => boolean, gDone: (g: G) => boolean): { v?: V; g?: G }[] {
  return [
    ...vendors.filter(v => !vDone(v)).map(v => ({ v })),
    ...groups.filter(g => !gDone(g)).map(g => ({ g })),
    ...vendors.filter(vDone).map(v => ({ v })),
    ...groups.filter(gDone).map(g => ({ g })),
  ]
}
