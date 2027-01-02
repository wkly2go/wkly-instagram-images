// 피그마 노드 → 서버 함수가 피그마 공개 API 에서 받는 것과 같은 모양(FNode) — 펴는 규칙(flattenFrame)을 그대로 같이 쓰려고
import { expandSections, flattenFrame, framesOf, type FNode } from '../supabase/functions/figma/parse.ts'
import { linkNodes } from '../src/lib/figmaLink.ts'
import type { FlatEl } from '../src/lib/figmaToBoard.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type N = any
const mixed = (v: unknown) => typeof v === 'symbol'
const paints = (v: any) => (Array.isArray(v) ? v.map((p: any) => ({ type: p.type, visible: p.visible, opacity: p.opacity, ...(p.color ? { color: { r: p.color.r, g: p.color.g, b: p.color.b } } : {}) })) : [])
const box = (n: N) => { const b = n.absoluteBoundingBox; return b ? { x: b.x, y: b.y, width: b.width, height: b.height } : null }

export interface Line { list: 'ORDERED' | 'UNORDERED' | 'NONE'; indent: number }
/** 글의 줄마다 목록인지 (보드에는 번호를 글자로 보여 줌) */
export function linesOf(n: N): Line[] | null {
  const segs = n.getStyledTextSegments(['listOptions', 'indentation']) as { start: number; end: number; listOptions: { type: Line['list'] }; indentation: number }[]
  if (!segs.some(s => s.listOptions && s.listOptions.type !== 'NONE')) return null
  let at = 0
  return String(n.characters).split(/\n|\u2029/).map(line => {
    const s = segs.find(g => at >= g.start && at < g.end) || segs[segs.length - 1]
    at += line.length + 1
    return { list: s && s.listOptions ? s.listOptions.type : 'NONE', indent: s ? s.indentation : 0 }
  })
}
export function toRest(n: N): FNode {
  const out: any = { id: n.id, name: n.name, type: n.type, visible: n.visible !== false, absoluteBoundingBox: box(n) }
  if (!out.visible) return out
  if ('opacity' in n) out.opacity = n.opacity
  if (n.type === 'TEXT') {
    const one = mixed(n.fontSize) || mixed(n.fontName) || mixed(n.fills) || mixed(n.lineHeight) || mixed(n.fontWeight)
    const s = one ? n.getStyledTextSegments(['fontSize', 'fontName', 'fontWeight', 'fills', 'lineHeight'])[0] || {} : n
    const lh = s.lineHeight, fs = s.fontSize
    out.characters = n.characters
    out.fills = paints(s.fills)
    out.style = {
      fontSize: fs, fontWeight: s.fontWeight, fontFamily: s.fontName ? s.fontName.family : '', textAlignHorizontal: n.textAlignHorizontal,
      ...(lh && lh.unit === 'PIXELS' ? { lineHeightPx: lh.value } : lh && lh.unit === 'PERCENT' ? { lineHeightPx: lh.value * fs / 100 } : {}),
    }
    const lines = linesOf(n)
    if (lines) { out.lineTypes = lines.map(l => l.list); out.lineIndentations = lines.map(l => l.indent) }
    return out
  }
  if ('fills' in n) out.fills = mixed(n.fills) ? [] : paints(n.fills)
  if ('strokes' in n) { out.strokes = paints(n.strokes); out.strokeWeight = mixed(n.strokeWeight) ? n.strokeTopWeight : n.strokeWeight }
  if ('cornerRadius' in n && !mixed(n.cornerRadius)) out.cornerRadius = n.cornerRadius
  if ('strokeCap' in n && !mixed(n.strokeCap)) out.strokeCap = n.strokeCap
  if ('children' in n) out.children = n.children.map(toRest)
  return out
}
export function readFrame(n: N): { id: string; els: FlatEl[]; truncated: boolean } {
  const r = flattenFrame(toRest(n))
  return { id: n.id, els: r.els as FlatEl[], truncated: r.truncated }
}
/** 이 연결의 프레임 (서버 · 화면과 같은 규칙: 페이지 이름 또는 골라 둔 프레임) */
export async function scopeOf(figma: N, want: { page: string | null; nodes: { id: string; name: string }[] }): Promise<{ page: N | null; frames: { id: string; name: string }[] }> {
  const pages: N[] = figma.root.children
  const shallow = (n: N, deep = false): any => ({ id: n.id, name: n.name, type: n.type, absoluteBoundingBox: box(n), ...(deep && 'children' in n ? { children: n.children.map((c: N) => shallow(c)) } : {}) })
  const look = async (list: N[]) => {
    const kids: Record<string, any> = {}, docs: any[] = []
    for (const p of list) {
      await p.loadAsync()
      docs.push({ name: p.name, children: p.children.map((c: N) => { const s = shallow(c); if (c.type === 'SECTION') kids[c.id] = shallow(c, true); return s }) })
    }
    return linkNodes(expandSections(framesOf({ children: docs } as any), kids), want).nodes.map(f => ({ id: f.id, name: f.name }))
  }
  const top = want.page ? want.page.split(' › ')[0] : null
  let on = top ? pages.filter(p => p.name.slice(0, 80) === top || want.page!.slice(0, 80) === p.name.slice(0, 80)) : []
  if (!on.length) {
    // 페이지 이름이 바뀌었거나 프레임만 이은 연결: 적어 둔 프레임이 든 페이지
    for (const n of want.nodes) { let c: N = await figma.getNodeByIdAsync(n.id); while (c && c.type !== 'PAGE') c = c.parent; if (c) { on = [c]; break } }
  }
  if (!on.length) return { page: null, frames: [] }
  const frames = await look(on.slice(0, 1))
  return { page: on[0], frames }
}
