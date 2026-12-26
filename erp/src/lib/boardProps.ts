// 화이트보드 속성 줄 (2026-11-29 대표 '폰트 크기를 수정가능하게' · '피그마와 동일한 기준으로 수정할 수 있는 환경과 기능')
//  - 고른 요소의 자리 · 크기 · 글자 크기를 숫자로 고치고, 여러 개는 맞춤 · 같은 간격
//  - 순수 규칙 (시험 tests/board-props.test.ts) · 프레임은 여기서 다루지 않음(프레임 줄이 따로 있음)
export interface PEl { id: string; type?: string; x: number; y: number; width: number; height: number; version: number; versionNonce: number; isDeleted?: boolean; frameId?: string | null; containerId?: string | null; fontSize?: number; points?: readonly (readonly [number, number])[]; customData?: Record<string, unknown> | null; locked?: boolean; [k: string]: unknown }
/** 처음과 끝이 이어진 선 = 색을 채울 수 있는 도형 */
export const isClosedLine = (e: { type?: string; points?: unknown }) => {
  const p = e.points as [number, number][] | undefined
  return e.type === 'line' && Array.isArray(p) && p.length > 3 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 1
}
export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
export interface Box { x: number; y: number; width: number; height: number }

const bump = <T extends PEl>(e: T, patch: Partial<PEl>, now: number): T => ({ ...e, ...patch, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2_000_000_000) + 1, updated: now })
const isFrameLike = (e: PEl) => e.type === 'frame' || e.type === 'magicframe' || !!e.customData?.frameBg
export const FONT_SIZES = [12, 14, 16, 20, 24, 28, 36, 48, 64, 96] as const
const clampFont = (n: number) => Math.min(400, Math.max(6, Math.round(Number(n) || 0)))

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

// ── 피그마식 속성 패널 (2026-11-29 대표 '피그마와 동일한 사용자 환경') ─────────────────────────
/** 고른 것들의 한 값 — 모두 같으면 그 값, 다르면 null(여러 값), 해당 요소가 없으면 undefined */
const same = <V,>(vals: V[]): V | null | undefined => (vals.length === 0 ? undefined : vals.every(v => v === vals[0]) ? vals[0] : null)
const textsOf = <T extends PEl>(els: readonly T[], ids: readonly string[]): T[] => { const s = withBound(els, editable(els, ids)); return els.filter(e => s.has(e.id) && e.type === 'text' && !e.isDeleted) }
const ROUNDABLE = new Set(['rectangle', 'diamond', 'image'])
interface StyleRead {
  opacity: number | null | undefined
  /** 모서리 반경 px — 둥글릴 수 있는 도형이 없으면 undefined */
  radius: number | null | undefined
  fill: string | null | undefined
  stroke: string | null | undefined
  strokeWidth: number | null | undefined
  fontFamily: number | null | undefined
  lineHeight: number | null | undefined
  textAlign: string | null | undefined
  textColor: string | null | undefined
  /** 글만 골랐는지 (채우기 = 글자 색) */
  onlyText: boolean
}
export function styleOf(els: readonly PEl[], ids: readonly string[]): StyleRead {
  const picked = editable(els, ids)
  const shapes = picked.filter(e => e.type !== 'text')
  const texts = textsOf(els, ids)
  // Excalidraw's default rounding (no value) is a quarter of the short side, capped at 32
  const radiusOf = (e: PEl) => { const r = e.roundness as { value?: number } | null | undefined; return !r ? 0 : Math.round(r.value ?? Math.min(32, Math.min(e.width, e.height) * 0.25)) }
  return {
    opacity: same(picked.map(e => Math.round(Number(e.opacity ?? 100)))),
    radius: same(shapes.filter(e => ROUNDABLE.has(String(e.type))).map(radiusOf)),
    fill: same(shapes.filter(e => (e.type !== 'arrow' && e.type !== 'line') || isClosedLine(e)).map(e => String(e.backgroundColor ?? 'transparent'))),
    stroke: same(shapes.map(e => String(e.strokeColor ?? '#1e1e1e'))),
    strokeWidth: same(shapes.map(e => Number(e.strokeWidth ?? 2))),
    fontFamily: same(texts.map(e => Number(e.fontFamily ?? 2))),
    lineHeight: same(texts.map(e => Math.round(Number(e.lineHeight ?? 1.25) * 100) / 100)),
    textAlign: same(texts.map(e => String(e.textAlign ?? 'left'))),
    textColor: same(texts.map(e => String(e.strokeColor ?? '#1e1e1e'))),
    onlyText: picked.length > 0 && shapes.length === 0,
  }
}
export const isColor = (v: string) => /^#[0-9a-f]{6}$/i.test(v) || v === 'transparent'
/** 도형 값 바꾸기: 불투명도(모든 요소 · 안의 글 포함) · 채움 · 선 색 · 선 굵기 · 모서리 반경(0 = 각짐) */
export function setShapeStyle<T extends PEl>(els: readonly T[], ids: readonly string[], p: { opacity?: number; fill?: string; stroke?: string; strokeWidth?: number; radius?: number }, now = Date.now()): readonly T[] {
  const picked = new Set(editable(els, ids).map(e => e.id))
  const bound = withBound(els, els.filter(e => picked.has(e.id)))
  let changed = false
  const next = els.map(e => {
    if (e.isDeleted || !bound.has(e.id)) return e
    const patch: Partial<PEl> = {}
    if (p.opacity !== undefined) patch.opacity = Math.min(100, Math.max(0, Math.round(p.opacity)))
    if (picked.has(e.id) && e.type !== 'text') {
      if (p.fill !== undefined && isColor(p.fill) && ((e.type !== 'arrow' && e.type !== 'line') || isClosedLine(e))) patch.backgroundColor = p.fill
      if (p.stroke !== undefined && isColor(p.stroke)) patch.strokeColor = p.stroke
      if (p.strokeWidth !== undefined) patch.strokeWidth = Math.min(40, Math.max(0.5, p.strokeWidth))
      if (p.radius !== undefined && ROUNDABLE.has(String(e.type))) patch.roundness = p.radius <= 0 ? null : { type: 3, value: Math.min(Math.round(p.radius), Math.round(Math.min(e.width, e.height) / 2)) }
    }
    const keys = Object.keys(patch) as (keyof PEl)[]
    if (!keys.length || keys.every(k => JSON.stringify(e[k]) === JSON.stringify(patch[k]))) return e
    changed = true
    return bump(e, patch, now)
  })
  return changed ? next : els
}
/** 글 값 바꾸기: 글꼴 · 행간(높이를 같은 비율로) · 정렬 · 글자 색 — 고른 글과 고른 도형 안의 글 */
export function setTextStyle<T extends PEl>(els: readonly T[], ids: readonly string[], p: { fontFamily?: number; lineHeight?: number; textAlign?: 'left' | 'center' | 'right'; color?: string }, now = Date.now()): readonly T[] {
  const s = new Set(textsOf(els, ids).map(e => e.id))
  let changed = false
  const next = els.map(e => {
    if (!s.has(e.id)) return e
    const patch: Partial<PEl> = {}
    if (p.fontFamily !== undefined && Number(e.fontFamily) !== p.fontFamily) patch.fontFamily = p.fontFamily
    if (p.lineHeight !== undefined) {
      const old = Number(e.lineHeight) || 1.25, want = Math.min(4, Math.max(0.8, p.lineHeight))
      if (Math.abs(old - want) > 0.004) { patch.lineHeight = want; patch.height = e.height * (want / old) }
    }
    if (p.textAlign !== undefined && e.textAlign !== p.textAlign) patch.textAlign = p.textAlign
    if (p.color !== undefined && isColor(p.color) && p.color !== 'transparent' && e.strokeColor !== p.color) patch.strokeColor = p.color
    if (!Object.keys(patch).length) return e
    changed = true
    return bump(e, patch, now)
  })
  return changed ? next : els
}

// ── 2026-12-19 피그마식 보강: 회전 각도 · 간격을 정해 쌓기(자동 레이아웃의 '가지런히') ─────────────
const DEG = 180 / Math.PI
/** 고른 것의 회전 각도(도 · 0~359) — 서로 다르면 null, 없으면 undefined */
export function angleOf(els: readonly PEl[], ids: readonly string[]): number | null | undefined {
  const vals = editable(els, ids).map(e => ((Math.round((Number((e as { angle?: number }).angle) || 0) * DEG) % 360) + 360) % 360)
  return vals.length === 0 ? undefined : vals.every(v => v === vals[0]) ? vals[0] : null
}
/** 회전 각도를 도 단위로 (도형 안의 글도 함께) */
export function rotateTo<T extends PEl>(els: readonly T[], ids: readonly string[], deg: number, now = Date.now()): readonly T[] {
  if (!Number.isFinite(deg)) return els
  const want = ((((Math.round(deg) % 360) + 360) % 360) / DEG)
  const s = withBound(els, editable(els, ids))
  let changed = false
  const next = els.map(e => {
    if (!s.has(e.id) || e.isDeleted) return e
    if (Math.abs((Number((e as { angle?: number }).angle) || 0) - want) < 0.0005) return e
    changed = true
    return bump(e, { angle: want } as Partial<PEl>, now)
  })
  return changed ? next : els
}
/** 간격을 정해 한 줄(가로) · 한 칸(세로)로 쌓기 — 지금 놓인 순서대로, 첫 요소 자리에서 시작 · 가로면 위를, 세로면 왼쪽을 맞춤 (2개 이상) */
export function stack<T extends PEl>(els: readonly T[], ids: readonly string[], axis: 'h' | 'v', gap: number, now = Date.now(), keepCross = false): readonly T[] {
  const picked = editable(els, ids)
  if (picked.length < 2 || !Number.isFinite(gap)) return els
  const g = Math.max(0, Math.min(2000, Math.round(gap)))
  const sorted = [...picked].sort((a, b) => (axis === 'h' ? a.x - b.x || a.y - b.y : a.y - b.y || a.x - b.x))
  const edge = axis === 'h' ? Math.min(...sorted.map(e => e.y)) : Math.min(...sorted.map(e => e.x))
  const move = new Map<string, { dx: number; dy: number }>()
  let at = axis === 'h' ? sorted[0].x : sorted[0].y
  for (const e of sorted) {
    // keepCross: 간격만 바꿈 — 줄(칸) 방향 자리만 옮기고 위 · 왼쪽 맞춤은 건드리지 않음
    const dx = axis === 'h' ? at - e.x : keepCross ? 0 : edge - e.x, dy = axis === 'h' ? (keepCross ? 0 : edge - e.y) : at - e.y
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) move.set(e.id, { dx, dy })
    at += (axis === 'h' ? e.width : e.height) + g
  }
  if (!move.size) return els
  return els.map(e => { const m = move.get(e.id) ?? (e.containerId ? move.get(e.containerId) : undefined); return m && !e.isDeleted ? bump(e, { x: e.x + m.dx, y: e.y + m.dy }, now) : e })
}
/** 고른 것들 사이 틈(가로 · 세로)이 모두 같으면 그 값 — 쌓기 칸의 기본값 */
export function gapOf(els: readonly PEl[], ids: readonly string[], axis: 'h' | 'v'): number | null {
  const picked = editable(els, ids)
  if (picked.length < 2) return null
  const pos = (e: PEl) => (axis === 'h' ? e.x : e.y), len = (e: PEl) => (axis === 'h' ? e.width : e.height)
  const sorted = [...picked].sort((a, b) => pos(a) - pos(b))
  const gaps = sorted.slice(1).map((e, i) => Math.round(pos(e) - pos(sorted[i]) - len(sorted[i])))
  return gaps.every(v => v === gaps[0]) && gaps[0] >= 0 ? gaps[0] : null
}

// ── 2026-12-21 글머리 (대표 '텍스트에 불릿을 넣어줘') ─────────────────────────────────
/** 글머리로 보는 줄 머리: '· ' '• ' '- ' '* ' '1. ' '1) ' */
const BULLET_HEAD = /^(\s*)(?:[·•\-*]|\d+[.)])\s+/
export const BULLET = '· '
/** 줄마다 글머리 붙이기 · 빼기 (빈 줄은 그대로 · 이미 있으면 그대로) */
export function bulletLines(text: string, on: boolean): string {
  return text.split('\n').map(l => {
    if (!l.trim()) return l
    if (on) return BULLET_HEAD.test(l) ? l : `${BULLET}${l.trimStart()}`
    return l.replace(BULLET_HEAD, '$1')
  }).join('\n')
}
const textOf = (e: PEl) => String((e.originalText as string | undefined) ?? (e.text as string | undefined) ?? '')
const allBulleted = (t: string) => { const ls = t.split('\n').filter(l => l.trim()); return ls.length > 0 && ls.every(l => BULLET_HEAD.test(l)) }
/** 고른 글이 모두 글머리인지 — 글이 없으면 undefined */
export function bulletOf(els: readonly PEl[], ids: readonly string[]): boolean | undefined {
  const texts = textsOf(els, ids)
  return texts.length ? texts.every(e => allBulleted(textOf(e))) : undefined
}
/** 글머리 켜고 끄기: 모두 글머리면 빼고, 아니면 붙임 · 글 상자 폭은 '· ' 만큼 늘리거나 줄임(글자 크기의 0.55배 — Excalidraw 가 다시 고칠 때 정확히 잼) */
export function toggleBullets<T extends PEl>(els: readonly T[], ids: readonly string[], now = Date.now()): readonly T[] {
  const texts = textsOf(els, ids)
  if (!texts.length) return els
  const on = !texts.every(e => allBulleted(textOf(e)))
  const s = new Set(texts.map(e => e.id))
  let changed = false
  const next = els.map(e => {
    if (!s.has(e.id)) return e
    const before = textOf(e)
    const after = bulletLines(before, on)
    if (after === before) return e
    changed = true
    const patch: Partial<PEl> = { originalText: after, text: e.containerId || e.autoResize === false ? bulletLines(String(e.text ?? before), on) : after }
    if (!e.containerId && e.autoResize !== false) {
      const d = (Number(e.fontSize) || 20) * 0.55 * (on ? 1 : -1)
      const w = Math.max(1, e.width + d)
      patch.width = w
      if (e.textAlign === 'center') patch.x = e.x - (w - e.width) / 2
      else if (e.textAlign === 'right') patch.x = e.x - (w - e.width)
    }
    return bump(e, patch, now)
  })
  return changed ? next : els
}
