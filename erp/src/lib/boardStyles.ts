// 위클리 보드 — 함께 쓰는 색 · 글자 모양 (2026-12-26 '남은 기능 이어서 만들기' · 피그마의 스타일)
//  - 회사 공통 표(board_styles)에 이름과 값을 두고, 요소에는 '어느 것을 어떤 값으로 썼는지'만 적음: customData.st = { bg | line | text: [id, 값] }
//  - 지금 요소의 값이 적어 둔 값과 다르면 사람이 따로 고친 것 → 이어진 것으로 보지 않음(피그마의 떼기) — 어디서 고쳐도 저절로 떨어짐
//  - 값을 바꾸면 이어진 곳만 새 값으로. 순수 규칙 (시험 tests/board-styles.test.ts) · 글 상자 크기는 편집기가 다시 잼
import { isClosedLine, type PEl } from './boardProps.ts'

export interface TextLook { f: number; s: number; l: number }
export interface BoardStyle { id: string; kind: '색' | '글자'; name: string; color: string | null; look: TextLook | null; created_by?: string | null }
export type NewBoardStyle = Pick<BoardStyle, 'kind' | 'name' | 'color' | 'look'>
/** 채우기 · 선(글은 글자 색) · 글자 모양 */
export type StyleSlot = 'bg' | 'line' | 'text'
type Links = Partial<Record<StyleSlot, [string, string]>>

const bump = <T extends PEl>(e: T, patch: Partial<PEl>, now: number): T => ({ ...e, ...patch, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2_000_000_000) + 1, updated: now })
const linksOf = (e: PEl): Links => (e.customData?.st && typeof e.customData.st === 'object' ? e.customData.st as Links : {})
export const lookKey = (v: TextLook) => `${v.f}|${Math.round(v.s * 10) / 10}|${Math.round(v.l * 100)}`
export const lookOf = (e: PEl): TextLook => ({ f: Number(e.fontFamily ?? 2), s: Math.round((Number(e.fontSize) || 20) * 10) / 10, l: Math.round((Number(e.lineHeight) || 1.25) * 100) / 100 })
export const styleValue = (s: Pick<BoardStyle, 'color' | 'look'>) => (s.look ? lookKey(s.look) : String(s.color ?? '').toLowerCase())
const valueAt = (e: PEl, slot: StyleSlot) => (slot === 'text' ? lookKey(lookOf(e)) : String((slot === 'bg' ? e.backgroundColor : e.strokeColor) ?? '').toLowerCase())

/** 이 칸에 이어진 것의 id — 사람이 따로 고쳤으면 null */
export function styleAt(e: PEl, slot: StyleSlot): string | null {
  const l = linksOf(e)[slot]
  return Array.isArray(l) && l[1] === valueAt(e, slot) ? l[0] : null
}
/** 여러 개를 골랐을 때: 모두 같은 것에 이어졌으면 그 id */
export function styleOfPicked(els: readonly PEl[], ids: readonly string[], slot: StyleSlot, texts: boolean): string | null {
  const got = targets(els, ids, slot, texts).map(e => styleAt(e, slot))
  return got.length && got.every(v => v === got[0]) ? got[0] : null
}
const isBg = (e: PEl) => !!e.customData?.frameBg
/** 고른 것 가운데 그 칸을 쓰는 요소. texts = 글자 쪽(글 · 도형 안의 글) */
function targets(els: readonly PEl[], ids: readonly string[], slot: StyleSlot, texts: boolean): PEl[] {
  const s = new Set(ids)
  return els.filter(e => !e.isDeleted && !e.locked && !isBg(e) && e.type !== 'frame' && e.type !== 'magicframe' && (texts || slot === 'text'
    ? e.type === 'text' && (s.has(e.id) || (!!e.containerId && s.has(e.containerId)))
    : s.has(e.id) && e.type !== 'text' && e.type !== 'image' && (slot === 'line' || e.type !== 'arrow')))
}
const put = <T extends PEl>(e: T, slot: StyleSlot, s: BoardStyle, now: number): T => {
  const patch: Partial<PEl> = { customData: { ...(e.customData ?? {}), st: { ...linksOf(e), [slot]: [s.id, styleValue(s)] } } }
  if (slot === 'bg') { patch.backgroundColor = s.color!; patch.fillStyle = 'solid' } else if (slot === 'line') patch.strokeColor = s.color!
  else if (s.look) { patch.fontFamily = s.look.f; patch.fontSize = s.look.s; patch.lineHeight = s.look.l }
  return bump(e, patch, now)
}
export const fitsSlot = (s: Pick<BoardStyle, 'color' | 'look'>, slot: StyleSlot) => (slot === 'text' ? !!s.look : !!s.color && /^#[0-9a-f]{6}$/i.test(s.color))

/** 고른 것에 쓰기 */
export function putStyle<T extends PEl>(els: readonly T[], ids: readonly string[], slot: StyleSlot, s: BoardStyle, texts = false, now = Date.now()): readonly T[] {
  if (!fitsSlot(s, slot)) return els
  const hit = new Set(targets(els, ids, slot, texts).map(e => e.id))
  const need = (e: PEl) => hit.has(e.id) && !(styleAt(e, slot) === s.id && valueAt(e, slot) === styleValue(s))
  return els.some(need) ? els.map(e => (need(e) ? put(e, slot, s, now) : e)) : els
}
/** 색 하나를 고른 것에: 도형은 채우기 · 선과 화살표는 선 · 글은 글자 색. 도형과 함께 고른 그 안의 글은 그대로(바탕과 같은 색이 되어 안 보이지 않게) */
export function putColor<T extends PEl>(els: readonly T[], ids: readonly string[], s: BoardStyle, now = Date.now()): readonly T[] {
  const on = els.filter(e => ids.includes(e.id)), pick = (f: (e: T) => boolean) => on.filter(f).map(e => e.id)
  const wire = pick(e => e.type === 'arrow' || (e.type === 'line' && !isClosedLine(e)))
  const said = pick(e => e.type === 'text' && !(e.containerId && ids.includes(e.containerId)))
  return putStyle(putStyle(putStyle(els, ids.filter(i => !wire.includes(i)), 'bg', s, false, now), wire, 'line', s, false, now), said, 'line', s, true, now)
}
/** 페이지 바탕에 쓰기 */
export function putPageStyle<T extends PEl>(els: readonly T[], frameId: string, s: BoardStyle, now = Date.now()): readonly T[] {
  if (!fitsSlot(s, 'bg')) return els
  const need = (e: PEl) => isBg(e) && !e.isDeleted && e.frameId === frameId && !(styleAt(e, 'bg') === s.id && valueAt(e, 'bg') === styleValue(s))
  return els.some(need) ? els.map(e => (need(e) ? put(e, 'bg', s, now) : e)) : els
}
/** 떼기: 모양은 그대로 두고 이어진 것만 끊음 */
export function dropStyle<T extends PEl>(els: readonly T[], ids: readonly string[], slot: StyleSlot, texts = false, now = Date.now()): readonly T[] {
  const hit = new Set(targets(els, ids, slot, texts).filter(e => linksOf(e)[slot]).map(e => e.id))
  return hit.size ? els.map(e => {
    if (!hit.has(e.id)) return e
    const st = { ...linksOf(e) }
    delete st[slot]
    return bump(e, { customData: { ...(e.customData ?? {}), st } }, now)
  }) : els
}
const SLOTS: StyleSlot[] = ['bg', 'line', 'text']
/** 이 보드에서 쓰는 곳 수 · 그 가운데 아직 예전 값인 곳 수 */
export function styleUse(els: readonly PEl[], s: BoardStyle): { n: number; old: number } {
  let n = 0, old = 0
  for (const e of els) if (!e.isDeleted && e.customData?.st) for (const k of SLOTS) if (styleAt(e, k) === s.id) { n++; if (valueAt(e, k) !== styleValue(s)) old++ }
  return { n, old }
}
/** 이어진 곳을 지금 값으로 (잠근 것도 — 이름으로 이어 둔 것이라 함께 바뀌어야 함) */
export function syncStyle<T extends PEl>(els: readonly T[], s: BoardStyle, now = Date.now()): readonly T[] {
  let changed = false
  const next = els.map(e => {
    if (e.isDeleted || !e.customData?.st) return e
    let out = e
    for (const k of SLOTS) if (styleAt(e, k) === s.id && fitsSlot(s, k) && valueAt(e, k) !== styleValue(s)) { out = put(out, k, s, now); changed = true }
    return out === e ? e : { ...out, version: e.version + 1 }
  })
  return changed ? next : els
}
