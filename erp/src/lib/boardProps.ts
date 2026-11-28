// 화이트보드 속성 줄 (2026-11-29 대표 '폰트 크기를 수정가능하게' · '피그마와 동일한 기준으로 수정할 수 있는 환경과 기능')
//  - 고른 요소의 자리 · 크기 · 글자 크기를 숫자로 고치고, 여러 개는 맞춤 · 같은 간격
//  - 순수 규칙 (시험 tests/board-props.test.ts) · 프레임은 여기서 다루지 않음(프레임 줄이 따로 있음)
export interface PEl { id: string; type?: string; x: number; y: number; width: number; height: number; version: number; versionNonce: number; isDeleted?: boolean; frameId?: string | null; containerId?: string | null; fontSize?: number; points?: readonly (readonly [number, number])[]; customData?: Record<string, unknown> | null; locked?: boolean; [k: string]: unknown }
export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
export interface Box { x: number; y: number; width: number; height: number }

const bump = <T extends PEl>(e: T, patch: Partial<PEl>, now: number): T => ({ ...e, ...patch, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2_000_000_000) + 1, updated: now })
const isFrameLike = (e: PEl) => e.type === 'frame' || e.type === 'magicframe' || !!e.customData?.frameBg
export const FONT_SIZES = [12, 14, 16, 20, 24, 28, 36, 48, 64, 96] as const
export const clampFont = (n: number) => Math.min(400, Math.max(6, Math.round(Number(n) || 0)))

/** 속성 줄이 다루는 것: 고른 것 중 프레임 · 프레임 바탕 · 잠긴 것 · 지운 것을 뺀 요소 */
export const editable = <T extends PEl>(els: readonly T[], ids: readonly string[]): T[] => { const s = new Set(ids); return els.filter(e => s.has(e.id) && !e.isDeleted && !isFrameLike(e) && !e.locked) }
/** 고른 것과 함께 움직여야 하는 것 (도형 안에 든 글) */
const withBound = <T extends PEl>(els: readonly T[], picked: readonly T[]): Set<string> => { const s = new Set(picked.map(e => e.id)); for (const e of els) if (!e.isDeleted && e.containerId && s.has(e.containerId)) s.add(e.id); return s }

export function boxOf(picked: readonly PEl[]): Box | null {
  if (!picked.length) return null
  const x1 = Math.min(...picked.map(e => e.x)), y1 = Math.min(...picked.map(e => e.y))
  const x2 = Math.max(...picked.map(e => e.x + e.width)), y2 = Math.max(...picked.map(e => e.y + e.height))
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
}
/** 고른 글(또는 고른 도형 안의 글)의 글자 크기 — 서로 다르면 null, 글이 없으면 undefined */
export function fontSizeOf(els: readonly PEl[], ids: readonly string[]): number | null | undefined {
  const s = withBound(els, editable(els, ids))
  const sizes = [...new Set(els.filter(e => s.has(e.id) && e.type === 'text' && !e.isDeleted).map(e => Math.round(Number(e.fontSize) || 20)))]
  return sizes.length === 0 ? undefined : sizes.length === 1 ? sizes[0] : null
}

/** 묶음의 왼쪽 위를 (x, y) 로 */
export function moveTo<T extends PEl>(els: readonly T[], ids: readonly string[], to: { x?: number; y?: number }, now = Date.now()): readonly T[] {
  const picked = editable(els, ids), b = boxOf(picked)
  if (!b) return els
  const dx = to.x === undefined || !Number.isFinite(to.x) ? 0 : Math.round(to.x) - b.x, dy = to.y === undefined || !Number.isFinite(to.y) ? 0 : Math.round(to.y) - b.y
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return els
  const s = withBound(els, picked)
  return els.map(e => (s.has(e.id) ? bump(e, { x: e.x + dx, y: e.y + dy }, now) : e))
}

/** 묶음의 크기를 (w, h) 로 — 왼쪽 위는 그대로 · 선은 점도 함께 · 글은 글자 크기도 세로 비율만큼 */
export function resizeTo<T extends PEl>(els: readonly T[], ids: readonly string[], to: { width?: number; height?: number }, now = Date.now()): readonly T[] {
  const picked = editable(els, ids), b = boxOf(picked)
  if (!b) return els
  const W = to.width === undefined || !(to.width > 0) ? b.width : Math.max(1, Math.round(to.width)), H = to.height === undefined || !(to.height > 0) ? b.height : Math.max(1, Math.round(to.height))
  const sx = b.width > 0 ? W / b.width : 1, sy = b.height > 0 ? H / b.height : 1
  if (Math.abs(sx - 1) < 0.0005 && Math.abs(sy - 1) < 0.0005) return els
  const s = withBound(els, picked)
  return els.map(e => {
    if (!s.has(e.id)) return e
    const patch: Partial<PEl> = { x: b.x + (e.x - b.x) * sx, y: b.y + (e.y - b.y) * sy, width: e.width * sx, height: e.height * sy }
    if (Array.isArray(e.points)) patch.points = e.points.map(p => [p[0] * sx, p[1] * sy] as const)
    if (e.type === 'text') patch.fontSize = Math.max(1, (Number(e.fontSize) || 20) * sy)
    return bump(e, patch, now)
  })
}

/** 글자 크기 바꾸기: 고른 글 + 고른 도형 안의 글. 글 상자는 같은 비율로 늘림(가운데 · 오른쪽 맞춤 글은 그 기준을 지킴) */
export function setFontSize<T extends PEl>(els: readonly T[], ids: readonly string[], size: number, now = Date.now()): readonly T[] {
  const want = clampFont(size)
  const s = withBound(els, editable(els, ids))
  let changed = false
  const next = els.map(e => {
    if (!s.has(e.id) || e.type !== 'text' || e.isDeleted) return e
    const old = Number(e.fontSize) || 20
    if (Math.abs(old - want) < 0.01) return e
    changed = true
    const k = want / old, w = e.width * k, h = e.height * k
    const ax = e.textAlign === 'center' ? (e.width - w) / 2 : e.textAlign === 'right' ? e.width - w : 0
    const ay = e.containerId ? (e.height - h) / 2 : 0
    return bump(e, { fontSize: want, width: w, height: h, x: e.x + ax, y: e.y + ay }, now)
  })
  return changed ? next : els
}

/** 맞춤: 여러 개면 묶음 상자 기준, 하나면 frame(그 요소가 든 프레임 상자) 기준 */
export function alignTo<T extends PEl>(els: readonly T[], ids: readonly string[], how: Align, frame: Box | null = null, now = Date.now()): readonly T[] {
  const picked = editable(els, ids)
  const ref = picked.length > 1 ? boxOf(picked) : frame
  if (!ref || !picked.length) return els
  const move = new Map<string, { dx: number; dy: number }>()
  for (const e of picked) {
    const dx = how === 'left' ? ref.x - e.x : how === 'center' ? ref.x + ref.width / 2 - (e.x + e.width / 2) : how === 'right' ? ref.x + ref.width - (e.x + e.width) : 0
    const dy = how === 'top' ? ref.y - e.y : how === 'middle' ? ref.y + ref.height / 2 - (e.y + e.height / 2) : how === 'bottom' ? ref.y + ref.height - (e.y + e.height) : 0
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) move.set(e.id, { dx, dy })
  }
  if (!move.size) return els
  return els.map(e => { const m = move.get(e.id) ?? (e.containerId ? move.get(e.containerId) : undefined); return m && !e.isDeleted ? bump(e, { x: e.x + m.dx, y: e.y + m.dy }, now) : e })
}

/** 같은 간격으로: 양 끝은 그대로 두고 사이 틈을 같게 (3개 이상) */
export function distribute<T extends PEl>(els: readonly T[], ids: readonly string[], axis: 'h' | 'v', now = Date.now()): readonly T[] {
  const picked = editable(els, ids)
  if (picked.length < 3) return els
  const pos = (e: PEl) => (axis === 'h' ? e.x : e.y), len = (e: PEl) => (axis === 'h' ? e.width : e.height)
  const sorted = [...picked].sort((a, b) => pos(a) - pos(b))
  const first = sorted[0], last = sorted[sorted.length - 1]
  const gap = (pos(last) + len(last) - pos(first) - sorted.reduce((n, e) => n + len(e), 0)) / (sorted.length - 1)
  const move = new Map<string, number>()
  let at = pos(first)
  for (const e of sorted) { const d = at - pos(e); if (Math.abs(d) > 0.01) move.set(e.id, d); at += len(e) + gap }
  if (!move.size) return els
  return els.map(e => { const d = move.get(e.id) ?? (e.containerId ? move.get(e.containerId) : undefined); return d !== undefined && !e.isDeleted ? bump(e, axis === 'h' ? { x: e.x + d } : { y: e.y + d }, now) : e })
}
