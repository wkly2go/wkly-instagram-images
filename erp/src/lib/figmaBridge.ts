// 위클리 보드 ↔ 피그마 양방향 연결 (2027-01-02 대표 '양방향으로 실시간 연결되도록 만들어')
//  - 피그마 공개 API 는 디자인을 고치지 못하고 편집 알림도 늦음 → 피그마 안에서 도는 회사 플러그인(erp/figma-plugin)이 보드와 직접 주고받음.
//  - 주고받는 곳 = Supabase 방송 방(저장 없음). 방 이름은 연결마다 만드는 짝 번호(64자)라 번호를 모르면 못 들어옴.
//  - 이 파일은 규칙만: 짝 번호 · 나눠 보내기 · 보드에서 고친 것 → 피그마에 시킬 일(ops). 보드 쪽 진행은 figmaBridgeBoard.ts, 피그마 쪽은 figma-plugin/. 시험 tests/figma-bridge.test.ts
import { anchorMoved, besideMoved, fingerprint, linkId, linkPrefix, radiusOf, roundMoved, safeNode, textAnchor, type FigmaLink, type LEl } from './figmaLink.ts'
import type { FlatEl } from './figmaToBoard.ts'

// ── 짝 번호 ──
const CODE_RE = /^[0-9a-f]{64}$/
export const bridgeTopic = (code: string | null | undefined) => (code && CODE_RE.test(code) ? `fb-${code}` : null)
export function newBridgeCode(): string { return [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('') }
/** 플러그인에 붙여 넣는 글: 어느 파일의 짝인지와 번호 */
export const pairText = (key: string, code: string) => `WKLY-${key}-${code}`
/** 양방향을 켜고 끔: 끄면 번호를 남긴 채 쉬고(off), 켜면 그 번호를 다시 씀 · 번호를 새로 만드는 것은 fresh 일 때만 */
export function turnBridge<T extends Pick<FigmaLink, 'bridge'>>(l: T, on: boolean, fresh = false, now = new Date().toISOString()): T {
  const code = l.bridge?.code
  if (!on) return code ? { ...l, bridge: { code, at: l.bridge!.at, off: true } } : l
  return { ...l, bridge: { code: fresh || !code ? newBridgeCode() : code, at: now } }
}
export function readPair(text: string): { key: string; code: string } | null {
  const m = text.trim().match(/^WKLY-([0-9A-Za-z]{10,80})-([0-9a-f]{64})$/)
  return m ? { key: m[1], code: m[2] } : null
}

// ── 주고받는 말 ──
export interface BridgeFrame { id: string; els: FlatEl[]; truncated: boolean }
export interface OpFields {
  /** 자리는 모두 프레임 왼쪽 위 기준 · 바뀐 칸만 있음 */
  x?: number; y?: number; w?: number; h?: number
  /** 글의 가로 기준 자리 (align 쪽 끝 또는 가운데) */
  ax?: number; align?: 'left' | 'center' | 'right'
  fill?: string | null; stroke?: string | null; text?: string; size?: number
  /** 모서리 반경 */
  rad?: number
  /** 새 사진의 표 — 내용은 앞서 file 로 보냄 */
  pic?: string
}
/** 플러그인의 판: 2 = 모서리 · 사진도 받음 (2027-01-02) */
export const PLUGIN_V = 2
export interface NewNode extends OpFields { kind: 'rect' | 'ellipse' | 'text' | 'line' | 'arrow' | 'image'; sw?: number; dashed?: boolean; round?: boolean }
/** el = 보드 요소 id(답에 그대로 돌아옴) · id = 피그마 노드 id · frame = 그 프레임의 피그마 id */
export type BridgeOp =
  | ({ t: 'set'; el: string; id: string; frame: string } & OpFields)
  | { t: 'hide'; el: string; id: string; frame: string }
  | { t: 'show'; el: string; id: string; frame: string; make: NewNode | null; set: OpFields }
  | { t: 'new'; el: string; frame: string; make: NewNode }
export type NoWhy = 'gone' | 'lock' | 'auto' | 'part' | 'font' | 'long' | 'turn' | 'kind' | 'perm' | 'pic'
export interface BridgeAck { b: string; map: Record<string, string>; no: { el: string; why: NoWhy }[] }
export type FromPlugin =
  | { t: 'hi'; name: string; lead: string | null; v?: number }
  | { t: 'snap'; full: boolean; frames: BridgeFrame[]; order: { id: string; name: string }[]; pics: string[]; ack?: BridgeAck }
  | { t: 'pic'; id: string; mime: string; data: string }
  | { t: 'err'; why: string }
  | { t: 'bye' }
  /** 방송 방이 알려 줌: 플러그인 창이 닫혔거나 끊김 */
  | { t: 'gone' }
export type FromBoard =
  | { t: 'here'; focus: boolean }
  | { t: 'want'; key: string; title: string; page: string | null; nodes: { id: string; name: string }[] }
  | { t: 'ops'; b: string; ops: BridgeOp[] }
  | { t: 'pics'; ids: string[] }
  | { t: 'file'; id: string; mime: string; data: string }
  | { t: 'bye' }

/** 방송 한 건의 크기 한도(256KB)보다 넉넉히 작게 나눔 (한글은 한 글자가 3바이트) */
export const CHUNK = 60_000
export interface Packet { f: string; to: string | null; m: string; k: number; n: number; d: string }
export function packets(from: string, to: string | null, msg: unknown, id = Math.random().toString(36).slice(2, 12)): Packet[] {
  const s = JSON.stringify(msg), n = Math.max(1, Math.ceil(s.length / CHUNK))
  return Array.from({ length: n }, (_, k) => ({ f: from, to, m: id, k, n, d: s.slice(k * CHUNK, (k + 1) * CHUNK) }))
}
/** 나눠 온 것을 모음 — 다 모이면 말 하나를 돌려줌 (모양이 어긋난 것 · 내게 온 것이 아니면 null) */
export function gatherer(me: string) {
  const open = new Map<string, { at: number; got: string[]; left: number }>()
  return (raw: unknown, now = Date.now()): { from: string; msg: { t: string } } | null => {
    const p = raw as Partial<Packet> | null
    if (!p || typeof p !== 'object' || typeof p.f !== 'string' || p.f === me || typeof p.m !== 'string' || typeof p.d !== 'string') return null
    if (p.to != null && p.to !== me) return null
    const n = Number(p.n), k = Number(p.k)
    if (!Number.isInteger(n) || !Number.isInteger(k) || n < 1 || n > 600 || k < 0 || k >= n) return null
    for (const [id, o] of open) if (now - o.at > 30_000) open.delete(id)
    const id = `${p.f}|${p.m}`
    const o = open.get(id) ?? { at: now, got: new Array<string>(n), left: n }
    if (o.got.length !== n || o.got[k] !== undefined) return null
    o.got[k] = p.d; o.left--; o.at = now
    if (o.left) { open.set(id, o); return null }
    open.delete(id)
    try { const msg = JSON.parse(o.got.join('')); return msg && typeof msg.t === 'string' ? { from: p.f.slice(0, 60), msg } : null } catch { return null }
  }
}

// ── 보드에서 고친 것 찾기 ──
/** 이 연결에서 온 보드 요소 → 피그마의 무엇인지. live = 지금도 피그마에 보임 */
export interface Known { id: string; frame: string; live: boolean }
export interface EditCtx {
  stamp: string
  frames: readonly string[]
  known: ReadonlyMap<string, Known>
  /** 보내지 않고 쥐고 있는 것: 요소 id → 그때의 모습 (그 뒤에 또 고치면 보냄) */
  held: ReadonlyMap<string, string>
  /** 프레임 바탕(보드의 '슬라이드 내부 색')을 마지막으로 본 색 */
  bgs: ReadonlyMap<string, string>
  /** 플러그인이 모서리 · 사진도 받는 판인지 */
  rich?: boolean
  /** 보드 그림 → 사진의 표 (보낼 수 없는 그림이면 null) */
  pic?: (e: LEl) => string | null
}
export interface Edits { ops: BridgeOp[]; keys: Map<string, string>; waiting: string[]; only: string[] }

/** 보드의 색 → 피그마에 넣을 색 (투명 = null · 모르는 꼴 = undefined) */
export function colorOf(c: string | undefined): string | null | undefined {
  if (!c || c === 'transparent') return null
  const s = c.trim().toLowerCase()
  if (/^#[0-9a-f]{6}$/.test(s)) return s
  if (/^#[0-9a-f]{8}$/.test(s)) return s.slice(0, 7)
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`
  return undefined
}
type Box = { x: number; y: number; width: number; height: number }
type XEl = LEl & { originalText?: string; strokeWidth?: number; strokeStyle?: string; roundness?: unknown; angle?: number }
const r = (n: number) => Math.round(n)
const alignOf = (e: LEl) => (e.textAlign === 'center' || e.textAlign === 'right' ? e.textAlign : 'left')
const textOf = (e: XEl) => (typeof e.originalText === 'string' && e.originalText.replace(/\s/g, '') === (e.text ?? '').replace(/\s/g, '') ? e.originalText : e.text ?? '')
export const editKey = (e: LEl, frame: Box | null) => `${e.isDeleted ? 'D' : ''}${fingerprint(e, frame)}${e.type === 'text' ? `|${r(textAnchor(e, frame))}` : ''}${e.type === 'rectangle' ? `|${radiusOf(e)}` : ''}`
const outside = (e: Box, f: Box) => e.x + e.width <= f.x || e.y + e.height <= f.y || e.x >= f.x + f.width || e.y >= f.y + f.height

/** 지문과 견주어 바뀐 칸만 · null = 피그마로 보낼 수 없는 고침 */
export function changedFields(e: XEl, frame: Box): OpFields | null {
  const fg = String(e.customData?.fg ?? '')
  const p = fg.split('|')
  const out: OpFields = {}
  if (e.type === 'text') {
    if (p[0] !== 'T') return null
    const y = r(e.y - frame.y)
    if (y !== Number(p[1])) out.y = y
    const was = Number(p[2]), now = Math.round((Number(e.fontSize) || 0) * 10)
    if (was > 0 && now !== was) out.size = now / was
    if ((e.strokeColor ?? '') !== p[3]) { const c = colorOf(e.strokeColor); if (c) out.fill = c }
    if ((e.text ?? '') !== p.slice(4).join('|')) out.text = textOf(e)
    if (anchorMoved(e, frame)) { out.ax = textAnchor(e, frame); out.align = alignOf(e) }
    return out
  }
  const at = p[0] === 'S' ? 2 : 1
  const m = (p[at] ?? '').match(/^(-?\d+),(-?\d+),(\d+)x(\d+)$/)
  if (!m || (p[0] === 'S' && p[1] !== e.type)) return null
  const x = r(e.x - frame.x), y = r(e.y - frame.y), w = r(e.width), h = r(e.height)
  if (x !== Number(m[1])) out.x = x
  if (y !== Number(m[2])) out.y = y
  if (w !== Number(m[3])) out.w = w
  if (h !== Number(m[4])) out.h = h
  if (p[0] === 'S') {
    if ((e.backgroundColor ?? '') !== p[3]) { const c = colorOf(e.backgroundColor); if (c !== undefined) out.fill = c }
    if ((e.strokeColor ?? '') !== p[4]) { const c = colorOf(e.strokeColor); if (c !== undefined) out.stroke = c }
    if (roundMoved(e)) out.rad = radiusOf(e)!
  } else if (p[0] === 'L') {
    if ((e.strokeColor ?? '') !== p[2]) { const c = colorOf(e.strokeColor); if (c !== undefined) out.stroke = c }
    const pts = (e.points ?? []).map(q => `${r(q[0])}:${r(q[1])}`).join(' ')
    // 선의 방향을 바꾼 것은 피그마의 선으로 옮길 수 없음 · 길이만 바꾼 것은 가로 · 세로 선만
    if (pts !== (p[3] ?? '') && !(e.points?.length === 2 && (w <= 2 || h <= 2) && e.points[1][0] >= 0 && e.points[1][1] >= 0)) return null
  }
  return out
}
/** 보드에 새로 그린 것 → 피그마에 만들 것 (손그림 · 돌린 것 · 거꾸로 그은 선은 못 만듦 → null · 사진은 표 pic 이 있을 때만) */
export function makeNode(e: XEl, frame: Box, pic: string | null = null): NewNode | null {
  if (Math.abs(Number(e.angle) || 0) > 0.01) return null
  const at = { x: r(e.x - frame.x), y: r(e.y - frame.y) }
  const stroke = colorOf(e.strokeColor) ?? null
  if (e.type === 'text') {
    if (!(e.text ?? '').trim()) return null
    return { kind: 'text', y: at.y, ax: textAnchor(e, frame), align: alignOf(e), text: textOf(e).slice(0, 4000), size: r(Number(e.fontSize) || 20), fill: stroke ?? '#141414' }
  }
  if (e.type === 'image') return pic && e.width >= 1 && e.height >= 1 ? { kind: 'image', ...at, w: r(e.width), h: r(e.height), pic } : null
  if (e.type === 'rectangle' || e.type === 'ellipse' || e.type === 'diamond') {
    if (e.type === 'diamond' || e.width < 1 || e.height < 1) return null
    return { kind: e.type === 'ellipse' ? 'ellipse' : 'rect', ...at, w: r(e.width), h: r(e.height), fill: colorOf(e.backgroundColor) ?? null, stroke, sw: Number(e.strokeWidth) || 1, ...(e.strokeStyle && e.strokeStyle !== 'solid' ? { dashed: true } : {}), ...(e.roundness ? { round: true, rad: radiusOf(e) ?? 0 } : {}) }
  }
  if (e.type === 'line' || e.type === 'arrow') {
    if (e.points?.length !== 2) return null
    let [dx, dy] = [e.points[1][0] - e.points[0][0], e.points[1][1] - e.points[0][1]], { x, y } = at
    if (Math.abs(dx) <= 2) dx = 0
    if (Math.abs(dy) <= 2) dy = 0
    if (e.type === 'line' && dx <= 0 && dy <= 0) { x = r(x + dx); y = r(y + dy); dx = -dx; dy = -dy }
    if (dx < 0 || dy < 0 || dx + dy < 1) return null
    return { kind: e.type, x, y, w: r(dx), h: r(dy), stroke: stroke ?? '#141414', sw: Number(e.strokeWidth) || 1 }
  }
  return null
}

/** 보드 요소를 훑어 피그마에 보낼 일을 만듦. 프레임 자체(크기 · 이름 · 지움)와 이어 둔 프레임 밖은 보내지 않음 */
export function findEdits(els: readonly LEl[], c: EditCtx): Edits {
  const prefix = linkPrefix(c.stamp)
  const out: Edits = { ops: [], keys: new Map(), waiting: [], only: [] }
  const boxes = new Map<string, { raw: string; el: LEl }>()
  const raws = new Map(c.frames.map(f => [prefix + safeNode(f), f]))
  for (const e of els) if (e.type === 'frame' && !e.isDeleted && raws.has(e.id)) boxes.set(e.id, { raw: raws.get(e.id)!, el: e })
  const put = (e: LEl, key: string, op: BridgeOp | null) => {
    if (c.held.get(e.id) === key) { out.waiting.push(e.id); return }
    if (!op) { out.only.push(e.id); return }
    out.ops.push(op); out.keys.set(e.id, key)
  }
  const picOf = (e: LEl) => (c.rich && e.type === 'image' ? c.pic?.(e) ?? null : null)
  for (const e of els as readonly XEl[]) {
    if (e.type === 'frame') continue
    const lid = linkId(e), k = lid.startsWith(prefix) ? c.known.get(lid) : undefined
    if (k) {
      const f = boxes.get(prefix + safeNode(k.frame))
      // 보드에서 프레임째 지운 것은 피그마로 보내지 않음
      if (!f) continue
      if (e.isDeleted) { if (k.live && !e.customData?.fgGone) put(e, editKey(e, f.el), { t: 'hide', el: e.id, id: k.id, frame: k.frame }); continue }
      const key = editKey(e, f.el)
      if (!k.live) { const make = makeNode(e, f.el, picOf(e)); put(e, key, { t: 'show', el: e.id, id: k.id, frame: k.frame, make, set: changedFields(e, f.el) ?? {} }); continue }
      if (fingerprint(e, f.el) === e.customData?.fg && !besideMoved(e, f.el)) continue
      const set = outside(e, f.el) ? null : changedFields(e, f.el)
      if (set && !c.rich) delete set.rad
      // 다른 사진으로 바꾼 것
      if (set && e.type === 'image' && (e.fileId ?? '') !== String(e.customData?.fg ?? '').split('|')[2]) { const p = picOf(e); if (p) set.pic = p; else { put(e, key, null); continue } }
      put(e, key, set && Object.keys(set).length ? { t: 'set', el: e.id, id: k.id, frame: k.frame, ...set } : null)
      continue
    }
    // 이어진 적이 있는데 지금 피그마에 없는 번호: 피그마에서 지운 것
    if (e.isDeleted || !e.frameId) continue
    const f = boxes.get(e.frameId)
    if (!f) continue
    if (e.customData?.frameBg) {
      const color = `${e.backgroundColor ?? ''}`
      const was = c.bgs.get(e.id)
      const fill = colorOf(color)
      if (was !== undefined && was !== color && fill !== undefined) { out.ops.push({ t: 'set', el: e.id, id: `${f.raw}:bg`, frame: f.raw, fill }); out.keys.set(e.id, editKey(e, f.el)) }
      continue
    }
    const make = outside(e, f.el) ? null : makeNode(e, f.el, picOf(e))
    put(e, editKey(e, f.el), make ? { t: 'new', el: e.id, frame: f.raw, make } : null)
  }
  return out
}

const WHY: Record<NoWhy, string> = {
  gone: '피그마에서 이미 없어진 것', lock: '피그마에서 잠가 둔 것', auto: '피그마 자동 배치 안이라 자리 · 크기를 바꿀 수 없는 것', part: '피그마 컴포넌트 안이라 자리 · 크기를 바꿀 수 없는 것',
  font: '피그마를 연 컴퓨터에 글꼴이 없는 글', long: '4,000자가 넘는 글', turn: '돌려 놓은 것', kind: '피그마에서 바꿀 수 없는 것', perm: '피그마 편집 권한이 없어 못 바꾼 것', pic: '피그마가 받지 못한 사진',
}
export function noText(no: BridgeAck['no']): string {
  const by = new Map<NoWhy, number>()
  for (const n of no) by.set(n.why, (by.get(n.why) ?? 0) + 1)
  return [...by].map(([w, n]) => `${WHY[w] ?? WHY.kind} ${n}개`).join(' · ')
}
