// 위클리 보드: 슬라이드를 끌어 옮길 때 다른 슬라이드와 저절로 줄 맞추기 (2027-01-02 대표 '슬라이드 옮길 때 다른슬라이와 자동 정렬 되도록 만들어')
//  - 편집기에 있는 맞춤 기능은 다른 슬라이드 '안의' 글 · 도형에도 붙어 슬라이드끼리 어긋나므로 쓰지 않고, 슬라이드만 기준으로 봄
//  - 붙는 자리: 끝과 끝 · 가운데와 가운데 · 옆(위아래) 슬라이드와 정해진 간격(PAGE_GAP) · 이미 있는 슬라이드 사이 간격
//  - 순수 규칙 (시험 tests/board-snap.test.ts) · 화면 잇기는 BoardEditorCore onChange
import { PAGE_GAP, pageList, type PageBox } from './boardPages.ts'
import { wires } from './boardFlow.ts'
import type { PEl } from './boardProps.ts'

export interface Rect { x: number; y: number; width: number; height: number }
type Pt = [number, number]
/** 편집기가 그리는 맞춤선의 모양 그대로 (appState.snapLines) */
export type SnapLine = { type: 'points'; points: Pt[] } | { type: 'gap'; direction: 'horizontal' | 'vertical'; points: [Pt, Pt] }
/** 화면에서 이만큼(px) 가까우면 붙음 */
export const SNAP_PX = 10

const near = (a: number, b: number) => Math.abs(a - b) < 0.5
const cross = (a1: number, a2: number, b1: number, b2: number) => a1 < b2 && b1 < a2
/** 한 방향만 보는 꼴: a = 시작, s = 길이 · b = 다른 방향의 시작, t = 그 길이 */
interface Span { a: number; s: number; b: number; t: number }
const spanX = (r: Rect): Span => ({ a: r.x, s: r.width, b: r.y, t: r.height })
const spanY = (r: Rect): Span => ({ a: r.y, s: r.height, b: r.x, t: r.width })

/** 나란한 이웃 사이의 간격들 (정해진 간격이 먼저) */
function gapsOf(list: readonly Span[]): number[] {
  const out = [PAGE_GAP]
  for (const p of list) {
    const next = list.filter(q => q !== p && q.a >= p.a + p.s && cross(p.b, p.b + p.t, q.b, q.b + q.t)).sort((x, y) => x.a - y.a)[0]
    const g = next ? next.a - p.a - p.s : 0
    if (g > 0 && !out.some(v => near(v, g))) out.push(g)
  }
  return out
}
function shift(m: Span, list: readonly Span[], tol: number): number {
  let best = 0, gap = Infinity
  const see = (to: number) => { const d = Math.abs(to - m.a); if (d <= tol && d < gap - 0.001) { gap = d; best = to - m.a } }
  for (const o of list) { see(o.a); see(o.a + o.s - m.s) }
  for (const o of list) see(o.a + (o.s - m.s) / 2)
  const gaps = gapsOf(list)
  for (const o of list) if (cross(m.b - tol, m.b + m.t + tol, o.b, o.b + o.t)) for (const g of gaps) { see(o.a + o.s + g); see(o.a - g - m.s) }
  return best
}
/** 붙은 자리에서 보여 줄 선 */
function lines(m: Span, list: readonly Span[], pt: (a: number, b: number) => Pt, direction: 'horizontal' | 'vertical'): SnapLine[] {
  const out: SnapLine[] = []
  const at = (pos: number, hit: readonly Span[]) => {
    if (!hit.length) return false
    const ends = [m, ...hit].flatMap(s => [s.b, s.b + s.t])
    out.push({ type: 'points', points: [pt(pos, Math.min(...ends)), pt(pos, Math.max(...ends))] })
    return true
  }
  const edges = (pos: number) => list.filter(o => near(o.a, pos) || near(o.a + o.s, pos))
  const a = at(m.a, edges(m.a)), b = at(m.a + m.s, edges(m.a + m.s))
  if (!a && !b) at(m.a + m.s / 2, list.filter(o => near(o.a + o.s / 2, m.a + m.s / 2)))
  // 바로 옆 슬라이드와의 간격이 다른 간격과 같으면 그 사이를 표시
  const gaps = gapsOf(list), side = list.filter(o => cross(m.b, m.b + m.t, o.b, o.b + o.t))
  const before = side.filter(o => o.a + o.s <= m.a).sort((x, y) => y.a + y.s - x.a - x.s)[0], after = side.filter(o => o.a >= m.a + m.s).sort((x, y) => x.a - y.a)[0]
  const mark = (from: number, to: number, o: Span) => {
    if (!gaps.some(g => near(g, to - from))) return
    const mid = (Math.max(m.b, o.b) + Math.min(m.b + m.t, o.b + o.t)) / 2
    out.push({ type: 'gap', direction, points: [pt(from, mid), pt(to, mid)] })
  }
  if (before) mark(before.a + before.s, m.a, before)
  if (after) mark(m.a + m.s, after.a, after)
  return out
}
/** 옮기는 슬라이드(여럿이면 묶은 상자)를 가까운 자리에 붙임. tol = 보드 위의 길이 */
export function snapBox(m: Rect, others: readonly Rect[], tol: number): { dx: number; dy: number; lines: SnapLine[] } {
  if (!others.length) return { dx: 0, dy: 0, lines: [] }
  const dx = shift(spanX(m), others.map(spanX), tol), dy = shift(spanY(m), others.map(spanY), tol)
  const to = { ...m, x: m.x + dx, y: m.y + dy }
  return { dx, dy, lines: [...lines(spanX(to), others.map(spanX), (a, b) => [a, b], 'horizontal'), ...lines(spanY(to), others.map(spanY), (a, b) => [b, a], 'vertical')] }
}

export interface SnapView { scrollX: number; scrollY: number; zoom: number; width: number; height: number }
/** 고른 것이 슬라이드뿐일 때만: 화면에 보이는 다른 슬라이드에 맞춘 이동 (아니면 null) */
export function snapPages(els: readonly PageBox[], ids: readonly string[], view: SnapView): { dx: number; dy: number; lines: SnapLine[]; ids: string[] } | null {
  if (!ids.length || !(view.zoom > 0)) return null
  const pages = pageList(els), pick = new Set(ids), mine = pages.filter(p => pick.has(p.id))
  if (mine.length !== ids.length) return null
  const x = Math.min(...mine.map(p => p.x)), y = Math.min(...mine.map(p => p.y))
  const box = { x, y, width: Math.max(...mine.map(p => p.x + p.width)) - x, height: Math.max(...mine.map(p => p.y + p.height)) - y }
  const l = -view.scrollX, t = -view.scrollY, r = l + view.width / view.zoom, b = t + view.height / view.zoom
  const others = pages.filter(p => !pick.has(p.id) && cross(p.x, p.x + p.width, l, r) && cross(p.y, p.y + p.height, t, b))
  return { ...snapBox(box, others, SNAP_PX / view.zoom), ids: mine.map(p => p.id) }
}

/** 슬라이드와 그 안의 것을 함께 옮김 · 밖에서 이어진 화살표는 끝만 따라감 */
export function movePages<T extends PEl>(els: readonly T[], ids: readonly string[], dx: number, dy: number, now = Date.now()): readonly T[] {
  if (!dx && !dy) return els
  const pick = new Set(ids)
  const next = els.map(e => (!e.isDeleted && (pick.has(e.id) || pick.has(e.frameId ?? '')) ? { ...e, x: e.x + dx, y: e.y + dy, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2e9) + 1, updated: now } : e))
  return wires(els, next, now).map((e, i) => (next[i] !== els[i] ? next[i] : e))
}
