// 피그마 노드 → 서버 함수가 피그마 공개 API 에서 받는 것과 같은 모양(FNode) — 펴는 규칙(flattenFrame)을 그대로 같이 쓰려고
import { BOARD_ARROW, expandSections, flattenFrame, framesOf, type FNode } from '../supabase/functions/figma/parse.ts'
import { linkNodes } from '../src/lib/figmaLink.ts'
import type { FlatEl, FlatMore } from '../src/lib/figmaToBoard.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type N = any
export const NS = 'wkly_board'
const mixed = (v: unknown) => typeof v === 'symbol'
const paints = (v: any) => (Array.isArray(v) ? v.map((p: any) => ({ type: p.type, visible: p.visible, opacity: p.opacity, ...(p.color ? { color: { r: p.color.r, g: p.color.g, b: p.color.b } } : {}) })) : [])
const box = (n: N) => { const b = n.absoluteBoundingBox; return b ? { x: b.x, y: b.y, width: b.width, height: b.height } : null }

export interface Line { list: 'ORDERED' | 'UNORDERED' | 'NONE'; indent: number }
/** 글의 줄마다 목록인지 (보드에는 번호를 글자로 보여 줌) */
export function linesOf(n: N): Line[] | null {
  const segs = n.getStyledTextSegments(['listOptions', 'indentation']) as { start: number; end: number; listOptions: { type: Line['list'] }; indentation: number }[]
  if (!segs.some(s => s.listOptions && s.listOptions.type !== 'NONE')) return null
  let at = 0
  return String(n.characters).split(/\n|\u2029/).map(line => {
    const s = segs.find(g => at >= g.start && at < g.end) || segs[segs.length - 1]
    at += line.length + 1
    return { list: s && s.listOptions ? s.listOptions.type : 'NONE', indent: s ? s.indentation : 0 }
  })
}
export function toRest(n: N): FNode {
  const out: any = { id: n.id, name: n.name, type: n.type, visible: n.visible !== false, absoluteBoundingBox: box(n) }
  if (!out.visible) return out
  if ('opacity' in n) out.opacity = n.opacity
  if (n.type === 'TEXT') {
    const one = mixed(n.fontSize) || mixed(n.fontName) || mixed(n.fills) || mixed(n.lineHeight) || mixed(n.fontWeight)
    const s = one ? n.getStyledTextSegments(['fontSize', 'fontName', 'fontWeight', 'fills', 'lineHeight'])[0] || {} : n
    const lh = s.lineHeight, fs = s.fontSize
    out.characters = n.characters
    out.fills = paints(s.fills)
    out.style = {
      fontSize: fs, fontWeight: s.fontWeight, fontFamily: s.fontName ? s.fontName.family : '', textAlignHorizontal: n.textAlignHorizontal,
      ...(lh && lh.unit === 'PIXELS' ? { lineHeightPx: lh.value } : lh && lh.unit === 'PERCENT' ? { lineHeightPx: lh.value * fs / 100 } : {}),
    }
    const lines = linesOf(n)
    if (lines) { out.lineTypes = lines.map(l => l.list); out.lineIndentations = lines.map(l => l.indent) }
    return out
  }
  if ('fills' in n) out.fills = mixed(n.fills) ? [] : paints(n.fills)
  if ('strokes' in n) { out.strokes = paints(n.strokes); out.strokeWeight = mixed(n.strokeWeight) ? n.strokeTopWeight : n.strokeWeight }
  if ('cornerRadius' in n && !mixed(n.cornerRadius)) out.cornerRadius = n.cornerRadius
  if ('strokeCap' in n && !mixed(n.strokeCap)) out.strokeCap = n.strokeCap
  if ('children' in n) out.children = n.children.map(toRest)
  return out
}
// ── 서버 함수가 모르는 것 (판 3 · 2027-01-02): 돌린 각도 · 정확한 선 굵기 · 점선 · 보드에서 그려 넣은 벡터 ──
/** 보드의 화살촉 ↔ 피그마의 끝 모양 (없는 모양은 가장 가까운 것) */
export const CAPS: Record<string, string> = { arrow: 'ARROW_LINES', triangle: 'ARROW_EQUILATERAL', triangle_outline: 'ARROW_EQUILATERAL', circle: 'CIRCLE_FILLED', dot: 'CIRCLE_FILLED', circle_outline: 'CIRCLE_FILLED', diamond: 'DIAMOND_FILLED', diamond_outline: 'DIAMOND_FILLED' }
const HEADS: Record<string, string> = { ARROW_LINES: 'arrow', ARROW_EQUILATERAL: 'triangle', TRIANGLE_FILLED: 'triangle', CIRCLE_FILLED: 'dot', DIAMOND_FILLED: 'diamond' }
/** 편집기가 그리는 점선과 같은 간격 */
export const DASH = (k: number, sw: number): number[] => (k === 1 ? [8, 8 + sw] : k === 2 ? [1.5, 6 + sw] : [])
const dashOf = (n: N): number => { const p = n.dashPattern; return !Array.isArray(p) || !p.length || !p.some((v: number) => v > 0) ? 0 : p[0] === 8 && p[1] >= 8 ? 1 : p[0] <= Math.max(2, (typeof n.strokeWeight === 'number' ? n.strokeWeight : 1) * 0.75) ? 2 : 1 }
/** 보드에서 그려 넣은 벡터에 남긴 표시: 무엇인지 · 손그림은 윤곽선 안에서 보드 요소가 차지하는 자리 */
export interface Form { k: 'line' | 'arrow' | 'diamond' | 'draw'; round?: boolean; heads?: [string | null, string | null]; draw?: { l: number; t: number; w: number; h: number; ew: number; eh: number; sw?: number } }
export function formOf(n: N): Form | null {
  if (n.type !== 'VECTOR') return null
  try { const f = JSON.parse(n.getSharedPluginData(NS, 'form') || 'null'); if (f && typeof f.k === 'string') return f } catch { /* 표시 없음 */ }
  // 판 2 가 만든 화살표에는 이름만 있음
  return n.name === BOARD_ARROW ? { k: 'arrow', heads: [null, 'arrow'] } : null
}
const r2 = (v: number) => Math.round(v * 100) / 100
/** 노드 안의 한 점이 캔버스에서 놓인 자리 */
export const worldOf = (n: N, x: number, y: number): [number, number] => { const m = n.absoluteTransform; return [m[0][0] * x + m[0][1] * y + m[0][2], m[1][0] * x + m[1][1] * y + m[1][2]] }
/** 시계 방향으로 돌린 각도 · 뒤집힌 것인지 (뒤집은 것은 보드에 없어 바깥 상자로만 보임) */
export function turnOf(n: N): { deg: number; flip: boolean } {
  const m = n.absoluteTransform
  if (!m) return { deg: 0, flip: false }
  if (m[0][0] * m[1][1] - m[0][1] * m[1][0] < 0) return { deg: 0, flip: true }
  const d = Math.atan2(m[1][0], m[0][0]) * 180 / Math.PI
  return { deg: Math.abs(d) < 0.05 ? 0 : r2(d), flip: false }
}
/** 벡터를 한 줄로 이은 점들 (캔버스 자리) · 갈라지거나 여러 조각이면 null */
export function trace(n: N): [number, number][] | null {
  const net = n.vectorNetwork, vs: any[] = net?.vertices ?? [], ss: any[] = net?.segments ?? []
  if (vs.length < 2 || !ss.length) return null
  const by = new Map<number, number[]>()
  for (const s of ss) for (const [a, b] of [[s.start, s.end], [s.end, s.start]]) by.set(a, [...(by.get(a) ?? []), b])
  if ([...by.values()].some(l => l.length > 2)) return null
  const ends = [...by].filter(([, l]) => l.length === 1).map(([i]) => i), closed = !ends.length
  const out: number[] = [closed ? 0 : Math.min(...ends)]
  while (out.length <= ss.length) {
    const at = out[out.length - 1], prev = out[out.length - 2], next = (by.get(at) ?? []).filter(i => i !== prev)[0]
    if (next === undefined) break
    out.push(next)
  }
  return out.length === ss.length + 1 ? out.map(i => worldOf(n, vs[i].x, vs[i].y).map(r2) as [number, number]) : null
}
const shown = (v: any): string | null => { if (Array.isArray(v)) for (let i = v.length - 1; i >= 0; i--) if (v[i].type === 'SOLID' && v[i].visible !== false) { const c = v[i].color; return '#' + [c.r, c.g, c.b].map(k => Math.round(k * 255).toString(16).padStart(2, '0')).join('') } return null }
function moreOf(n: N, e: FlatEl): FlatMore {
  const out: FlatMore = {}
  const weight = typeof n.strokeWeight === 'number' ? r2(n.strokeWeight) : undefined
  const pen = () => { if (weight !== undefined) out.sw = weight; out.dash = dashOf(n) }
  const upright = (w: number, h: number, lx = 0, ly = 0): [number, number, number, number] => { const [cx, cy] = worldOf(n, lx + w / 2, ly + h / 2); return [r2(cx - w / 2), r2(cy - h / 2), r2(w), r2(h)] }
  const form = formOf(n)
  if (e.kind === 'text' || e.kind === 'rect' || e.kind === 'ellipse') {
    const { deg } = turnOf(n)
    if (deg) { out.deg = deg; out.box = upright(n.width, n.height) }
    if (e.kind !== 'text') pen()
    return out
  }
  if (n.type === 'LINE') { out.pts = [worldOf(n, 0, 0), worldOf(n, n.width, 0)].map(p => p.map(r2) as [number, number]) as [number, number][]; pen(); return out }
  if (e.kind === 'line' || e.kind === 'arrow') pen()
  if (!form || turnOf(n).flip) return out
  // 피그마에서 점을 고쳐 한 줄이 아니게 됐거나 곡선을 직접 만진 것은 그림으로 보임
  const bends = (n.vectorNetwork?.segments ?? []).some((s: any) => [s.tangentStart, s.tangentEnd].some(t => t && (Math.abs(t.x) > 0.01 || Math.abs(t.y) > 0.01)))
  if (form.k === 'draw' && form.draw) {
    const d = form.draw, kx = n.width / d.w, ky = n.height / d.h
    return { form: 'draw', deg: turnOf(n).deg, box: upright(d.ew * kx, d.eh * ky, d.l * kx, d.t * ky), stroke: shown(n.fills), sw: d.sw || 1 }
  }
  if (form.k === 'diamond') {
    const v = n.vectorNetwork?.vertices ?? [], w = n.width, h = n.height
    const near = (x: number, y: number) => v.some((p: any) => Math.abs(p.x - x) < 1 && Math.abs(p.y - y) < 1)
    if (v.length !== 4 || bends || !near(w / 2, 0) || !near(w, h / 2) || !near(w / 2, h) || !near(0, h / 2)) return out
    pen()
    return { ...out, form: 'diamond', deg: turnOf(n).deg, box: upright(w, h), fill: shown(n.fills), stroke: weight ? shown(n.strokes) : null, radius: typeof n.cornerRadius === 'number' ? Math.round(n.cornerRadius) : 0 }
  }
  const pts = trace(n)
  if (!pts || (bends && !form.round)) return out
  const v = n.vectorNetwork.vertices, cap = (i: number) => (v[i]?.strokeCap && v[i].strokeCap !== 'NONE' ? v[i].strokeCap : null)
  const last = v.length - 1, heads = ([0, 1] as const).map(k => { const c = cap(k ? last : 0), h = form.heads?.[k] ?? null; return (h && CAPS[h] === c) || (h && !CAPS[h]) ? h : c ? HEADS[c] ?? null : null }) as [string | null, string | null]
  pen()
  return { ...out, form: form.k as 'line' | 'arrow', pts, ...(form.round ? { round: true } : {}), heads, fill: shown(n.fills), stroke: shown(n.strokes) }
}
export function readFrame(n: N): { id: string; els: FlatEl[]; truncated: boolean } {
  const r = flattenFrame(toRest(n)), byId = new Map<string, N>()
  const walk = (m: N) => { byId.set(m.id, m); if ('children' in m) for (const c of m.children) walk(c) }
  walk(n)
  for (const e of r.els as FlatEl[]) {
    if (e.kind === 'frame') continue
    const m = byId.get(e.id)
    if (m) e.more = m.type === 'CONNECTOR' || !m.absoluteTransform ? undefined : moreOf(m, e)
    else if (e.id === `${n.id}:bg`) e.more = {}
  }
  return { id: n.id, els: r.els as FlatEl[], truncated: r.truncated }
}
/** 이 연결의 프레임 (서버 · 화면과 같은 규칙: 페이지 이름 또는 골라 둔 프레임) */
export async function scopeOf(figma: N, want: { page: string | null; nodes: { id: string; name: string }[] }): Promise<{ page: N | null; frames: { id: string; name: string }[] }> {
  const pages: N[] = figma.root.children
  const shallow = (n: N, deep = false): any => ({ id: n.id, name: n.name, type: n.type, absoluteBoundingBox: box(n), ...(deep && 'children' in n ? { children: n.children.map((c: N) => shallow(c)) } : {}) })
  const look = async (list: N[]) => {
    const kids: Record<string, any> = {}, docs: any[] = []
    for (const p of list) {
      await p.loadAsync()
      docs.push({ name: p.name, children: p.children.map((c: N) => { const s = shallow(c); if (c.type === 'SECTION') kids[c.id] = shallow(c, true); return s }) })
    }
    return linkNodes(expandSections(framesOf({ children: docs } as any), kids), want).nodes.map(f => ({ id: f.id, name: f.name }))
  }
  const top = want.page ? want.page.split(' › ')[0] : null
  let on = top ? pages.filter(p => p.name.slice(0, 80) === top || want.page!.slice(0, 80) === p.name.slice(0, 80)) : []
  if (!on.length) {
    // 페이지 이름이 바뀌었거나 프레임만 이은 연결: 적어 둔 프레임이 든 페이지
    for (const n of want.nodes) { let c: N = await figma.getNodeByIdAsync(n.id); while (c && c.type !== 'PAGE') c = c.parent; if (c) { on = [c]; break } }
  }
  if (!on.length) return { page: null, frames: [] }
  const frames = await look(on.slice(0, 1))
  return { page: on[0], frames }
}
