// 고른 요소에 하는 일 (2026-12-24): 위 도구 줄 · 오른쪽 누르기 · 단축키가 같은 것을 씀
import { align, placed, spread, styleOf, withStyle, type Side, type Style } from '../../../lib/studio/arrange'
import { cloned, newId, patch, reorder, sizeOf, textOf, withGroup, type Box, type Layer } from '../../../lib/studio/layers'
import { tinted } from '../../../lib/studio/brush'
import type { StudioDoc } from '../../../lib/studio/model'

export type Placed = Box & { id: string; r?: number; lock?: boolean; k?: string }
/** 복사한 요소와 모양. 장과 콘텐츠를 옮겨 다녀도 남음 */
export const board: { layers: Layer[]; style: Style | null } = { layers: [], style: null }
export const MARK = 'wkly-studio-copy'

export interface Acts {
  mine: Layer[]; one: Layer | null; locked: boolean; grouped: boolean
  set: (fn: (l: Layer) => Partial<Layer>, tag?: string) => void
  copy: () => void; paste: (at?: { x: number; y: number }) => void; double: () => void; remove: () => void
  order: (to: 'front' | 'back' | 'up' | 'down') => void
  group: () => void; ungroup: () => void; lock: () => void
  copyStyle: () => void; pasteStyle: () => void
  align: (to: Side) => void; spread: (way: 'x' | 'y') => void
  /** 사진을 이 장 바탕으로 */ behind: () => void
}
export function actsOf({ doc, page: at, layers, picked, boxes, onChange, onPick }: { doc: StudioDoc; page: number; layers: Layer[]; picked: string[]; boxes: () => Placed[]; onChange: (list: Layer[], tag?: string) => void; onPick: (ids: string[]) => void }): Acts {
  const mine = layers.filter(l => picked.includes(l.id)), ids = mine.map(l => l.id), open = mine.filter(l => !l.lock), one = mine.length === 1 ? mine[0] : null, page = sizeOf(doc)
  const locked = !!mine.length && !open.length, grouped = mine.length > 1 && !!mine[0].g && mine.every(l => l.g === mine[0].g)
  const add = (list: Layer[]) => { if (!list.length) return; onChange([...layers, ...list]); onPick(list.map(l => l.id)) }
  // 제안서: 글 칸 · 색 칸과의 이음은 그 장에서만 맞으니, 다른 장으로 갈 수 있는 것은 보이는 글과 색으로 굳힘
  const plain = (l: Layer): Layer => (doc.size === 'a4' ? { ...tinted(l, doc, at), tint: undefined, auto: undefined, ...(l.t === 'text' ? { s: textOf(l, doc, at) } : {}) } : l)
  return {
    mine, one, locked, grouped,
    set: (fn, tag) => onChange(patch(layers, ids, fn), tag),
    copy: () => { if (mine.length) board.layers = structuredClone(mine.map(plain)) },
    paste: at => add(at ? placed(cloned(board.layers, 0), 0, 0, at) : cloned(board.layers)),
    double: () => add(cloned(open.map(l => ({ ...l, auto: undefined })))),
    remove: () => { if (!open.length) return; onChange(layers.filter(l => l.lock || !ids.includes(l.id))); onPick([]) },
    order: to => onChange(reorder(layers, ids, to)),
    group: () => { const g = newId(); onChange(patch(layers, ids, () => ({ g }))) },
    ungroup: () => onChange(patch(layers, withGroup(layers, ids), () => ({ g: undefined }))),
    lock: () => onChange(patch(layers, ids, () => ({ lock: locked ? undefined : true }))),
    copyStyle: () => { if (one) board.style = styleOf(tinted(one, doc, at)) },
    pasteStyle: () => { if (board.style) onChange(patch(withStyle(layers, ids, board.style), ids, () => ({ tint: undefined }))) },
    align: to => onChange(align(layers, boxes(), ids, to, page)),
    spread: way => onChange(spread(layers, boxes(), ids, way)),
    behind: () => { if (!one) return; onChange(reorder(patch(layers, [one.id], () => ({ x: 0, y: 0, w: page.w, h: page.h, r: undefined, rd: undefined, mask: undefined, lock: true, g: undefined })), [one.id], 'back')); onPick([]) },
  }
}
/** 옆 판에서 끌어다 놓는 것 */
export type Carry = { kind: 'photo'; id: string } | { kind: 'layers'; make: () => Layer[] }
export const carrying: { now: Carry | null } = { now: null }
