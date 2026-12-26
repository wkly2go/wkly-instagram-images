// 여러 요소 맞추기 · 고르기 · 모양 옮겨 붙이기 (2026-12-24 · 화면 CanvasEdit · TopTools)
import { moved, NEW, newId, patch, type Box, type Layer, type Look } from './layers.ts'

type Placed = Box & { id: string; r?: number; lock?: boolean; k?: string }
export type Side = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
/** 하나면 화면에, 여럿이면 서로에게 맞춤. boxes 는 글 높이까지 잰 자리 */
export function align(list: Layer[], boxes: Placed[], ids: string[], to: Side, page: { w: number; h: number }): Layer[] {
  const mine = boxes.filter(b => ids.includes(b.id) && !b.lock)
  if (!mine.length) return list
  const area = mine.length > 1 ? { x: Math.min(...mine.map(b => b.x)), y: Math.min(...mine.map(b => b.y)), r: Math.max(...mine.map(b => b.x + b.w)), b: Math.max(...mine.map(b => b.y + b.h)) } : { x: 0, y: 0, r: page.w, b: page.h }
  return mine.reduce((l, b) => {
    const dx = to === 'left' ? area.x - b.x : to === 'right' ? area.r - b.x - b.w : to === 'center' ? (area.x + area.r - b.w) / 2 - b.x : 0
    const dy = to === 'top' ? area.y - b.y : to === 'bottom' ? area.b - b.y - b.h : to === 'middle' ? (area.y + area.b - b.h) / 2 - b.y : 0
    return moved(l, [b.id], dx, dy)
  }, list)
}
/** 사이 간격을 똑같이 (셋부터) */
export function spread(list: Layer[], boxes: Placed[], ids: string[], way: 'x' | 'y'): Layer[] {
  const size = way === 'x' ? 'w' : 'h', mine = boxes.filter(b => ids.includes(b.id) && !b.lock).sort((a, b) => a[way] - b[way])
  if (mine.length < 3) return list
  const last = mine[mine.length - 1], gap = (last[way] + last[size] - mine[0][way] - mine.reduce((a, b) => a + b[size], 0)) / (mine.length - 1)
  let at = mine[0][way]
  return mine.reduce((l, b) => { const d = at - b[way]; at += b[size] + gap; return moved(l, [b.id], way === 'x' ? d : 0, way === 'y' ? d : 0) }, list)
}
/** 끌어서 그린 네모에 닿은 것. 바탕처럼 잠근 것은 빼고 */
export function touching(boxes: Placed[], a: Box): string[] {
  return boxes.filter(b => !b.lock && b.k !== 'fade' && b.k !== 'haze' && b.x < a.x + a.w && b.x + b.w > a.x && b.y < a.y + a.h && b.y + b.h > a.y
    // 화면을 거의 덮는 사진은 온전히 둘러쌀 때만 (글 몇 개를 고르려다 딸려 오지 않게)
    && (b.w * b.h < 700_000 || (b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h))).map(b => b.id)
}

/** 모양만 옮겨 붙이기: 글은 글꼴과 색을, 나머지는 색 · 테 · 모서리 · 보정을 */
export type Style = Pick<Layer, 'fill' | 'fill2' | 'line' | 'ink' | 'rd' | 'o' | 'tone' | 'dash'> & { look?: Look; t: Layer['t'] }
export const styleOf = (l: Layer): Style => structuredClone({ t: l.t, look: l.look, fill: l.fill, fill2: l.fill2, line: l.line, ink: l.ink, rd: l.rd, o: l.o, tone: l.tone, dash: l.dash })
export function withStyle(list: Layer[], ids: string[], s: Style): Layer[] {
  return patch(list, ids, l => {
    if (l.t === 'text') return s.look ? { o: s.o, look: { ...s.look, fit: undefined, rows: undefined, mid: undefined, align: l.look?.align } } : {}
    if (l.t === 'photo') return s.t === 'photo' ? { o: s.o, rd: s.rd, tone: s.tone } : {}
    return s.t === 'text' || s.t === 'photo' ? {} : { o: s.o, fill: s.fill, ink: s.ink, ...(l.t === s.t ? { line: s.line, rd: s.rd, dash: s.dash } : {}) }
  })
}

// ── 한 번에 넣는 묶음
const text = (s: string, x: number, y: number, w: number, look: Look): Layer => ({ id: newId(), t: 'text', x, y, w, h: look.size * 1.4, s, look })
/** 글 묶음: 글꼴과 크기를 맞춰 둔 것. 더위클리 디자인에서 쓰는 색만 */
export const TEXT_SETS: { key: string; name: string; make: () => Layer[] }[] = [
  { key: 'head', name: '제목과 설명', make: () => [text('제목을 적어 주세요', 0, 0, 860, { size: 84, lh: 108, wt: 900, font: 'noto', col: '#000000' }), text('내용을 적어 주세요', 0, 130, 860, { size: 36, lh: 54, wt: 500, font: 'noto', col: '#000000' })] },
  { key: 'plate', name: '노란 판 제목', make: () => [text('제목을 적어 주세요', 0, 0, 860, { size: 78, lh: 116, wt: 900, font: 'noto', col: '#000000', bg: ['#ffff00', 0] })] },
  { key: 'ink', name: '검은 판 제목', make: () => [text('제목을 적어 주세요', 0, 0, 860, { size: 78, lh: 116, wt: 900, font: 'noto', col: '#ffffff', bg: ['#000000', 0] })] },
  { key: 'out', name: '테두리 글자', make: () => [text('제목을 적어 주세요', 0, 0, 900, { size: 110, lh: 140, font: 'blackhan', wt: 400, sp: 0, col: '#ffff00', out: ['#000000', 14], align: 'center' })] },
  { key: 'qa', name: '질문과 답', make: () => [text('Q. 질문을 적어 주세요', 0, 0, 860, { size: 44, lh: 64, wt: 900, font: 'noto', col: '#000000' }), text('답을 적어 주세요', 0, 90, 860, { size: 34, lh: 54, wt: 500, font: 'noto', col: '#000000' })] },
  { key: 'when', name: '기간과 장소', make: () => [text('기간', 0, 0, 140, { size: 32, lh: 48, wt: 900, font: 'noto', col: '#000000' }), text('날짜를 적어 주세요', 160, 0, 700, { size: 32, lh: 48, wt: 500, font: 'noto', col: '#000000' }), text('장소', 0, 66, 140, { size: 32, lh: 48, wt: 900, font: 'noto', col: '#000000' }), text('장소를 적어 주세요', 160, 66, 700, { size: 32, lh: 48, wt: 500, font: 'noto', col: '#000000' })] },
  { key: 'number', name: '큰 숫자', make: () => [text('01', 0, 0, 400, { size: 190, lh: 200, wt: 400, font: 'bebas', sp: 0, col: '#000000' }), text('설명을 적어 주세요', 0, 210, 700, { size: 36, lh: 54, wt: 700, font: 'noto', col: '#000000' })] },
  { key: 'pen', name: '손글씨 한마디', make: () => [text('한마디를 적어 주세요', 0, 0, 800, { size: 96, lh: 110, wt: 400, font: 'pen', sp: 0, col: '#000000', align: 'center' })] },
]
/** 사진 배열: 자리(0~1)만. 사이는 GAP px */
export const GRIDS: { key: string; name: string; at: [number, number, number, number][] }[] = [
  { key: 'g2', name: '두 장 나란히', at: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]] },
  { key: 'g2v', name: '두 장 위아래', at: [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]] },
  { key: 'g3', name: '큰 것 하나와 둘', at: [[0, 0, 0.62, 1], [0.62, 0, 0.38, 0.5], [0.62, 0.5, 0.38, 0.5]] },
  { key: 'g3v', name: '세 장 나란히', at: [[0, 0, 1 / 3, 1], [1 / 3, 0, 1 / 3, 1], [2 / 3, 0, 1 / 3, 1]] },
  { key: 'g4', name: '네 장', at: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]] },
  { key: 'g6', name: '여섯 장', at: [0, 1].flatMap(r => [0, 1, 2].map((c): [number, number, number, number] => [c / 3, r / 2, 1 / 3, 1 / 2])) },
]
const GAP = 16
/** 넣을 요소들을 화면 가운데(또는 놓은 자리)로 */
export function placed(list: Layer[], W: number, H: number, at?: { x: number; y: number }): Layer[] {
  const l = Math.min(...list.map(b => b.x)), t = Math.min(...list.map(b => b.y)), r = Math.max(...list.map(b => b.x + b.w)), b = Math.max(...list.map(q => q.y + q.h))
  return moved(list, list.map(q => q.id), (at?.x ?? W / 2) - (l + r) / 2, (at?.y ?? H / 2) - (t + b) / 2)
}
export function textSet(key: string): Layer[] {
  const list = TEXT_SETS.find(s => s.key === key)!.make(), g = list.length > 1 ? newId() : undefined
  return list.map(l => ({ ...l, g }))
}
/** 비어 있는 사진 자리 여러 개. slots 는 새 자리 이름 */
export function grid(key: string, W: number, H: number, slots: string[]): Layer[] {
  const w = W * 0.84, h = Math.min(H * 0.6, w)
  return GRIDS.find(g => g.key === key)!.at.map(([x, y, cw, ch], i) => ({ ...NEW.photo(slots[i], W, H), id: newId(), x: Math.round(x * (w + GAP)), y: Math.round(y * (h + GAP)), w: Math.round(cw * (w + GAP) - GAP), h: Math.round(ch * (h + GAP) - GAP) }))
}
/** 이 장의 바탕색. 맨 뒤의 잠근 네모를 바탕으로 봄 */
export function paper(list: Layer[], W: number, H: number, color: string): Layer[] {
  const at = list.findIndex(l => l.t === 'shape' && l.k === 'box' && l.lock && l.w >= W * 0.95 && l.h >= H * 0.95)
  if (at >= 0) return list.map((l, i) => (i === at ? { ...l, fill: color } : l))
  return [{ id: newId(), t: 'shape', k: 'box', x: 0, y: 0, w: W, h: H, fill: color, lock: true }, ...list]
}
