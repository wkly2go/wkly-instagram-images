// 피그마 프레임 요소 → 화이트보드(Excalidraw) 요소 뼈대 (2026-11-27 대표 '프레임말고 모든 컨텐츠를 불러와서 수정할 수 있게')
// 서버(figma 함수 'content')가 평평하게 만든 요소를 받아, 보드 오른쪽 빈 곳에 같은 배치로 놓는 뼈대를 만든다.
// 글 · 사각형 · 원 · 선 · 연결선은 고칠 수 있는 요소, 아이콘 · 로고 · 사진은 그림 요소. 순수 함수 (시험 tests/figma-to-board.test.ts).

import { figmaFontId } from './boardFonts.ts'
import { DASHES, radOf, type Look } from './figmaLook.ts'

export interface FlatEl {
  id: string
  kind: 'rect' | 'ellipse' | 'text' | 'line' | 'arrow' | 'raster' | 'frame'
  x: number; y: number; w: number; h: number
  fill?: string | null; stroke?: string | null; strokeWidth?: number; radius?: number; opacity?: number
  text?: string; fontSize?: number; align?: 'left' | 'center' | 'right'; color?: string
  lineHeight?: number
  font?: string; weight?: number
  name?: string; frame?: string
  points?: [number, number][]
  /** 그림의 내용 표 (서버 rasterSigs) — 바뀌었는지 견주려고 */
  sig?: string
  /** 잠금 (PDF 쪽 바탕 그림) */
  locked?: boolean
  /** 플러그인(판 3)만 아는 것. 다른 칸은 서버 함수가 주는 것과 늘 같게 두어, 예전 화면이 받아도 전처럼 보임 */
  more?: FlatMore
}
export interface FlatMore {
  /** 시계 방향으로 돌린 각도와, 돌리기 전의 상자 [왼쪽, 위, 폭, 높이] (가운데가 그 자리) */
  deg?: number; box?: [number, number, number, number]
  /** 보드에서 그려 넣은 벡터가 무엇인지 */
  form?: 'diamond' | 'line' | 'arrow' | 'draw'
  /** 선의 점 (피그마 절대 자리) · 둥글게 꺾음 · 양 끝 모양 */
  pts?: [number, number][]; round?: boolean; heads?: [string | null, string | null]
  fill?: string | null; stroke?: string | null; radius?: number; opacity?: number
  /** 정확한 선 굵기 · 0 실선 1 점선 2 점 */
  sw?: number; dash?: number
}
export interface FigmaContent {
  frames: { id: string; els: FlatEl[]; truncated: boolean }[]
  images: Record<string, { mime: string; data: string }>
  skipped: number
}
/** 피그마 글 상자 (화이트보드가 글 폭을 잰 뒤 맞출 기준) */
export interface TextBox { x: number; w: number; align: 'left' | 'center' | 'right'; /** 보드에만 있는 글꼴: 폭이 달라도 줄이지 않음 */ own?: true; /** 돌린 글: 가운데와 각도 */ turn?: { cx: number; cy: number; deg: number } }
export interface BoardFile { id: string; mimeType: string; dataURL: string; created: number }

export const safe = (s: string) => s.replace(/[^0-9a-z]/gi, '_')
const op = (v?: number) => (v == null ? 100 : Math.max(0, Math.min(100, Math.round(v))))

/** 손그림에서 이어 쓸 것: 점과 그리는 모양 */
const PEN = ['type', 'width', 'height', 'points', 'pressures', 'simulatePressure', 'lastCommittedPoint', 'strokeStyle', 'fillStyle', 'backgroundColor', 'roughness', 'roundness', 'seed', 'groupIds'] as const
const BLANK = { version: 1, versionNonce: 1, updated: 1, index: null, boundElements: null, link: null, locked: false, groupIds: [] }
const penOf = (e: Record<string, unknown>) => ({ ...BLANK, ...Object.fromEntries(PEN.filter(k => e[k] !== undefined).map(k => [k, e[k]])) }) as Record<string, unknown>

/** 평평한 요소 → Excalidraw 뼈대 + 그림 파일. at = 놓을 왼쪽 위 (첫 프레임 기준) */
export function figmaToSkeleton(c: FigmaContent, at: { x: number; y: number }, stamp = Date.now().toString(36), o: { fileTag?: (data: string) => string; keepFile?: (nodeId: string) => string | undefined; keepSig?: (nodeId: string) => string | undefined; /** 보드에 있는 손그림 (점은 피그마에 없어 보드의 것을 씀) */ keepDraw?: (nodeId: string) => Record<string, unknown> | undefined; /** 보드에만 있는 글꼴을 쓰는 글 (figmaLook.ts ownFont) */ keepFont?: (nodeId: string) => { fontFamily: number; lineHeight?: number } | null | undefined } = {}) {
  const all = c.frames.flatMap(f => f.els)
  if (!all.length) return { skeleton: [] as Record<string, unknown>[], files: [] as BoardFile[], count: 0, rasterMissing: 0, textBoxes: {} as Record<string, TextBox> }
  // 프레임끼리의 배치는 피그마 그대로 · 전체를 at 으로 옮김
  const minX = Math.min(...all.map(e => e.x)), minY = Math.min(...all.map(e => e.y))
  const dx = at.x - minX, dy = at.y - minY
  const sid = (id: string) => `fg-${stamp}-${safe(id)}`
  const skeleton: Record<string, unknown>[] = []
  const files: BoardFile[] = []
  const childrenOf = new Map<string, string[]>()
  // 가운데 · 오른쪽 정렬 글은 화이트보드가 글 폭을 잰 뒤 피그마 상자 안에 다시 맞춤 (placeTexts)
  const textBoxes: Record<string, TextBox> = {}
  let rasterMissing = 0
  const now = Date.now()
  const homes = new Map(all.filter(e => e.kind === 'frame').map(f => [f.id, f]))
  for (const e of all) {
    if (e.kind === 'frame') continue
    const m = e.more, home = e.frame ? homes.get(e.frame) : undefined
    const opacity = op(m?.opacity ?? e.opacity), deg = m?.deg ?? 0
    // 피그마의 값 표시 (figmaLook.ts) — 지문과 따로 · 서버가 준 것에는 늘, 플러그인이 준 것에는 모양이 바깥 상자와 다를 때만 바깥 상자를 적음
    const look: Look = { ...(m ? { p: 1 } : {}), o: opacity, a: deg }
    if (home && (!m || deg || m.form || m.pts)) look.bb = [e.x - home.x, e.y - home.y, e.w, e.h]
    const [x, y, w, h] = m?.box ?? [e.x, e.y, e.w, e.h]
    const base = { id: sid(e.id), x: x + dx, y: y + dy, opacity, ...(deg ? { angle: radOf(deg) } : {}), ...(e.locked ? { locked: true } : {}) }
    const line = (stroke: string | null | undefined) => {
      if (stroke) { if (m) look.sw = m.sw ?? e.strokeWidth ?? 1; else look.swc = e.strokeWidth ?? 1 }
      if (stroke && m?.dash !== undefined) look.ds = m.dash
      return { strokeWidth: (stroke ? m?.sw : undefined) ?? e.strokeWidth ?? 1, ...(stroke && m?.dash ? { strokeStyle: DASHES[m.dash] } : {}) }
    }
    const marks = () => ({ customData: { fgp: look } })
    let el: Record<string, unknown> | null = null
    const drawn = m?.form === 'draw' ? o.keepDraw?.(e.id) : undefined
    if (drawn) {
      const kx = w / Math.max(1, Number(drawn.width)), ky = h / Math.max(1, Number(drawn.height)), same = Math.abs(kx - 1) * w <= 1 && Math.abs(ky - 1) * h <= 1
      // 보드의 것에서는 점과 그리는 모양만 — 지움 · 판 · 순서 · 표시까지 이어 가면 지웠다가 되살린 것이 지워진 채로 들어옴
      el = { ...penOf(drawn), ...base, isDeleted: false, angle: radOf(deg), width: same ? drawn.width : w, height: same ? drawn.height : h, strokeColor: m!.stroke ?? '#141414', ...line(m!.stroke), ...marks(), ...(same ? {} : { points: (drawn.points as [number, number][]).map(p => [p[0] * kx, p[1] * ky]) }) }
    } else if ((m?.form === 'line' || m?.form === 'arrow' || ((e.kind === 'line' || e.kind === 'arrow') && m)) && m.pts && m.pts.length > 1) {
      const [s0] = m.pts, stroke = m.stroke ?? e.stroke ?? '#141414', kind = m.form === 'line' || m.form === 'arrow' ? m.form : e.kind
      if (m.form) { look.hd = m.heads ? `${m.heads[0] ?? ''}>${m.heads[1] ?? ''}` : kind === 'arrow' ? '>arrow' : '>'; look.rn = m.round ? 1 : 0; look.bg = m.fill ?? 'transparent' }
      el = { ...base, x: s0[0] + dx, y: s0[1] + dy, type: kind, points: m.pts.map(p => [p[0] - s0[0], p[1] - s0[1]]), strokeColor: stroke, ...line(stroke), roughness: 0, backgroundColor: m.fill ?? 'transparent', fillStyle: 'solid', roundness: m.round ? { type: 2 } : null, startArrowhead: m.heads?.[0] ?? null, endArrowhead: m.heads ? m.heads[1] : kind === 'arrow' ? 'arrow' : null, ...marks() }
    } else if (m?.form === 'diamond' || e.kind === 'rect' || e.kind === 'ellipse') {
      const dia = m?.form === 'diamond', stroke = dia ? m.stroke : e.stroke, radius = dia ? m.radius ?? 0 : e.kind === 'rect' ? e.radius ?? 0 : 0
      el = {
        ...base, type: dia ? 'diamond' : e.kind === 'rect' ? 'rectangle' : 'ellipse', width: w, height: h,
        backgroundColor: (dia ? m.fill : e.fill) ?? 'transparent', fillStyle: 'solid',
        strokeColor: stroke ?? 'transparent', ...line(stroke), roughness: 0,
        roundness: radius > 0 ? { type: 3, value: radius } : null, ...marks(),
      }
    } else if (e.kind === 'text') {
      look.ff = figmaFontId(e.font, e.weight)
      if (e.lineHeight) look.lh = e.lineHeight
      const own = o.keepFont?.(e.id)
      el = { ...base, type: 'text', text: e.text ?? '', fontSize: e.fontSize ?? 16, fontFamily: own?.fontFamily ?? look.ff, textAlign: e.align ?? 'left', strokeColor: e.color ?? '#141414', ...(own?.lineHeight ? { lineHeight: own.lineHeight } : e.lineHeight ? { lineHeight: e.lineHeight } : {}), ...marks() }
      textBoxes[base.id] = { x: x + dx, w, align: e.align ?? 'left', ...(own ? { own: true as const } : {}), ...(deg ? { turn: { cx: x + w / 2 + dx, cy: y + h / 2 + dy, deg } } : {}) }
    } else if (e.kind === 'line' || e.kind === 'arrow') {
      el = { ...base, type: e.kind, points: e.points ?? [[0, 0], [e.w, e.h]], strokeColor: e.stroke ?? '#141414', ...line(e.stroke ?? '#141414'), roughness: 0, ...(e.kind === 'arrow' ? { endArrowhead: 'arrow' } : {}), ...marks() }
    } else if (e.kind === 'raster') {
      const img = c.images[e.id]
      if (img) {
        // 연결(다시 맞추기)에서는 그림 내용이 바뀌면 파일 id 도 바뀌게 (같은 id 는 다시 올리지 않음)
        const fileId = `figma-${stamp}-${safe(e.id)}${o.fileTag ? `-${o.fileTag(img.data)}` : ''}`
        files.push({ id: fileId, mimeType: img.mime, dataURL: `data:${img.mime};base64,${img.data}`, created: now + files.length })
        el = { ...base, type: 'image', fileId, width: e.w, height: e.h, customData: { fgp: look, ...(e.sig ? { fgs: e.sig } : {}) } }
      } else if (o.keepFile?.(e.id)) {
        // 실시간 맞추기: 이미 보드에 있는 그림은 다시 받지 않고 그 파일을 그대로 씀
        // 내용 표는 그 파일을 받을 때의 것 그대로 — 새 표를 적으면 못 받은 바뀐 그림을 받은 것으로 알게 됨
        const sig = o.keepSig?.(e.id)
        el = { ...base, type: 'image', fileId: o.keepFile(e.id), width: e.w, height: e.h, customData: { fgp: look, ...(sig ? { fgs: sig } : {}) } }
      } else {
        // 그림을 못 받은 것은 자리만 (점선 상자 + 이름)
        rasterMissing++
        el = { ...base, type: 'rectangle', width: e.w, height: e.h, backgroundColor: 'transparent', strokeColor: '#9c9c9c', strokeStyle: 'dashed', strokeWidth: 1, roughness: 0, customData: { fgp: { ...(m ? { p: 1 } : {}), ...(look.bb ? { bb: look.bb } : {}) } } }
      }
    }
    if (!el) continue
    skeleton.push(el)
    if (e.frame) childrenOf.set(e.frame, [...(childrenOf.get(e.frame) ?? []), el.id as string])
  }
  // 프레임은 맨 뒤에 (자식 id 를 알아야 함)
  for (const f of all.filter(e => e.kind === 'frame')) {
    skeleton.push({ type: 'frame', id: sid(f.id), x: f.x + dx, y: f.y + dy, width: f.w, height: f.h, name: f.name || '피그마 프레임', children: childrenOf.get(f.id) ?? [] })
  }
  return { skeleton, files, count: skeleton.length, rasterMissing, textBoxes }
}

/** 변환된 글 요소를 피그마 상자에 맞춤: 글꼴이 달라 넓어진 글은 상자 폭에 맞게 줄이고(3% 넘게 넓을 때) · 가운데 · 오른쪽 정렬은 상자 안 제자리로 */
export function placeTexts<T extends { id: string; type: string; x: number; width: number }>(els: T[], boxes: Record<string, TextBox>): T[] {
  return els.map(e => {
    const b = e.type === 'text' ? boxes[e.id] : undefined
    if (!b) return e
    let out = e as T & { fontSize?: number; height?: number }
    if (!b.own && b.w > 4 && e.width > b.w * 1.03) {
      const r = b.w / e.width
      out = { ...out, width: b.w, ...(typeof out.fontSize === 'number' ? { fontSize: Math.round(out.fontSize * r * 10) / 10 } : {}), ...(typeof out.height === 'number' ? { height: out.height * r } : {}) }
    }
    const w = out.width
    const x = b.align === 'center' ? b.x + (b.w - w) / 2 : b.align === 'right' ? b.x + b.w - w : out.x
    const t = b.turn, o = out as T & { y?: number; height?: number }
    if (!t || typeof o.y !== 'number' || typeof o.height !== 'number') return { ...out, x }
    // 돌린 글: 피그마 상자 안에서의 자리를 상자의 가운데를 축으로 돌림 (보드는 글 자신의 가운데를 축으로 그리므로)
    const c = Math.cos(t.deg * Math.PI / 180), s = Math.sin(t.deg * Math.PI / 180), ox = x + w / 2 - t.cx, oy = o.y + o.height / 2 - t.cy
    return { ...out, x: t.cx + ox * c - oy * s - w / 2, y: t.cy + ox * s + oy * c - o.height / 2 }
  })
}

/** 여러 번 받은 요소를 하나로 (프레임 3개씩 나눠 받은 것) */
export function mergeContents(parts: FigmaContent[]): FigmaContent {
  return { frames: parts.flatMap(p => p.frames), images: Object.assign({}, ...parts.map(p => p.images)), skipped: parts.reduce((n, p) => n + p.skipped, 0) }
}

/** '모두 불러오기'에 넣을 프레임: 섹션 자체는 빼고(안의 슬라이드를 하나씩) · 200px 보다 작은 조각(버튼 · 아이콘)은 뺌 · 최대 max 개 */
export function pickAllFrames<T extends { id: string; type: string; w: number; h: number }>(frames: T[], max = 30): T[] {
  return frames.filter(f => f.type !== 'SECTION' && (f.w >= 200 || f.h >= 200)).slice(0, max)
}
