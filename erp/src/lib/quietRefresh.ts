import type { DependencyList } from 'react'

/**
 * 이번 다시 읽기가 '조용히'인지: 앞 읽기와 비교해 바뀐 것이 전역 version 칸뿐일 때만 true.
 * 사람이 기간 · 거르기 · 다시 불러오기(reload)를 바꾼 것이면 false (그때는 '불러오는 중'을 보임)
 */
export function quietRefresh(prev: { deps: DependencyList; version: number | undefined; tick: number } | null, deps: DependencyList, version: number | undefined, tick: number): boolean {
  if (!prev || version === undefined || prev.version === version || prev.tick !== tick || prev.deps.length !== deps.length) return false
  let changed = false
  for (let i = 0; i < deps.length; i++) {
    if (Object.is(prev.deps[i], deps[i])) continue
    if (prev.deps[i] === prev.version && deps[i] === version) { changed = true; continue }
    return false
  }
  return changed
}
