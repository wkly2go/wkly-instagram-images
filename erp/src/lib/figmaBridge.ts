// 위클리 보드 ↔ 피그마 양방향 연결 (2027-01-02 대표 '양방향으로 실시간 연결되도록 만들어')
//  - 피그마 공개 API 는 디자인을 고치지 못하고 편집 알림도 늦음 → 피그마 안에서 도는 회사 플러그인(erp/figma-plugin)이 보드와 직접 주고받음.
//  - 주고받는 곳 = Supabase 방송 방(저장 없음). 방 이름은 연결마다 만드는 짝 번호(64자)라 번호를 모르면 못 들어옴.
//  - 이 파일은 규칙만: 짝 번호 · 나눠 보내기 · 보드에서 고친 것 → 피그마에 시킬 일(ops). 보드 쪽 진행은 figmaBridgeBoard.ts, 피그마 쪽은 figma-plugin/. 시험 tests/figma-bridge.test.ts
import { anchorMoved, besideMoved, fingerprint, linkId, linkPrefix, radiusOf, roundMoved, safeNode, textAnchor, type FigmaLink, type LEl } from './figmaLink.ts'
import { DASHES, degOf, headsOf, lookAt, lookMoves, radOf, valueOf } from './figmaLook.ts'
import { allRestacks, restackKey } from './figmaOrder.ts'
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
  // ── 여기부터 판 3 ──
  /** 투명도 0 ~ 100 · 선 굵기 · 0 실선 1 점선 2 점 · 굵은 글 · 글꼴(보드의 세 가지) · 줄 간격(배수) */
  o?: number; sw?: number; dash?: number; bold?: boolean; face?: 'text' | 'display'; lh?: number
  /** 돌린 것의 자리: 시계 방향 각도와, 돌린 뒤 왼쪽 위 모서리(글은 align 쪽 위 끝)가 놓일 자리 */
  deg?: number; px?: number; py?: number
  /** 글을 고치며 기준점을 함께 보낸 것뿐 — 자리를 못 바꾸는 곳(자동 배치 · 컴포넌트)이면 그대로 두어도 됨 */
  soft?: true
  /** 벡터의 모양 */
  net?: Net
  /** 겹침 순서: 바로 아래와 바로 위의 것 (피그마 노드 id) */
  z?: { over: string | null; under: string | null }
}
export interface Net {
  k: 'line' | 'arrow' | 'diamond' | 'draw'
  /** 선의 점 (프레임 기준) · 둥글게 꺾음 · 양 끝 모양 · 닫힌 선의 안쪽 색 */
  pts?: [number, number][]; round?: boolean; heads?: [string | null, string | null]; fill?: string | null
  /** 손그림: 윤곽선과 그 안에서 보드 요소가 차지하는 자리 */
  path?: string; l?: number; t?: number; w?: number; h?: number; ew?: number; eh?: number; /** 보드의 펜 굵기 */ sw?: number
}
/** 플러그인의 판: 2 = 모서리 · 사진 · 3 = 투명도 · 돌리기 · 겹침 순서 · 마름모 · 손그림 · 꺾은 선 · 선 굵기 · 점선 · 글 굵기 · 줄 간격 (2027-01-02) */
export const PLUGIN_V = 3
/** 보드 화면의 판. 판 3 아래의 화면은 보드에서 그려 보낸 손그림과 마름모를 그림으로 바꿔 놓음 */
export const BOARD_V = 3
export interface BoardSeen { focus: boolean; v: number }
/** 플러그인이 주고받을 보드 화면 하나: 지금 것을 이어 쓰고, 사람이 보고 있는 화면(from)이 인사하면 그쪽으로 · 예전 화면은 고르지 않음 */
export function pickLead(boards: ReadonlyMap<string, BoardSeen>, lead: string | null, from: string | null = null): string | null {
  const ok = (id: string | null): id is string => id !== null && (boards.get(id)?.v ?? 0) >= BOARD_V
  const now = ok(lead) ? lead : null
  if (ok(from) && (!now || (boards.get(from)!.focus && !boards.get(now)!.focus))) return from
  return now ?? [...boards.keys()].find(ok) ?? null
}
export interface NewNode extends OpFields { kind: 'rect' | 'ellipse' | 'text' | 'line' | 'arrow' | 'image' | 'vector'; dashed?: boolean; round?: boolean }
/** el = 보드 요소 id(답에 그대로 돌아옴) · id = 피그마 노드 id · frame = 그 프레임의 피그마 id */
export type BridgeOp =
  | ({ t: 'set'; el: string; id: string; frame: string } & OpFields)
  | { t: 'hide'; el: string; id: string; frame: string }
  | { t: 'show'; el: string; id: string; frame: string; make: NewNode | null; set: OpFields }
  | { t: 'new'; el: string; frame: string; make: NewNode }
export type NoWhy = 'gone' | 'lock' | 'auto' | 'part' | 'font' | 'long' | 'turn' | 'kind' | 'perm' | 'pic' | 'order' | 'dim'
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
  | { t: 'here'; focus: boolean; /** 보드 화면의 판 (안 적으면 예전 화면) */ v?: number }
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
  /** 플러그인의 판 (안 적으면 1) */
  v?: number
  /** 겹침 순서를 보내지 않고 쥐고 있는 요소들 */
  heldZ?: { has(id: string): boolean }
  /** 손그림의 윤곽선 (편집기가 그리는 것과 같은 것 · 못 만들면 null) */
  outline?: (e: LEl) => string | null
  /** 보드 그림 → 사진의 표 (보낼 수 없는 그림이면 null) */
  pic?: (e: LEl) => string | null
}
export interface Edits { ops: BridgeOp[]; keys: Map<string, string>; /** 겹침 순서를 보내는 것 */ z: Map<string, string>; waiting: string[]; only: string[] }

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
type XEl = LEl & { originalText?: string; strokeWidth?: number; strokeStyle?: string; angle?: number; opacity?: number; fontFamily?: number; lineHeight?: number; startArrowhead?: string | null; endArrowhead?: string | null; elbowed?: boolean }
const r = (n: number) => Math.round(n)
const alignOf = (e: LEl) => (e.textAlign === 'center' || e.textAlign === 'right' ? e.textAlign : 'left')
const textOf = (e: XEl) => (typeof e.originalText === 'string' && e.originalText.replace(/\s/g, '') === (e.text ?? '').replace(/\s/g, '') ? e.originalText : e.text ?? '')
const lookKey = (e: XEl) => `|${[valueOf(e, 'o'), valueOf(e, 'a'), ...(e.type === 'text' ? [valueOf(e, 'ff'), valueOf(e, 'lh')] : e.type === 'image' ? [] : [valueOf(e, 'sw'), valueOf(e, 'ds')]), ...(isLine(e) ? [headsOf(e), valueOf(e, 'rn')] : [])].join(',')}`
const isLine = (e: { type?: string }) => e.type === 'line' || e.type === 'arrow'
export const editKey = (e: LEl, frame: Box | null) => `${e.isDeleted ? 'D' : ''}${fingerprint(e, frame)}${e.type === 'text' ? `|${r(textAnchor(e, frame))}` : ''}${radiusOf(e) === null ? '' : `|${radiusOf(e)}`}${e.type === 'frame' ? '' : lookKey(e)}`
const outside = (e: Box, f: Box) => e.x + e.width <= f.x || e.y + e.height <= f.y || e.x >= f.x + f.width || e.y >= f.y + f.height

/** 지문과 견주어 바뀐 칸 가운데 어느 판의 플러그인이나 아는 것 */
function plainFields(e: XEl, frame: Box): OpFields | null {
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
const r1 = (n: number) => Math.round(n * 10) / 10
/** 돌린 요소의 기준점: 왼쪽 위 모서리(글은 align 쪽 위 끝)가 돌린 뒤 놓이는 자리 (프레임 기준) — 글은 폭이 기기마다 달라도 이 점은 같음 */
export function pinOf(e: XEl, frame: Box): { deg: number; px: number; py: number; align?: 'left' | 'center' | 'right' } {
  const deg = degOf(e.angle), c = Math.cos(radOf(deg)), s = Math.sin(radOf(deg))
  const al = e.type === 'text' ? alignOf(e) : 'left', dx = al === 'center' ? 0 : al === 'right' ? e.width / 2 : -e.width / 2, dy = -e.height / 2
  return { deg, px: r1(e.x + e.width / 2 + dx * c - dy * s - frame.x), py: r1(e.y + e.height / 2 + dx * s + dy * c - frame.y), ...(al === 'left' ? {} : { align: al }) }
}
const MAX_PTS = 600, MAX_PATH = 50_000
/** 선 · 화살표의 점 (돌린 것은 돌린 자리로) */
function lineNet(e: XEl, frame: Box): Net | null {
  const pts = e.points ?? []
  if (pts.length < 2 || pts.length > MAX_PTS) return null
  // 선은 점들을 감싸는 상자의 가운데를 축으로 돎
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2
  const a = Number(e.angle) || 0, c = Math.cos(a), s = Math.sin(a)
  const out = pts.map(p => [r1(e.x + mx + (p[0] - mx) * c - (p[1] - my) * s - frame.x), r1(e.y + my + (p[0] - mx) * s + (p[1] - my) * c - frame.y)] as [number, number])
  if (out.every(p => Math.hypot(p[0] - out[0][0], p[1] - out[0][1]) < 1)) return null
  const first = out[0], last = out[out.length - 1], closed = out.length > 3 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1
  const fill = closed ? colorOf(e.backgroundColor) ?? null : null
  return { k: e.type === 'arrow' ? 'arrow' : 'line', pts: out, ...(e.roundness ? { round: true } : {}), heads: [e.startArrowhead ?? null, e.type === 'arrow' && e.endArrowhead === undefined ? 'arrow' : e.endArrowhead ?? null], ...(fill ? { fill } : {}) }
}
/** 손그림의 윤곽선을 왼쪽 위가 0 이 되게 (2차 곡선의 끝까지 재서) */
export function drawNet(e: XEl, path: string | null): Net | null {
  const nums = path?.match(/-?\d*\.?\d+(?:e-?\d+)?/gi)?.map(Number) ?? []
  // 'M x y Q cx cy x y cx cy x y … L x y Z'
  if (!path || path.length > MAX_PATH || nums.length < 8 || nums.length % 2 || nums.some(n => !Number.isFinite(n)) || !/^\s*M[^A-Z]+Q[^A-Z]+L[^A-Z]+Z\s*$/.test(path)) return null
  const p: [number, number][] = []
  for (let i = 0; i < nums.length; i += 2) p.push([nums[i], nums[i + 1]])
  const end = p.pop()!, lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]
  const see = (v: number, k: number) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v) }
  for (const q of [p[0], end]) { see(q[0], 0); see(q[1], 1) }
  if (p.length % 2 === 0) return null
  for (let i = 1; i < p.length; i += 2) for (const k of [0, 1]) {
    const a = p[i - 1][k], b = p[i][k], c = p[i + 1][k], t = (a - b) / (a - 2 * b + c)
    see(c, k)
    if (t > 0 && t < 1) see((1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c, k)
  }
  const f = (q: [number, number]) => `${Math.round((q[0] - lo[0]) * 100) / 100} ${Math.round((q[1] - lo[1]) * 100) / 100}`
  const d = [`M ${f(p[0])}`]
  for (let i = 1; i < p.length; i += 2) d.push(`Q ${f(p[i])} ${f(p[i + 1])}`)
  d.push(`L ${f(end)}`, 'Z')
  return { k: 'draw', path: d.join(' '), l: r1(-lo[0]), t: r1(-lo[1]), w: r1(hi[0] - lo[0]), h: r1(hi[1] - lo[1]), ew: r1(e.width), eh: r1(e.height), sw: Number(e.strokeWidth) || 1 }
}
const styleOf = (e: XEl): OpFields => ({ sw: Number(e.strokeWidth) || 1, dash: Math.max(0, DASHES.indexOf((e.strokeStyle ?? 'solid') as 'solid')) })

/** 표시와 견주어 바뀐 칸만 · null = 피그마로 보낼 수 없는 고침. v = 플러그인의 판 */
export function changedFields(e: XEl, frame: Box, v = PLUGIN_V, outline?: EditCtx['outline']): OpFields | null {
  const look = lookAt(e), moves = new Set(lookMoves(e)), turned = !!look?.a || Math.abs(degOf(e.angle)) > 0.05
  if (v < 3) {
    // 예전 플러그인은 돌린 것의 자리를 바깥 상자로 셈 → 엉뚱한 곳으로 가지 않게 보내지 않음
    if (turned) return null
    const out = e.type === 'diamond' || e.type === 'freedraw' ? null : plainFields(e, frame)
    if (out && v < 2) delete out.rad
    return out
  }
  // 그림을 돌린 것은 피그마로 보낼 수 없음 (피그마가 돌린 그림을 되보내면 두 번 돌아감)
  if (e.type === 'image' && moves.has('a')) return null
  const fg = String(e.customData?.fg ?? '').split('|'), out: OpFields = {}
  if (moves.has('o')) out.o = Number(valueOf(e, 'o'))
  if (isLine(e)) {
    if (fg[0] !== 'L') return null
    const c = (e.strokeColor ?? '') !== fg[2] ? colorOf(e.strokeColor) : undefined
    if (c !== undefined) out.stroke = c
    if (moves.has('sw') || moves.has('swc')) out.sw = styleOf(e).sw
    if (moves.has('ds')) out.dash = styleOf(e).dash
    const box = `${r(e.x - frame.x)},${r(e.y - frame.y)},${r(e.width)}x${r(e.height)}`, pts = (e.points ?? []).map(q => `${r(q[0])}:${r(q[1])}`).join(' ')
    if (box !== fg[1] || pts !== (fg[3] ?? '') || moves.has('a') || moves.has('hd') || moves.has('rn') || moves.has('bg')) { const net = lineNet(e, frame); if (!net) return null; out.net = net }
    return out
  }
  const base = plainFields(e, frame)
  if (!base) return null
  Object.assign(out, base)
  const drawn = e.type === 'freedraw'
  if (e.type === 'text') {
    if (moves.has('ff')) { const f = Number(e.fontFamily), old = Number(look!.ff); if (f === 7) out.face = 'display'; else { out.bold = f === 9; if (old === 7 || (f !== 2 && f !== 9)) out.face = 'text' } }
    if (moves.has('lh')) out.lh = Number(valueOf(e, 'lh'))
  } else if (!drawn) {
    // 선이 없던 것에 선을 넣으면 굵기와 점선도 함께
    const fresh = fg[0] === 'S' && colorOf(fg[4]) === null && !!out.stroke
    if (fresh || moves.has('sw') || moves.has('swc')) out.sw = styleOf(e).sw
    if (fresh || moves.has('ds')) out.dash = styleOf(e).dash
  }
  if (drawn && (out.w !== undefined || out.h !== undefined || moves.has('sw'))) { const net = drawNet(e, outline?.(e) ?? null); if (!net) return null; out.net = net; out.sw = styleOf(e).sw; delete out.w; delete out.h; Object.assign(out, pinOf(e, frame)) }
  if ((turned || drawn || e.type === 'diamond') && (moves.has('a') || [out.x, out.y, out.w, out.h, out.ax].some(n => n !== undefined))) {
    Object.assign(out, pinOf(e, frame))
    if (e.type !== 'text' && !drawn) { out.w = r1(e.width); out.h = r1(e.height) }
    delete out.x; delete out.y; delete out.ax
  }
  // 글이 길어지거나 커지면 가운데를 축으로 돌던 자리가 달라짐 → 돌린 글은 늘 기준점을 함께
  else if (turned && e.type === 'text' && (out.text !== undefined || out.size !== undefined || out.lh !== undefined || out.bold !== undefined || out.face)) Object.assign(out, pinOf(e, frame), { soft: true })
  return out
}
/** 어느 판의 플러그인이나 만들 수 있는 것 */
function plainNode(e: XEl, frame: Box, pic: string | null = null): NewNode | null {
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

/** 보드에 새로 그린 것 → 피그마에 만들 것 (못 만들면 null · 사진은 표 pic 이 있을 때만 · v = 플러그인의 판) */
export function makeNode(e: XEl, frame: Box, pic: string | null = null, v = PLUGIN_V, outline?: EditCtx['outline']): NewNode | null {
  const turned = Math.abs(degOf(e.angle)) > 0.05
  if (v < 3) return turned ? null : plainNode(e, frame, pic)
  const o = valueOf(e, 'o') === 100 ? {} : { o: Number(valueOf(e, 'o')) }
  if (isLine(e)) {
    const net = lineNet(e, frame), stroke = colorOf(e.strokeColor) ?? '#141414'
    // 오른쪽 아래로 곧게 그은 선은 피그마의 선(LINE)으로, 나머지는 벡터로
    const flat = e.type === 'line' && !turned && e.points?.length === 2 && !e.startArrowhead && !e.endArrowhead ? plainNode(e, frame) : null
    return flat ? { ...flat, ...styleOf(e), ...o } : net ? { kind: 'vector', net, stroke, ...styleOf(e), ...o } : null
  }
  if (e.type === 'freedraw') { const net = drawNet(e, outline?.(e) ?? null); return net ? { kind: 'vector', net, stroke: colorOf(e.strokeColor) ?? '#141414', sw: Number(e.strokeWidth) || 1, ...pinOf(e, frame), ...o } : null }
  if (e.type === 'diamond') return e.width < 1 || e.height < 1 ? null : { kind: 'vector', net: { k: 'diamond' }, w: r1(e.width), h: r1(e.height), fill: colorOf(e.backgroundColor) ?? null, stroke: colorOf(e.strokeColor) ?? null, rad: radiusOf(e) ?? 0, ...styleOf(e), ...pinOf(e, frame), ...o }
  if (e.type === 'image' && turned) return null
  const made = plainNode({ ...e, angle: 0 }, frame, pic)
  if (!made) return null
  const text = e.type === 'text' ? { ...(Number(e.fontFamily) === 9 ? { bold: true } : {}), face: Number(e.fontFamily) === 7 ? 'display' as const : 'text' as const, ...(e.lineHeight ? { lh: Number(e.lineHeight) } : {}) } : {}
  return { ...made, ...(e.type === 'text' || e.type === 'image' ? {} : { dash: styleOf(e).dash }), ...text, ...o, ...(turned ? pinOf(e, frame) : {}) }
}

/** 보드 요소를 훑어 피그마에 보낼 일을 만듦. 프레임 자체(크기 · 이름 · 지움)와 이어 둔 프레임 밖은 보내지 않음 */
export function findEdits(els: readonly LEl[], c: EditCtx): Edits {
  const prefix = linkPrefix(c.stamp)
  const v = c.v ?? 1
  const out: Edits = { ops: [], keys: new Map(), z: new Map(), waiting: [], only: [] }
  const boxes = new Map<string, { raw: string; el: LEl }>()
  const raws = new Map(c.frames.map(f => [prefix + safeNode(f), f]))
  for (const e of els) if (e.type === 'frame' && !e.isDeleted && raws.has(e.id)) boxes.set(e.id, { raw: raws.get(e.id)!, el: e })
  const put = (e: LEl, key: string, op: BridgeOp | null) => {
    if (c.held.get(e.id) === key) { out.waiting.push(e.id); return }
    if (!op) { out.only.push(e.id); return }
    out.ops.push(op); out.keys.set(e.id, key)
  }
  const picOf = (e: LEl) => (v >= 2 && e.type === 'image' ? c.pic?.(e) ?? null : null)
  for (const e of els as readonly XEl[]) {
    if (e.type === 'frame') continue
    const lid = linkId(e), k = lid.startsWith(prefix) ? c.known.get(lid) : undefined
    if (k) {
      const f = boxes.get(prefix + safeNode(k.frame))
      // 보드에서 프레임째 지운 것은 피그마로 보내지 않음
      if (!f) continue
      if (e.isDeleted) { if (k.live && !e.customData?.fgGone) put(e, editKey(e, f.el), { t: 'hide', el: e.id, id: k.id, frame: k.frame }); continue }
      const key = editKey(e, f.el)
      if (!k.live) { const make = makeNode(e, f.el, picOf(e), v, c.outline); put(e, key, { t: 'show', el: e.id, id: k.id, frame: k.frame, make, set: changedFields(e, f.el, v, c.outline) ?? {} }); continue }
      if (fingerprint(e, f.el) === e.customData?.fg && !besideMoved(e, f.el)) continue
      const set = outside(e, f.el) ? null : changedFields(e, f.el, v, c.outline)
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
    const make = outside(e, f.el) ? null : makeNode(e, f.el, picOf(e), v, c.outline)
    put(e, editKey(e, f.el), make ? { t: 'new', el: e.id, frame: f.raw, make } : null)
  }
  if (v < 3) return out
  // 겹침 순서: 보드에서 앞뒤를 바꾼 것 (아래 것부터 차례로 보냄)
  const byId = new Map(els.map(e => [e.id, e])), node = (id: string | null) => (id ? c.known.get(linkId(byId.get(id)!))?.id ?? null : null)
  for (const m of allRestacks(els, prefix, e => !!c.known.get(linkId(e))?.live, c.heldZ).values()) {
    const e = byId.get(m.id)!, k = c.known.get(linkId(e))!, key = restackKey(m)
    if (!boxes.has(prefix + safeNode(k.frame))) continue
    if (m.held) { if (!out.waiting.includes(m.id)) out.waiting.push(m.id); continue }
    const z = { over: node(m.over), under: node(m.under) }, op = out.ops.find(o => o.el === m.id)
    if (op?.t === 'set') op.z = z
    else if (!op) out.ops.push({ t: 'set', el: m.id, id: k.id, frame: k.frame, z })
    else continue
    out.z.set(m.id, key)
  }
  return out
}

const WHY: Record<NoWhy, string> = {
  gone: '피그마에서 이미 없어진 것', lock: '피그마에서 잠가 둔 것', auto: '피그마 자동 배치 안이라 자리 · 크기를 바꿀 수 없는 것', part: '피그마 컴포넌트 안이라 자리 · 크기를 바꿀 수 없는 것',
  font: '피그마를 연 컴퓨터에 글꼴이 없는 글', long: '4,000자가 넘는 글', turn: '돌려 놓은 상자 안의 것', order: '다른 묶음 안에 있어 앞뒤를 바꿀 수 없는 것', dim: '묶음의 투명도에 막혀 더 진하게 할 수 없는 것', kind: '피그마에서 바꿀 수 없는 것', perm: '피그마 편집 권한이 없어 못 바꾼 것', pic: '피그마가 받지 못한 사진',
}
export function noText(no: BridgeAck['no']): string {
  const by = new Map<NoWhy, number>()
  for (const n of no) by.set(n.why, (by.get(n.why) ?? 0) + 1)
  return [...by].map(([w, n]) => `${WHY[w] ?? WHY.kind} ${n}개`).join(' · ')
}
