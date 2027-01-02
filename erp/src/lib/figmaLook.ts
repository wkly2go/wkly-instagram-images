// 피그마에서 온 요소의 '모습 표시' (2027-01-02 대표 '피그마 디자인의 모든 기능을 모두 동일하게 만들어')
//  - 투명도 · 돌린 각도 · 선 굵기 · 점선 · 글 굵기 · 줄 간격 … 은 지문(customData.fg)에 없음. 지문에 넣으면 이미 놓인 것이 모두 '고친 것'으로 보이므로, 옆의 칸 하나(customData.fgp)에 '피그마의 값'을 따로 적음
//  - 표시가 없는 값 = 모름 → 고친 것으로도, 바뀐 것으로도 보지 않음
//  - 받는 길이 둘(플러그인 · 서버 함수)이고 아는 것이 다름: 서버는 돌린 것을 바깥 상자로, 선 굵기를 1 ~ 8 의 정수로만 줌. 서로 번갈아 받아도 보드가 오락가락하지 않게 settle 이 맞춤
// 순수 함수 (시험 tests/figma-look.test.ts)
import type { LEl } from './figmaLink.ts'

export interface Look {
  /** 플러그인이 알려 준 것 (서버는 돌린 각도 · 점선 · 벡터의 점을 모름) */
  p?: 1
  /** 투명도 0 ~ 100 · 돌린 각도(시계 방향 도) · 선 굵기(정확한 값) · 선 굵기(서버의 1 ~ 8) · 0 실선 1 점선 2 점 · 글꼴 번호 · 줄 간격 */
  o?: number; a?: number; sw?: number; swc?: number; ds?: number; ff?: number; lh?: number
  /** 선의 양 끝 모양 · 둥글게 꺾는지 · 닫힌 선의 안쪽 색 */
  hd?: string; rn?: number; bg?: string
  /** 피그마의 바깥 상자(프레임 기준) — 돌린 것 · 벡터만. 서버가 준 상자와 견줌 */
  bb?: readonly [number, number, number, number]
  /** 표시를 처음 붙일 때 보드의 값이 피그마와 달랐던 것: 누가 바꿨는지 몰라 그대로 둔 값 (고친 것으로 보지 않음) */
  x?: Partial<Record<LookKey, number | string>>
}
export const LOOK_KEYS = ['o', 'a', 'sw', 'swc', 'ds', 'ff', 'lh', 'hd', 'rn', 'bg'] as const
export type LookKey = (typeof LOOK_KEYS)[number]
type YEl = LEl & { opacity?: number; angle?: number; strokeWidth?: number; strokeStyle?: string; fontFamily?: number; lineHeight?: number; startArrowhead?: string | null; endArrowhead?: string | null }

export const DASHES = ['solid', 'dashed', 'dotted'] as const
/** 라디안 → 시계 방향 도 (-180 초과 ~ 180) */
export const degOf = (angle: number | undefined): number => { const d = ((((Number(angle) || 0) * 180 / Math.PI) % 360) + 360) % 360; return Math.round((d > 180 ? d - 360 : d) * 100) / 100 }
export const radOf = (deg: number): number => (((deg % 360) + 360) % 360) * Math.PI / 180
/** 서버가 적는 선 굵기 */
export const coarse = (sw: number): number => Math.max(1, Math.min(8, Math.round(sw)))
export const headsOf = (e: { startArrowhead?: string | null; endArrowhead?: string | null }) => `${e.startArrowhead ?? ''}>${e.endArrowhead ?? ''}`

export const lookAt = (e: LEl): Look | null => { const p = e.customData?.fgp; return p && typeof p === 'object' ? p as Look : null }
/** 지금 보드의 값 */
export function valueOf(e: YEl, k: LookKey): number | string {
  switch (k) {
    case 'o': return Math.round(Number(e.opacity ?? 100))
    case 'a': return degOf(e.angle)
    case 'sw': case 'swc': return Number(e.strokeWidth ?? 1)
    case 'ds': return Math.max(0, DASHES.indexOf((e.strokeStyle ?? 'solid') as 'solid'))
    case 'ff': return Number(e.fontFamily ?? 0)
    case 'lh': return Number(e.lineHeight ?? 0)
    case 'hd': return headsOf(e)
    case 'rn': return e.roundness ? 1 : 0
    default: return e.backgroundColor ?? 'transparent'
  }
}
const SLACK: Partial<Record<LookKey, number>> = { o: 0.5, a: 0.2, sw: 0.05, swc: 0.05, lh: 0.02 }
export function sameValue(k: LookKey, a: number | string | undefined, b: number | string | undefined): boolean {
  if (typeof a !== 'number' || typeof b !== 'number') return a === b
  const d = Math.abs(a - b)
  return (k === 'a' ? Math.min(d, Math.abs(360 - d)) : d) <= (SLACK[k] ?? 0)
}
/** 보드에만 있는 글꼴(손글씨 · Nunito · 코드)과 그 글꼴의 기본 줄 간격. 피그마로 보낼 수 없어 고친 것으로 세지 않고, 피그마에서 그 글이 바뀌어도 글꼴은 보드의 것을 둠 */
const OWN_FONTS: Record<number, number> = { 1: 1.25, 3: 1.2, 5: 1.25, 6: 1.35, 8: 1.25 }
export function ownFont(e: LEl | null | undefined): { fontFamily: number; lineHeight?: number } | null {
  const f = e?.type === 'text' ? Number((e as YEl).fontFamily) : 0, lh = OWN_FONTS[f]
  if (!lh) return null
  return { fontFamily: f, ...(sameValue('lh', lh, valueOf(e as YEl, 'lh')) ? { lineHeight: lh } : {}) }
}
/** 사람이 보드에서 바꾼 값들 (표시와 다른 것 · 처음부터 달랐던 것 · 보드에만 있는 글꼴은 뺌) */
export function lookMoves(e: LEl): LookKey[] {
  const was = lookAt(e)
  if (!was) return []
  const own = ownFont(e)
  return LOOK_KEYS.filter(k => !(own && (k === 'ff' || (k === 'lh' && own.lineHeight))) && was[k] !== undefined && !sameValue(k, valueOf(e, k), was[k]) && !(was.x?.[k] !== undefined && sameValue(k, valueOf(e, k), was.x[k])))
}
/** 피그마의 값이 바뀌었나 (양쪽에 다 적힌 것만 견줌) */
export function lookShifted(was: Look | null, now: Look | null): boolean {
  return !!was && !!now && LOOK_KEYS.some(k => was[k] !== undefined && now[k] !== undefined && !sameValue(k, was[k], now[k]))
}
/** 내용은 그대로인데 표시만 모자란 것에 붙일 것 · 더 붙일 것이 없으면 null
 *  - 보드의 값이 피그마와 다르면 그대로 두고 x 에 적음. 다만 지금까지 받아 오지 못하던 점선과 굵은 선은 피그마의 것으로 */
export function adoptLook<T extends LEl>(e: T, fresh: T): Partial<T> | null {
  const now = lookAt(fresh), was = lookAt(e)
  if (!now) return null
  const look: Look = { ...(was ?? {}) }, x = { ...(was?.x ?? {}) }, out: Record<string, unknown> = {}
  let hit = false
  for (const k of LOOK_KEYS) {
    if (now[k] === undefined || look[k] !== undefined) continue
    hit = true
    ;(look as Record<string, unknown>)[k] = now[k]
    const mine = valueOf(e, k)
    if (sameValue(k, mine, now[k])) continue
    if (k === 'ds' && mine === 0) out.strokeStyle = (fresh as YEl).strokeStyle
    else if (k === 'sw' && mine === coarse(Number(now.sw))) out.strokeWidth = (fresh as YEl).strokeWidth
    else x[k] = mine
  }
  if (look.sw !== undefined && look.swc !== undefined) { delete look.swc; delete x.swc; hit = true }
  if (now.p && !look.p) { look.p = 1; hit = true }
  if (now.p && now.bb && !look.bb) { look.bb = now.bb; hit = true }
  if (!hit) return null
  if (Object.keys(x).length) look.x = x
  return { ...out, customData: { ...(e.customData ?? {}), fgp: look } } as unknown as Partial<T>
}

/** 서버가 준 바깥 상자는 견줄 때만 쓰고 보드에는 적지 않음 */
export function lean<T extends LEl>(e: T): T {
  const now = lookAt(e)
  if (!now?.bb || now.p) return e
  const { bb: _, ...rest } = now
  return { ...e, customData: { ...(e.customData ?? {}), fgp: rest } }
}
/** 돌린 상자를 감싸는 바깥 상자의 폭과 높이 */
export function outerSize(w: number, h: number, deg: number): { w: number; h: number } {
  const c = Math.abs(Math.cos(deg * Math.PI / 180)), s = Math.abs(Math.sin(deg * Math.PI / 180))
  return { w: w * c + h * s, h: w * s + h * c }
}
/** 바깥 상자의 크기와 각도 → 안의 크기 (45도 안팎은 풀 수 없어 전의 비율대로 늘리고 줄임) */
export function innerSize(W: number, H: number, deg: number, was: { w: number; h: number }): { w: number; h: number } {
  const c = Math.abs(Math.cos(deg * Math.PI / 180)), s = Math.abs(Math.sin(deg * Math.PI / 180)), det = c * c - s * s
  const w = (W * c - H * s) / det, h = (H * c - W * s) / det
  if (Math.abs(det) > 0.2 && w >= 1 && h >= 1) return { w, h }
  const o = outerSize(was.w, was.h, deg), k = (W / Math.max(1, o.w) + H / Math.max(1, o.h)) / 2
  return { w: was.w * k, h: was.h * k }
}
/** 피그마에서는 벡터인 것 — 서버는 그림(또는 오른쪽 아래로 그은 선)으로 줌 */
const VECTOR = new Set(['diamond', 'freedraw', 'line', 'arrow'])
type At = { x: number; y: number } | null | undefined
/** 보드에서 고치기 전(= 마지막으로 피그마와 맞춘 때)의 모습 — 표시에서 되살림. 손그림의 점은 표시에 없어 못 되살림 → null */
function original<T extends LEl>(e: T, home: At): T | null {
  const fg = String(e.customData?.fg ?? '').split('|'), was = lookAt(e), hx = home?.x ?? 0, hy = home?.y ?? 0
  const out = { ...e } as T & YEl
  if (!was || e.type === 'freedraw') return null
  if (e.type === 'text') {
    const ax = Number(e.customData?.fga)
    if (fg[0] !== 'T' || !Number.isFinite(ax)) return null
    out.y = hy + Number(fg[1]); out.x = hx + (e.textAlign === 'center' ? ax - e.width / 2 : e.textAlign === 'right' ? ax - e.width : ax)
  } else {
    const line = fg[0] === 'L', m = (fg[line ? 1 : 2] ?? '').match(/^(-?\d+),(-?\d+),(\d+)x(\d+)$/)
    if (!m) return null
    out.x = hx + Number(m[1]); out.y = hy + Number(m[2]); out.width = Number(m[3]); out.height = Number(m[4])
    if (line) { out.strokeColor = fg[2]; out.points = (fg[3] ?? '').split(' ').map(p => p.split(':').map(Number) as [number, number]) } else { out.backgroundColor = fg[3]; out.strokeColor = fg[4] }
  }
  if (was.a !== undefined) out.angle = radOf(was.a)
  if (was.o !== undefined) out.opacity = was.o
  if (was.sw !== undefined) out.strokeWidth = was.sw
  if (was.ds !== undefined) out.strokeStyle = DASHES[was.ds]
  if (was.hd !== undefined) { const [s, t] = was.hd.split('>'); out.startArrowhead = s || null; out.endArrowhead = t || null }
  return out
}

/** 서버가 준 것(got)을, 플러그인에게서 더 자세히 받아 둔 보드의 것(e)에 맞춤: 서버가 모르는 값은 보드의 것을 이어 씀.
 *  자리는 각자의 프레임(home · ghome) 기준으로 견줌 · edited = 보드에서 고친 것(그러면 고치기 전 모습을 씀) · stamp = 자리를 바꾼 뒤 지문을 다시 적음.
 *  플러그인이 준 것이면 그대로 돌려줌 */
export function settle<T extends LEl>(e: T, got: T, home: At, ghome: At, edited: boolean, stamp: (v: T) => T): T {
  const was = lookAt(e), now = lookAt(got)
  if (!now || now.p) return got
  const { bb: g, ...rest } = now
  const withLook = (v: T, look: Look): T => ({ ...v, customData: { ...(v.customData ?? {}), fgp: look } })
  const plain = () => (g ? withLook(got, rest) : got)
  if (!was?.p) return plain()
  const old = (edited ? original(e, home) : e) as (T & YEl) | null
  if (!old) return plain()
  const hx = home?.x ?? 0, hy = home?.y ?? 0, gx = ghome?.x ?? 0, gy = ghome?.y ?? 0
  const w = was.bb, same = !!w && !!g && Math.abs(g[2] - w[2]) <= 1 && Math.abs(g[3] - w[3]) <= 1
  const dx = w && g && Math.abs(g[0] - w[0]) > 1 ? g[0] - w[0] : 0, dy = w && g && Math.abs(g[1] - w[1]) > 1 ? g[1] - w[1] : 0
  const at = { x: old.x - hx + gx + dx, y: old.y - hy + gy + dy }
  // 벡터: 서버는 그림으로 줌 → 바깥 상자와 내용 표가 그대로면 보드의 것을 둠
  if (got.type !== e.type) {
    const sig = e.customData?.fgs, next = got.customData?.fgs
    if (!same || !VECTOR.has(e.type ?? '') || (sig !== undefined && next !== undefined && sig !== next)) return plain()
    return stamp({ ...old, ...at, frameId: got.frameId, customData: { ...(e.customData ?? {}), fgp: { ...was, bb: dx || dy ? g : w }, ...(next === undefined ? {} : { fgs: next }) } } as T)
  }
  const look: Look = { ...rest, p: 1 }, out = { ...got } as T & YEl
  const keep = (k: LookKey, f: keyof YEl) => { if (was[k] === undefined) return; (look as Record<string, unknown>)[k] = was[k]; (out as unknown as Record<string, unknown>)[f] = old[f]; if (!edited && was.x?.[k] !== undefined) look.x = { ...(look.x ?? {}), [k]: was.x[k] } }
  keep('ds', 'strokeStyle')
  if (now.swc !== undefined) { if (was.sw !== undefined && coarse(was.sw) === now.swc) keep('sw', 'strokeWidth'); else look.sw = now.swc; delete look.swc }
  if (!w || !g) return withLook(out, look)
  const line = e.type === 'line' || e.type === 'arrow'
  if (same && !(e.type === 'text' && (got.text !== old.text || got.fontSize !== old.fontSize))) {
    Object.assign(out, at, { width: old.width, height: old.height, angle: old.angle, ...(line ? { points: old.points } : {}) })
    if (was.a !== undefined) look.a = was.a
    look.bb = dx || dy ? g : w
    if (line) { keep('hd', 'startArrowhead'); if (was.hd !== undefined) out.endArrowhead = old.endArrowhead; keep('rn', 'roundness'); keep('bg', 'backgroundColor') }
  } else if (was.a && !line) {
    // 돌린 것의 크기가 바뀜: 각도는 그대로라고 보고 크기를 되셈 (각도까지 바뀐 것은 플러그인을 켜면 바로잡힘)
    const s = e.type === 'text' ? { w: got.width, h: got.height } : innerSize(g[2], g[3], was.a, { w: old.width, h: old.height })
    Object.assign(out, { x: gx + g[0] + g[2] / 2 - s.w / 2, y: gy + g[1] + g[3] / 2 - s.h / 2, width: s.w, height: s.h, angle: radOf(was.a) })
    look.a = was.a; look.bb = g
  }
  return stamp(withLook(out, look))
}
