// 메뉴 접기 (2026-12-20 · 제안 5번 ②): 관리자가 고른 메뉴를 모든 팀원의 왼쪽 메뉴에서 '접어 둔 메뉴' 묶음으로 옮김 — 없애지 않음.
// 저장은 app_settings 'menu_folded'(RPC menu_fold_set · 관리자만) · 화면은 이 브라우저에 사본을 두어 깜빡임 없이 그림.
export const FOLD_GROUP = '접어 둔 메뉴'
export const FOLD_EVENT = 'wkly-menu-folded'
const CACHE = 'wkly-menu-folded'

/** 저장된 값에서 쓸 수 있는 메뉴 열쇠만 — '관리'는 접지 않음(되돌릴 자리가 숨음) */
export const cleanFolded = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && /^[A-Za-z]{2,30}$/.test(x) && x !== 'admin'))].slice(0, 40) : []

export const readFoldedCache = (): string[] => {
  try {
    return cleanFolded(JSON.parse(localStorage.getItem(CACHE) ?? '[]'))
  } catch {
    return []
  }
}
export const writeFoldedCache = (keys: readonly string[]) => {
  try {
    localStorage.setItem(CACHE, JSON.stringify(keys))
    window.dispatchEvent(new Event(FOLD_EVENT))
  } catch {
    /* 기억 못 해도 다음에 서버 값을 다시 읽음 */
  }
}

/** 묶음마다 보일 줄과 접어 둔 줄을 나눔 — 접어 둔 것은 원래 순서 그대로 맨 아래 묶음으로 */
export function splitFolded<T extends string, G extends { label: string; tabs: T[] }>(groups: readonly G[], folded: readonly string[]): { groups: G[]; folded: T[] } {
  const set = new Set(folded)
  return { groups: groups.map(g => ({ ...g, tabs: g.tabs.filter(k => !set.has(k)) })), folded: groups.flatMap(g => g.tabs.filter(k => set.has(k))) }
}

/** 능력 지표의 '쓰이는 기능' 가운데 메뉴와 꼭 맞는 것만 — 30일 기록이 0건이면 그 메뉴 옆에 '30일 기록 없음' (광고 · 영업처럼 여러 기능이 섞인 메뉴는 표시하지 않음) */
const FEATURE_MENUS: Record<string, string[]> = {
  '회계 장부': ['ledger'],
  '설계 · 견적': ['design', 'designOrders', 'designCards'],
  일위대가: ['ilwi'],
  스펙북: ['designMaterials'],
  '정부지원 검토': ['gov'],
  '현장 실측': ['site'],
}
export function unusedMenus(items: readonly { name: string; n?: number }[]): string[] {
  const out = new Set<string>()
  for (const it of items) if ((it.n ?? 0) === 0) for (const k of FEATURE_MENUS[it.name] ?? []) out.add(k)
  return [...out]
}
