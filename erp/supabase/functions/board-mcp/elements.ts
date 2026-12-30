// Whiteboard rules for the AI connector: turn simple shape requests into stored board elements,
// describe a board in compact form, and apply edits. Pure functions (tests/board-mcp.test.ts).
// The board editor loads stored elements as they are, so every element here carries the full field set.

export interface El { id: string; type: string; x: number; y: number; width: number; height: number; version: number; versionNonce: number; isDeleted?: boolean; frameId?: string | null; [k: string]: unknown }
export interface Scene { elements: El[]; files: Record<string, unknown>; background?: string }

export const MAX_ADD = 300
export const MAX_TOTAL = 12_000
export const MAX_TEXT = 4_000
export const PAGE_SIZES = { slide: { w: 1920, h: 1080, name: '슬라이드' }, a4l: { w: 1123, h: 794, name: 'A4' }, a4p: { w: 794, h: 1123, name: 'A4' } } as const
export type PageKind = keyof typeof PAGE_SIZES
const PAGE_GAP = 120
const PAGE_ROW = 5
const FONT = 2          // board default font slot (Pretendard)
const LINE = 1.25
const KINDS = ['rect', 'ellipse', 'diamond', 'text', 'note', 'arrow', 'line'] as const
export type Kind = typeof KINDS[number]

export interface Draw {
  type: Kind; x: number; y: number; w?: number; h?: number; x2?: number; y2?: number
  text?: string; size?: number; align?: 'left' | 'center' | 'right'; bold?: boolean
  stroke?: string; fill?: string; page?: number | string
}
export interface Change { id: string; x?: number; y?: number; w?: number; h?: number; text?: string; size?: number; stroke?: string; fill?: string; page?: number | string | null }

export function readScene(raw: unknown): Scene {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const elements = Array.isArray(o.elements) ? (o.elements as unknown[]).filter((e): e is El => !!e && typeof e === 'object' && typeof (e as El).id === 'string') : []
  const files = o.files && typeof o.files === 'object' ? o.files as Record<string, unknown> : {}
  return { ...(typeof o.background === 'string' ? { background: o.background } : {}), elements, files }
}

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
/** only plain colour values reach the board */
export function color(v: unknown, d: string): string {
  if (typeof v !== 'string') return d
  const s = v.trim().toLowerCase()
  return s === 'transparent' || /^#[0-9a-f]{3}([0-9a-f]{3})?([0-9a-f]{2})?$/.test(s) ? s : d
}
const rand = () => Math.floor(Math.random() * 2_000_000_000) + 1
const newId = () => `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/** rough glyph width: wide scripts take a full em, the rest about half */
export function textWidth(s: string, size: number): number {
  let w = 0
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0
    w += c >= 0x1100 && (c <= 0x11ff || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xffef)) ? 1 : ch === ' ' ? 0.3 : /[A-Z0-9MWmw@%]/.test(ch) ? 0.66 : 0.52
  }
  return w * size
}
/** wrap to a width; long words break by character */
export function wrap(text: string, size: number, width: number): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue
      if (textWidth(line + word, size) <= width || !line.trim()) {
        if (textWidth(line + word, size) <= width) { line += word; continue }
        for (const ch of word) {
          if (line && textWidth(line + ch, size) > width) { out.push(line.trimEnd()); line = '' }
          line += ch
        }
        continue
      }
      out.push(line.trimEnd())
      line = /^\s+$/.test(word) ? '' : word
    }
    out.push(line.trimEnd())
  }
  return out
}

const base = (type: string, x: number, y: number, w: number, h: number, now: number) => ({
  id: newId(), type, x, y, width: w, height: h, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid',
  strokeWidth: 2, strokeStyle: 'solid', roughness: 0, opacity: 100, groupIds: [] as string[], frameId: null as string | null, index: null,
  roundness: null as null | { type: number }, seed: rand(), version: 1, versionNonce: rand(), isDeleted: false, boundElements: [] as unknown[],
  updated: now, link: null, locked: false,
})

function textEl(text: string, x: number, y: number, size: number, o: { width?: number; align?: string; stroke?: string; now: number }): El {
  const raw = text.slice(0, MAX_TEXT)
  const fixed = o.width != null
  const lines = fixed ? wrap(raw, size, o.width!) : raw.split('\n')
  const w = fixed ? o.width! : Math.max(10, Math.ceil(Math.max(...lines.map(l => textWidth(l, size)))))
  return {
    ...base('text', x, y, w, Math.ceil(lines.length * size * LINE), o.now), strokeColor: color(o.stroke, '#1e1e1e'), roughness: 1,
    text: lines.join('\n'), originalText: raw, fontSize: size, fontFamily: FONT, textAlign: o.align ?? 'left', verticalAlign: 'top',
    containerId: null, autoResize: !fixed, lineHeight: LINE,
  }
}

export function pages(els: readonly El[]): El[] {
  return els.filter(e => !e.isDeleted && (e.type === 'frame' || e.type === 'magicframe') && !(e.customData as { section?: unknown } | undefined)?.section).sort((a, b) => a.y - b.y || a.x - b.x)
}
/** a page given by number (1 = first), id or name */
export function findPage(els: readonly El[], ref: unknown): El | null {
  if (ref == null || ref === '') return null
  const list = pages(els)
  if (typeof ref === 'number') return list[Math.round(ref) - 1] ?? null
  const s = String(ref)
  return list.find(p => p.id === s) ?? list.find(p => p.name === s) ?? (/^\d+$/.test(s) ? list[Number(s) - 1] ?? null : null)
}

/** where the next page goes: right of the last one, wrapping to a new row */
export function nextPage(els: readonly El[], kind: PageKind, name?: string): El {
  const size = PAGE_SIZES[kind]
  const list = pages(els)
  const live = els.filter(e => !e.isDeleted)
  let x = 0, y = 0
  if (!list.length) {
    if (live.length) { x = Math.max(...live.map(e => e.x + e.width)) + PAGE_GAP; y = Math.min(...live.map(e => e.y)) }
  } else {
    const last = list[list.length - 1]
    const row = list.filter(p => Math.abs(p.y - last.y) < 1)
    if (row.length >= PAGE_ROW) { x = Math.min(...row.map(p => p.x)); y = Math.max(...row.map(p => p.y + p.height)) + PAGE_GAP }
    else { x = Math.max(...row.map(p => p.x + p.width)) + PAGE_GAP; y = last.y }
  }
  return { ...base('frame', Math.round(x), Math.round(y), size.w, size.h, Date.now()), roughness: 1, name: (name ?? '').trim().slice(0, 60) || `${size.name} ${list.length + 1}` }
}

/** one request → one or two stored elements (a shape with words is the shape plus a grouped text) */
export function build(d: Draw, els: readonly El[], now = Date.now()): El[] {
  if (!KINDS.includes(d.type)) throw new Error(`type 은 ${KINDS.join(' · ')} 중 하나입니다.`)
  const page = findPage(els, d.page)
  if (d.page != null && d.page !== '' && !page) throw new Error(`page '${d.page}' 를 찾을 수 없습니다. read_board 로 페이지를 확인하세요.`)
  const ox = page?.x ?? 0, oy = page?.y ?? 0
  const x = num(d.x) + ox, y = num(d.y) + oy
  const size = clamp(num(d.size, d.type === 'text' ? 28 : 22), 8, 400)
  const stroke = color(d.stroke, '#1e1e1e')
  const put = (e: El): El => ({ ...e, frameId: page?.id ?? null })
  const text = typeof d.text === 'string' ? d.text.trim() : ''

  if (d.type === 'text') {
    if (!text) throw new Error('text 요소에는 text 가 필요합니다.')
    return [put(textEl(text, x, y, size, { width: d.w ? clamp(num(d.w), 20, 20_000) : undefined, align: d.align, stroke, now }))]
  }
  if (d.type === 'arrow' || d.type === 'line') {
    const dx = num(d.x2, num(d.x) + num(d.w, 200)) - num(d.x), dy = num(d.y2, num(d.y) + num(d.h)) - num(d.y)
    return [put({
      ...base(d.type, x, y, Math.abs(dx), Math.abs(dy), now), strokeColor: stroke, points: [[0, 0], [dx, dy]], lastCommittedPoint: null,
      startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: d.type === 'arrow' ? 'arrow' : null, ...(d.type === 'arrow' ? { elbowed: false } : {}),
    })]
  }
  const note = d.type === 'note'
  const w = clamp(num(d.w, note ? 240 : 320), 4, 20_000), h = clamp(num(d.h, note ? 240 : 160), 4, 20_000)
  const shape = put({
    ...base(d.type === 'rect' || note ? 'rectangle' : d.type, x, y, w, h, now), strokeColor: note ? color(d.stroke, 'transparent') : stroke,
    backgroundColor: color(d.fill, note ? '#ffec99' : 'transparent'), roundness: d.type === 'ellipse' ? { type: 2 } : null,
  })
  if (!text) return [shape]
  const group = newId()
  const pad = Math.min(24, w * 0.08)
  const label = textEl(text, x + pad, y, size, { width: Math.max(20, w - pad * 2), align: d.align ?? 'center', stroke: note ? '#1e1e1e' : stroke, now })
  label.y = y + Math.max(pad / 2, (h - label.height) / 2)
  return [{ ...shape, groupIds: [group] }, put({ ...label, groupIds: [group] })]
}

const touch = (e: El, now: number): El => ({ ...e, version: num(e.version, 1) + 1, versionNonce: rand(), updated: now })

type Bind = { elementId: string; focus: number; gap: number } | null
const SOLID = ['rectangle', 'ellipse', 'diamond']
const NEAR = 24
/** 새로 넣은 화살표의 끝이 도형 가장자리나 안에 닿으면 붙인다 — 편집기에서 도형을 옮기면 화살표가 따라간다 (2026-12-26) */
export function tie(els: readonly El[], fresh: readonly string[], now = Date.now()): El[] {
  const ids = new Set(fresh), held = new Map<string, string[]>()
  const solids = els.filter(e => !e.isDeleted && SOLID.includes(e.type))
  const hit = (x: number, y: number, frame: unknown): Bind => {
    const near = solids.filter(e => (e.frameId ?? null) === (frame ?? null)).map(e => {
      const out = Math.hypot(Math.max(e.x - x, 0, x - e.x - e.width), Math.max(e.y - y, 0, y - e.y - e.height))
      return { e, out }
    }).filter(n => n.out <= NEAR).sort((a, b) => a.out - b.out || a.e.width * a.e.height - b.e.width * b.e.height)[0]
    return near ? { elementId: near.e.id, focus: 0, gap: Math.max(1, Math.round(near.out)) } : null
  }
  const wired = els.map(e => {
    if (!ids.has(e.id) || e.type !== 'arrow' || e.isDeleted) return e
    const end = (e.points as number[][]).at(-1)!
    const a = hit(e.x, e.y, e.frameId), b = hit(e.x + end[0], e.y + end[1], e.frameId)
    if ((!a && !b) || a?.elementId === b?.elementId) return e
    for (const t of [a, b]) if (t) held.set(t.elementId, [...(held.get(t.elementId) ?? []), e.id])
    return { ...e, startBinding: a, endBinding: b }
  })
  return held.size ? wired.map(e => {
    const more = held.get(e.id)
    if (!more) return e
    const n = { ...e, boundElements: [...((e.boundElements as unknown[] | null) ?? []), ...more.map(id => ({ id, type: 'arrow' }))] }
    return ids.has(e.id) ? n : touch(n, now)
  }) : wired
}
/** 도형을 옮기거나 지웠을 때 붙어 있던 화살표를 맞춘다 (직접 고친 화살표는 그대로) */
function follow(was: readonly El[], next: readonly El[], skip: ReadonlySet<string>, now: number): El[] {
  const old = new Map(was.map(e => [e.id, e])), cur = new Map(next.map(e => [e.id, e]))
  const move = (b: Bind) => {
    const o = b && old.get(b.elementId), n = b && cur.get(b.elementId)
    return o && n && !n.isDeleted ? { x: n.x + n.width / 2 - o.x - o.width / 2, y: n.y + n.height / 2 - o.y - o.height / 2 } : { x: 0, y: 0 }
  }
  return next.map(e => {
    if (e.type !== 'arrow' || e.isDeleted) return e
    const s = e.startBinding as Bind, t = e.endBinding as Bind
    if (!s && !t) return e
    const cut = (b: Bind) => !!b && !!cur.get(b.elementId)?.isDeleted && !old.get(b.elementId)?.isDeleted
    if (cut(s) || cut(t)) return touch({ ...e, startBinding: cut(s) ? null : s, endBinding: cut(t) ? null : t }, now)
    if (skip.has(e.id)) return e
    const a = move(s), b = move(t), pts = e.points as number[][], last = pts.length - 1
    if (last < 1 || (!a.x && !a.y && !b.x && !b.y)) return e
    const dx = b.x - a.x, dy = b.y - a.y, end = [pts[last][0] + dx, pts[last][1] + dy]
    const points = e.elbowed ? [[0, 0], [end[0] / 2, 0], [end[0] / 2, end[1]], end] : pts.map((q, i) => [q[0] + dx * i / last, q[1] + dy * i / last])
    const xs = points.map(q => q[0]), ys = points.map(q => q[1])
    return touch({ ...e, x: e.x + a.x, y: e.y + a.y, points, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys), ...(e.elbowed ? { fixedSegments: null } : {}) }, now)
  })
}

/** edits by id. Coordinates are relative to the element's page when it sits on one */
export function change(els: El[], changes: Change[], now = Date.now()): { elements: El[]; done: string[]; missing: string[] } {
  const by = new Map(changes.map(c => [c.id, c]))
  const done: string[] = [], missing = changes.filter(c => !els.some(e => e.id === c.id && !e.isDeleted)).map(c => c.id)
  const elements = els.map(e => {
    const c = by.get(e.id)
    if (!c || e.isDeleted) return e
    let n: El = { ...e }
    let frame = e.frameId ? els.find(p => p.id === e.frameId) ?? null : null
    if (c.page !== undefined) {
      const p = findPage(els, c.page)
      if (c.page != null && c.page !== '' && !p) throw new Error(`page '${c.page}' 를 찾을 수 없습니다.`)
      const rx = e.x - (frame?.x ?? 0), ry = e.y - (frame?.y ?? 0)
      frame = p; n.frameId = p?.id ?? null; n.x = rx + (p?.x ?? 0); n.y = ry + (p?.y ?? 0)
    }
    const ox = frame?.x ?? 0, oy = frame?.y ?? 0
    if (c.x != null) n.x = num(c.x) + ox
    if (c.y != null) n.y = num(c.y) + oy
    if (e.type === 'arrow' || e.type === 'line') {
      if (c.w != null || c.h != null) {
        const dx = c.w != null ? num(c.w) : num((e.points as number[][])?.at(-1)?.[0]), dy = c.h != null ? num(c.h) : num((e.points as number[][])?.at(-1)?.[1])
        n = { ...n, points: [[0, 0], [dx, dy]], width: Math.abs(dx), height: Math.abs(dy) }
      }
    } else if (e.type === 'text') {
      const size = c.size != null ? clamp(num(c.size), 8, 400) : num(e.fontSize, 20)
      const raw = c.text != null ? String(c.text).slice(0, MAX_TEXT) : String(e.originalText ?? e.text ?? '')
      if (c.text != null || c.size != null || c.w != null) {
        const fixed = c.w != null || e.autoResize === false
        const width = c.w != null ? clamp(num(c.w), 20, 20_000) : e.width
        const lines = fixed ? wrap(raw, size, width) : raw.split('\n')
        n = { ...n, text: lines.join('\n'), originalText: raw, fontSize: size, autoResize: !fixed,
          width: fixed ? width : Math.max(10, Math.ceil(Math.max(...lines.map(l => textWidth(l, size))))), height: Math.ceil(lines.length * size * num(e.lineHeight, LINE)) }
      }
    } else {
      if (c.w != null) n.width = clamp(num(c.w), 4, 40_000)
      if (c.h != null) n.height = clamp(num(c.h), 4, 40_000)
    }
    if (c.stroke != null) n.strokeColor = color(c.stroke, String(e.strokeColor ?? '#1e1e1e'))
    if (c.fill != null && e.type !== 'text') n.backgroundColor = color(c.fill, String(e.backgroundColor ?? 'transparent'))
    done.push(e.id)
    return touch(n, now)
  })
  return { elements: follow(els, elements, new Set(done), now), done, missing }
}

/** removal is a mark, not an erase: other open editors drop it on merge */
export function remove(els: El[], ids: string[], now = Date.now()): { elements: El[]; done: string[] } {
  const set = new Set(ids), done: string[] = []
  // a page takes nothing with it: its contents stay on the board, off the page
  const gone = new Set(els.filter(e => set.has(e.id) && !e.isDeleted && (e.type === 'frame' || e.type === 'magicframe')).map(e => e.id))
  const elements = els.map(e => {
    if (set.has(e.id) && !e.isDeleted) { done.push(e.id); return touch({ ...e, isDeleted: true }, now) }
    if (e.frameId && gone.has(e.frameId)) return touch({ ...e, frameId: null }, now)
    return e
  })
  return { elements: follow(els, elements, new Set(), now), done }
}

const r1 = (n: number) => Math.round(n * 10) / 10
/** what the model reads: pages, then elements with page-relative positions */
export function view(scene: Scene, o: { page?: unknown; limit?: number; offset?: number } = {}) {
  // frame backing rectangles are plumbing of the editor, not content
  const els = scene.elements.filter(e => !e.isDeleted && !(e.customData as { frameBg?: unknown } | undefined)?.frameBg)
  const list = pages(els)
  const only = o.page != null && o.page !== '' ? findPage(els, o.page) : null
  if (o.page != null && o.page !== '' && !only) throw new Error(`page '${o.page}' 를 찾을 수 없습니다.`)
  const order = new Map(list.map((p, i) => [p.id, i + 1]))
  const body = els.filter(e => e.type !== 'frame' && e.type !== 'magicframe' && (!only || e.frameId === only.id))
  const limit = clamp(num(o.limit, 300), 1, 600), offset = Math.max(0, num(o.offset))
  const items = body.slice(offset, offset + limit).map(e => {
    const f = e.frameId ? els.find(p => p.id === e.frameId) : null
    const text = typeof e.originalText === 'string' ? e.originalText : typeof e.text === 'string' ? e.text : undefined
    const line = e.type === 'arrow' || e.type === 'line' ? (e.points as number[][] | undefined)?.at(-1) : undefined
    return {
      id: e.id, type: e.type, ...(f ? { page: order.get(f.id) } : {}), x: r1(e.x - (f?.x ?? 0)), y: r1(e.y - (f?.y ?? 0)),
      ...(line ? { dx: r1(num(line[0])), dy: r1(num(line[1])) } : { w: r1(e.width), h: r1(e.height) }),
      ...(text ? { text: text.length > 600 ? `${text.slice(0, 600)}…` : text, size: e.fontSize } : {}),
      ...(e.strokeColor && e.strokeColor !== '#1e1e1e' ? { stroke: e.strokeColor } : {}),
      ...(e.backgroundColor && e.backgroundColor !== 'transparent' ? { fill: e.backgroundColor } : {}),
      ...((e.groupIds as string[] | undefined)?.length ? { group: (e.groupIds as string[])[0] } : {}),
    }
  })
  return {
    pages: list.map((p, i) => ({ page: i + 1, id: p.id, name: p.name ?? null, w: r1(p.width), h: r1(p.height), elements: els.filter(e => e.frameId === p.id).length })),
    total: body.length, offset, returned: items.length, more: offset + items.length < body.length, elements: items,
  }
}

/** Board id from a bare id or a pasted board address (…/board?id=<id>); null when there is none. */
export function boardIdOf(input: unknown): string | null {
  const m = typeof input === 'string' ? input.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) : null
  return m ? m[0].toLowerCase() : null
}

/** a connection limited to some projects may only touch boards of those projects (null = every board) */
export function allowedBoard(projectId: string | null | undefined, projects: readonly string[] | null | undefined): boolean {
  return !projects || (!!projectId && projects.includes(projectId))
}

/** Added elements that partly cover something already on the same page — a hint for the model, not an error.
 *  One sitting wholly inside the other (text on a card) is taken as intended. */
export function overlapsOf(els: readonly El[], addedIds: readonly string[]): { id: string; over: string }[] {
  const flat = (e: El) => e.type !== 'frame' && e.type !== 'magicframe' && e.type !== 'arrow' && e.type !== 'line' && !e.isDeleted && !(e.customData as { frameBg?: unknown } | undefined)?.frameBg
  const live = els.filter(flat)
  const added = new Set(addedIds)
  const group = (e: El) => (e.groupIds as string[] | undefined)?.[0] ?? null
  const out: { id: string; over: string }[] = []
  for (const a of live) {
    if (!added.has(a.id)) continue
    for (const b of live) {
      if (b.id === a.id || (added.has(b.id) && b.id < a.id)) continue
      if ((a.frameId ?? null) !== (b.frameId ?? null)) continue
      if (group(a) && group(a) === group(b)) continue
      const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
      if (w <= 0 || h <= 0) continue
      const small = Math.min(a.width * a.height, b.width * b.height)
      if (small <= 0 || w * h < small * 0.2 || w * h >= small * 0.98) continue
      out.push({ id: a.id, over: b.id })
      if (out.length >= 20) return out
    }
  }
  return out
}
