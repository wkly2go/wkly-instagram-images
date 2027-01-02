// 보드에서 고친 것을 피그마에 넣음. 지키는 것:
//  - 이어 둔 프레임 안의 것만 · 프레임 자체의 자리 · 크기 · 이름은 바꾸지 않고 지우지도 않음
//  - 보드에서 지운 것은 피그마에서 '숨김'(레이어는 남음) — 원본을 잃지 않게. 보드가 만들어 넣은 것만 정말 지움
//  - 잠근 것 · 돌린 것 · 자동 배치와 컴포넌트 안의 자리는 건드리지 않고 까닭을 돌려줌
import type { BridgeAck, BridgeOp, NewNode, NoWhy, OpFields } from '../src/lib/figmaBridge.ts'
import { BOARD_ARROW } from '../supabase/functions/figma/parse.ts'
import { linesOf, type N } from './read.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
const NS = 'wkly_board'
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
function chain(n: N, frame: N): N[] { const up: N[] = []; for (let p = n; p; p = p.parent) { up.push(p); if (p === frame || p.id === frame.id) return up } throw new No('gone') }
const inAuto = (n: N) => n.parent && n.parent.layoutMode && n.parent.layoutMode !== 'NONE' && n.layoutPositioning !== 'ABSOLUTE'

function place(n: N, frame: N, op: OpFields) {
  const up = chain(n, frame), f = abs(frame), b = abs(n)
  let dx = op.x !== undefined ? f.x + op.x - b.x : 0
  const dy = op.y !== undefined ? f.y + op.y - b.y : 0
  if (op.ax !== undefined) dx = Math.round(f.x + op.ax - (op.align === 'center' ? b.x + b.w / 2 : op.align === 'right' ? b.x + b.w : b.x))
  if (!dx && !dy) return
  if (n.id.indexOf(';') >= 0) throw new No('part')
  if (up.slice(1).some(turned)) throw new No('turn')
  if (inAuto(n)) throw new No('auto')
  n.x += dx; n.y += dy
}
function size(n: N, frame: N, op: OpFields) {
  if (op.w === undefined && op.h === undefined) return
  const b = abs(n), w = op.w ?? b.w, h = op.h ?? b.h
  if (w === b.w && h === b.h) return
  if (n.id.indexOf(';') >= 0) throw new No('part')
  if (chain(n, frame).some(turned)) throw new No('turn')
  if (inAuto(n) || (n.layoutMode && n.layoutMode !== 'NONE' && (n.primaryAxisSizingMode === 'AUTO' || n.counterAxisSizingMode === 'AUTO'))) throw new No('auto')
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
async function fonts(figma: N, n: N) {
  // 글꼴이 정말 없으면 loadFontAsync 가 거절함 (hasMissingFont 는 글꼴 목록을 받기 전에도 참일 수 있어 믿지 않음)
  const seen = new Set<string>()
  for (const s of n.getStyledTextSegments(['fontName'])) { const k = JSON.stringify(s.fontName); if (!seen.has(k)) { seen.add(k); try { await figma.loadFontAsync(s.fontName) } catch { throw new No('font') } } }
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
    if (op.fill) n.fills = [solid(op.fill)]
  } else {
    if (op.fill !== undefined) { if (!('fills' in n)) throw new No('kind'); n.fills = paint(n.fills, op.fill) }
    if (op.stroke !== undefined) { if (!('strokes' in n)) throw new No('kind'); n.strokes = paint(n.strokes, op.stroke); if (op.stroke && !n.strokeWeight) n.strokeWeight = 1 }
    if (op.rad !== undefined) { if (!('cornerRadius' in n)) throw new No('kind'); n.cornerRadius = Math.max(0, op.rad) }
    if (op.pic !== undefined) { const h = pics.get(op.pic); if (!h) throw new No('pic'); photo(n, h) }
    size(n, frame, op)
  }
  place(n, frame, op)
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
  const font = m.kind === 'text' ? await fontFor(figma, frame) : null
  const n: N = m.kind === 'text' ? figma.createText() : m.kind === 'ellipse' ? figma.createEllipse() : m.kind === 'rect' || m.kind === 'image' ? figma.createRectangle() : m.kind === 'arrow' ? figma.createVector() : figma.createLine()
  try {
    if (font) { n.fontName = font; n.characters = m.text || ' '; n.fontSize = Math.max(1, m.size || 20); n.fills = [solid(m.fill || '#141414')]; n.textAlignHorizontal = m.align === 'center' ? 'CENTER' : m.align === 'right' ? 'RIGHT' : 'LEFT' }
    frame.appendChild(n)
    if (frame.layoutMode && frame.layoutMode !== 'NONE') n.layoutPositioning = 'ABSOLUTE'
    if (m.kind === 'image') {
      n.resize(Math.max(1, m.w || 1), Math.max(1, m.h || 1))
      n.fills = [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: hash }]
      n.name = '보드 사진'
    } else if (m.kind === 'rect' || m.kind === 'ellipse') {
      n.resize(Math.max(1, m.w || 1), Math.max(1, m.h || 1))
      n.fills = m.fill ? [solid(m.fill)] : []
      n.strokes = m.stroke ? [solid(m.stroke)] : []
      n.strokeWeight = m.sw || 1
      if (m.dashed) n.dashPattern = [8, 6]
      if (m.round && m.kind === 'rect') n.cornerRadius = m.rad ?? Math.round(Math.min(16, Math.min(m.w || 1, m.h || 1) / 4))
    } else if (m.kind !== 'text') {
      const w = m.w || 0, h = m.h || 0
      // 화살표: 선(LINE)에 화살촉을 달면 양쪽 끝에 붙어서, 끝점 하나에만 단 벡터로. 다시 읽을 때는 이름으로 알아봄 (parse.ts)
      if (m.kind === 'arrow') await n.setVectorNetworkAsync({ vertices: [{ x: 0, y: 0, strokeCap: 'NONE' }, { x: w, y: h, strokeCap: 'ARROW_LINES' }], segments: [{ start: 0, end: 1 }], regions: [] })
      else n.resize(Math.max(1, Math.hypot(w, h)), 0)
      n.strokes = [solid(m.stroke || '#141414')]
      n.strokeWeight = m.sw || 1
      if (h && m.kind === 'line') n.rotation = -Math.atan2(h, w) * 180 / Math.PI
      n.x = m.x || 0; n.y = m.y || 0
      n.name = m.kind === 'arrow' ? BOARD_ARROW : '선'
      mark(n, 'made', n.id); mark(n, 'el', el)
      return n
    }
    mark(n, 'made', n.id); mark(n, 'el', el)
    place(n, frame, { x: m.ax === undefined ? m.x : undefined, y: m.y, ax: m.ax, align: m.align })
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
    } catch (e) {
      const m = String((e as Error)?.message ?? e)
      ack.no.push({ el: op.el, why: e instanceof No ? e.why : /font/i.test(m) ? 'font' : /permission|read-?only|edit access/i.test(m) ? 'perm' : 'kind' })
    }
  }
  return { ack, touched }
}
