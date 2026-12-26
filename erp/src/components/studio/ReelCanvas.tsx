// 릴스 화면에서 바로 고치기: 누르면 고르고, 끌면 옮기고, 모서리를 끌면 크기를 바꿈. 두 번 누르면 글 칸으로
//  - 촬영 화면은 ReelPlayer 가, 그 위의 글 · 로고 · 포인터는 완성본과 같은 자리로 reelDraw 가 그림
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import type { Item } from '../../lib/studio/reelDraw'
import { H, NOTE, W, type ItemId, type Spot } from '../../lib/studio/reelEdit'

/** 화면 위에서 바로 적는 칸. key 는 어느 글인지 */
export interface Typing { key: string; name: string; value: string; max: number; long?: boolean; box: { x: number; y: number; w: number; h: number } }
const GAP = 14 // 이만큼 가까우면 붙음 (그림 px)

export function ReelCanvas({ canvas, items, picked, spot, homeOf, centred, placing, locked, titles = [], typing, onType, onTyped, onTitle, onPick, onMove, onPoint, onEdit, onUndo, onRedo, onPlay, onDelete }: {
  canvas: RefObject<HTMLCanvasElement>; items: Item[]; picked: ItemId | null; spot: (id: ItemId) => Spot
  /** 자리의 기준점. centred 는 글 가운데, 나머지는 왼쪽 위 */ homeOf: (id: ItemId) => { x: number; y: number }; centred: (id: ItemId) => boolean
  placing: boolean; locked: boolean
  /** 늘 같은 자리에 있는 제목 줄 (두 번 누르면 고침) */ titles?: { key: string; y: number; h: number }[]
  typing: Typing | null; onType: (v: string) => void; onTyped: () => void; onTitle: (key: string) => void
  onPick: (id: ItemId | null) => void
  onMove: (id: ItemId, part: Spot, tag: string) => void
  onPoint: (x: number, y: number) => void
  onEdit: (id: ItemId) => void
  onUndo: () => void; onRedo: () => void; onPlay: () => void; onDelete: (id: ItemId) => void
}) {
  const at = useRef<HTMLDivElement>(null), last = useRef({ id: '', t: 0 }), turn = useRef(0)
  const drag = useRef<{ id: ItemId; kind: 'move' | 'size'; x: number; y: number; item: Item; from: { x: number; y: number; k: number }; tag: string; on: boolean } | null>(null)
  const [k, setK] = useState(0)
  const [lines, setLines] = useState<{ v?: number; h?: number }>({})
  useLayoutEffect(() => {
    const el = at.current!, see = () => setK(el.clientWidth / W)
    see()
    const o = new ResizeObserver(see); o.observe(el)
    return () => o.disconnect()
  }, [])
  const one = items.find(i => i.id === picked)
  const where = (e: { clientX: number; clientY: number }) => { const r = at.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k } }
  const now = (id: ItemId) => { const s = spot(id), h = homeOf(id); return { x: s.x ?? h.x, y: s.y ?? h.y, k: s.k || 1 } }
  const begin = (e: PointerEvent, item: Item, kind: 'move' | 'size') => {
    const p = where(e)
    drag.current = { id: item.id, kind, x: p.x, y: p.y, item, from: now(item.id), tag: `drag${++turn.current}`, on: false }
    at.current!.setPointerCapture(e.pointerId)
  }
  const down = (e: PointerEvent) => {
    if (e.button) return
    const p = where(e)
    at.current!.focus({ preventScroll: true })
    if (placing) { onPoint(p.x / W, p.y / H); return }
    const pad = 12 / k * (e.pointerType === 'touch' ? 1.5 : 0.5)
    const found = [...items].reverse().find(i => p.x > i.x - pad && p.x < i.x + i.w + pad && p.y > i.y - pad && p.y < i.y + i.h + pad)
    if (!found) {
      const line = titles.find(t => p.y > t.y && p.y < t.y + t.h && p.x > 60 && p.x < W - 60), twice = !!line && last.current.id === line.key && e.timeStamp - last.current.t < 400
      last.current = { id: line?.key ?? '', t: e.timeStamp }
      onPick(null)
      if (twice && !locked) { e.preventDefault(); onTitle(line.key) }
      return
    }
    const was = picked === found.id, twice = last.current.id === found.id && e.timeStamp - last.current.t < 400
    last.current = { id: found.id, t: e.timeStamp }
    onPick(found.id)
    if (locked) return
    if (twice && found.id !== 'here' && found.id !== 'logo' && found.id !== 'point') { e.preventDefault(); onEdit(found.id); return }
    // 손가락으로는 먼저 골라야 끌 수 있음 (화면을 넘기다 잘못 옮기지 않게)
    if (e.pointerType === 'touch' && !was) return
    begin(e, found, 'move')
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const p = where(e), dx = p.x - d.x, dy = p.y - d.y
    if (!d.on && Math.hypot(dx, dy) * k < 4) return
    d.on = true
    if (d.kind === 'size') {
      const wide = centred(d.id) ? dx * 2 : dx
      onMove(d.id, { k: Math.round(Math.min(2, Math.max(0.5, d.from.k * (d.item.w + wide) / Math.max(1, d.item.w))) * 100) / 100 }, d.tag)
      return
    }
    let x = d.from.x + dx, y = d.from.y + dy
    const guide: typeof lines = {}, off = d.item.x - d.from.x // 기준점에서 그려진 상자까지
    if (!e.altKey && d.id !== 'point') {
      const home = homeOf(d.id), near = [[540 - off - d.item.w / 2, 540], ...(centred(d.id) || d.id === 'logo' ? [] : [[NOTE.x, NOTE.x + off]]), ...(home.x ? [[home.x, home.x + off]] : [])]
      const best = near.map(([to, line]) => ({ to, line, far: Math.abs(x - to) })).sort((a, b) => a.far - b.far)[0]
      if (best.far < GAP) { x = best.to; guide.v = best.line }
      if (home.y && Math.abs(y - home.y) < GAP) { y = home.y; guide.h = home.y }
    }
    // 글이 화면 밖으로 나가 사라지지 않게
    x = Math.min(W - 40 - off - (d.id === 'point' ? 0 : Math.min(200, d.item.w)), Math.max(-off + 10, x)); y = Math.min(1780, Math.max(60, y))
    setLines(guide)
    onMove(d.id, { x, y }, d.tag)
  }
  const up = () => { drag.current = null; setLines({}) }
  const keys = (e: KeyboardEvent) => {
    if (e.target !== at.current) return
    const cmd = e.ctrlKey || e.metaKey, key = e.key.toLowerCase(), done = () => { e.preventDefault(); e.stopPropagation() }
    if (cmd && key === 'z') { done(); if (e.shiftKey) onRedo(); else onUndo(); return }
    if (cmd && key === 'y') { done(); onRedo(); return }
    if (key === ' ') { done(); onPlay(); return }
    if (e.key === 'Escape') { onPick(null); return }
    if (!one || locked) return
    if (e.key === 'Delete' || e.key === 'Backspace') { done(); onDelete(one.id); return }
    if (e.key === 'Enter' && one.id !== 'here' && one.id !== 'logo' && one.id !== 'point') { done(); onEdit(one.id); return }
    const by = e.shiftKey ? 20 : 4, go = { arrowleft: [-by, 0], arrowright: [by, 0], arrowup: [0, -by], arrowdown: [0, by] }[key]
    if (go) { done(); const s = now(one.id); onMove(one.id, { x: s.x + go[0], y: s.y + go[1] }, 'nudge') }
  }
  return (
    <div className="ce re-stage">
      <canvas ref={canvas} width={720} height={1280} role="img" aria-label="릴스 화면" />
      <div ref={at} className={`ce-top${placing ? ' point' : ''}`} tabIndex={0} role="application" aria-label="릴스 화면. 글과 로고를 누르면 고르고, 끌면 옮기고, 두 번 누르면 글을 고칩니다. 스페이스로 재생합니다" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={keys}>
        {one && !placing && !typing && <div className="ce-pick" style={{ left: one.x * k, top: one.y * k, width: one.w * k, height: one.h * k }}>
          {one.id !== 'point' && !locked && <i className="ce-dot se" style={{ left: '100%', top: '100%' }} onPointerDown={e => { e.stopPropagation(); at.current!.focus({ preventScroll: true }); begin(e, one, 'size') }} />}
        </div>}
        {typing && <Type key={typing.key} typing={typing} k={k} onType={onType} onTyped={() => { onTyped(); at.current?.focus({ preventScroll: true }) }} />}
        {lines.v != null && <i className="ce-line v" style={{ left: lines.v * k }} />}
        {lines.h != null && <i className="ce-line h" style={{ top: lines.h * k }} />}
      </div>
    </div>
  )
}

function Type({ typing, k, onType, onTyped }: { typing: Typing; k: number; onType: (v: string) => void; onTyped: () => void }) {
  const el = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => { el.current?.focus({ preventScroll: true }); el.current?.select() }, [])
  // 글이 길어지면 칸도 아래로 늘어난다
  useLayoutEffect(() => { const t = el.current!; t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px` }, [typing.value])
  const wide = Math.min(W - 60, Math.max(typing.long ? W - 120 : 560, typing.box.w + 80)), left = Math.min(W - 30 - wide, Math.max(30, typing.box.x + typing.box.w / 2 - wide / 2))
  return <div className="re-type" style={{ left: left * k, top: typing.box.y * k, width: wide * k }} onPointerDown={e => e.stopPropagation()}>
    <textarea ref={el} rows={1} maxLength={typing.max} aria-label={typing.name} value={typing.value} onChange={e => onType(e.target.value.replace(/\n/g, ' '))} onBlur={onTyped}
      onKeyDown={e => { e.stopPropagation(); if (!e.nativeEvent.isComposing && (e.key === 'Enter' || e.key === 'Escape')) { e.preventDefault(); e.currentTarget.blur() } }} />
    <span>{typing.name}<b>{typing.value.length} / {typing.max}</b></span>
  </div>
}
