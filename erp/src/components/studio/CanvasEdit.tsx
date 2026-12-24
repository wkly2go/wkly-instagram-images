// 화면에서 바로 고치기 (2026-12-23 대표 '켄바와 같은 기능의 컨텐츠 제작소를 만들어'): 누르면 고르고, 끌면 옮기고, 두 번 누르면 글을 고침
//  - 그림은 완성본과 같은 코드(PageCanvas)가 그리고, 여기서는 그 위에 고른 테 · 손잡이 · 맞춤선만 얹음
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { layersOf } from '../../lib/studio/classic'
import { FAMILY, textHeight } from '../../lib/studio/brush'
import { around, cloned, hit, moved, resized, sizeOf, snap, textOf, typedOf, withFree, withGroup, type Box, type Handle, type Layer } from '../../lib/studio/layers'
import { classicPreview } from '../../lib/studio/classicModel'
import type { SeriesKey, StudioDoc } from '../../lib/studio/model'
import { loadArt, type Pictures } from '../../lib/studio/pictures'
import { PageCanvas } from './PageCanvas'

/** 이 장의 요소. 글꼴을 받기 전에는 자리를 알 수 없어 빈 목록 */
export function useLayers(series: SeriesKey, doc: StudioDoc, page: number): Layer[] {
  const [ready, setReady] = useState(false), set = !!doc.classic && (doc.size === 'a4' ? 'deck' : 'feed')
  useEffect(() => { let live = true; loadArt(doc).then(() => { if (live) setReady(true) }).catch(() => undefined); return () => { live = false } }, [set]) // eslint-disable-line react-hooks/exhaustive-deps
  return useMemo(() => (ready && doc.classic && doc.pages[page] ? layersOf(series, doc, page) : []), [ready, series, doc, page])
}
/** 글 상자의 높이를 글에 맞춘 자리 */
export const boxOf = (l: Layer, d: StudioDoc, n: number): Box => ({ x: l.x, y: l.y, w: l.w, h: l.t === 'text' ? textHeight(l, d, n) : l.h })

const HANDLES: Record<Handle, [number, number]> = { nw: [0, 0], ne: [1, 0], sw: [0, 1], se: [1, 1], n: [0.5, 0], s: [0.5, 1], w: [0, 0.5], e: [1, 0.5] }
type Drag = { kind: 'move' | 'size' | 'turn'; at?: Handle; ids: string[]; from: Layer[]; box: Box; others: Box[]; x: number; y: number; on: boolean; /** 끌지 않고 뗐을 때 고를 것 */ tap?: string[] }
let copied: Layer[] = []

export function CanvasEdit({ series, doc, pics, page, layers, picked, onPick, onChange, onType, onUndo, onRedo, onPoint, locked, label }: {
  series: SeriesKey; doc: StudioDoc; pics: Pictures; page: number; layers: Layer[]; picked: string[]
  onPick: (ids: string[]) => void
  onChange: (list: Layer[], tag?: string) => void
  onType: (id: string, value: string) => void
  onUndo: () => void; onRedo: () => void
  /** 지도에 자리를 찍는 동안 */ onPoint?: (x: number, y: number) => void
  locked: boolean; label: string
}) {
  const { w: W, h: H } = sizeOf(doc)
  const at = useRef<HTMLDivElement>(null), drag = useRef<Drag | null>(null), frame = useRef(0), last = useRef({ id: '', t: 0 })
  const [k, setK] = useState(0) // 화면 px / 그림 px
  const [draft, setDraft] = useState<Layer[] | null>(null)
  const [lines, setLines] = useState<{ v: number[]; h: number[] }>({ v: [], h: [] })
  const [typing, setTyping] = useState<string | null>(null)
  useLayoutEffect(() => {
    const el = at.current!, see = () => setK(el.clientWidth / W)
    see()
    const o = new ResizeObserver(see)
    o.observe(el)
    return () => o.disconnect()
  }, [W])
  useEffect(() => { setTyping(null); setDraft(null); drag.current = null }, [page, series])
  const now = draft ?? layers, shown = useMemo(() => (draft ? withFree(doc, page, draft) : doc), [doc, draft, page])
  const boxes = useMemo(() => now.map(l => ({ ...boxOf(l, shown, page), id: l.id, r: l.r, lock: l.lock, k: l.k })), [now, shown, page])
  // 비어서 안 보이는 글은 눌리지도 붙지도 않음 (요소 순서에서는 고를 수 있음)
  const names = useMemo(() => classicPreview(series, shown), [series, shown]), seen = boxes.filter((_, i) => now[i].t !== 'text' || textOf(now[i], names, page).trim())
  const mine = now.filter(l => picked.includes(l.id)), one = mine.length === 1 ? mine[0] : null
  const outline = mine.length ? (one ? { ...boxes.find(b => b.id === one.id)! } : { ...around(boxes.filter(b => picked.includes(b.id))), r: 0 }) : null
  const free = mine.some(l => !l.lock) && !locked

  const spot = (e: { clientX: number; clientY: number }) => { const r = at.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k } }
  const begin = (e: PointerEvent, kind: Drag['kind'], ids: string[], h?: Handle, tap?: string[]) => {
    const p = spot(e), use = now.filter(l => ids.includes(l.id) && !l.lock).map(l => l.id)
    if (locked || !use.length) return
    drag.current = { kind, at: h, ids: use, from: now, box: use.length === 1 ? boxes.find(b => b.id === use[0])! : around(boxes.filter(b => use.includes(b.id))), others: seen.filter(b => !use.includes(b.id) && b.k !== 'fade'), x: p.x, y: p.y, on: false, tap }
    at.current!.setPointerCapture(e.pointerId)
  }
  const down = (e: PointerEvent) => {
    if (e.button || typing) return
    const p = spot(e), id = hit(seen, p.x, p.y, 4 / k)
    if (onPoint) { onPoint(p.x, p.y); return }
    at.current!.focus({ preventScroll: true })
    if (!id) { onPick([]); return }
    const group = withGroup(now, [id]), was = picked.includes(id)
    if (e.shiftKey) { onPick(was ? picked.filter(i => !group.includes(i)) : [...picked, ...group]); return }
    // 두 번 누르면: 묶음 안의 하나를 고르고, 글이면 고치기
    const twice = last.current.id === id && e.timeStamp - last.current.t < 400
    last.current = { id, t: e.timeStamp }
    if (twice && !locked) { onPick([id]); if (now.find(l => l.id === id)?.t === 'text') { e.preventDefault(); setTyping(id) } return }
    // 고른 것 위에서 끌면 앞에 다른 것이 겹쳐 있어도 고른 것이 움직임. 끌지 않고 떼면 앞의 것을 고름
    if (!was && free && outline && hit([{ ...outline, id: '-' }], p.x, p.y)) { begin(e, 'move', picked, undefined, group); return }
    if (!was) onPick(group)
    // 손가락으로는 먼저 골라야 끌 수 있음 (화면을 넘기다 잘못 옮기지 않게)
    if (e.pointerType === 'touch' && !was) return
    begin(e, 'move', was ? picked : group)
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const p = spot(e)
    let dx = p.x - d.x, dy = p.y - d.y
    if (!d.on && Math.hypot(dx, dy) * k < 4) return
    d.on = true
    let list = d.from, guide = { v: [] as number[], h: [] as number[] }
    if (d.kind === 'move') {
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0 }
      const s = snap({ ...d.box, x: d.box.x + dx, y: d.box.y + dy }, d.others, { w: W, h: H }, e.altKey ? 0 : 6 / k)
      guide = s
      list = moved(list, d.ids, dx + s.dx, dy + s.dy)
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
    d.from === list || (pending.current = list)
  }
  const pending = useRef<Layer[] | null>(null)
  const up = () => {
    const d = drag.current
    drag.current = null
    cancelAnimationFrame(frame.current)
    if (d?.on && pending.current) onChange(pending.current)
    else if (d && !d.on && d.tap) onPick(d.tap)
    pending.current = null
    setDraft(null); setLines({ v: [], h: [] })
  }
  const cancel = () => { drag.current = null; pending.current = null; cancelAnimationFrame(frame.current); setDraft(null); setLines({ v: [], h: [] }) }

  const keys = (e: KeyboardEvent) => {
    if (typing || e.target !== at.current) return
    const cmd = e.ctrlKey || e.metaKey, key = e.key.toLowerCase(), ids = mine.filter(l => !l.lock).map(l => l.id)
    const done = () => { e.preventDefault(); e.stopPropagation() }
    if (cmd && key === 'z') { done(); if (e.shiftKey) onRedo(); else onUndo(); return }
    if (cmd && key === 'y') { done(); onRedo(); return }
    if (locked) return
    if (cmd && key === 'a') { done(); onPick(now.filter(l => !l.lock).map(l => l.id)); return }
    if (cmd && key === 'v' && copied.length) { done(); const add = cloned(copied); onChange([...now, ...add]); onPick(add.map(l => l.id)); return }
    if (e.key === 'Escape') { if (drag.current) cancel(); else onPick([]); return }
    if (!ids.length) return
    if (cmd && key === 'c') { done(); copied = structuredClone(mine.filter(l => !l.lock)); return }
    if (cmd && key === 'd') { done(); const add = cloned(mine.filter(l => !l.lock)); onChange([...now, ...add]); onPick(add.map(l => l.id)); return }
    if (e.key === 'Delete' || e.key === 'Backspace') { done(); onChange(now.filter(l => !ids.includes(l.id))); onPick([]); return }
    if (e.key === 'Enter' && one?.t === 'text') { done(); setTyping(one.id); return }
    const by = e.shiftKey ? 10 : 1, go = { arrowleft: [-by, 0], arrowright: [by, 0], arrowup: [0, -by], arrowdown: [0, by] }[key]
    if (go) { done(); onChange(moved(now, ids, go[0], go[1]), 'nudge') }
  }

  const text = typing ? now.find(l => l.id === typing) : undefined, side: Handle[] = !free || typing ? [] : mine.length > 1 ? ['nw', 'ne', 'sw', 'se'] : one!.t === 'text' ? ['nw', 'ne', 'sw', 'se', 'w', 'e'] : ['nw', 'ne', 'sw', 'se', 'n', 's', 'w', 'e']
  return (
    <div className="ce" style={{ aspectRatio: `${W} / ${H}`, maxWidth: `calc(min(76vh, 760px) * ${W / H})` }}>
      <PageCanvas series={series} doc={shown} pics={pics} page={page} width={Math.min(W, Math.max(720, Math.round(W * k * Math.min(2, window.devicePixelRatio || 1))))} wait={draft ? 0 : 30} label={label} skip={typing ?? undefined} />
      <div ref={at} className={`ce-top${onPoint ? ' point' : ''}`} tabIndex={0} role="application" aria-label={`${label}. 요소를 누르면 고르고, 끌면 옮기고, 두 번 누르면 글을 고칩니다`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onKeyDown={keys}>
        {outline && !typing && <div className={`ce-pick${free ? '' : ' lock'}`} style={{ left: outline.x * k, top: outline.y * k, width: outline.w * k, height: outline.h * k, transform: outline.r ? `rotate(${outline.r}deg)` : undefined }}>
          {side.map(h => <i key={h} className={`ce-dot ${h}`} style={{ left: `${HANDLES[h][0] * 100}%`, top: `${HANDLES[h][1] * 100}%` }} onPointerDown={e => { e.stopPropagation(); at.current!.focus({ preventScroll: true }); begin(e, 'size', picked, h) }} />)}
          {free && one && <i className="ce-turn" onPointerDown={e => { e.stopPropagation(); begin(e, 'turn', picked) }} />}
        </div>}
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
  useLayoutEffect(() => { const t = el.current!; t.style.height = '0'; t.style.height = `${Math.min(t.scrollHeight + 2, H * k - l.y * k)}px` }, [v, H, k, l.y])
  const size = Math.max(12, o.size * k)
  const dark = /^#(f|c|e|d)/i.test(o.col ?? '#000') || o.col?.startsWith('rgba(255') // 밝은 글자는 진한 바탕에서 고침
  return <textarea ref={el} className={`ce-type${dark ? ' dark' : ''}`} aria-label="글 고치기" value={v} maxLength={900}
    style={{ left: l.x * k, top: l.y * k, width: Math.max(80, l.w * k), fontSize: size, lineHeight: `${(o.lh ?? o.size * 1.45) / o.size}`, fontFamily: FAMILY[o.font ?? 'noto'], fontWeight: o.wt ?? 700, letterSpacing: `${o.sp ?? -0.03}em`, textAlign: o.align ?? 'left' }}
    onChange={e => setV(e.target.value)} onBlur={() => end(v)} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); end(v) } }} />
}
