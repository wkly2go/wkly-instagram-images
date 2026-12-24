// 제작실 직접 편집 (2026-12-23 대표 '켄바와 같은 기능의 컨텐츠 제작소를 만들어') — 한 장을 글 · 사진 · 도형으로 나눈 자료와 고치는 규칙 (그림은 brush.ts)
//  - doc.free[장] 이 있으면 그 장은 여기 적힌 요소대로 그림. 없으면 지금 디자인(classic.ts) 그대로 → 처음 옮기거나 바꿀 때만 생김
//  - 글 요소의 {{2}} · {{4:0}} · {{i0}} 는 장에 적은 글 칸(pages[장][2] · 4번 칸의 첫 줄 · info[0]). 그래서 입력 칸 · 표 · 템플릿 · 게시글이 그대로 이어짐
import type { PathKind } from './shapes.ts'
import type { Field, StudioDoc } from './model'

export type FontKey = 'noto' | 'pre' | 'mono' | 'jet' | 'blackhan' | 'dohyeon' | 'jua' | 'myeongjo' | 'gowun' | 'gaegu' | 'pen' | 'bebas' | 'playfair' | 'deck' | 'serif' | 'abo'
export interface Look {
  size: number; lh?: number; wt?: number; hotWt?: number; font?: FontKey; col?: string; hotCol?: string
  /** 강조한 말 뒤에 칠할 색 */ mark?: string
  sp?: number; align?: 'left' | 'center' | 'right'; justify?: boolean
  /** 이 높이를 넘으면 글자를 줄임 */ fit?: number; rows?: number; gap?: number; mid?: boolean
  /** 그림자 [색, 번짐] */ sh?: [string, number]
  /** 글 뒤에 붙는 이름표 판 [색, 좌우 여백]. 높이는 줄 간격 */ chip?: [string, number]
  /** 왼쪽 col 에서 오른쪽 col2 로 이어지는 색 */ col2?: string
  /** 테두리 [색, 굵기] · 줄마다 까는 바탕 [색, 둥글기] · 밑줄 */ out?: [string, number]; bg?: [string, number]; un?: boolean
}
export type ShapeKind = 'box' | 'oval' | 'tris' | 'check' | 'bubble' | 'fade' | 'glass' | PathKind | 'line'
/** x · y · w · h 는 돌리기 전 바깥 테두리 (그림 단위 px) */
export interface Layer {
  id: string; t: 'text' | 'photo' | 'shape' | 'art' | 'icon'
  x: number; y: number; w: number; h: number
  /** 기울기(도) · 투명도 · 묶음 · 잠금 */ r?: number; o?: number; g?: string; lock?: boolean
  s?: string; look?: Look
  slot?: string; whole?: boolean; rd?: number | number[]
  k?: ShapeKind; fill?: string | null; fill2?: string | null; line?: number; ink?: string
  /** 세모 줄: 개수 · 간격 · 하나의 너비, 체크: 칸 크기, 말풍선: 꼬리 자리(0~1) · 위쪽인지 */ n?: number; step?: number; cell?: number; tip?: number; up?: boolean
  stops?: [number, string][]
  /** 그늘을 왼쪽에서 오른쪽으로 */ side?: boolean
  /** 사진의 흰 바탕을 뒤 색에 스며들게 (도면) */ mul?: boolean
  /** 사진 틀 모양 · 보정 [밝기, 대비, 채도, 따뜻함] (모두 0 이 원본, -1~1) */ mask?: MaskKind; tone?: Tone
  /** 좌우 · 위아래 뒤집기 */ fx?: boolean; fy?: boolean
  /** 선: 점선 · 화살표 끝 */ dash?: boolean; tips?: 0 | 1 | 2
  name?: string
  /** 제안서: 바꿀 수 있는 색 [열쇠, 처음 색] (proposalModel.ts) · 저절로 놓인 사진과 이름표 */ tint?: [string, string]; auto?: boolean
}
export type Tone = [bright: number, contrast: number, color: number, warm: number]
export type MaskKind = 'oval' | PathKind
export interface Box { x: number; y: number; w: number; h: number }

export const FONTS: { key: FontKey; name: string }[] = [{ key: 'noto', name: '노토 산스' }, { key: 'pre', name: '프리텐다드' }, { key: 'blackhan', name: '검은고딕' }, { key: 'dohyeon', name: '도현' }, { key: 'jua', name: '주아' }, { key: 'myeongjo', name: '나눔명조' }, { key: 'gowun', name: '고운바탕' }, { key: 'gaegu', name: '개구쟁이' }, { key: 'pen', name: '나눔손글씨 펜' }, { key: 'mono', name: '스페이스 모노 (영문)' }, { key: 'jet', name: '제트브레인 모노 (영문)' }, { key: 'bebas', name: '베바스 (영문)' }, { key: 'playfair', name: '플레이페어 (영문)' }]
/** 제안서에서 고를 수 있는 글꼴 */
const DECK_FONTS: typeof FONTS = [{ key: 'deck', name: '프리텐다드' }, { key: 'abo', name: '아보레토 (영문)' }, { key: 'serif', name: '오라니엔바움 (영문)' }]
export const fontsOf = (d: StudioDoc) => (d.size === 'a4' ? DECK_FONTS : FONTS)
export const WEIGHTS: Record<FontKey, number[]> = { noto: [500, 700, 900], pre: [400, 700, 800, 900], mono: [700], jet: [700], blackhan: [400], dohyeon: [400], jua: [400], myeongjo: [400, 800], gowun: [700], gaegu: [700], pen: [400], bebas: [400], playfair: [800], deck: [300, 400, 600, 700], serif: [400], abo: [400, 600] }
/** 지금 인스타그램 디자인에 쓰는 색 */
export const COLORS: [string, string][] = [['#000000', '검정'], ['#ffffff', '흰색'], ['#ffff00', '노랑'], ['#ccff00', '연두'], ['#ff3b9d', '분홍'], ['#1d44f2', '파랑'], ['#23833f', '초록'], ['#ff39b9', '진분홍'], ['#1a2c56', '남색'], ['#606060', '회색']]
export const SIZES: { key: string; name: string; w: number; h: number }[] = [
  { key: 'feed', name: '피드 3:4', w: 1080, h: 1440 }, { key: 'feed45', name: '피드 4:5', w: 1080, h: 1350 }, { key: 'story', name: '스토리 · 릴스 표지 9:16', w: 1080, h: 1920 }, { key: 'square', name: '정사각형 1:1', w: 1080, h: 1080 },
]
/** 제안서 한 장 (A4 가로 비율 · 2026-12-24 대표가 정한 크기) */
const A4 = { key: 'a4', name: 'A4 가로', w: 1528, h: 1080 }
export const sizeOf = (d: StudioDoc) => (d.size === 'a4' ? A4 : SIZES.find(s => s.key === d.size) ?? SIZES[0])
export const freeOf = (d: StudioDoc, n: number): Layer[] | null => d.free?.[n] ?? null
export const withFree = (d: StudioDoc, n: number, list: Layer[] | null): StudioDoc => {
  const free = d.pages.map((_, i) => (i === n ? list : d.free?.[i] ?? null))
  return { ...d, free: free.some(Boolean) ? free : undefined }
}
export const freeSlots = (list: Layer[]) => [...new Set(list.flatMap(l => (l.t === 'photo' && l.slot ? [l.slot] : [])))]

// ── 글: 칸과 이어진 자리
const TOKEN = /\{\{(\^?)(i?\d+)(?::(\d+))?\}\}/g
const linesOf = (v: string) => v.split('\n').filter(l => l.trim())
const read = (d: StudioDoc, n: number, key: string) => (key[0] === 'i' ? d.info?.[Number(key.slice(1))] : d.pages[n]?.[Number(key)]) ?? ''
export function textOf(l: Layer, d: StudioDoc, n: number): string {
  const no = (v: number) => String(v).padStart(2, '0')
  const s = l.s ?? '', only = [...s.matchAll(TOKEN)]
  let empty = only.length > 0
  let out = s.replace(TOKEN, (_, up: string, key: string, ln?: string) => {
    let v = read(d, n, key)
    if (ln != null) v = linesOf(v)[Number(ln)] ?? ''
    if (v.trim()) empty = false
    return up ? v.toUpperCase() : v
  }).replaceAll('{{p}}', no(n + 1)).replaceAll('{{t}}', no(d.pages.length)).replaceAll('{{t1}}', no(d.pages.length - 1))
  if (empty) return ''
  // 칸에 이미 적은 'Q.' 나 강조 표시는 겹쳐 붙이지 않음
  if (only.length === 1 && s !== only[0][0]) {
    const v = read(d, n, only[0][2])
    if (/^\*\*\{/.test(s) && v.includes('**')) out = v
    if (s.startsWith('Q. {')) out = `Q. ${v.replace(/^Q\.\s*/, '')}`
  }
  return out
}
/** 이 글 요소가 칸 하나와 이어져 있으면 그 칸. 여러 칸이 섞였거나 직접 적은 글이면 null */
export function fieldIn(l: Layer, n: number): { at: Field['at']; ln: number | null } | null {
  const all = [...(l.s ?? '').matchAll(TOKEN)]
  if (all.length !== 1) return null
  const [, , key, ln] = all[0]
  return { at: key[0] === 'i' ? ['info', Number(key.slice(1))] : ['pages', n, Number(key)], ln: ln == null ? null : Number(ln) }
}
/** 이 장에 남아 있는 글 칸 ('2' 또는 'i0') */
export const boundIn = (list: Layer[]) => new Set(list.flatMap(l => [...(l.s ?? '').matchAll(TOKEN)].map(m => m[2])))
/** 직접 편집한 장에서 표에 줄을 더 적어 화면에 안 나오는 글 (줄마다 나뉜 요소는 처음 나눈 줄 수만큼만 있음) */
export function hiddenLines(d: StudioDoc, n: number): string[] {
  const all = (freeOf(d, n) ?? []).flatMap(l => [...(l.s ?? '').matchAll(TOKEN)]), out: string[] = []
  for (const key of new Set(all.map(m => m[2]))) {
    const mine = all.filter(m => m[2] === key), seen = new Set(mine.map(m => Number(m[3])))
    if (mine.some(m => m[3] == null)) continue
    // 하나라도 남아 있는 줄 다음에 더 적은 것만 (일부러 지운 줄은 빼고)
    out.push(...linesOf(read(d, n, key)).slice(Math.max(...seen) + 1))
  }
  return out
}
export function typedOf(l: Layer, d: StudioDoc, n: number): string {
  const f = fieldIn(l, n)
  if (!f) return textOf(l, d, n)
  const v = f.at[0] === 'info' ? d.info?.[f.at[1]] ?? '' : d.pages[n][f.at[2]] ?? ''
  return f.ln == null ? v : linesOf(v)[f.ln] ?? ''
}
/** 화면에서 고친 글을 담기: 칸과 이어진 글은 칸에, 아니면 요소에. list 는 지금 장의 요소 */
export function typeInto(d: StudioDoc, n: number, list: Layer[], id: string, value: string): StudioDoc {
  const l = list.find(x => x.id === id), f = l && fieldIn(l, n)
  if (!l) return d
  if (!f) return withFree(d, n, list.map(x => (x.id === id ? { ...x, s: value } : x)))
  const [kind] = f.at, old = typedWhole(d, n, f.at)
  let next = value
  if (f.ln != null) { const rows = linesOf(old); while (rows.length <= f.ln) rows.push(' '); rows[f.ln] = value.replace(/\n/g, ' '); next = rows.join('\n') }
  if (kind === 'info') { const info = [...(d.info ?? [])]; info[f.at[1]] = next; return { ...d, info } }
  const c = f.at[2] as number
  return { ...d, pages: d.pages.map((p, i) => { if (i !== n) return p; const q = [...p]; while (q.length <= c) q.push(''); q[c] = next; return q }) }
}
const typedWhole = (d: StudioDoc, n: number, at: Field['at']) => (at[0] === 'info' ? d.info?.[at[1]] : d.pages[n][at[2]]) ?? ''

// ── 고치기 (모두 새 목록을 돌려줌)
export const newId = () => `n${Math.random().toString(36).slice(2, 9)}`
/** 묶음이면 묶음 전체 */
export const withGroup = (list: Layer[], ids: string[]): string[] => {
  const gs = new Set(list.filter(l => ids.includes(l.id) && l.g).map(l => l.g))
  return list.filter(l => ids.includes(l.id) || (l.g && gs.has(l.g))).map(l => l.id)
}
export const patch = (list: Layer[], ids: string[], fn: (l: Layer) => Partial<Layer>) => list.map(l => (ids.includes(l.id) ? { ...l, ...fn(l) } : l))
const round = (v: number) => Math.round(v * 10) / 10
export const moved = (list: Layer[], ids: string[], dx: number, dy: number) => patch(list, ids, l => ({ x: round(l.x + dx), y: round(l.y + dy) }))
/** 앞뒤 순서: 고른 것들을 한 칸 또는 끝까지. 목록 뒤쪽이 앞 */
export function reorder(list: Layer[], ids: string[], to: 'front' | 'back' | 'up' | 'down'): Layer[] {
  const mine = list.filter(l => ids.includes(l.id)), rest = list.filter(l => !ids.includes(l.id))
  if (!mine.length) return list
  const below = to === 'up' || to === 'front' ? list.reduce((a, l, i) => (ids.includes(l.id) ? i : a), 0) : list.findIndex(l => ids.includes(l.id))
  const under = list.slice(0, below).filter(l => !ids.includes(l.id)).length
  const at = to === 'front' ? rest.length : to === 'back' ? rest.filter((l, i) => l.lock && rest.slice(0, i).every(b => b.lock)).length : Math.max(0, Math.min(rest.length, under + (to === 'up' ? 1 : -1)))
  return [...rest.slice(0, at), ...mine, ...rest.slice(at)]
}
export function cloned(from: Layer[], by = 30): Layer[] {
  const g = new Map<string, string>()
  return from.map(l => ({ ...structuredClone(l), id: newId(), x: l.x + by, y: l.y + by, lock: undefined, g: l.g && (g.get(l.g) ?? (g.set(l.g, newId()), g.get(l.g))) }))
}
/** 여럿을 감싸는 상자 (기울인 것은 기울인 모양으로) */
export function around(boxes: (Box & { r?: number })[]): Box {
  const p = boxes.flatMap(b => {
    const a = (b.r ?? 0) * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), w = b.w * c + b.h * s, h = b.w * s + b.h * c, cx = b.x + b.w / 2, cy = b.y + b.h / 2
    return [[cx - w / 2, cy - h / 2], [cx + w / 2, cy + h / 2]]
  })
  const x = Math.min(...p.map(q => q[0])), y = Math.min(...p.map(q => q[1]))
  return { x, y, w: Math.max(...p.map(q => q[0])) - x, h: Math.max(...p.map(q => q[1])) - y }
}
/** 누른 자리의 맨 앞 요소. 잠근 것(바탕 · 그늘)은 다른 것이 없을 때만 */
export function hit(boxes: (Box & { r?: number; id: string; lock?: boolean; k?: string })[], px: number, py: number, slack = 0): string | null {
  const inside = (b: Box & { r?: number }) => {
    const a = -(b.r ?? 0) * Math.PI / 180, dx = px - b.x - b.w / 2, dy = py - b.y - b.h / 2
    return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= b.w / 2 + slack && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= b.h / 2 + slack
  }
  const all = boxes.filter(inside).reverse()
  return (all.find(b => !b.lock) ?? all.find(b => b.k !== 'fade') ?? all[0])?.id ?? null
}
export type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'w' | 'e'
/** 손잡이로 크기 바꾸기. dx · dy 는 요소 방향(기울기를 푼) 움직임. 모서리는 비율 그대로, 글은 글자도 함께 커짐. 맞은편은 제자리 */
export function resized(l: Layer, box: Box, at: Handle, dx: number, dy: number, freely = false): Layer {
  const L = at.includes('w'), T = at.includes('n'), corner = at.length === 2, min = 12
  let w = box.w + (at.includes('e') ? dx : L ? -dx : 0), h = box.h + (at.includes('s') ? dy : T ? -dy : 0)
  if (corner && !freely) { const k = Math.max(min / Math.min(box.w, box.h), (w / box.w + h / box.h) / 2); w = box.w * k; h = box.h * k }
  w = Math.max(min, w); h = Math.max(min, h)
  // 기울어 있어도 맞은편이 움직이지 않게 가운데를 옮김
  const a = (l.r ?? 0) * Math.PI / 180, cx = (w - box.w) / 2 * (L ? -1 : at.includes('e') ? 1 : 0), cy = (h - box.h) / 2 * (T ? -1 : at.includes('s') ? 1 : 0)
  const x = box.x + box.w / 2 + cx * Math.cos(a) - cy * Math.sin(a) - w / 2, y = box.y + box.h / 2 + cx * Math.sin(a) + cy * Math.cos(a) - h / 2
  const next: Layer = { ...l, x: round(x), y: round(y), w: round(w), h: round(h) }
  if (l.t === 'text' && l.look) next.look = corner ? scaledLook(l.look, w / box.w) : { ...l.look, rows: undefined, fit: undefined, mid: undefined }
  if (l.t === 'shape' && corner) Object.assign(next, scaledShape(l, w / box.w))
  return next
}
const scaledLook = (o: Look, k: number): Look => ({ ...o, size: round(o.size * k), lh: o.lh && round(o.lh * k), gap: o.gap && round(o.gap * k), fit: o.fit && round(o.fit * k) })
const scaledShape = (l: Layer, k: number): Partial<Layer> => ({ cell: l.cell && l.cell * k, step: l.step && l.step * k })
/** 끌 때 맞춤: 화면 가운데 · 끝, 다른 요소의 끝과 가운데에 붙음. 붙은 자리의 선도 돌려줌 */
export function snap(box: Box, others: Box[], page: { w: number; h: number }, near: number): { dx: number; dy: number; v: number[]; h: number[] } {
  const one = (at: number, size: number, marks: number[]) => {
    let best = near, d = 0
    for (const m of marks) for (const p of [at, at + size / 2, at + size]) if (Math.abs(m - p) < best) { best = Math.abs(m - p); d = m - p }
    const on = best < near ? marks.filter(m => [at, at + size / 2, at + size].some(p => Math.abs(p + d - m) < 0.6)) : []
    return { d, on: [...new Set(on)] }
  }
  const xs = one(box.x, box.w, [0, page.w / 2, page.w, ...others.flatMap(o => [o.x, o.x + o.w / 2, o.x + o.w])])
  const ys = one(box.y, box.h, [0, page.h / 2, page.h, ...others.flatMap(o => [o.y, o.y + o.h / 2, o.y + o.h])])
  return { dx: xs.d, dy: ys.d, v: xs.on, h: ys.on }
}
/** 화면 크기를 바꿀 때 요소 옮기기: 화면을 거의 채우는 것은 늘이고, 위아래 끝의 띠는 끝에 붙이고, 나머지는 가운데로 */
export function refit(list: Layer[], from: { w: number; h: number }, to: { w: number; h: number }): Layer[] {
  if (from.w === to.w && from.h === to.h) return list
  const k = Math.min(1, to.h / from.h), left = (to.w - from.w * k) / 2, gap = to.h - from.h * k
  return list.map(l => {
    if (l.h >= from.h * 0.85) return { ...l, y: round(l.y * to.h / from.h), h: round(l.h * to.h / from.h) }
    const down = l.y >= from.h * 0.9 ? gap : l.y + l.h <= from.h * 0.05 ? 0 : gap / 2
    const wide = l.w >= from.w * 0.93, s = { ...l, x: wide ? l.x : round(l.x * k + left), w: wide ? l.w : round(l.w * k), h: round(l.h * k), y: round(l.y * k + down) }
    return k === 1 ? s : { ...s, look: l.look && scaledLook(l.look, k), ...(l.t === 'shape' && !wide ? scaledShape(l, k) : {}) }
  })
}

// ── 새 요소
export const NEW = {
  text: (W: number, H: number, big = false, font: FontKey = 'noto'): Layer => ({ id: newId(), t: 'text', x: W / 2 - 400, y: H / 2 - 60, w: 800, h: big ? 120 : 60, s: big ? '제목을 적어 주세요' : '내용을 적어 주세요', look: { size: big ? 84 : 36, lh: big ? 110 : 54, wt: big && font === 'noto' ? 900 : 700, font, col: '#000000', align: 'center' } }),
  photo: (slot: string, W: number, H: number, ratio = 0.8): Layer => { const w = Math.min(640, H * 0.6 / ratio); return { id: newId(), t: 'photo', slot, x: round((W - w) / 2), y: round((H - w * ratio) / 2), w: round(w), h: round(w * ratio) } },
  shape: (k: ShapeKind, W: number, H: number): Layer => ({ id: newId(), t: 'shape', k, x: W / 2 - 200, y: H / 2 - (k === 'tris' || k === 'check' ? 20 : 100), w: 400, h: k === 'tris' ? 30 : k === 'check' ? 28 : 200, fill: k === 'tris' ? '#000000' : k === 'check' ? '#ffff00' : '#ffffff', ...(k === 'check' ? { fill2: '#000000', cell: 14 } : k === 'tris' ? { n: 10, step: 41, cell: 28 } : { line: 6, ink: '#000000' }), ...(k === 'bubble' ? { tip: 0.5, up: false } : {}) }),
  icon: (name: string, W: number, H: number): Layer => ({ id: newId(), t: 'icon', name, x: W / 2 - 90, y: H / 2 - 90, w: 180, h: 180, fill: '#000000', line: 2 }),
  line: (W: number, H: number, more: Partial<Layer> = {}): Layer => ({ id: newId(), t: 'shape', k: 'line', x: W / 2 - 250, y: H / 2 - 20, w: 500, h: 40, line: 6, ink: '#000000', ...more }),
  art: (name: string, w: number, h: number, W: number, H: number): Layer => ({ id: newId(), t: 'art', name, x: round((W - w) / 2), y: round((H - h) / 2), w, h, fill: name === 'logo' || name.startsWith('arterior') || name.startsWith('weekly') ? '#000000' : undefined }),
}
