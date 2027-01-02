// 보드에서 고친 것을 피그마에 넣음. 지키는 것:
//  - 이어 둔 프레임 안의 것만 · 프레임 자체의 자리 · 크기 · 이름은 바꾸지 않고 지우지도 않음
//  - 보드에서 지운 것은 피그마에서 '숨김'(레이어는 남음) — 원본을 잃지 않게. 보드가 만들어 넣은 것만 정말 지움
//  - 잠근 것 · 돌려 놓은 상자 안의 것 · 자동 배치와 컴포넌트 안의 자리는 건드리지 않고 까닭을 돌려줌
import type { BridgeAck, BridgeOp, Net, NewNode, NoWhy, OpFields } from '../src/lib/figmaBridge.ts'
import { BOARD_ARROW, flattenFrame } from '../supabase/functions/figma/parse.ts'
import { CAPS, DASH, formOf, linesOf, NS, toRest, trace, turnOf, worldOf, type Form, type N } from './read.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
class No extends Error { why: NoWhy; constructor(why: NoWhy) { super(why); this.why = why } }
const rgb = (hex: string) => ({ r: parseInt(hex.slice(1, 3), 16) / 255, g: parseInt(hex.slice(3, 5), 16) / 255, b: parseInt(hex.slice(5, 7), 16) / 255 })
const solid = (hex: string, opacity = 1) => ({ type: 'SOLID', color: rgb(hex), opacity })
const mark = (n: N, k: string, v: string) => { try { n.setSharedPluginData(NS, k, v) } catch { /* 표시를 못 남겨도 동작 */ } }
const marked = (n: N, k: string): string => { try { return n.getSharedPluginData(NS, k) } catch { return '' } }

/** 보이는 맨 위 단색을 바꿈 (그림 · 그라데이션은 그대로 · null = 단색을 숨김) */
function paint(list: any, hex: string | null): any[] {
  const ps: any[] = Array.isArray(list) ? list.slice() : []
  if (hex === null) return ps.map(p => (p.type === 'SOLID' ? { ...p, visible: false } : p))
  for (let i = ps.length - 1; i >= 0; i--) if (ps[i].type === 'SOLID' && ps[i].visible !== false) { ps[i] = { ...ps[i], color: rgb(hex), boundVariables: undefined }; delete ps[i].boundVariables; return ps }
  return [...ps, solid(hex)]
}
const abs = (n: N) => { const b = n.absoluteBoundingBox; if (!b) throw new No('kind'); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.max(1, Math.round(b.width)), h: Math.max(1, Math.round(b.height)) } }
const turned = (n: N) => 'rotation' in n && Math.abs(n.rotation) > 0.01
/** 바깥 상자가 뒤집혀 있는지 */
const mirrored = (n: N) => { const d = (m: number[][]) => m[0][0] * m[1][1] - m[0][1] * m[1][0]; return d(n.absoluteTransform) * d(n.relativeTransform) < 0 }
function chain(n: N, frame: N): N[] { const up: N[] = []; for (let p = n; p; p = p.parent) { up.push(p); if (p === frame || p.id === frame.id) return up } throw new No('gone') }
const inAuto = (n: N) => n.parent && n.parent.layoutMode && n.parent.layoutMode !== 'NONE' && n.layoutPositioning !== 'ABSOLUTE'

function place(n: N, frame: N, op: OpFields) {
  const up = chain(n, frame), f = abs(frame), b = abs(n)
  let dx = op.x !== undefined ? f.x + op.x - b.x : 0
  const dy = op.y !== undefined ? f.y + op.y - b.y : 0
  if (op.ax !== undefined) dx = Math.round(f.x + op.ax - (op.align === 'center' ? b.x + b.w / 2 : op.align === 'right' ? b.x + b.w : b.x))
  if (!dx && !dy) return
  if (n.id.indexOf(';') >= 0) throw new No('part')
  if (inAuto(n)) throw new No('auto')
  if (!up.slice(1).some(turned)) { n.x += dx; n.y += dy; return }
  // 돌려 놓은 상자 안의 것: 캔버스에서 그만큼 움직이게 상자의 각도를 되돌려 셈
  if (turned(frame) || mirrored(n)) throw new No('turn')
  const [x, y] = worldOf(n, 0, 0)
  pinTo(n, frame, 0, 0, x - f.x + dx, y - f.y + dy)
}
function size(n: N, frame: N, op: OpFields) {
  if (op.w === undefined && op.h === undefined) return
  const b = abs(n), w = op.w ?? b.w, h = op.h ?? b.h
  if (w === b.w && h === b.h) return
  if (n.id.indexOf(';') >= 0) throw new No('part')
  // 돌려 놓은 상자 안에서 바로 서 있는 것은 그대로 크기를 바꿀 수 있음
  const up = chain(n, frame), skew = up.some(turned)
  if (skew && (turned(frame) || mirrored(n) || turnOf(n).flip || turnOf(n).deg)) throw new No('turn')
  if (inAuto(n) || (n.layoutMode && n.layoutMode !== 'NONE' && (n.primaryAxisSizingMode === 'AUTO' || n.counterAxisSizingMode === 'AUTO'))) throw new No('auto')
  sizeTo(n, skew ? { w: n.width, h: n.height } : b, w, h)
}
function sizeTo(n: N, b: { w: number; h: number }, w: number, h: number) {
  if (n.type === 'LINE') { if (b.h > 2 || h > 2) throw new No('turn'); n.resize(Math.max(1, w), 0); return }
  // 아이콘 · 로고 묶음은 비율을 지킨 크기 바꾸기만 (안의 것이 따로 놀지 않게)
  const fills = Array.isArray(n.fills) ? n.fills : []
  const photo = fills.some((p: any) => p.type === 'IMAGE' && p.visible !== false)
  if (n.type === 'BOOLEAN_OPERATION' || n.type === 'GROUP' || ('children' in n && !photo && !fills.some((p: any) => p.type === 'SOLID' && p.visible !== false))) {
    if (Math.abs(w / b.w - h / b.h) > 0.05) throw new No('kind')
    n.rescale(w / b.w); return
  }
  if (typeof n.resize !== 'function') throw new No('kind')
  n.resize(Math.max(1, w), Math.max(n.type === 'VECTOR' && b.h <= 2 ? 0.01 : 1, h))
}
/** 돌린 것: 크기 → 각도 → 기준점을 제자리로. 피그마는 왼쪽 위 모서리를 축으로 돌리므로, 돌린 뒤 그 점이 놓일 자리에 맞춤 */
function turnTo(n: N, deg: number) {
  const t = turnOf(n)
  if (t.flip) throw new No('turn')
  if (Math.abs(t.deg - deg) > 0.01) n.rotation = n.rotation + t.deg - deg
}
/** 노드 안의 한 점(lx, ly)이 프레임의 (px, py)에 오게 옮김 · 바깥 상자가 돌아가 있으면 그만큼 되돌려 셈 */
function pinTo(n: N, frame: N, lx: number, ly: number, px: number, py: number) {
  const f = abs(frame), [x, y] = worldOf(n, lx, ly), dx = f.x + px - x, dy = f.y + py - y
  if (Math.abs(dx) < 0.06 && Math.abs(dy) < 0.06) return
  const m = n.absoluteTransform, q = n.relativeTransform, a = Math.atan2(m[1][0], m[0][0]) - Math.atan2(q[1][0], q[0][0]), c = Math.cos(-a), s = Math.sin(-a)
  n.x += dx * c - dy * s; n.y += dx * s + dy * c
}
function free(n: N, frame: N) {
  if (n.id.indexOf(';') >= 0) throw new No('part')
  chain(n, frame)
  if (inAuto(n)) throw new No('auto')
}
function pin(n: N, frame: N, op: OpFields) {
  if (op.deg === undefined || op.px === undefined || op.py === undefined) return
  const form = formOf(n), d = form?.draw, wide = op.w !== undefined && op.h !== undefined && (Math.abs(op.w - n.width) > 0.6 || Math.abs(op.h - n.height) > 0.6)
  const spot = (): [number, number] => [d ? d.l * n.width / d.w : op.align === 'center' ? n.width / 2 : op.align === 'right' ? n.width : 0, d ? d.t * n.height / d.h : 0]
  // 이미 그 모습이면(글만 고친 것) 자리를 못 바꾸는 곳이라도 할 일이 없음
  const t = turnOf(n), f = abs(frame), [x, y] = worldOf(n, ...spot())
  if (!wide && !t.flip && Math.abs(t.deg - op.deg) < 0.06 && Math.abs(f.x + op.px - x) < 0.06 && Math.abs(f.y + op.py - y) < 0.06) return
  if (op.soft && (n.id.indexOf(';') >= 0 || inAuto(n))) return
  free(n, frame)
  if (wide) {
    if (n.layoutMode && n.layoutMode !== 'NONE' && (n.primaryAxisSizingMode === 'AUTO' || n.counterAxisSizingMode === 'AUTO')) throw new No('auto')
    sizeTo(n, { w: n.width, h: n.height }, op.w!, op.h!)
  }
  turnTo(n, op.deg)
  const [lx, ly] = spot()
  pinTo(n, frame, lx, ly, op.px, op.py)
}
/** 편집기가 꺾은 선을 둥글게 잇는 것과 같은 곡선 (점마다 앞뒤 점을 잇는 방향의 1/6) */
function network(net: Net): any {
  if (net.k === 'diamond') return null
  const raw = net.pts!, closed = !!net.fill || (raw.length > 3 && Math.hypot(raw[0][0] - raw[raw.length - 1][0], raw[0][1] - raw[raw.length - 1][1]) < 1)
  const x0 = Math.min(...raw.map(p => p[0])), y0 = Math.min(...raw.map(p => p[1])), at = raw.map(p => ({ x: p[0] - x0, y: p[1] - y0 })), last = at.length - 1
  const ps = closed ? at.slice(0, -1) : at, cap = (h: string | null | undefined) => (h && CAPS[h]) || 'NONE'
  const t = (i: number) => { const a = at[Math.max(0, i - 1)], b = at[Math.min(last, i + 1)]; return { x: (b.x - a.x) / 6, y: (b.y - a.y) / 6 } }
  const segments = Array.from({ length: last }, (_, i) => { const a = t(i), b = t(i + 1); return { start: i, end: closed && i + 1 === last ? 0 : i + 1, ...(net.round && at.length > 2 ? { tangentStart: a, tangentEnd: { x: -b.x, y: -b.y } } : {}) } })
  return { vertices: ps.map((p, i) => ({ ...p, strokeCap: i === 0 && !closed ? cap(net.heads?.[0]) : i === last && !closed ? cap(net.heads?.[1]) : 'NONE' })), segments, regions: closed && net.fill ? [{ windingRule: 'NONZERO', loops: [segments.map((_, i) => i)] }] : [] }
}
/** 벡터의 모양을 넣음 (새로 만들 때 · 보드에서 점을 바꿨을 때) */
async function shape(n: N, net: Net, size?: { w: number; h: number }) {
  const form: Form = { k: net.k }
  if (net.k === 'diamond') {
    const { w, h } = size!
    await n.setVectorNetworkAsync({ vertices: [{ x: w / 2, y: 0 }, { x: w, y: h / 2 }, { x: w / 2, y: h }, { x: 0, y: h / 2 }], segments: [0, 1, 2, 3].map(i => ({ start: i, end: (i + 1) % 4 })), regions: [{ windingRule: 'NONZERO', loops: [[0, 1, 2, 3]] }] })
  } else if (net.k === 'draw') {
    n.vectorPaths = [{ windingRule: 'NONZERO', data: net.path }]
    form.draw = { l: net.l!, t: net.t!, w: Math.max(0.1, net.w!), h: Math.max(0.1, net.h!), ew: net.ew!, eh: net.eh!, sw: net.sw || 1 }
  } else {
    await n.setVectorNetworkAsync(network(net))
    if (net.round) form.round = true
    form.heads = net.heads || [null, null]
  }
  mark(n, 'form', JSON.stringify(form))
}
/** 선을 정한 점에 놓음: 첫 점을 그 자리로 */
function lay(n: N, frame: N, net: Net) { const v = n.vectorNetwork.vertices[0]; pinTo(n, frame, v.x, v.y, net.pts![0][0], net.pts![0][1]) }
async function reline(n: N, frame: N, net: Net) {
  const pts = net.pts!, form = formOf(n)
  free(n, frame)
  if (n.type === 'LINE') {
    if (pts.length !== 2) throw new No('kind')
    const dx = pts[1][0] - pts[0][0], dy = pts[1][1] - pts[0][1]
    n.resize(Math.max(1, Math.hypot(dx, dy)), 0); turnTo(n, Math.atan2(dy, dx) * 180 / Math.PI); pinTo(n, frame, 0, 0, pts[0][0], pts[0][1])
    return
  }
  if (n.type === 'VECTOR' && form && (form.k === 'line' || form.k === 'arrow')) {
    const f = abs(frame), was = trace(n), same = was && was.length === pts.length && !!form.round === !!net.round && JSON.stringify(form.heads || null) === JSON.stringify(net.heads || null) && !net.fill
    // 자리만 옮긴 것은 모양을 다시 만들지 않음
    const ox = same ? f.x + pts[0][0] - was![0][0] : 0, oy = same ? f.y + pts[0][1] - was![0][1] : 0
    if (!same || was!.some((p, i) => Math.abs(f.x + pts[i][0] - p[0] - ox) > 0.6 || Math.abs(f.y + pts[i][1] - p[1] - oy) > 0.6)) { turnTo(n, 0); await shape(n, net); n.fills = net.fill ? [solid(net.fill)] : [] }
    else { pinTo(n, frame, 0, 0, worldOf(n, 0, 0)[0] - f.x + ox, worldOf(n, 0, 0)[1] - f.y + oy); return }
    lay(n, frame, net)
    return
  }
  // 피그마에서 그린 벡터 선: 자리와 (가로 · 세로 선의) 길이만
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), b = abs(n), w = Math.max(1, Math.round(Math.max(...xs) - Math.min(...xs))), h = Math.max(1, Math.round(Math.max(...ys) - Math.min(...ys)))
  if (pts.length !== 2 || (b.w > 2 && b.h > 2) || (w > 2 && h > 2) || (b.w > 2) !== (w > 2)) throw new No('kind')
  const op = { x: Math.round(Math.min(...xs)), y: Math.round(Math.min(...ys)), w, h }
  size(n, frame, op); place(n, frame, op)
}
const topSolid = (v: any): number => { if (Array.isArray(v)) for (let i = v.length - 1; i >= 0; i--) if (v[i].type === 'SOLID' && v[i].visible !== false) return i; return -1 }
const fade = (v: any, o: number): any[] => v.map((p: any) => (p.type === 'SOLID' && p.visible !== false ? { ...p, opacity: o } : p))
/** 투명도: 보드의 값 = 바깥 묶음들 × 이 레이어 × 칠의 투명도 → 이 레이어에서 그만큼 되도록 */
function dim(n: N, frame: N, percent: number) {
  const up = chain(n, frame).slice(1).reduce((k, p) => k * (p.opacity ?? 1), 1), want = Math.max(0, Math.min(1, percent / 100))
  const limit = (v: number) => { if (v > 1.005) throw new No('dim'); return Math.min(1, v) }
  const kind = flattenFrame({ id: '0:0', type: 'FRAME', children: [toRest(n)] }).els.find(e => e.id === n.id)?.kind
  const i = kind === 'raster' || kind === 'line' || kind === 'arrow' ? -1 : topSolid(n.fills)
  if (kind === 'rect' && 'children' in n && n.children.length) {
    // 안에 다른 것이 든 상자: 상자의 칠만 (레이어를 흐리게 하면 안의 것까지 흐려짐)
    if (i < 0) throw new No('kind')
    const o = limit(want / Math.max(0.0001, up * n.opacity))
    n.fills = fade(n.fills, o); if (topSolid(n.strokes) >= 0) n.strokes = fade(n.strokes, o)
    return
  }
  let alpha = i < 0 ? 1 : n.fills[i].opacity ?? 1
  if (alpha <= 0 || want / (Math.max(0.0001, up) * alpha) > 1.005) { if (i >= 0) n.fills = fade(n.fills, 1); alpha = 1 }
  n.opacity = limit(want / Math.max(0.0001, up * alpha))
}
/** 겹침 순서: 같은 묶음 안에서만 바꿈 (다른 묶음으로 옮기지 않음) · 자동 배치는 차례가 곧 자리라 건드리지 않음 */
async function restack(figma: N, n: N, frame: N, z: { over: string | null; under: string | null }) {
  if (n.id.indexOf(';') >= 0) throw new No('part')
  chain(n, frame)
  const box = n.parent, kids = () => box.children as N[], was = kids().indexOf(n)
  const near = async (id: string | null) => (id ? (id.endsWith(':bg') ? frame : await figma.getNodeByIdAsync(id)) : null)
  // 슬라이드의 바탕 아래로 보낸 것 = 맨 아래로 (바탕은 프레임 자신의 색이라 그 아래가 없음)
  const low = !!z.under && z.under.endsWith(':bg')
  const over = low ? frame : await near(z.over), under = low ? null : await near(z.under)
  const spots = () => { const m = new Map<string, number>(), go = (p: N) => { m.set(p.id, m.size); for (const c of p.children || []) go(c) }; go(frame); return m }
  const right = () => { if (low) return box.id === frame.id && kids()[0].id === n.id; const m = spots(), i = m.get(n.id)!; return (!over || (m.get(over.id) ?? -1) < i) && (!under || (m.get(under.id) ?? 1e9) > i) }
  if (right()) return
  if (inAuto(n) || (box.layoutMode && box.layoutMode !== 'NONE' && n.layoutPositioning !== 'ABSOLUTE')) throw new No('auto')
  const inBox = (p: N) => { for (; p && p.id !== frame.id; p = p.parent) if (p.parent && p.parent.id === box.id) return p; return null }
  const a = inBox(over), b = inBox(under)
  const put = (at: number) => {
    // 같은 묶음 안에서 옮길 때 번호를 빼기 전으로 세는지 뒤로 세는지에 기대지 않고, 넣어 보고 맞춤
    for (const i of [at, at + 1, at - 1]) { if (i < 0 || i > kids().length) continue; try { box.insertChild(i, n) } catch { continue } if (right()) return true }
    return false
  }
  const rest = kids().filter(k => k.id !== n.id)
  if ((a && a.id !== n.id && put(rest.findIndex(k => k.id === a.id) + 1)) || (b && b.id !== n.id && put(rest.findIndex(k => k.id === b.id))) || (!a && over && put(0)) || (!b && under && put(rest.length))) return
  try { box.insertChild(was, n); if (kids().indexOf(n) !== was) box.insertChild(was + 1, n) } catch { /* 그 자리에 둠 */ }
  throw new No('order')
}
async function fonts(figma: N, n: N) {
  // 글꼴이 정말 없으면 loadFontAsync 가 거절함 (hasMissingFont 는 글꼴 목록을 받기 전에도 참일 수 있어 믿지 않음)
  const seen = new Set<string>()
  for (const s of n.getStyledTextSegments(['fontName'])) { const k = JSON.stringify(s.fontName); if (!seen.has(k)) { seen.add(k); try { await figma.loadFontAsync(s.fontName) } catch { throw new No('font') } } }
}
const BOLD = ['Bold', 'SemiBold', 'Semi Bold', 'ExtraBold', 'Extra Bold', 'Black'], THIN = ['Regular', 'Medium', 'Normal', 'Book', 'Light']
const heavy = (style: string) => /bold|black|heavy/i.test(style)
const DISPLAY = ['Gmarket Sans TTF', 'Gmarket Sans', 'GmarketSans', 'Gmarket Sans OTF']
/** 보드에서 고른 글꼴 · 굵기에 맞는 피그마 글꼴 (기울임은 지킴) */
async function fontLike(figma: N, was: { family: string; style: string }, op: OpFields): Promise<{ family: string; style: string }> {
  const bold = op.bold ?? heavy(was.style), lean = /italic|oblique/i.test(was.style)
  const fams = op.face === 'display' ? DISPLAY : op.face === 'text' ? ['Pretendard', 'Noto Sans KR', 'Inter'] : [was.family]
  const list = op.face === 'display' ? ['Medium', 'Bold', 'Regular', 'TTF Medium'] : bold ? BOLD : THIN
  for (const family of fams) for (const s of [...(lean ? list.map(v => (v === 'Regular' ? 'Italic' : `${v} Italic`)) : []), ...list]) {
    try { const f = { family, style: s }; await figma.loadFontAsync(f); return f } catch { /* 다음 굵기 */ }
  }
  throw new No('font')
}
const MARK = /^\s*(?:(?:\d+|[a-z]{1,5})\.|•)\s/
/** 글을 통째로 갈아 끼우지 않고 달라진 가운데만 — 굵게 · 색을 나눠 둔 글이 한 모양으로 뭉개지지 않게 */
function write(n: N, text: string) {
  const old = String(n.characters)
  if (old.length > 4000) throw new No('long')
  const lines = linesOf(n)
  let next = text.replace(/\r\n?/g, '\n')
  // 보드에서 보이던 '1. ' · '• ' 는 피그마에서는 목록 설정이라 글자로 넣지 않음
  if (lines) next = next.split('\n').map((t, i) => ((lines[i] || lines[lines.length - 1]).list === 'NONE' ? t : t.replace(MARK, ''))).join('\n')
  if (next === old.replace(/\u2029/g, '\n')) return
  if (!old.length) { n.characters = next; return }
  const cmp = old.replace(/\u2029/g, '\n')
  let a = 0
  while (a < cmp.length && a < next.length && cmp[a] === next[a]) a++
  let z = 0
  while (z < cmp.length - a && z < next.length - a && cmp[cmp.length - 1 - z] === next[next.length - 1 - z]) z++
  // 두 글자로 된 글자(이모지) 가운데를 자르지 않게
  const half = (c: string | undefined) => !!c && /[\uD800-\uDFFF]/.test(c)
  while (a > 0 && (half(cmp[a - 1]) || half(next[a - 1]))) a--
  while (z > 0 && (half(cmp[cmp.length - z]) || half(next[next.length - z]))) z--
  const mid = next.slice(a, next.length - z), end = cmp.length - z
  // 넣고 나서 지움 (먼저 지우면 글이 비는 순간 모양을 잃음) — 넣는 글은 바뀌는 첫 글자의 모양을 따름
  if (end === a) { n.insertCharacters(a, mid, a > 0 ? 'BEFORE' : 'AFTER'); return }
  if (!mid) { n.deleteCharacters(a, end); return }
  const one = half(cmp[a]) ? 2 : 1
  n.insertCharacters(a + one, mid, 'BEFORE')
  if (end > a + one) n.deleteCharacters(a + one + mid.length, end + mid.length)
  n.deleteCharacters(a, a + one)
}
/** 보드에서 온 사진: 표 → 피그마 그림 번호 */
export type Pics = ReadonlyMap<string, string>
function photo(n: N, hash: string) {
  const ps: any[] = Array.isArray(n.fills) ? n.fills : []
  const i = ps.findIndex(p => p.type === 'IMAGE' && p.visible !== false)
  // 사진이 든 칸만 바꿈 (아이콘 · 로고 묶음을 사진으로 덮지 않게)
  if (i < 0) throw new No('kind')
  n.fills = ps.map((p, k) => (k === i ? { type: 'IMAGE', scaleMode: 'FILL', imageHash: hash, opacity: p.opacity ?? 1 } : p))
}
async function change(figma: N, n: N, frame: N, op: OpFields, pics: Pics) {
  if (n.type === 'TEXT') {
    if (op.text !== undefined || op.size !== undefined) await fonts(figma, n)
    if (op.text !== undefined) { if (!op.text.trim()) throw new No('kind'); write(n, op.text) }
    // size 는 배수 (보드의 글자 크기는 글꼴 폭에 맞춰 줄어 있을 수 있음)
    if (op.size !== undefined) for (const s of n.getStyledTextSegments(['fontSize'])) n.setRangeFontSize(s.start, s.end, Math.max(1, Math.round(s.fontSize * op.size)))
    if (op.bold !== undefined || op.face || op.lh !== undefined) await fonts(figma, n)
    if (op.bold !== undefined || op.face) for (const s of n.getStyledTextSegments(['fontName'])) n.setRangeFontName(s.start, s.end, await fontLike(figma, s.fontName, op))
    if (op.lh !== undefined) n.setRangeLineHeight(0, n.characters.length, { unit: 'PERCENT', value: Math.round(op.lh * 100) })
    if (op.fill) { const i = topSolid(n.fills); n.fills = [solid(op.fill, i < 0 ? 1 : n.fills[i].opacity ?? 1)] }
  } else if (formOf(n)?.k === 'draw') {
    // 손그림: 윤곽선을 칠한 것이라 선 색 = 칠
    if (op.stroke) n.fills = paint(n.fills, op.stroke)
    if (op.net?.path) { turnTo(n, 0); await shape(n, op.net) }
  } else {
    if (op.fill !== undefined) { if (!('fills' in n)) throw new No('kind'); n.fills = paint(n.fills, op.fill) }
    if (op.stroke !== undefined) { if (!('strokes' in n)) throw new No('kind'); n.strokes = paint(n.strokes, op.stroke); if (op.stroke && !n.strokeWeight) n.strokeWeight = 1 }
    if (op.sw !== undefined) { if (!('strokeWeight' in n)) throw new No('kind'); n.strokeWeight = Math.max(0.1, op.sw) }
    if (op.dash !== undefined) { if (!('dashPattern' in n)) throw new No('kind'); n.dashPattern = DASH(op.dash, op.sw ?? (typeof n.strokeWeight === 'number' ? n.strokeWeight : 1)) }
    if (op.rad !== undefined) { if (!('cornerRadius' in n)) throw new No('kind'); n.cornerRadius = Math.max(0, op.rad) }
    if (op.pic !== undefined) { const h = pics.get(op.pic); if (!h) throw new No('pic'); photo(n, h) }
    if (op.net?.pts) await reline(n, frame, op.net)
    if (op.deg === undefined) size(n, frame, op)
  }
  if (op.o !== undefined) dim(n, frame, op.o)
  if (op.deg !== undefined) pin(n, frame, op)
  else place(n, frame, op)
}
/** 새 글의 글꼴: 그 프레임에서 이미 쓰는 것 → 프리텐다드 → Noto Sans KR → Inter */
async function fontFor(figma: N, frame: N) {
  const t = frame.findOne((c: N) => c.type === 'TEXT' && !c.hasMissingFont && c.characters.length > 0)
  const tries = [t ? t.getRangeFontName(0, 1) : null, { family: 'Pretendard', style: 'Regular' }, { family: 'Noto Sans KR', style: 'Regular' }, { family: 'Inter', style: 'Regular' }]
  for (const f of tries) if (f) { try { await figma.loadFontAsync(f); return f } catch { /* 다음 글꼴 */ } }
  throw new No('font')
}
async function create(figma: N, frame: N, m: NewNode, el: string, pics: Pics): Promise<N> {
  // 답이 늦어 같은 일을 다시 받았으면 앞서 만든 것을 씀 (두 번 만들지 않게)
  const was = frame.findOne((c: N) => marked(c, 'el') === el && c.visible !== false)
  if (was) return was
  if (chain(frame, frame).some(turned)) throw new No('turn')
  const hash = m.kind === 'image' ? pics.get(m.pic || '') : null
  if (m.kind === 'image' && !hash) throw new No('pic')
  let font = m.kind === 'text' ? await fontFor(figma, frame) : null
  if (font && (m.bold !== undefined || m.face === 'display')) try { font = await fontLike(figma, font, { bold: m.bold, ...(m.face === 'display' ? { face: 'display' } : {}) }) } catch { /* 그 굵기가 없으면 있는 것으로 */ }
  const n: N = m.kind === 'text' ? figma.createText() : m.kind === 'ellipse' ? figma.createEllipse() : m.kind === 'rect' || m.kind === 'image' ? figma.createRectangle() : m.kind === 'arrow' || m.kind === 'vector' ? figma.createVector() : figma.createLine()
  try {
    if (font) { n.fontName = font; n.characters = m.text || ' '; n.fontSize = Math.max(1, m.size || 20); n.fills = [solid(m.fill || '#141414')]; n.textAlignHorizontal = m.align === 'center' ? 'CENTER' : m.align === 'right' ? 'RIGHT' : 'LEFT'; if (m.lh) n.lineHeight = { unit: 'PERCENT', value: Math.round(m.lh * 100) } }
    frame.appendChild(n)
    if (frame.layoutMode && frame.layoutMode !== 'NONE') n.layoutPositioning = 'ABSOLUTE'
    if (m.kind === 'vector' && m.net) {
      const k = m.net.k, simple = k === 'arrow' && m.net.pts!.length === 2 && !m.net.heads?.[0] && m.net.heads?.[1] === 'arrow' && m.net.pts![1][0] >= m.net.pts![0][0] && m.net.pts![1][1] >= m.net.pts![0][1]
      await shape(n, m.net, { w: Math.max(1, m.w || 1), h: Math.max(1, m.h || 1) })
      if (k === 'draw') { n.fills = [solid(m.stroke || '#141414')]; n.strokes = [] }
      else {
        const inner = k === 'diamond' ? m.fill : m.net.fill
        n.fills = inner ? [solid(inner)] : []
        n.strokes = m.stroke ? [solid(m.stroke)] : []
        n.strokeWeight = m.sw || 1
        if (m.dash) n.dashPattern = DASH(m.dash, m.sw || 1)
        if (m.rad) n.cornerRadius = m.rad
      }
      // 이름: 오른쪽 아래로 곧은 화살표만 서버 함수도 화살표로 읽음 — 나머지는 그림으로 읽는 편이 모양이 맞음
      n.name = simple ? BOARD_ARROW : k === 'draw' ? '보드 손그림' : k === 'diamond' ? '보드 마름모' : '보드 선'
      mark(n, 'made', n.id); mark(n, 'el', el)
      if (m.o !== undefined) dim(n, frame, m.o)
      if (m.net.pts) lay(n, frame, m.net); else pin(n, frame, m)
      return n
    }
    if (m.kind === 'image') {
      n.resize(Math.max(1, m.w || 1), Math.max(1, m.h || 1))
      n.fills = [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: hash }]
      n.name = '보드 사진'
    } else if (m.kind === 'rect' || m.kind === 'ellipse') {
      n.resize(Math.max(1, m.w || 1), Math.max(1, m.h || 1))
      n.fills = m.fill ? [solid(m.fill)] : []
      n.strokes = m.stroke ? [solid(m.stroke)] : []
      n.strokeWeight = m.sw || 1
      if (m.dash) n.dashPattern = DASH(m.dash, m.sw || 1)
      else if (m.dashed) n.dashPattern = [8, 6]
      if (m.round && m.kind === 'rect') n.cornerRadius = m.rad ?? Math.round(Math.min(16, Math.min(m.w || 1, m.h || 1) / 4))
    } else if (m.kind !== 'text') {
      const w = m.w || 0, h = m.h || 0
      // 화살표: 선(LINE)에 화살촉을 달면 양쪽 끝에 붙어서, 끝점 하나에만 단 벡터로. 다시 읽을 때는 이름으로 알아봄 (parse.ts)
      if (m.kind === 'arrow') await n.setVectorNetworkAsync({ vertices: [{ x: 0, y: 0, strokeCap: 'NONE' }, { x: w, y: h, strokeCap: 'ARROW_LINES' }], segments: [{ start: 0, end: 1 }], regions: [] })
      else n.resize(Math.max(1, Math.hypot(w, h)), 0)
      n.strokes = [solid(m.stroke || '#141414')]
      n.strokeWeight = m.sw || 1
      if (m.dash) n.dashPattern = DASH(m.dash, m.sw || 1)
      if (m.o !== undefined) dim(n, frame, m.o)
      if (h && m.kind === 'line') n.rotation = -Math.atan2(h, w) * 180 / Math.PI
      n.x = m.x || 0; n.y = m.y || 0
      n.name = m.kind === 'arrow' ? BOARD_ARROW : '선'
      mark(n, 'made', n.id); mark(n, 'el', el)
      return n
    }
    mark(n, 'made', n.id); mark(n, 'el', el)
    if (m.o !== undefined) dim(n, frame, m.o)
    if (m.deg !== undefined) pin(n, frame, m)
    else place(n, frame, { x: m.ax === undefined ? m.x : undefined, y: m.y, ax: m.ax, align: m.align })
    return n
  } catch (e) { n.remove(); throw e }
}
function hide(n: N): void {
  // 안에 다른 것이 든 상자: 상자의 색과 선만 숨김 (안의 것은 보드에 따로 있음)
  if ('children' in n && n.children.length && (n.fills || n.strokes) && !(Array.isArray(n.fills) && n.fills.some((p: any) => p.type === 'IMAGE' && p.visible !== false)) && [...(Array.isArray(n.fills) ? n.fills : []), ...(n.strokes || [])].some((p: any) => p.type === 'SOLID' && p.visible !== false)) {
    mark(n, 'box', JSON.stringify({ f: n.fills, s: n.strokes }))
    n.fills = paint(n.fills, null); n.strokes = paint(n.strokes, null)
    return
  }
  // 피그마에서 복사한 것에도 표시가 따라가므로 번호까지 같은 것만
  if (marked(n, 'made') === n.id) n.remove()
  else n.visible = false
}
function show(n: N): void {
  const was = marked(n, 'box')
  if (was) { try { const p = JSON.parse(was); n.fills = p.f; n.strokes = p.s } catch { /* 그대로 */ } mark(n, 'box', '') }
  n.visible = true
}

const whyOf = (e: unknown): NoWhy => { const m = String((e as Error)?.message ?? e); return e instanceof No ? e.why : /font/i.test(m) ? 'font' : /permission|read-?only|edit access/i.test(m) ? 'perm' : 'kind' }
/** 한 묶음을 넣음 → 무엇이 무엇이 됐는지와 못 한 것 · 손댄 프레임 */
export async function applyOps(figma: N, ops: BridgeOp[], frames: ReadonlySet<string>, pics: Pics = new Map()): Promise<{ ack: Omit<BridgeAck, 'b'>; touched: Set<string> }> {
  const ack: Omit<BridgeAck, 'b'> = { map: {}, no: [] }, touched = new Set<string>()
  const jobs: { op: BridgeOp; n: N; frame: N; deep: number }[] = []
  for (const op of ops) {
    touched.add(op.frame)
    const frame = frames.has(op.frame) ? await figma.getNodeByIdAsync(op.frame) : null
    if (!frame || frame.removed) { ack.no.push({ el: op.el, why: 'gone' }); continue }
    const n = op.t === 'new' ? null : op.id === `${op.frame}:bg` ? frame : await figma.getNodeByIdAsync(op.id)
    let deep = 0
    for (let p = n; p && p.id !== frame.id; p = p.parent) deep++
    jobs.push({ op, n, frame, deep })
  }
  // 바깥 상자부터 (상자를 옮기면 안의 것이 딸려 가므로, 안의 것은 그 뒤에 제자리로) · 숨기기는 안쪽부터
  jobs.sort((a, b) => (a.op.t === 'hide' && b.op.t === 'hide' ? b.deep - a.deep : a.deep - b.deep))
  for (const { op, n, frame } of jobs) {
    try {
      if (op.t === 'new') { ack.map[op.el] = (await create(figma, frame, op.make, op.el, pics)).id; continue }
      const bg = op.id.endsWith(':bg')
      if (!n || n.removed) {
        if (op.t !== 'show' || !op.make) throw new No('gone')
        ack.map[op.el] = (await create(figma, frame, op.make, op.el, pics)).id; continue
      }
      if (bg) {
        // 프레임 바탕: 색만 (지우면 흰색)
        if (frame.locked) throw new No('lock')
        if (op.t === 'hide') frame.fills = [solid('#ffffff')]
        else if (op.t === 'set' && op.fill !== undefined && op.x === undefined && op.y === undefined && op.w === undefined && op.h === undefined) frame.fills = op.fill === null ? [solid('#ffffff')] : paint(frame.fills, op.fill)
        else throw new No('kind')
        continue
      }
      if (n.id === frame.id) throw new No('kind')
      if (chain(n, frame).some(p => p.locked)) throw new No('lock')
      if (op.t === 'hide') hide(n)
      else if (op.t === 'show') { show(n); await change(figma, n, frame, op.set, pics) }
      else await change(figma, n, frame, op, pics)
    } catch (e) { ack.no.push({ el: op.el, why: whyOf(e) }) }
  }
  // 겹침 순서는 만들고 지운 뒤에, 보드가 보낸 차례(아래 것부터)대로
  for (const op of ops) {
    if (op.t !== 'set' || !op.z || ack.no.some(n => n.el === op.el)) continue
    const j = jobs.find(v => v.op === op)
    try {
      if (!j || !j.n || j.n.removed) throw new No('gone')
      if (chain(j.n, j.frame).some(p => p.locked)) throw new No('lock')
      await restack(figma, j.n, j.frame, op.z)
    } catch (e) { ack.no.push({ el: op.el, why: whyOf(e) }) }
  }
  return { ack, touched }
}
