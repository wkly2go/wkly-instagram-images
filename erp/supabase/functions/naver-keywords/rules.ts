// 네이버 검색어 조정의 규칙 (2026-12-28 · 순수 함수 · 시험 tests/naver-keywords.test.ts)
//  승인된 집행안의 하루 예산 · 총액 · 기간은 여기서 바꿀 수 없음 — 클릭당 입찰가와 검색어, 확장 소재만

export const BID_MAX = 5000
export interface Group { name: string; keywords: string[]; landing?: string; bids?: Record<string, number> }
export interface Ext { group: number; type: 'HEADLINE' | 'DESCRIPTION' | 'DESCRIPTION_EXTRA' | 'SUB_LINKS'; body: unknown }
export interface Change { bids?: { group: number; keyword: string; bid: number }[]; add?: { group: number; keyword: string; bid: number }[]; off?: { group: number; keyword: string }[]; ext?: Ext[]; groupBid?: { group: number; bid: number }[]; block?: { group: number; keyword: string }[] }

const OURS = /^https:\/\/(www\.)?thewklyn\.com(\/|$)/
const TEXT = /^[가-힣A-Za-z0-9 ~!#$%&():;?=+,\-./"']+$/
const len = (v: unknown, a: number, b: number) => typeof v === 'string' && v.length >= a && v.length <= b && TEXT.test(v)

/** 팝업(또는 대관 · 공간)이 들어간 말만 — '광고' · '홍보'만 있는 검색어와 쓰지 않기로 한 브랜드는 막음 */
export function keywordProblem(k: string): string | null {
  if (!/^[가-힣A-Za-z0-9]{2,25}$/.test(k)) return `검색어의 꼴이 맞지 않습니다: ${k}`
  if (/하이브|HYBE|포켓몬|POKEMON/i.test(k)) return `광고에 쓰지 않는 이름입니다: ${k}`
  if (!/팝업|대관/.test(k)) return `팝업이나 대관이 들어간 검색어만 넣습니다: ${k}`
  return null
}

function extProblem(e: Ext): string | null {
  const b = e.body as Record<string, unknown>
  if (e.type === 'SUB_LINKS') {
    const l = e.body as { name?: unknown; final?: unknown }[]
    if (!Array.isArray(l) || l.length < 3 || l.length > 4 || new Set(l.map(x => x.name)).size !== l.length) return '서브 링크는 이름이 다른 3~4개여야 합니다.'
    return l.every(x => len(x.name, 1, 6) && typeof x.final === 'string' && OURS.test(x.final)) ? null : '서브 링크의 이름(1~6자)과 주소(우리 홈페이지)를 확인해 주세요.'
  }
  if (!b || typeof b !== 'object') return '확장 소재의 내용이 없습니다.'
  if (e.type === 'HEADLINE') return len(b.headline, 1, 15) ? null : '추가 제목은 1~15자입니다.'
  if (e.type === 'DESCRIPTION') return len(b.description, 1, 14) ? null : '홍보 문구는 1~14자입니다.'
  if (e.type === 'DESCRIPTION_EXTRA') return len(b.description, 1, 45) ? null : '추가 설명은 1~45자입니다.'
  return '모르는 확장 소재입니다.'
}

/** 바꾸기 전에 모두 확인 — 하나라도 걸리면 아무것도 바꾸지 않음 */
export function changeProblems(groups: Group[], c: Change): string[] {
  const out: string[] = [], at = (i: number) => Number.isInteger(i) ? groups[i] : undefined
  const bidOk = (n: number) => Number.isInteger(n) && n >= 70 && n <= BID_MAX && n % 10 === 0
  for (const x of [...(c.bids ?? []), ...(c.add ?? [])]) if (!bidOk(x.bid)) out.push(`입찰가는 70~5,000 사이의 10 단위여야 합니다: ${x.keyword}`)
  for (const x of [...(c.bids ?? []), ...(c.off ?? [])]) if (!at(x.group)?.keywords.includes(x.keyword)) out.push(`집행안에 없는 검색어입니다: ${x.keyword}`)
  for (const x of c.add ?? []) {
    const p = keywordProblem(x.keyword)
    if (p) out.push(p)
    if (!at(x.group)) out.push(`광고그룹이 없습니다: ${x.keyword}`)
    // 집행안에는 있는데 네이버에 들어가지 않은 것은 같은 묶음에 다시 넣을 수 있게 (네이버에 이미 있으면 넣기 직전에 막음)
    if (groups.some((g, i) => i !== x.group && g.keywords.includes(x.keyword))) out.push(`다른 묶음에 있는 검색어입니다: ${x.keyword}`)
  }
  for (const e of c.ext ?? []) { const p = at(e.group) ? extProblem(e) : '광고그룹이 없습니다.'; if (p) out.push(p) }
  // 묶음 입찰가는 넣지 않은 비슷한 검색어에 쓰임 — 내리기만(올리는 것은 넣기 직전에 막음)
  for (const x of c.groupBid ?? []) if (!at(x.group) || !bidOk(x.bid)) out.push(`묶음 입찰가를 확인해 주세요: ${x.group} ${x.bid}`)
  for (const x of c.block ?? []) {
    if (!at(x.group) || !/^[가-힣A-Za-z0-9]{2,25}$/.test(x.keyword)) out.push(`제외 검색어를 확인해 주세요: ${x.keyword}`)
    if (groups.some(g => g.keywords.includes(x.keyword))) out.push(`우리가 넣은 검색어는 제외하지 않습니다: ${x.keyword}`)
  }
  if (!(c.bids?.length || c.add?.length || c.off?.length || c.ext?.length || c.groupBid?.length || c.block?.length)) out.push('바꿀 것이 없습니다.')
  return out
}

/** 네이버의 검색량 칸은 숫자이거나 '< 10' */
export const volume = (v: unknown) => typeof v === 'number' ? v : /^<\s*10$/.test(String(v)) ? 5 : Number(v) || 0
