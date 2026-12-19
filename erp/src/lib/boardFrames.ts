// 화이트보드 프레임 · 섹션 (2026-11-29 대표 '프레임과 섹션 기능을 만들어' · '슬라이드 내부 와 스트로크 색상을 바꿀수있게')
//  - Excalidraw 프레임에는 채움 · 선 색이 없다 → 프레임마다 '바탕 사각형' 한 장을 프레임 안 맨 아래에 두고 크기를 늘 맞춘다
//  - 섹션 = 이름 있는 색 구역: customData.section 이 붙은 프레임 + 바탕. 페이지(PDF · PPT 한 장)로는 세지 않는다
//  - 순수 규칙 (시험 tests/board-frames.test.ts)
export interface FEl { id: string; type?: string; x: number; y: number; width: number; height: number; version: number; versionNonce: number; isDeleted?: boolean; frameId?: string | null; customData?: Record<string, unknown> | null; [k: string]: unknown }

export const FRAME_FILLS = ['#ffffff', '#f4f4f2', '#fff3bf', '#ffe3ec', '#dbeafe', '#dcfce7', 'transparent'] as const
export const FRAME_STROKES = ['transparent', '#1e1e1e', '#8a8f99', '#e03131', '#1971c2', '#2f9e44', '#f08c00'] as const
const SECTION_FILLS = ['#f1f3f5', '#fff3bf', '#dbeafe', '#ffe3ec', '#dcfce7', '#ede9fe'] as const

export const isFrame = (e: { type?: string; isDeleted?: boolean }) => !e.isDeleted && (e.type === 'frame' || e.type === 'magicframe')
export const isSection = (e: FEl) => isFrame(e) && !!e.customData?.section
const isFrameBg = (e: FEl) => !!e.customData?.frameBg
export const frameBg = (els: readonly FEl[], frameId: string) => els.find(e => !e.isDeleted && isFrameBg(e) && e.frameId === frameId) ?? null
export function frameColors(els: readonly FEl[], frameId: string): { fill: string; stroke: string } {
  const bg = frameBg(els, frameId)
  return { fill: String(bg?.backgroundColor ?? 'transparent'), stroke: String(bg?.strokeColor ?? 'transparent') }
}
const bump = <T extends FEl>(e: T, patch: Partial<FEl>, now: number): T => ({ ...e, ...patch, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2_000_000_000) + 1, updated: now })
const near = (a: number, b: number) => Math.abs(a - b) < 0.5

/** 바탕 사각형에 넣을 값 (새로 만들 때 · 색 바꿀 때) */
export const bgFields = (frame: FEl, c: { fill: string; stroke: string }) => ({
  x: frame.x, y: frame.y, width: frame.width, height: frame.height, angle: 0, frameId: frame.id, locked: true,
  backgroundColor: c.fill, strokeColor: c.stroke, fillStyle: 'solid', strokeWidth: 4, strokeStyle: 'solid', roughness: 0, roundness: null, opacity: 100,
  customData: { frameBg: true },
})

/** 바탕을 프레임에 맞춤: 크기 · 자리 따라가기, 프레임이 없어진 바탕 · 한 프레임의 둘째 바탕 지우기, 바탕은 배열 맨 앞(가장 아래). 바뀐 게 없으면 받은 배열 그대로 */
export function syncFrameBgs<T extends FEl>(els: readonly T[], now = Date.now()): readonly T[] {
  if (!els.some(isFrameBg)) return els
  const frames = new Map(els.filter(isFrame).map(f => [f.id, f]))
  const seen = new Set<string>()
  let changed = false
  const next = els.map(e => {
    if (e.isDeleted || !isFrameBg(e)) return e
    const f = e.frameId ? frames.get(e.frameId) : undefined
    if (!f || seen.has(f.id)) { changed = true; return bump(e, { isDeleted: true }, now) }
    seen.add(f.id)
    if (near(e.x, f.x) && near(e.y, f.y) && near(e.width, f.width) && near(e.height, f.height) && e.locked === true) return e
    changed = true
    return bump(e, { x: f.x, y: f.y, width: f.width, height: f.height, locked: true }, now)
  })
  // 바탕이 다른 요소 위로 올라와 있으면 맨 앞으로
  const firstOther = next.findIndex(e => !e.isDeleted && !isFrameBg(e))
  const misplaced = firstOther >= 0 && next.some((e, i) => i > firstOther && !e.isDeleted && isFrameBg(e))
  if (!changed && !misplaced) return els
  if (!misplaced) return next
  const bgs = next.filter(e => !e.isDeleted && isFrameBg(e)).map(e => bump({ ...e, index: null }, {}, now))
  return [...bgs, ...next.filter(e => e.isDeleted || !isFrameBg(e))]
}

/** 슬라이드 기본 사양 = 흰 바탕 (2026-11-29 대표 지시): 바탕이 한 번도 없던 페이지(섹션 제외)에 흰 바탕을 깔아 줌.
 *  색을 '없음'으로 고른 페이지 · 바탕을 지운 페이지는 바탕 요소가 남아 있으므로 다시 깔지 않음. 깔 것이 없으면 받은 배열 그대로 */
export function whiteSlides<T extends FEl>(els: readonly T[], make: (fields: ReturnType<typeof bgFields>) => T): readonly T[] {
  const has = new Set(els.filter(isFrameBg).map(e => e.frameId))
  const bare = els.filter(f => isFrame(f) && !isSection(f) && !has.has(f.id))
  if (!bare.length) return els
  return [...bare.map(f => make(bgFields(f, { fill: '#ffffff', stroke: 'transparent' }))), ...els]
}

/** 색 바꾸기: 바탕이 있으면 고치고, 없으면 make 로 만든 사각형을 맨 앞에 넣음 */
export function setFrameColors<T extends FEl>(els: readonly T[], frameId: string, c: { fill?: string; stroke?: string }, make: (fields: ReturnType<typeof bgFields>) => T, now = Date.now()): readonly T[] {
  const frame = els.find(e => e.id === frameId && isFrame(e))
  if (!frame) return els
  const cur = frameColors(els, frameId)
  const want = { fill: c.fill ?? cur.fill, stroke: c.stroke ?? cur.stroke }
  const bg = frameBg(els, frameId)
  if (bg) return els.map(e => (e.id === bg.id ? bump(e, { backgroundColor: want.fill, strokeColor: want.stroke }, now) : e))
  if (want.fill === 'transparent' && want.stroke === 'transparent') return els
  return [make(bgFields(frame, want)), ...els]
}

/** 고른 요소들을 감싸는 구역 (없으면 화면 가운데 800×600) */
export function sectionBox(picked: readonly FEl[], center: { x: number; y: number }, pad = 48): { x: number; y: number; width: number; height: number } {
  const live = picked.filter(e => !e.isDeleted && !isFrame(e) && !isFrameBg(e))
  if (!live.length) return { x: Math.round(center.x - 400), y: Math.round(center.y - 300), width: 800, height: 600 }
  const x1 = Math.min(...live.map(e => e.x)), y1 = Math.min(...live.map(e => e.y))
  const x2 = Math.max(...live.map(e => e.x + e.width)), y2 = Math.max(...live.map(e => e.y + e.height))
  return { x: Math.round(x1 - pad), y: Math.round(y1 - pad), width: Math.round(x2 - x1 + pad * 2), height: Math.round(y2 - y1 + pad * 2) }
}
export const nextSectionName = (els: readonly FEl[]) => `섹션 ${els.filter(isSection).length + 1}`
export const nextSectionFill = (els: readonly FEl[]) => SECTION_FILLS[els.filter(isSection).length % SECTION_FILLS.length]
/** 고른 요소를 구역 안으로: frameId 를 붙이고 프레임은 배열 끝에 (Excalidraw 는 프레임 안 요소가 프레임보다 앞에 와야 함) */
export function wrapInFrame<T extends FEl>(els: readonly T[], frame: T, bg: T, pickedIds: readonly string[], now = Date.now()): T[] {
  const set = new Set(pickedIds)
  const inside = els.map(e => (set.has(e.id) && !e.isDeleted && !isFrame(e) && !isFrameBg(e) && !e.frameId ? bump(e, { frameId: frame.id }, now) : e))
  return [bg, ...inside, frame]
}

// ── 크기 · 자리 규칙 (2026-11-29 대표 '사이즈를 정해서 규칙적으로 수정할 수 있게 · 사용하기 편하게 위치지정')
export const FRAME_SIZES = [
  { key: '16:9', label: '슬라이드 16:9', w: 1920, h: 1080 },
  { key: '4:3', label: '슬라이드 4:3', w: 1440, h: 1080 },
  { key: 'a4l', label: 'A4 가로', w: 1123, h: 794 },
  { key: 'a4p', label: 'A4 세로', w: 794, h: 1123 },
  { key: '1:1', label: '정사각 1:1', w: 1080, h: 1080 },
  { key: '4:5', label: '세로 4:5', w: 1080, h: 1350 },
  { key: '9:16', label: '세로 9:16', w: 1080, h: 1920 },
] as const
const SIZE_STEP = 10
/** 크기는 10px 단위 · 100 ~ 8000 */
export const snapSize = (n: number) => Math.min(8000, Math.max(100, Math.round((Number(n) || 0) / SIZE_STEP) * SIZE_STEP))
export const sizeKey = (w: number, h: number) => FRAME_SIZES.find(s => near(s.w, w) && near(s.h, h))?.key ?? ''

/** 프레임 크기 바꾸기 (왼쪽 위 자리는 그대로 · 안의 것은 그대로 · 바탕은 syncFrameBgs 가 따라감) */
export function resizeFrames<T extends FEl>(els: readonly T[], ids: readonly string[], w: number, h: number, now = Date.now()): readonly T[] {
  const set = new Set(ids), W = snapSize(w), H = snapSize(h)
  let changed = false
  const next = els.map(e => {
    if (!set.has(e.id) || !isFrame(e) || (near(e.width, W) && near(e.height, H))) return e
    changed = true
    return bump(e, { width: W, height: H }, now)
  })
  return changed ? syncFrameBgs(next, now) : els
}

/** 페이지(섹션 아닌 프레임)를 가지런히: 지금 순서(위 → 아래 · 왼쪽 → 오른쪽)대로 한 줄 perRow 장 · 사이 gap · 안의 것도 함께 옮김 */
export function tidyPages<T extends FEl>(els: readonly T[], perRow = 5, gap = 120, now = Date.now()): readonly T[] {
  const pages = els.filter(e => isFrame(e) && !isSection(e)).sort((a, b) => a.y - b.y || a.x - b.x)
  if (!pages.length) return els
  const x0 = Math.round(Math.min(...pages.map(p => p.x))), y0 = Math.round(Math.min(...pages.map(p => p.y)))
  const move = new Map<string, { dx: number; dy: number }>()
  let y = y0
  for (let i = 0; i < pages.length; i += perRow) {
    const row = pages.slice(i, i + perRow)
    let x = x0
    for (const p of row) {
      const dx = x - p.x, dy = y - p.y
      if (!near(dx, 0) || !near(dy, 0)) move.set(p.id, { dx, dy })
      x += p.width + gap
    }
    y += Math.max(...row.map(p => p.height)) + gap
  }
  if (!move.size) return els
  return els.map(e => {
    const m = move.get(e.id) ?? (e.frameId ? move.get(e.frameId) : undefined)
    return m && !e.isDeleted ? bump(e, { x: e.x + m.dx, y: e.y + m.dy }, now) : e
  })
}

/** 색 · 크기 줄을 보여 줄 프레임: 고른 것이 프레임 하나면 그것, 고른 것들이 모두 한 프레임 안이면 그 프레임 */
export function frameOfSelection(els: readonly FEl[], ids: readonly string[]): string | null {
  if (!ids.length) return null
  const picked = els.filter(e => ids.includes(e.id) && !e.isDeleted)
  if (picked.length === 1 && isFrame(picked[0])) return picked[0].id
  const fids = new Set(picked.map(e => (isFrame(e) ? '' : e.frameId ?? '')))
  const only = fids.size === 1 ? [...fids][0] : ''
  return only && els.some(e => e.id === only && isFrame(e)) ? only : null
}

/** Excalidraw 의 뼈대 변환은 프레임 자리가 0 이면(x 나 y) '안 적은 것'으로 보고 안에 든 것에 맞춰 다시 잡는다(`x || 안의 것 − 10`)
 *  → 첫 줄(y = 0) · 첫 칸(x = 0)에 놓은 슬라이드가 10px 밀리거나 안의 내용과 어긋났음. 변환한 뒤 뼈대에 적은 자리 · 크기로 되돌린다
 *  프레임끼리의 순서는 변환해도 그대로라 순서로 맞춤 (id 를 새로 만드는 변환도 됨 · 수가 다르면 건드리지 않음) */
export function keepFrameBoxes<T extends { type: string; x: number; y: number; width: number; height: number }>(converted: readonly T[], skeleton: readonly unknown[]): T[] {
  const isF = (t: unknown) => t === 'frame' || t === 'magicframe'
  const want = (skeleton as ({ type?: string; x?: number; y?: number; width?: number; height?: number } | null)[]).filter(s => isF(s?.type))
  const got = converted.filter(e => isF(e.type))
  if (!want.length || want.length !== got.length) return converted as T[]
  const fix = new Map<T, { x: number; y: number; width: number; height: number }>()
  got.forEach((e, i) => {
    const w = want[i]!
    const b = {
      x: typeof w.x === 'number' ? w.x : e.x, y: typeof w.y === 'number' ? w.y : e.y,
      width: typeof w.width === 'number' && w.width > 0 ? w.width : e.width, height: typeof w.height === 'number' && w.height > 0 ? w.height : e.height,
    }
    if (b.x !== e.x || b.y !== e.y || b.width !== e.width || b.height !== e.height) fix.set(e, b)
  })
  return fix.size ? converted.map(e => { const b = fix.get(e); return b ? { ...e, ...b } : e }) : (converted as T[])
}

