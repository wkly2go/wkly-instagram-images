// 화이트보드 페이지 · 슬라이드 (2026-11-28 대표 지시 '작업공간에 프린트가능한 페이지를 기본 제공하고, 쉽게 슬라이드를 만들 수 있게')
//  - 페이지 = Excalidraw 프레임. PDF · PPT 내보내기가 프레임마다 한 쪽이므로, 정해진 크기의 프레임을 한 번에 놓아 준다
//  - 순수 규칙 (시험 tests/board-pages.test.ts)
export type PageKind = 'slide' | 'a4l' | 'a4p'
export const PAGE_SIZES: Record<PageKind, { w: number; h: number; label: string; name: string }> = {
  slide: { w: 1920, h: 1080, label: '슬라이드 16:9', name: '슬라이드' },
  a4l: { w: 1123, h: 794, label: 'A4 가로', name: 'A4' },
  a4p: { w: 794, h: 1123, label: 'A4 세로', name: 'A4' },
}
export const PAGE_GAP = 120
/** 한 줄에 놓는 페이지 수 (넘으면 아랫줄로) */
export const PAGE_ROW = 5

export interface PageBox { id: string; x: number; y: number; width: number; height: number; name?: string | null; type: string; isDeleted?: boolean; frameId?: string | null; customData?: Record<string, unknown> | null }

/** 페이지 목록: 위 → 아래, 왼쪽 → 오른쪽 (PDF · PPT 쪽 순서와 같음) */
export function pageList<T extends PageBox>(els: readonly T[]): T[] {
  // 섹션(색 구역)은 페이지가 아님 — PDF · PPT 한 장으로 세지 않는다
  return els.filter(e => !e.isDeleted && (e.type === 'frame' || e.type === 'magicframe') && !e.customData?.section).sort((a, b) => a.y - b.y || a.x - b.x)
}

type Box = { x: number; y: number; width: number; height: number }
const isFrame = (e: PageBox) => e.type === 'frame' || e.type === 'magicframe'
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** 새 페이지가 덮으면 안 되는 것: 지우지 않은 맨 위 요소 (프레임 안에 든 것은 그 프레임이 대신함 · 섹션은 바탕 구역이라 제외) */
export function pageBlocks(els: readonly PageBox[]): PageBox[] {
  return els.filter(e => !e.isDeleted && !e.frameId && !(isFrame(e) && e.customData?.section))
}

/** 새 페이지를 놓을 자리: 마지막 페이지 오른쪽 · 한 줄이 차면 그 줄 아래 첫 칸 · 페이지가 없으면 다른 요소 오른쪽(없으면 0,0)
 *  그 자리에 이미 무언가 있으면(손으로 그린 프레임이 '마지막 페이지'가 된 경우 등) 겹치지 않게 페이지들 아래 → 모든 요소 아래 순으로 옮김 */
export function nextPagePlace(els: readonly PageBox[], kind: PageKind): { x: number; y: number; width: number; height: number; name: string } {
  const size = PAGE_SIZES[kind]
  const pages = pageList(els)
  const name = `${size.name} ${pages.length + 1}`
  const at = (x: number, y: number) => ({ x: Math.round(x), y: Math.round(y), width: size.w, height: size.h, name })
  if (!pages.length) {
    const live = els.filter(e => !e.isDeleted)
    if (!live.length) return at(0, 0)
    return at(Math.max(...live.map(e => e.x + e.width)) + PAGE_GAP, Math.min(...live.map(e => e.y)))
  }
  const last = pages[pages.length - 1]
  const row = pages.filter(p => Math.abs(p.y - last.y) < 1)
  const first = row.length >= PAGE_ROW
    ? at(Math.min(...row.map(p => p.x)), Math.max(...row.map(p => p.y + p.height)) + PAGE_GAP)
    : at(Math.max(...row.map(p => p.x + p.width)) + PAGE_GAP, last.y)
  const blocks = pageBlocks(els)
  const free = (c: Box) => !blocks.some(b => overlaps(c, b))
  if (free(first)) return first
  const left = Math.min(...pages.map(p => p.x))
  const under = at(left, Math.max(...pages.map(p => p.y + p.height)) + PAGE_GAP)
  if (free(under)) return under
  return at(left, Math.max(...blocks.map(b => b.y + b.height)) + PAGE_GAP)
}

/** 보드를 열 때 맞춰 보여 줄 페이지: 전체가 가장 작은 배율(10%)로도 한 화면에 안 들어오면 첫 페이지 id, 들어오면 null(전체 맞춤)
 *  — 전체 맞춤은 배율이 10% 에서 멈춘 채 가운데 어딘가를 보여 줘서, 휴대폰 · 슬라이드가 많은 보드에서 첫 장이 잘리거나 안 보였음 */
export function openTarget(els: readonly PageBox[], view: { width: number; height: number }, minZoom = 0.1): string | null {
  const live = els.filter(e => !e.isDeleted)
  const pages = pageList(live)
  if (!pages.length || !(view.width > 0 && view.height > 0)) return null
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const e of live) { x0 = Math.min(x0, e.x); y0 = Math.min(y0, e.y); x1 = Math.max(x1, e.x + e.width); y1 = Math.max(y1, e.y + e.height) }
  return (x1 - x0) * minZoom > view.width || (y1 - y0) * minZoom > view.height ? pages[0].id : null
}

/** 상자 하나를 화면에 꼭 맞게 보는 배율 · 스크롤 (화면 자리 = (요소 자리 + 스크롤) × 배율)
 *  — Excalidraw 의 맞춤은 배율을 10% 단위로 내려 잡아서(0.19 → 0.1) 좁은 화면에서는 슬라이드가 반쪽 크기로 보였음 */
export function fitView(box: { x: number; y: number; width: number; height: number }, view: { width: number; height: number }, pad = 0.94, min = 0.1, max = 30): { zoom: number; scrollX: number; scrollY: number } {
  const zoom = Math.min(max, Math.max(min, Math.min(view.width / Math.max(1, box.width), view.height / Math.max(1, box.height)) * pad))
  return { zoom, scrollX: view.width / (2 * zoom) - (box.x + box.width / 2), scrollY: view.height / (2 * zoom) - (box.y + box.height / 2) }
}

/** 목록에 보일 이름 */
export const pageLabel = (p: PageBox, i: number) => (p.name && p.name.trim() ? p.name.trim().slice(0, 24) : `페이지 ${i + 1}`)

/** 열자마자 맞춘 뒤의 화면 상태 */
export type FitSeen = { width: number; height: number; zoom: number; scrollX: number; scrollY: number; busy?: boolean }
/** 맞춘 뒤 옆 칸이 열려 판의 폭이 달라지면 다시 맞출지: 사람이 이미 움직였거나 무엇을 고르고 있으면 그만('stop') */
export function refit(was: FitSeen, now: FitSeen): 'fit' | 'keep' | 'stop' {
  if (now.busy || Math.abs(now.zoom - was.zoom) > 1e-6 || Math.abs(now.scrollX - was.scrollX) > 0.5 || Math.abs(now.scrollY - was.scrollY) > 0.5) return 'stop'
  return Math.abs(now.width - was.width) > 1 ? 'fit' : 'keep'
}
