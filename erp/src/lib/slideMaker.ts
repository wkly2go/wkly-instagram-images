// 화이트보드 슬라이드 만들기 (2026-12-11 대표 '화이트보드에 회의 기록을 할 수 있게 어떤 파일도 넣으면 슬라이드 형태로 페이지가 구분 되도록 ·
//  텍스트 입력을 쉽게 할 수 있도록 슬라이드 페이지 삽입 세팅 · ppt 와 같은 기능')
//  - 슬라이드 틀(레이아웃): 회의록 · 제목 · 제목 + 본문 · 두 칸 · 사진 + 설명 · 빈 슬라이드 → 글 상자가 미리 놓인 프레임
//  - 개요(글)로 여러 장: 빈 줄 · '#' 줄마다 한 장, 첫 줄 = 제목, 나머지 = 본문 (넘치면 다음 장 '(계속)')
//  - 파일 글 → 슬라이드: 문서 글을 본문 장으로 나눔
//  - 슬라이드 복제 · 순서 바꾸기 (프레임 + 안의 것을 함께)
//  - 순수 함수 (시험 tests/slide-maker.test.ts) · 배치는 figmaToSkeleton 이 읽는 평평한 요소(FlatEl)
import type { FigmaContent, FlatEl } from './figmaToBoard.ts'
import { PAGE_GAP, PAGE_ROW, PAGE_SIZES, nextPagePlace, pageList, type PageBox, type PageKind } from './boardPages.ts'

export type SlideLayout = 'meeting' | 'title' | 'titleBody' | 'twoCol' | 'imageText' | 'blank'
export const SLIDE_LAYOUTS: { id: SlideLayout; name: string; hint: string }[] = [
  { id: 'meeting', name: '회의록', hint: '일시 · 참석자 · 안건 · 결정 · 할 일' },
  { id: 'titleBody', name: '제목 + 본문', hint: '제목 한 줄 · 글머리 본문' },
  { id: 'title', name: '제목', hint: '가운데 큰 제목 · 부제' },
  { id: 'twoCol', name: '두 칸', hint: '제목 · 왼쪽 · 오른쪽 본문' },
  { id: 'imageText', name: '사진 + 설명', hint: '왼쪽 사진 자리 · 오른쪽 설명' },
  { id: 'blank', name: '빈 슬라이드', hint: '아무것도 없는 페이지' },
]

export interface SlideFields {
  title?: string
  subtitle?: string
  body?: string
  left?: string
  right?: string
  /** 회의록 */
  when?: string
  where?: string
  who?: string
  agenda?: string
  decisions?: string
  todos?: string
}
export interface SlideSpec { layout: SlideLayout; fields: SlideFields }

const INK = '#141414', SUB = '#6b7079', LINE = '#c9cdd4', PANEL = '#f4f4f2'

/** 글자 폭 어림 (보드 글꼴 Pretendard 기준): 한글 · 전각 ≈ 0.95em · 영문 · 숫자 ≈ 0.56em · 빈칸 0.3em */
export function textWidth(s: string, fontSize: number): number {
  let w = 0
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0
    w += ch === ' ' ? 0.3 : c > 0x2e80 ? 0.95 : /[A-Z@#%&MW]/.test(ch) ? 0.68 : 0.56
  }
  return w * fontSize
}

/** 폭에 맞춰 줄 바꿈 (낱말 단위 · 긴 낱말은 글자 단위). 글머리 줄의 이어지는 줄은 들여씀 */
export function wrapText(text: string, maxW: number, fontSize: number): string[] {
  const out: string[] = []
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.replace(/\t/g, '  ').trimEnd()
    if (!line) { out.push(''); continue }
    const bullet = /^(\s*(?:[·•\-*]|\d+[.)])\s+)/.exec(line)?.[1] ?? ''
    const indent = bullet ? ' '.repeat(Math.min(6, bullet.length + 1)) : ''
    let cur = ''
    const push = () => { out.push(cur); cur = indent }
    for (const word of line.split(/(\s+)/)) {
      if (!word) continue
      if (textWidth(cur + word, fontSize) <= maxW) { cur += word; continue }
      if (cur.trim() && !/^\s+$/.test(word)) { push(); if (textWidth(cur + word, fontSize) <= maxW) { cur += word; continue } }
      if (/^\s+$/.test(word)) continue
      for (const ch of word) {
        if (textWidth(cur + ch, fontSize) > maxW && cur.trim()) push()
        cur += ch
      }
    }
    if (cur.trim()) out.push(cur)
  }
  // 끝의 빈 줄 정리
  while (out.length && !out[out.length - 1].trim()) out.pop()
  return out
}

/** 글머리 붙이기: 비어 있지 않은 줄 앞에 '· ' (이미 글머리 · 번호가 있으면 그대로) */
export const bulletize = (text: string) => text.split('\n').map(l => (!l.trim() || /^\s*(?:[·•\-*]|\d+[.)])\s/.test(l) ? l : `· ${l.trim()}`)).join('\n')

const today = () => {
  const d = new Date(Date.now() + 9 * 3600_000)
  return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`
}

/** 빈 칸 기본 글 (지우고 바로 쓰게) */
export const PLACEHOLDER = {
  title: '제목을 입력하세요',
  body: '· 내용을 입력하세요',
  agenda: '· 안건',
  decisions: '· 결정한 것',
  todos: '· 할 일 — 담당 · 기한',
}

/** 슬라이드 한 장 요소: 프레임(box) 안에 글 상자들. 좌표는 보드 절대 좌표 */
export function layoutSlide(spec: SlideSpec, box: { x: number; y: number; w: number; h: number }, name: string, id: string): FlatEl[] {
  const { x, y, w, h } = box
  const s = h / 1080 // 1080 높이 기준 크기
  const pad = Math.round(Math.min(w, h) * 0.08)
  const f = spec.fields
  const els: FlatEl[] = []
  let n = 0
  const text = (t: string, tx: number, ty: number, tw: number, fs: number, opt: Partial<FlatEl> = {}) => {
    const lines = wrapText(t, tw, fs)
    if (!lines.length) return 0
    const lh = 1.35
    els.push({ id: `${id}-t${++n}`, kind: 'text', x: Math.round(tx), y: Math.round(ty), w: Math.round(tw), h: Math.round(lines.length * fs * lh), text: lines.join('\n'), fontSize: Math.round(fs), lineHeight: lh, color: INK, frame: id, ...opt })
    return lines.length * fs * lh
  }
  const rect = (rx: number, ry: number, rw: number, rh: number, opt: Partial<FlatEl> = {}) => {
    els.push({ id: `${id}-r${++n}`, kind: 'rect', x: Math.round(rx), y: Math.round(ry), w: Math.round(rw), h: Math.round(rh), fill: PANEL, stroke: 'transparent', frame: id, ...opt })
  }
  const titleFs = Math.round(64 * s), bodyFs = Math.round(34 * s), subFs = Math.round(28 * s)
  const title = (f.title ?? '').trim() || PLACEHOLDER.title
  const cw = w - pad * 2
  switch (spec.layout) {
    case 'blank':
      break
    case 'title': {
      const tfs = Math.round(96 * s)
      const th = wrapText(title, cw, tfs).length * tfs * 1.35
      text(title, x + pad, y + h / 2 - th / 2 - 30 * s, cw, tfs, { weight: 700, align: 'center' })
      const sub = (f.subtitle ?? '').trim() || today()
      text(sub, x + pad, y + h / 2 + th / 2 + 10 * s, cw, Math.round(36 * s), { align: 'center', color: SUB })
      break
    }
    case 'titleBody': {
      const th = text(title, x + pad, y + pad, cw, titleFs, { weight: 700 })
      rect(x + pad, y + pad + th + 20 * s, cw, Math.max(2, 3 * s), { fill: INK })
      text(bulletize((f.body ?? '').trim()) || PLACEHOLDER.body, x + pad, y + pad + th + 60 * s, cw, bodyFs)
      break
    }
    case 'twoCol': {
      const th = text(title, x + pad, y + pad, cw, titleFs, { weight: 700 })
      const top = y + pad + th + 50 * s, gap = 60 * s, colW = (cw - gap) / 2
      text(bulletize((f.left ?? '').trim()) || PLACEHOLDER.body, x + pad, top, colW, bodyFs)
      rect(x + pad + colW + gap / 2 - 1, top, 2, h - (top - y) - pad, { fill: LINE })
      text(bulletize((f.right ?? '').trim()) || PLACEHOLDER.body, x + pad + colW + gap, top, colW, bodyFs)
      break
    }
    case 'imageText': {
      const th = text(title, x + pad, y + pad, cw, titleFs, { weight: 700 })
      const top = y + pad + th + 50 * s, imgW = cw * 0.55, imgH = h - (top - y) - pad
      rect(x + pad, top, imgW, imgH, { fill: 'transparent', stroke: '#9c9c9c', strokeWidth: 2 })
      text('사진을 여기에 끌어다 놓으세요', x + pad, top + imgH / 2 - subFs, imgW, subFs, { align: 'center', color: SUB })
      text(bulletize((f.body ?? '').trim()) || PLACEHOLDER.body, x + pad + imgW + 50 * s, top, cw - imgW - 50 * s, bodyFs)
      break
    }
    case 'meeting': {
      const t = (f.title ?? '').trim() ? `회의록 · ${f.title!.trim()}` : '회의록'
      const th = text(t, x + pad, y + pad, cw, titleFs, { weight: 700 })
      const meta = [`일시  ${(f.when ?? '').trim() || today()}`, `장소  ${(f.where ?? '').trim() || '—'}`, `참석  ${(f.who ?? '').trim() || '—'}`].join('     ')
      const mh = text(meta, x + pad, y + pad + th + 14 * s, cw, subFs, { color: SUB })
      const top = y + pad + th + mh + 46 * s
      rect(x + pad, top - 22 * s, cw, Math.max(2, 3 * s), { fill: INK })
      const gap = 40 * s, colW = (cw - gap) / 2
      const bottom = y + h - pad
      const todoH = (bottom - top) * 0.36
      const upH = bottom - top - todoH - gap
      const panel = (label: string, body: string, px: number, py: number, pw: number, ph: number) => {
        rect(px, py, pw, ph)
        const lh = text(label, px + 28 * s, py + 22 * s, pw - 56 * s, Math.round(30 * s), { weight: 700 })
        text(body, px + 28 * s, py + 22 * s + lh + 10 * s, pw - 56 * s, Math.round(30 * s))
      }
      panel('안건 · 논의', bulletize((f.agenda ?? '').trim()) || PLACEHOLDER.agenda, x + pad, top, colW, upH)
      panel('결정 사항', bulletize((f.decisions ?? '').trim()) || PLACEHOLDER.decisions, x + pad + colW + gap, top, colW, upH)
      panel('할 일 (담당 · 기한)', bulletize((f.todos ?? '').trim()) || PLACEHOLDER.todos, x + pad, top + upH + gap, cw, todoH)
      break
    }
  }
  els.push({ id, kind: 'frame', x, y, w, h, name })
  return els
}

/** 본문이 한 장에 들어가는 줄 수 (제목 + 본문 틀 · 16:9 기준) */
export function bodyLinesPerSlide(kind: PageKind = 'slide') {
  const { w, h } = PAGE_SIZES[kind]
  const s = h / 1080, pad = Math.min(w, h) * 0.08
  const usable = h - pad * 2 - (64 * s * 1.35 + 60 * s)
  return Math.max(4, Math.floor(usable / (34 * s * 1.35)))
}

/** 긴 본문을 여러 장으로: 폭에 맞춰 줄을 바꾼 뒤 perSlide 줄씩. 둘째 장부터 제목 끝에 '(계속)' */
export function splitBody(title: string, body: string, kind: PageKind = 'slide'): SlideSpec[] {
  const { w, h } = PAGE_SIZES[kind]
  const s = h / 1080, pad = Math.min(w, h) * 0.08
  const lines = wrapText(bulletize(body.trim()), w - pad * 2, Math.round(34 * s))
  const per = bodyLinesPerSlide(kind)
  if (!lines.length) return [{ layout: 'titleBody', fields: { title, body: '' } }]
  const out: SlideSpec[] = []
  for (let i = 0; i < lines.length; i += per) {
    const chunk = lines.slice(i, i + per)
    while (chunk.length && !chunk[0].trim()) chunk.shift()
    if (!chunk.length) continue
    out.push({ layout: 'titleBody', fields: { title: out.length ? `${title} (계속)` : title, body: chunk.join('\n') } })
  }
  return out
}

/** 개요 글 → 여러 장: '#'(또는 '##') 줄이나 빈 줄 두 개로 장을 나눔 · 첫 줄 = 제목 · 나머지 = 본문 · 넘치면 '(계속)' */
export function outlineToSlides(text: string, kind: PageKind = 'slide'): SlideSpec[] {
  const src = text.replace(/\r/g, '').trim()
  if (!src) return []
  const blocks: string[] = []
  const hasHeads = /^#{1,3}\s+\S/m.test(src)
  if (hasHeads) {
    let cur: string[] = []
    for (const l of src.split('\n')) {
      if (/^#{1,3}\s+\S/.test(l) && cur.some(x => x.trim())) { blocks.push(cur.join('\n')); cur = [] }
      cur.push(l)
    }
    if (cur.some(x => x.trim())) blocks.push(cur.join('\n'))
  } else {
    blocks.push(...src.split(/\n\s*\n/).filter(b => b.trim()))
  }
  return blocks.flatMap(b => {
    const lines = b.trim().split('\n')
    const title = lines[0].replace(/^#{1,3}\s+/, '').trim()
    const body = lines.slice(1).join('\n').trim()
    return body ? splitBody(title, body, kind) : [{ layout: 'title' as const, fields: { title, subtitle: ' ' } }]
  })
}

/** 문서 글 → 슬라이드: 첫 장은 파일 이름 제목 장, 나머지는 문단을 이어 본문 장으로 */
export function documentToSlides(name: string, text: string, kind: PageKind = 'slide'): SlideSpec[] {
  const clean = text.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  const head: SlideSpec = { layout: 'title', fields: { title: name, subtitle: today() } }
  if (!clean) return [head, { layout: 'titleBody', fields: { title: name, body: '(글을 찾지 못했습니다)' } }]
  // 문단 사이 빈 줄은 한 줄로 · 줄 앞 글머리는 그대로
  const body = clean.split('\n').map(l => l.trim()).join('\n')
  return [head, ...splitBody(name, body, kind).map(s => ({ ...s, fields: { ...s.fields, body: s.fields.body?.split('\n').map(l => l.replace(/^· /, '')).join('\n') } }))]
}

/** 여러 장을 지금 페이지 뒤에 이어 놓을 자리 (nextPagePlace 를 한 장씩) */
export function placeSlides(existing: readonly PageBox[], count: number, kind: PageKind): { x: number; y: number; width: number; height: number; name: string }[] {
  const boxes: PageBox[] = [...existing]
  const out = []
  for (let i = 0; i < count; i++) {
    const p = nextPagePlace(boxes, kind)
    const name = `슬라이드 ${pageList(boxes).length + 1}`
    out.push({ ...p, name })
    boxes.push({ id: `__new${i}`, type: 'frame', x: p.x, y: p.y, width: p.width, height: p.height })
  }
  return out
}

/** 슬라이드 여러 장 → 보드에 붙일 내용 (figmaToSkeleton 이 읽음) */
export function slidesToContent(specs: SlideSpec[], existing: readonly PageBox[], kind: PageKind, stamp = Date.now().toString(36), names?: (i: number) => string | undefined): FigmaContent {
  const places = placeSlides(existing, specs.length, kind)
  return {
    frames: specs.map((sp, i) => {
      const p = places[i]
      const id = `sl-${stamp}-${i}`
      return { id, els: layoutSlide(sp, { x: p.x, y: p.y, w: p.width, h: p.height }, names?.(i) ?? p.name, id), truncated: false }
    }),
    images: {},
    skipped: 0,
  }
}

/** 사진 한 장 슬라이드: 프레임 안에 비율 그대로 가운데 · 아래에 파일 이름 */
export function imageSlide(img: { w: number; h: number; mime: string; data: string }, label: string, place: { x: number; y: number; width: number; height: number; name: string }, id: string): FigmaContent['frames'][number] & { image: [string, { mime: string; data: string }] } {
  const { x, y, width: W, height: H } = place
  const pad = Math.round(Math.min(W, H) * 0.05), capFs = Math.round(26 * H / 1080)
  const boxW = W - pad * 2, boxH = H - pad * 2 - capFs * 2
  const r = Math.min(boxW / Math.max(1, img.w), boxH / Math.max(1, img.h))
  const iw = Math.round(img.w * r), ih = Math.round(img.h * r)
  const iid = `${id}-img`
  const els: FlatEl[] = [
    { id: iid, kind: 'raster', x: Math.round(x + (W - iw) / 2), y: Math.round(y + pad + (boxH - ih) / 2), w: iw, h: ih, frame: id },
    { id: `${id}-cap`, kind: 'text', x: x + pad, y: Math.round(y + H - pad - capFs * 1.35), w: boxW, h: Math.round(capFs * 1.35), text: label, fontSize: capFs, color: SUB, align: 'center', frame: id },
    { id, kind: 'frame', x, y, w: W, h: H, name: place.name },
  ]
  return { id, els, truncated: false, image: [iid, { mime: img.mime, data: img.data }] }
}

// ── 슬라이드 복제 · 순서 (PPT 처럼) ──
export interface SEl { id: string; type?: string; x: number; y: number; width: number; height: number; version: number; versionNonce: number; seed?: number; isDeleted?: boolean; frameId?: string | null; containerId?: string | null; groupIds?: readonly string[]; boundElements?: readonly { id: string; type: string }[] | null; startBinding?: { elementId: string } | null; endBinding?: { elementId: string } | null; name?: string | null; customData?: Record<string, unknown> | null; index?: string | null; [k: string]: unknown }

const isPage = (e: SEl) => !e.isDeleted && (e.type === 'frame' || e.type === 'magicframe') && !e.customData?.section
const rnd = () => Math.floor(Math.random() * 2_000_000_000) + 1
const touch = <T extends SEl>(e: T, patch: Partial<SEl>, now: number): T => ({ ...e, ...patch, version: (e.version ?? 1) + 1, versionNonce: rnd(), updated: now })

/** 슬라이드 한 장(프레임 + 안의 것)을 복사해 (dx, dy) 만큼 옮긴 새 요소들. 서로 가리키는 id(글 상자 · 묶음 · 화살표 연결)도 새 id 로 */
export function cloneSlide<T extends SEl>(els: readonly T[], frameId: string, dx: number, dy: number, newId: () => string, name?: string, now = Date.now()): T[] {
  const frame = els.find(e => e.id === frameId && isPage(e))
  if (!frame) return []
  const inside = els.filter(e => !e.isDeleted && e.frameId === frameId)
  const map = new Map<string, string>([[frame.id, newId()], ...inside.map(e => [e.id, newId()] as [string, string])])
  const groups = new Map<string, string>()
  const g = (id: string) => { if (!groups.has(id)) groups.set(id, newId()); return groups.get(id)! }
  const re = (id: string | null | undefined) => (id ? map.get(id) ?? id : id ?? null)
  const copy = (e: T): T => ({
    ...e,
    id: map.get(e.id)!,
    x: e.x + dx, y: e.y + dy,
    version: 1, versionNonce: rnd(), seed: rnd(), updated: now, index: null,
    ...(e.frameId ? { frameId: re(e.frameId) } : {}),
    ...(e.containerId ? { containerId: re(e.containerId) } : {}),
    ...(e.groupIds ? { groupIds: e.groupIds.map(g) } : {}),
    ...(e.boundElements ? { boundElements: e.boundElements.filter(b => map.has(b.id)).map(b => ({ ...b, id: map.get(b.id)! })) } : {}),
    ...(e.startBinding ? { startBinding: map.has(e.startBinding.elementId) ? { ...e.startBinding, elementId: map.get(e.startBinding.elementId)! } : null } : {}),
    ...(e.endBinding ? { endBinding: map.has(e.endBinding.elementId) ? { ...e.endBinding, elementId: map.get(e.endBinding.elementId)! } : null } : {}),
  })
  // 프레임은 맨 뒤 (Excalidraw 는 프레임 안 요소가 프레임보다 앞에 와야 함)
  return [...inside.map(copy), { ...copy(frame), ...(name ? { name } : {}) }]
}

/** 슬라이드 순서를 order(프레임 id) 대로: 지금 자리 칸(줄 perRow 장 · gap)에 다시 놓음 · 안의 것도 함께 옮김. 바뀐 게 없으면 받은 배열 그대로 */
export function arrangeSlides<T extends SEl>(els: readonly T[], order: readonly string[], perRow = PAGE_ROW, gap = PAGE_GAP, now = Date.now()): readonly T[] {
  const pages = (els.filter(isPage) as T[]).sort((a, b) => a.y - b.y || a.x - b.x)
  if (pages.length < 2) return els
  const byId = new Map(pages.map(p => [p.id, p]))
  const seq = [...order.filter(id => byId.has(id)), ...pages.map(p => p.id).filter(id => !order.includes(id))].map(id => byId.get(id)!)
  const x0 = Math.min(...pages.map(p => p.x)), y0 = Math.min(...pages.map(p => p.y))
  const move = new Map<string, { dx: number; dy: number }>()
  let y = y0
  for (let i = 0; i < seq.length; i += perRow) {
    const row = seq.slice(i, i + perRow)
    let x = x0
    for (const p of row) {
      const dx = x - p.x, dy = y - p.y
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) move.set(p.id, { dx, dy })
      x += p.width + gap
    }
    y += Math.max(...row.map(p => p.height)) + gap
  }
  if (!move.size) return els
  return els.map(e => {
    const m = move.get(e.id) ?? (e.frameId ? move.get(e.frameId) : undefined)
    return m && !e.isDeleted ? touch(e, { x: e.x + m.dx, y: e.y + m.dy }, now) : e
  })
}

/** 순서 목록에서 한 장을 한 칸 앞(-1) · 뒤(+1)로 */
export function shiftOrder(ids: readonly string[], id: string, by: -1 | 1): string[] {
  const i = ids.indexOf(id), j = i + by
  if (i < 0 || j < 0 || j >= ids.length) return [...ids]
  const out = [...ids];
  [out[i], out[j]] = [out[j], out[i]]
  return out
}

/** 한 장을 at 자리 뒤로 (at = -1 이면 맨 앞) */
export function moveAfter(ids: readonly string[], id: string, after: string | null): string[] {
  const rest = ids.filter(x => x !== id)
  const k = after ? rest.indexOf(after) + 1 : 0
  return [...rest.slice(0, k), id, ...rest.slice(k)]
}

/** 슬라이드 지우기: 프레임과 안의 것을 지운 표시 */
export function removeSlide<T extends SEl>(els: readonly T[], frameId: string, now = Date.now()): T[] {
  return els.map(e => (!e.isDeleted && (e.id === frameId || e.frameId === frameId) ? touch(e, { isDeleted: true }, now) : e))
}
