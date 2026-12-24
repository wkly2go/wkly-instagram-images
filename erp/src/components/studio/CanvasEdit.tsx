// 화면에서 바로 고치기 (2026-12-23 대표 '켄바와 같은 기능의 컨텐츠 제작소를 만들어' · 12-24 '켄바처럼 완벽하게'): 누르면 고르고, 끌면 옮기고, 두 번 누르면 글을 고치거나 사진을 자름
//  - 그림은 완성본과 같은 코드(PageCanvas)가 그리고, 여기서는 그 위에 고른 테 · 손잡이 · 맞춤선만 얹음
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { touching } from '../../lib/studio/arrange'
import { layersOf } from '../../lib/studio/classic'
import { FAMILY, fontsIn, loadFonts, textHeight } from '../../lib/studio/brush'
import { around, hit, moved, resized, sizeOf, snap, textOf, typedOf, withFree, withGroup, type Box, type Handle, type Layer } from '../../lib/studio/layers'
import { classicPreview } from '../../lib/studio/classicModel'
import type { Adjust, SeriesKey, StudioDoc } from '../../lib/studio/model'
import { loadArt, type Pictures } from '../../lib/studio/pictures'
import { board, carrying, MARK, type Acts, type Carry, type Placed } from './desk/acts'
import { CropView } from './desk/CropView'
import { PageCanvas } from './PageCanvas'

/** 이 장의 요소. 글꼴을 받기 전에는 자리를 알 수 없어 빈 목록 */
export function useLayers(series: SeriesKey, doc: StudioDoc, page: number): Layer[] {
  const [ready, setReady] = useState(false), set = !!doc.classic && (doc.size === 'a4' ? 'deck' : 'feed')
  useEffect(() => { let live = true; loadArt(doc).then(() => { if (live) setReady(true) }).catch(() => undefined); return () => { live = false } }, [set]) // eslint-disable-line react-hooks/exhaustive-deps
  return useMemo(() => (ready && doc.classic && doc.pages[page] ? layersOf(series, doc, page) : []), [ready, series, doc, page])
}
/** 고른 글꼴을 받으면 바뀌는 수 (받기 전에 잰 글 높이를 다시 재게) */
export function useFonts(doc: StudioDoc): number {
  const [tick, setTick] = useState(0), need = fontsIn(doc).join()
  useEffect(() => { let live = true; if (need) loadFonts(need.split(',') as Parameters<typeof loadFonts>[0]).then(() => { if (live) setTick(t => t + 1) }).catch(() => undefined); return () => { live = false } }, [need])
  return tick
}
/** 글 상자의 높이를 글에 맞춘 자리 */
export const boxOf = (l: Layer, d: StudioDoc, n: number): Box => ({ x: l.x, y: l.y, w: l.w, h: l.t === 'text' ? textHeight(l, d, n) : l.h })
export const placedOf = (list: Layer[], d: StudioDoc, n: number): Placed[] => list.map(l => ({ ...boxOf(l, d, n), id: l.id, r: l.r, lock: l.lock, k: l.k }))

const HANDLES: Record<Handle, [number, number]> = { nw: [0, 0], ne: [1, 0], sw: [0, 1], se: [1, 1], n: [0.5, 0], s: [0.5, 1], w: [0, 0.5], e: [1, 0.5] }
type Drag = { kind: 'move' | 'size' | 'turn'; at?: Handle; ids: string[]; from: Layer[]; box: Box; others: Box[]; x: number; y: number; /** 처음 누른 화면 자리 (고르면서 도구 줄이 늘어 그림이 밀려도 안 튀게) */ cx: number; cy: number; on: boolean; /** 끌지 않고 뗐을 때 고를 것 */ tap?: string[] }

export function CanvasEdit({ series, doc, pics, page, layers, picked, width, tick, acts, crop, onCrop, onPick, onChange, onType, onAdjust, onUndo, onRedo, onPoint, onMenu, onDropped, onPasteFile, onPasteText, locked, label }: {
  series: SeriesKey; doc: StudioDoc; pics: Pictures; page: number; layers: Layer[]; picked: string[]
  /** 화면에 보일 너비 (px) */ width: number; tick: number; acts: Acts
  /** 자르는 중인 사진 요소 */ crop: string | null; onCrop: (id: string | null) => void
  onPick: (ids: string[]) => void
  onChange: (list: Layer[], tag?: string) => void
  onType: (id: string, value: string) => void
  onAdjust: (slot: string, a: Adjust) => void
  onUndo: () => void; onRedo: () => void
  /** 지도에 자리를 찍는 동안 */ onPoint?: (x: number, y: number) => void
  onMenu: (x: number, y: number, at: { x: number; y: number }) => void
  /** 끌어다 놓음. frame 은 놓은 자리의 사진 요소 */ onDropped: (what: File | Carry, at: { x: number; y: number }, frame: Layer | null) => void
  onPasteFile: (f: File) => void; onPasteText: (s: string) => void
  locked: boolean; label: string
}) {
  const { w: W, h: H } = sizeOf(doc), k = width / W // 화면 px / 그림 px
  const at = useRef<HTMLDivElement>(null), drag = useRef<Drag | null>(null), frame = useRef(0), last = useRef({ id: '', t: 0 })
  const [draft, setDraft] = useState<Layer[] | null>(null)
  const [lines, setLines] = useState<{ v: number[]; h: number[] }>({ v: [], h: [] })
  const [typing, setTyping] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null), [net, setNet] = useState<Box | null>(null), sweep = useRef<{ x: number; y: number; tap: string[]; add: string[]; on: boolean } | null>(null)
  const [landing, setLanding] = useState<string | null>(null)
  useEffect(() => { setTyping(null); setDraft(null); setOver(null); drag.current = null }, [page, series])
  const now = draft ?? layers, shown = useMemo(() => (draft ? withFree(doc, page, draft) : doc), [doc, draft, page])
  const boxes = useMemo(() => placedOf(now, shown, page), [now, shown, page, tick]) // eslint-disable-line react-hooks/exhaustive-deps
  // 비어서 안 보이는 글은 눌리지도 붙지도 않음 (요소 순서에서는 고를 수 있음)
  const names = useMemo(() => classicPreview(series, shown), [series, shown]), seen = boxes.filter((_, i) => now[i].t !== 'text' || textOf(now[i], names, page).trim())
  const mine = now.filter(l => picked.includes(l.id)), one = mine.length === 1 ? mine[0] : null
  const outline = mine.length ? (one ? { ...boxes.find(b => b.id === one.id)! } : { ...around(boxes.filter(b => picked.includes(b.id))), r: 0 }) : null
  const free = mine.some(l => !l.lock) && !locked
  const cut = crop ? now.find(l => l.id === crop && l.t === 'photo' && l.slot && pics[l.slot]) : undefined

  const spot = (e: { clientX: number; clientY: number }) => { const r = at.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k } }
  const photoAt = (p: { x: number; y: number }) => { const id = hit(boxes.filter((_, i) => now[i].t === 'photo'), p.x, p.y); return now.find(l => l.id === id) ?? null }
  const begin = (e: PointerEvent, kind: Drag['kind'], ids: string[], h?: Handle, tap?: string[]) => {
    const p = spot(e), use = now.filter(l => ids.includes(l.id) && !l.lock).map(l => l.id)
    if (locked || !use.length) return
    drag.current = { kind, at: h, ids: use, from: now, box: use.length === 1 ? boxes.find(b => b.id === use[0])! : around(boxes.filter(b => use.includes(b.id))), others: seen.filter(b => !use.includes(b.id) && b.k !== 'fade'), x: p.x, y: p.y, cx: e.clientX, cy: e.clientY, on: false, tap }
    at.current!.setPointerCapture(e.pointerId)
  }
  const down = (e: PointerEvent) => {
    if (e.button || typing) return
    if (cut) { onCrop(null); return }
    const p = spot(e), id = hit(seen, p.x, p.y, 4 / k)
    if (onPoint) { onPoint(p.x, p.y); return }
    at.current!.focus({ preventScroll: true })
    const layer = now.find(l => l.id === id), group = id ? withGroup(now, [id]) : [], was = !!id && picked.includes(id)
    // 두 번 누르면: 묶음 안의 하나를 고르고, 글이면 고치기, 사진이면 자르기
    const twice = !!id && last.current.id === id && e.timeStamp - last.current.t < 400
    last.current = { id: id ?? '', t: e.timeStamp }
    if (twice && !locked && layer?.t === 'text') { e.preventDefault(); onPick([id!]); setTyping(id); return }
    if (twice && !locked && layer?.t === 'photo' && layer.slot && pics[layer.slot]) { onPick([id!]); onCrop(id); return }
    if (twice && !locked && !layer?.lock) onPick([id!])
    // 빈 곳이나 잠근 바탕에서 끌면 네모로 여러 개 고르기 (손가락은 화면 넘기기에 씀)
    if (!layer || layer.lock) {
      if (e.pointerType === 'touch') { onPick(e.shiftKey ? picked : group); return }
      sweep.current = { x: p.x, y: p.y, tap: e.shiftKey ? picked : group, add: e.shiftKey ? picked : [], on: false }
      at.current!.setPointerCapture(e.pointerId)
      return
    }
    if (e.shiftKey) { onPick(was ? picked.filter(i => !group.includes(i)) : [...picked, ...group]); return }
    // 고른 것 위에서 끌면 앞에 다른 것이 겹쳐 있어도 고른 것이 움직임. 끌지 않고 떼면 앞의 것을 고름
    if (!was && free && outline && hit([{ ...outline, id: '-' }], p.x, p.y)) { begin(e, 'move', picked, undefined, group); return }
    if (!was) onPick(group)
    // 손가락으로는 먼저 골라야 끌 수 있음 (화면을 넘기다 잘못 옮기지 않게)
    if (e.pointerType === 'touch' && !was) return
    begin(e, 'move', was ? picked : group)
  }
  const move = (e: PointerEvent) => {
    const s = sweep.current
    if (s) {
      const p = spot(e)
      if (!s.on && Math.hypot(p.x - s.x, p.y - s.y) * k < 4) return
      s.on = true
      const area = { x: Math.min(p.x, s.x), y: Math.min(p.y, s.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) }
      setNet(area)
      const ids = [...new Set([...s.add, ...withGroup(now, touching(seen, area))])]
      if (ids.join() !== picked.join()) onPick(ids)
      return
    }
    const d = drag.current
    if (!d) { if (e.pointerType === 'mouse' && !typing && !cut) { const p = spot(e), id = hit(seen, p.x, p.y), l = now.find(q => q.id === id); setOver(l && !l.lock ? l.id : null) } return }
    let dx = (e.clientX - d.cx) / k, dy = (e.clientY - d.cy) / k
    const p = { x: d.x + dx, y: d.y + dy }
    if (!d.on && Math.hypot(dx, dy) * k < 4) return
    d.on = true
    let list = d.from, guide = { v: [] as number[], h: [] as number[] }
    if (d.kind === 'move') {
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0 }
      const to = snap({ ...d.box, x: d.box.x + dx, y: d.box.y + dy }, d.others, { w: W, h: H }, e.altKey ? 0 : 6 / k)
      guide = to
      list = moved(list, d.ids, dx + to.dx, dy + to.dy)
    } else if (d.kind === 'turn') {
      const cx = d.box.x + d.box.w / 2, cy = d.box.y + d.box.h / 2
      let r = Math.atan2(p.y - cy, p.x - cx) * 180 / Math.PI - 90
      const near = Math.round(r / 45) * 45
      if (Math.abs(r - near) < 4) r = near
      r = Math.round(((r % 360) + 540) % 360 - 180)
      list = list.map(l => (l.id === d.ids[0] ? { ...l, r: r || undefined } : l))
    } else {
      const a = -(d.from.find(l => l.id === d.ids[0])?.r ?? 0) * Math.PI / 180, single = d.ids.length === 1
      if (single) list = list.map(l => (l.id === d.ids[0] ? resized(l, d.box, d.at!, dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a), e.shiftKey) : l))
      else {
        // 여럿은 모서리로만, 감싼 상자를 기준으로 함께
        const to = resized({ id: '', t: 'photo', ...d.box }, d.box, d.at!, dx, dy), z = to.w / d.box.w
        list = list.map(l => { if (!d.ids.includes(l.id)) return l; const b = boxOf(l, doc, page), q = resized(l, b, 'se', b.w * (z - 1), b.h * (z - 1)); return { ...q, x: to.x + (l.x - d.box.x) * z, y: to.y + (l.y - d.box.y) * z } })
      }
    }
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(() => { setDraft(list); setLines({ v: guide.v, h: guide.h }) })
    if (d.from !== list) pending.current = list
  }
  const pending = useRef<Layer[] | null>(null)
  const up = () => {
    const s = sweep.current
    if (s) { sweep.current = null; setNet(null); if (!s.on) onPick(s.tap); return }
    const d = drag.current
    drag.current = null
    cancelAnimationFrame(frame.current)
    if (d?.on && pending.current) onChange(pending.current)
    else if (d && !d.on && d.tap) onPick(d.tap)
    pending.current = null
    setDraft(null); setLines({ v: [], h: [] })
  }
  const cancel = () => { drag.current = null; sweep.current = null; setNet(null); pending.current = null; cancelAnimationFrame(frame.current); setDraft(null); setLines({ v: [], h: [] }) }

  const keys = (e: KeyboardEvent) => {
    if (typing || e.target !== at.current) return
    const cmd = e.ctrlKey || e.metaKey, key = e.key.toLowerCase(), ids = mine.filter(l => !l.lock).map(l => l.id)
    const done = () => { e.preventDefault(); e.stopPropagation() }
    if (cmd && key === 'z') { done(); if (e.shiftKey) onRedo(); else onUndo(); return }
    if (cmd && key === 'y') { done(); onRedo(); return }
    if (cut) { if (e.key === 'Escape' || e.key === 'Enter') { done(); onCrop(null) } return }
    if (locked) return
    if (cmd && e.altKey && e.code === 'KeyC') { done(); acts.copyStyle(); return }
    if (cmd && e.altKey && e.code === 'KeyV') { done(); acts.pasteStyle(); return }
    if (cmd && key === 'a') { done(); onPick(now.filter(l => !l.lock).map(l => l.id)); return }
    if (e.key === 'Escape') { if (drag.current || sweep.current) cancel(); else onPick([]); return }
    if (!ids.length) return
    if (cmd && key === 'c') { acts.copy(); return } // 이어서 copy 가 옴
    if (cmd && key === 'd') { done(); acts.double(); return }
    if (cmd && key === 'g') { done(); if (e.shiftKey) acts.ungroup(); else if (mine.length > 1) acts.group(); return }
    if (cmd && (key === ']' || key === '[')) { done(); acts.order(key === ']' ? 'up' : 'down'); return }
    if (e.key === 'Delete' || e.key === 'Backspace') { done(); acts.remove(); return }
    if (e.key === 'Enter' && one?.t === 'text') { done(); setTyping(one.id); return }
    if (e.key === 'Enter' && one?.t === 'photo' && one.slot && pics[one.slot]) { done(); onCrop(one.id); return }
    const by = e.shiftKey ? 10 : 1, go = { arrowleft: [-by, 0], arrowright: [by, 0], arrowup: [0, -by], arrowdown: [0, by] }[key]
    if (go) { done(); onChange(moved(now, ids, go[0], go[1]), 'nudge') }
  }
  // 복사 · 붙여넣기: 요소는 표시 글로, 밖에서 복사한 사진과 글은 그대로 새 요소가 됨
  const copy = (e: ClipboardEvent, away = false) => {
    if (e.target !== at.current || !mine.length) return
    acts.copy()
    e.clipboardData.setData('text/plain', MARK)
    e.preventDefault()
    if (away && !locked) acts.remove()
  }
  const paste = (e: ClipboardEvent) => {
    if (e.target !== at.current || locked || cut) return
    const file = [...e.clipboardData.files].find(f => f.type.startsWith('image/')), text = e.clipboardData.getData('text/plain').trim()
    e.preventDefault()
    if (file) onPasteFile(file)
    else if (text && text !== MARK) onPasteText(text)
    else if (board.layers.length) acts.paste()
  }
  const menu = (e: MouseEvent) => {
    e.preventDefault()
    if (locked || typing || cut || onPoint) return
    const p = spot(e), id = hit(seen, p.x, p.y, 4 / k)
    at.current!.focus({ preventScroll: true })
    if (id && !picked.includes(id)) onPick(withGroup(now, [id])); else if (!id) onPick([])
    onMenu(e.clientX, e.clientY, p)
  }
  // 끌어다 놓기: 사진 자리 위에 놓으면 그 자리에 들어감
  const what = (e: DragEvent) => !locked && (carrying.now || e.dataTransfer.types.includes('Files'))
  const hover = (e: DragEvent) => {
    if (!what(e)) return
    e.preventDefault()
    setLanding(carrying.now?.kind === 'layers' ? null : photoAt(spot(e))?.id ?? null)
  }
  const drop = (e: DragEvent) => {
    const files = [...e.dataTransfer.files], carry = carrying.now
    setLanding(null); carrying.now = null
    if (locked || (!carry && files.length !== 1)) return // 여러 장은 밖에서 빈자리에 차례로
    e.preventDefault(); e.stopPropagation()
    const p = spot(e)
    onDropped(carry ?? files[0], p, carry?.kind === 'layers' ? null : photoAt(p))
    at.current!.focus({ preventScroll: true })
  }

  const text = typing ? now.find(l => l.id === typing) : undefined, thin = one?.k === 'line', side: Handle[] = !free || typing || cut ? [] : mine.length > 1 ? ['nw', 'ne', 'sw', 'se'] : thin ? ['w', 'e'] : one!.t === 'text' ? ['nw', 'ne', 'sw', 'se', 'w', 'e'] : ['nw', 'ne', 'sw', 'se', 'n', 's', 'w', 'e']
  const ring = (b: Placed | undefined, cls: string) => b && <i className={cls} style={{ left: b.x * k, top: b.y * k, width: b.w * k, height: b.h * k, transform: b.r ? `rotate(${b.r}deg)` : undefined }} />
  return (
    <div className="ce" style={{ width, height: Math.round(H * k) }}>
      <PageCanvas series={series} doc={shown} pics={pics} page={page} width={Math.min(W, Math.max(720, Math.round(width * Math.min(2, window.devicePixelRatio || 1))))} wait={draft ? 0 : 30} label={label} skip={typing ?? undefined} />
      <div ref={at} className={`ce-top${onPoint ? ' point' : ''}`} tabIndex={0} role="application" aria-label={`${label}. 요소를 누르면 고르고, 끌면 옮기고, 두 번 누르면 글을 고치거나 사진을 자릅니다`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onPointerLeave={() => setOver(null)} onKeyDown={keys}
        onCopy={copy} onCut={e => copy(e, true)} onPaste={paste} onContextMenu={menu} onDragOver={hover} onDragLeave={() => setLanding(null)} onDrop={drop}>
        {over && !picked.includes(over) && !net && ring(boxes.find(b => b.id === over), 'ce-over')}
        {landing && ring(boxes.find(b => b.id === landing), 'ce-land')}
        {outline && !typing && !cut && <div className={`ce-pick${free ? '' : ' lock'}`} style={{ left: outline.x * k, top: outline.y * k, width: outline.w * k, height: outline.h * k, transform: outline.r ? `rotate(${outline.r}deg)` : undefined }}>
          {side.map(h => <i key={h} className={`ce-dot ${h}`} style={{ left: `${HANDLES[h][0] * 100}%`, top: `${HANDLES[h][1] * 100}%` }} onPointerDown={e => { e.stopPropagation(); at.current!.focus({ preventScroll: true }); begin(e, 'size', picked, h) }} />)}
          {free && one && <i className="ce-turn" onPointerDown={e => { e.stopPropagation(); begin(e, 'turn', picked) }} />}
        </div>}
        {cut && <CropView layer={cut} pic={pics[cut.slot!]} adjust={doc.adjust[cut.slot!] ?? [1, 0.5, 0.5]} k={k} onAdjust={a => onAdjust(cut.slot!, a)} />}
        {net && <i className="ce-net" style={{ left: net.x * k, top: net.y * k, width: net.w * k, height: net.h * k }} />}
        {lines.v.map(v => <i key={`v${v}`} className="ce-line v" style={{ left: v * k }} />)}
        {lines.h.map(v => <i key={`h${v}`} className="ce-line h" style={{ top: v * k }} />)}
      </div>
      {text && <Typing layer={text} doc={doc} page={page} k={k} H={H} onDone={v => { setTyping(null); if (v != null && v !== typedOf(text, doc, page)) onType(text.id, v); at.current?.focus({ preventScroll: true }) }} />}
    </div>
  )
}

/** 글 고치기: 그 자리에 같은 글꼴 · 크기로 */
function Typing({ layer: l, doc, page, k, H, onDone }: { layer: Layer; doc: StudioDoc; page: number; k: number; H: number; onDone: (v: string | null) => void }) {
  const o = l.look!, el = useRef<HTMLTextAreaElement>(null), done = useRef(false)
  const [v, setV] = useState(() => typedOf(l, doc, page))
  const end = (x: string | null) => { if (!done.current) { done.current = true; onDone(x) } }
  useLayoutEffect(() => { const t = el.current!; t.focus({ preventScroll: true }); t.select() }, [])
  useLayoutEffect(() => { const t = el.current!; t.style.height = '0'; t.style.height = `${Math.min(t.scrollHeight + 2, Math.max(40, H * k - l.y * k))}px` }, [v, H, k, l.y])
  const size = Math.max(12, o.size * k)
  const dark = /^#(f|c|e|d)/i.test(o.col ?? '#000') || o.col?.startsWith('rgba(255') // 밝은 글자는 진한 바탕에서 고침
  return <textarea ref={el} className={`ce-type${dark ? ' dark' : ''}`} aria-label="글 고치기" value={v} maxLength={900}
    style={{ left: l.x * k, top: l.y * k, width: Math.max(80, l.w * k), fontSize: size, lineHeight: `${(o.lh ?? o.size * 1.45) / o.size}`, fontFamily: FAMILY[o.font ?? 'noto'], fontWeight: o.wt ?? 700, letterSpacing: `${o.sp ?? -0.03}em`, textAlign: o.align ?? 'left' }}
    onChange={e => setV(e.target.value)} onBlur={() => end(v)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); end(v) } }} />
}
