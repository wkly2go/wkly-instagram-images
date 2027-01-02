// 위클리 보드: 슬라이드를 끌 때 다른 슬라이드에 맞춰 붙임 (2027-01-02 대표 '슬라이드 옮길 때 다른슬라이와 자동 정렬 되도록 만들어')
//  - 편집기의 '개체에 맞추기'를 그냥 켜면 다른 슬라이드 안의 글 · 도형에도 붙어 슬라이드끼리 어긋남 → 슬라이드만 골라 끌 때, 다른 슬라이드만 기준으로 삼음
//  - 붙는 자리: 같은 끝(왼 · 오른 · 위 · 아래) · 가운데 · 옆 슬라이드와 간격 PAGE_GAP
//  - 끄는 동안의 자리는 편집기가 '누른 때의 자리 + 끈 거리'로 매번 다시 셈하므로, 여기서는 그 자리에서 얼마를 더 옮길지만 돌려줌 (쌓이지 않음)
//  - 순수 규칙 (시험 tests/slide-snap.test.ts) — 실제로 옮기고 맞춤선을 그리는 것은 편집기가 함
import { PAGE_GAP, pageList, type PageBox } from './boardPages.ts'

export interface SBox { x: number; y: number; width: number; height: number }
/** 맞춤선: line = 끝이나 가운데가 같은 줄 (axis x = x 가 at 인 세로줄, from ~ to 는 y) · gap = 옆 슬라이드와의 간격 (axis x = y 가 at 인 자리에서 x 가 from ~ to) */
export interface SnapGuide { kind: 'line' | 'gap'; axis: 'x' | 'y'; at: number; from: number; to: number }
export interface SlideSnap { dx: number; dy: number; guides: SnapGuide[] }

/** 화면에서 이만큼(px) 안으로 다가오면 붙음 — 보드 좌표로는 배율로 나눈 값 */
export const SNAP_PX = 8
export const snapReach = (zoom: number) => SNAP_PX / Math.max(0.01, zoom || 1)

/** 고른 것이 슬라이드뿐일 때만: 끄는 슬라이드와 기준이 될 나머지 슬라이드 (섹션 · 지운 것 · 슬라이드 안의 것을 함께 골랐으면 null → 편집기가 하던 대로) */
export function slideDrag<T extends PageBox>(els: readonly T[], picked: readonly string[]): { moving: T[]; others: T[] } | null {
  if (!picked.length) return null
  const want = new Set(picked), pages = pageList(els)
  const moving = pages.filter(p => want.has(p.id))
  if (moving.length !== els.filter(e => want.has(e.id) && !e.isDeleted).length || !moving.length) return null
  return { moving, others: pages.filter(p => !want.has(p.id)) }
}

const union = (bs: readonly SBox[]): SBox => {
  const x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y))
  return { x, y, width: Math.max(...bs.map(b => b.x + b.width)) - x, height: Math.max(...bs.map(b => b.y + b.height)) - y }
}
type Axis = { lo: (b: SBox) => number; len: (b: SBox) => number }
const X: Axis = { lo: b => b.x, len: b => b.width }, Y: Axis = { lo: b => b.y, len: b => b.height }
interface Cand { d: number; kind: 'line' | 'gap'; o: SBox; /** line: 맞은 줄의 자리 · gap: 간격의 두 끝 */ at: number; to: number }

/** 한 방향에서 붙을 자리들 (가까운 순) */
function cands(d: SBox, others: readonly SBox[], a: Axis, p: Axis, reach: number, gap: number): Cand[] {
  const lo = a.lo(d), len = a.len(d), out: Cand[] = []
  const add = (target: number, from: number, kind: Cand['kind'], o: SBox, at: number, to = at) => { const dd = target - from; if (Math.abs(dd) <= reach) out.push({ d: dd, kind, o, at, to }) }
  for (const o of others) {
    const ol = a.lo(o), on = a.len(o)
    add(ol, lo, 'line', o, ol)                                   // 같은 쪽 앞 끝
    add(ol + on, lo + len, 'line', o, ol + on)                   // 같은 쪽 뒤 끝
    add(ol + on / 2, lo + len / 2, 'line', o, ol + on / 2)       // 가운데
    // 간격: 옆에 나란히 있을 때만 (다른 방향으로 겹치는 슬라이드)
    if (p.lo(d) < p.lo(o) + p.len(o) + reach && p.lo(o) < p.lo(d) + p.len(d) + reach) {
      add(ol + on + gap, lo, 'gap', o, ol + on, ol + on + gap)   // 그 슬라이드 뒤에
      add(ol - gap, lo + len, 'gap', o, ol - gap, ol)            // 그 슬라이드 앞에
    }
  }
  return out.sort((m, n) => Math.abs(m.d) - Math.abs(n.d) || Number(n.kind === 'gap') - Number(m.kind === 'gap'))
}

/** 끄는 슬라이드(들)를 얼마 더 옮기면 다른 슬라이드에 맞는지 · 맞춤선. 붙을 곳이 없으면 0 */
export function snapSlides(moving: readonly SBox[], others: readonly SBox[], reach: number, gap = PAGE_GAP): SlideSnap {
  if (!moving.length || !others.length || !(reach > 0)) return { dx: 0, dy: 0, guides: [] }
  const d = union(moving)
  const cx = cands(d, others, X, Y, reach, gap), cy = cands(d, others, Y, X, reach, gap)
  const dx = cx[0]?.d ?? 0, dy = cy[0]?.d ?? 0
  const at: SBox = { ...d, x: d.x + dx, y: d.y + dy }
  const guides: SnapGuide[] = []
  const put = (axis: 'x' | 'y', list: Cand[], best: number, p: Axis) => {
    // 같은 자리에 붙는 것은 줄 하나로 (세로로 줄 선 슬라이드 여럿과 왼쪽 끝이 같을 때 등)
    const lines = new Map<number, { from: number; to: number }>()
    for (const c of list) {
      if (Math.abs(c.d - best) > 0.01) continue
      if (c.kind === 'line') {
        const k = Math.round(c.at * 100) / 100, was = lines.get(k)
        const from = Math.min(p.lo(at), p.lo(c.o), was?.from ?? Infinity), to = Math.max(p.lo(at) + p.len(at), p.lo(c.o) + p.len(c.o), was?.to ?? -Infinity)
        lines.set(k, { from, to })
      } else {
        // 두 슬라이드가 겹치는 높이의 한가운데에 간격 표시
        const lo = Math.max(p.lo(at), p.lo(c.o)), hi = Math.min(p.lo(at) + p.len(at), p.lo(c.o) + p.len(c.o))
        guides.push({ kind: 'gap', axis, at: (lo + hi) / 2, from: c.at, to: c.to })
      }
    }
    for (const [k, v] of lines) guides.push({ kind: 'line', axis, at: k, ...v })
  }
  if (cx.length) put('x', cx, dx, Y)
  if (cy.length) put('y', cy, dy, X)
  return { dx, dy, guides }
}

/** 편집기의 맞춤선 꼴로 (appState.snapLines) */
export function snapLinesOf(guides: readonly SnapGuide[]): ({ type: 'points'; points: [number, number][] } | { type: 'gap'; direction: 'horizontal' | 'vertical'; points: [[number, number], [number, number]] })[] {
  return guides.map(g => g.kind === 'line'
    ? { type: 'points' as const, points: g.axis === 'x' ? [[g.at, g.from], [g.at, g.to]] as [number, number][] : [[g.from, g.at], [g.to, g.at]] as [number, number][] }
    : { type: 'gap' as const, direction: g.axis === 'x' ? 'horizontal' as const : 'vertical' as const, points: (g.axis === 'x' ? [[g.from, g.at], [g.to, g.at]] : [[g.at, g.from], [g.at, g.to]]) as [[number, number], [number, number]] })
}

export interface WEl { id: string; type?: string; x: number; y: number; width: number; height: number; isDeleted?: boolean; frameId?: string | null; points?: readonly (readonly [number, number])[]; startBinding?: { elementId?: string } | null; endBinding?: { elementId?: string } | null; elbowed?: boolean }
/** 슬라이드와 함께 옮길 것: 그 슬라이드와 안에 든 것 (편집기가 프레임을 끌 때 함께 옮기는 것과 같음) */
export function carried<T extends WEl>(els: readonly T[], frames: ReadonlySet<string>): T[] {
  return els.filter(e => !e.isDeleted && (frames.has(e.id) || (!!e.frameId && frames.has(e.frameId))))
}
/** 옮긴 것에 이어진 바깥 화살표가 따라가게: 화살표마다 바꿀 값 (편집기는 제가 끈 만큼만 화살표를 따라 옮기므로, 더 옮긴 만큼은 여기서)
 *  - 이어진 끝만 같은 거리로 옮기고 가운데 점은 고르게 나눔 · 꺾은선은 두 끝이 다 옮겨질 때만(한쪽만이면 직각이 깨져 그대로 둠 — 다음에 건드릴 때 편집기가 다시 그음) */
export function wirePatches(els: readonly WEl[], moved: ReadonlySet<string>, dx: number, dy: number): { id: string; x: number; y: number; points?: [number, number][]; width?: number; height?: number }[] {
  if (!dx && !dy) return []
  const out: ReturnType<typeof wirePatches> = []
  for (const e of els) {
    if (e.isDeleted || e.type !== 'arrow' || moved.has(e.id) || !Array.isArray(e.points) || e.points.length < 2) continue
    const s = !!e.startBinding?.elementId && moved.has(e.startBinding.elementId), t = !!e.endBinding?.elementId && moved.has(e.endBinding.elementId)
    if (!s && !t) continue
    if (s && t) { out.push({ id: e.id, x: e.x + dx, y: e.y + dy }); continue }
    if (e.elbowed) continue
    const n = e.points.length - 1, ex = t ? dx : -dx, ey = t ? dy : -dy
    const points = e.points.map((q, i) => [q[0] + ex * i / n, q[1] + ey * i / n] as [number, number])
    const xs = points.map(q => q[0]), ys = points.map(q => q[1])
    out.push({ id: e.id, x: e.x + (s ? dx : 0), y: e.y + (s ? dy : 0), points, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) })
  }
  return out
}
