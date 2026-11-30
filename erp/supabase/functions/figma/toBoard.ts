// 피그마 요소(flattenFrame) → 화이트보드에 그대로 저장할 요소 (서버에서 바로 넣기 · 2026-11-30 대표 '이 피그마를 우리 화이트보드에 넣어줘')
//  - 화면 쪽(lib/figmaToBoard.ts)은 편집기(Excalidraw)가 뼈대를 채워 주지만, 서버에는 편집기가 없어 요소 칸을 모두 직접 채운다
//  - 글 폭은 잴 수 없어 피그마 글 상자를 그대로 쓴다(자동 폭 끔 · 상자 안 정렬) · 여러 줄로 접힌 글만 어림으로 줄을 나눔
//  - 순수 함수만 (시험 tests/figma-board-import.test.ts)
import { textWidth, wrap } from '../board-mcp/elements.ts'
import type { FlatEl } from './parse.ts'

export interface BoardEl { id: string; type: string; x: number; y: number; width: number; height: number; frameId: string | null; [k: string]: unknown }
export interface BoardFile { id: string; mimeType: string; path: string; created: number }

const safe = (s: string) => s.replace(/[^0-9a-z]/gi, '_')
const op = (v?: number) => (v == null ? 100 : Math.max(5, Math.min(100, Math.round(v))))
/** 요소 · 그림 파일 번호 — 같은 꼬리표(stamp)로 다시 부르면 같은 번호 (두 번 넣지 않게) */
export const elId = (stamp: string, id: string) => `fg-${stamp}-${safe(id)}`
export const fileId = (stamp: string, id: string) => `figma-${stamp}-${safe(id)}`
export const filePath = (board: string, id: string, mime: string) => `${board}/${id.replace(/[^A-Za-z0-9_-]/g, '')}.${mime === 'image/png' ? 'png' : 'jpg'}`
/** 보드 글꼴 번호: 2 Pretendard · 9 굵게 · 7 제목(Gmarket) — lib/boardFonts.ts figmaFontId 와 같게 */
export function fontId(family?: string, weight?: number): number {
  if (/gmarket|g마켓/.test((family ?? '').toLowerCase())) return 7
  return (weight ?? 400) >= 600 ? 9 : 2
}

let seed = 1
const rand = () => (seed = (seed * 48271) % 2147483647)
const base = (id: string, type: string, x: number, y: number, w: number, h: number, frame: string | null, now: number) => ({
  id, type, x, y, width: w, height: h, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid',
  strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 100, groupIds: [] as string[], frameId: frame, index: null,
  roundness: null as null | { type: number }, seed: rand(), version: 1, versionNonce: rand(), isDeleted: false, boundElements: [] as unknown[],
  updated: now, link: null, locked: false,
})

/** 글: 피그마 상자를 그대로 · 접힌 글(상자 높이가 적힌 줄 수보다 큼)만 줄을 나눔 */
export function textLines(text: string, size: number, lineHeight: number, w: number, h: number): string[] {
  const own = text.split('\n')
  const shown = Math.max(1, Math.round(h / (size * lineHeight)))
  if (shown <= own.length) return own
  const wrapped = wrap(text, size, Math.max(size, w))
  return wrapped.length > own.length ? wrapped : own
}

/** 세로로 돌려 쓴 한 줄 글인가 (상자가 한 줄 높이만큼 좁고, 글 길이만큼 길다) */
export function isTurned(text: string, size: number, w: number, h: number): boolean {
  return text.length > 1 && !text.includes('\n') && w <= size * 1.6 && h >= w * 1.8 && h >= textWidth(text, size) * 0.7
}

/**
 * 평평한 요소 → 보드 요소. 좌표는 피그마 절대 좌표에서 (ox, oy)를 뺀 값.
 * has = 그림 파일을 받은 요소 번호. 못 받은 그림은 점선 상자로 자리만.
 * 프레임 하나의 요소는 [안의 것들…, 프레임] 순서(프레임이 뒤).
 */
export function flatToBoard(els: FlatEl[], o: { ox: number; oy: number; stamp: string; now: number; has: (id: string) => boolean }): { elements: BoardEl[]; used: string[]; missing: number } {
  seed = (o.now % 2147483646) + 1
  const out: BoardEl[] = []
  const used: string[] = []
  let missing = 0
  const frames = els.filter(e => e.kind === 'frame')
  for (const e of els) {
    if (e.kind === 'frame') continue
    const x = e.x - o.ox, y = e.y - o.oy
    const frame = e.frame ? elId(o.stamp, e.frame) : null
    const id = elId(o.stamp, e.id)
    if (e.kind === 'rect' || e.kind === 'ellipse') {
      out.push({
        ...base(id, e.kind === 'rect' ? 'rectangle' : 'ellipse', x, y, e.w, e.h, frame, o.now), opacity: op(e.opacity),
        backgroundColor: e.fill ?? 'transparent', strokeColor: e.stroke ?? 'transparent', strokeWidth: e.strokeWidth ?? 1,
        roundness: e.kind === 'rect' && (e.radius ?? 0) > 0 ? { type: 3 } : null,
      })
    } else if (e.kind === 'text') {
      const size = e.fontSize ?? 16, lh = e.lineHeight ?? 1.25, raw = e.text ?? ''
      // 세로로 돌려 쓴 글(치수 숫자 등): 피그마 상자가 글자 한 줄 폭보다 좁고 길다 → 한 줄로 두고 90도 돌려 같은 자리에
      if (isTurned(raw, size, e.w, e.h)) {
        const w = Math.max(e.h, textWidth(raw, size)) + size * 0.4, h = Math.ceil(size * lh)
        out.push({
          ...base(id, 'text', x + e.w / 2 - w / 2, y + e.h / 2 - h / 2, w, h, frame, o.now), angle: (Math.PI * 3) / 2, opacity: op(e.opacity), strokeColor: e.color ?? '#141414',
          text: raw, originalText: raw, fontSize: size, fontFamily: fontId(e.font, e.weight), textAlign: 'center', verticalAlign: 'top',
          containerId: null, autoResize: false, lineHeight: lh,
        })
        continue
      }
      const lines = textLines(raw, size, lh, e.w, e.h)
      // 글꼴이 달라 조금 넓게 그려져도 줄이 넘어가지 않게 상자에 여유(정렬 방향은 지킴)
      const need = Math.max(...lines.map(l => textWidth(l, size)))
      const w = Math.max(e.w, Math.min(need, e.w * 1.25)) + size * 0.4
      const tx = e.align === 'center' ? x - (w - e.w) / 2 : e.align === 'right' ? x - (w - e.w) : x
      out.push({
        ...base(id, 'text', tx, y, w, Math.ceil(lines.length * size * lh), frame, o.now), opacity: op(e.opacity), strokeColor: e.color ?? '#141414',
        text: lines.join('\n'), originalText: raw, fontSize: size, fontFamily: fontId(e.font, e.weight), textAlign: e.align ?? 'left', verticalAlign: 'top',
        containerId: null, autoResize: false, lineHeight: lh,
      })
    } else if (e.kind === 'line' || e.kind === 'arrow') {
      const pts = e.points ?? [[0, 0], [e.w, e.h]]
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
      out.push({
        ...base(id, e.kind, x, y, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), frame, o.now), opacity: op(e.opacity),
        strokeColor: e.stroke ?? '#141414', strokeWidth: e.strokeWidth ?? 1, points: pts, lastCommittedPoint: null,
        startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: e.kind === 'arrow' ? 'arrow' : null, ...(e.kind === 'arrow' ? { elbowed: false } : {}),
      })
    } else if (e.kind === 'raster') {
      if (o.has(e.id)) {
        used.push(e.id)
        out.push({ ...base(id, 'image', x, y, e.w, e.h, frame, o.now), opacity: op(e.opacity), strokeColor: 'transparent', fileId: fileId(o.stamp, e.id), status: 'saved', scale: [1, 1], crop: null })
      } else {
        missing++
        out.push({ ...base(id, 'rectangle', x, y, e.w, e.h, frame, o.now), strokeColor: '#9c9c9c', strokeStyle: 'dashed' })
      }
    }
  }
  for (const f of frames) out.push({ ...base(elId(o.stamp, f.id), 'frame', f.x - o.ox, f.y - o.oy, f.w, f.h, null, o.now), strokeColor: '#bbb', roughness: 1, name: (f.name || '피그마 프레임').slice(0, 60) })
  return { elements: out, used, missing }
}
