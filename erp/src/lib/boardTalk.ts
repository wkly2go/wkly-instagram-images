// 보드 댓글의 자리 · 묶음 계산 (2026-12-26) — 화면 없이 시험할 수 있게 따로
import type { BoardComment } from './boardExtraApi'

export interface TalkEl { id: string; type: string; x: number; y: number; width: number; height: number; isDeleted?: boolean }
export interface Thread { root: BoardComment; replies: BoardComment[]; no: number }

/** 찍은 곳의 맨 위 요소에 붙임(요소를 옮기면 댓글도 따라감) · 빈 곳이면 보드 자리 그대로 */
export function anchorAt(els: readonly TalkEl[], x: number, y: number): { element_id: string | null; x: number; y: number } {
  const hit = [...els].reverse().find(e => {
    if (e.isDeleted) return false
    const l = Math.min(e.x, e.x + e.width), t = Math.min(e.y, e.y + e.height)
    return x >= l && y >= t && x <= l + Math.abs(e.width) && y <= t + Math.abs(e.height)
  })
  return hit ? { element_id: hit.id, x: x - hit.x, y: y - hit.y } : { element_id: null, x, y }
}
/** 댓글의 지금 자리 (붙어 있던 요소가 지워졌으면 그 자리에 남음 · 아예 없으면 null) */
export function pinSpot(els: ReadonlyMap<string, TalkEl>, c: Pick<BoardComment, 'element_id' | 'x' | 'y'>): { x: number; y: number } | null {
  if (!c.element_id) return { x: c.x, y: c.y }
  const e = els.get(c.element_id)
  return e ? { x: e.x + c.x, y: e.y + c.y } : null
}
/** 댓글 묶음: 번호는 만든 순서대로 (해결해도 번호가 안 바뀜) */
export function threads(list: readonly BoardComment[]): Thread[] {
  return list.filter(c => !c.parent_id).map((root, i) => ({ root, no: i + 1, replies: list.filter(c => c.parent_id === root.id) }))
}
/** 지금 치고 있는 '@이름' — 없으면 null */
export const mentionQuery = (text: string): string | null => /(?:^|\s)@([^\s@]{0,12})$/.exec(text)?.[1] ?? null
export const putMention = (text: string, name: string) => text.replace(/@([^\s@]{0,12})$/, `@${name} `)
