// 사진 자르기 (2026-12-24): 틀은 그대로 두고 안의 사진을 끌어 옮기고, 굴리거나 두 손가락으로 크게. 틀 밖은 흐리게 보여 줌
import { useEffect, useRef, type PointerEvent } from 'react'
import type { Layer } from '../../../lib/studio/layers'
import type { Adjust } from '../../../lib/studio/model'

export const ZOOM = { min: 1, max: 4 }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
/** 끈 만큼(그림 px, 틀 방향) 옮긴 자리. 사진이 틀을 벗어나 빈 곳이 생기지 않음 */
export function panned([zoom, x, y]: Adjust, frame: { w: number; h: number }, size: { w: number; h: number }, dx: number, dy: number): Adjust {
  const left = frame.w - size.w, top = frame.h - size.h
  return [zoom, Math.abs(left) < 1 ? x : clamp(x + dx / left, 0, 1), Math.abs(top) < 1 ? y : clamp(y + dy / top, 0, 1)]
}
export function CropView({ layer: l, pic, adjust, k, onAdjust }: { layer: Layer; pic: ImageBitmap; adjust: Adjust; k: number; onAdjust: (a: Adjust) => void }) {
  const at = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null)
  const fit = (l.whole ? Math.min : Math.max)(l.w / pic.width, l.h / pic.height)
  const [zoom, px, py] = adjust, size = { w: pic.width * fit * zoom, h: pic.height * fit * zoom }
  useEffect(() => {
    const c = at.current!, z = Math.min(1, 1000 / Math.max(pic.width, pic.height))
    c.width = pic.width * z; c.height = pic.height * z
    c.getContext('2d')!.drawImage(pic, 0, 0, c.width, c.height)
  }, [pic])
  const now = useRef({ adjust, size, onAdjust })
  now.current = { adjust, size, onAdjust }
  // 끄는 동안의 자리는 화면이 다시 그려지기를 기다리지 않고 이어서 셈
  const hands = useRef(new Map<number, { x: number; y: number }>()), spread = useRef(0)
  const zoomTo = (z: number) => { const [, x, y] = now.current.adjust; const next: Adjust = [clamp(z, ZOOM.min, ZOOM.max), x, y]; now.current.adjust = next; now.current.onAdjust(next) }
  const down = (e: PointerEvent) => { e.stopPropagation(); hands.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); spread.current = 0; e.currentTarget.setPointerCapture(e.pointerId) }
  const move = (e: PointerEvent) => {
    const was = hands.current.get(e.pointerId)
    if (!was) return
    e.stopPropagation()
    hands.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const all = [...hands.current.values()]
    if (all.length > 1) { const d = Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y); if (spread.current) zoomTo(now.current.adjust[0] * d / spread.current); spread.current = d; return }
    const a = -(l.r ?? 0) * Math.PI / 180, dx = (e.clientX - was.x) / k, dy = (e.clientY - was.y) / k
    const next = panned(now.current.adjust, l, now.current.size, (dx * Math.cos(a) - dy * Math.sin(a)) * (l.fx ? -1 : 1), (dx * Math.sin(a) + dy * Math.cos(a)) * (l.fy ? -1 : 1))
    now.current.adjust = next
    now.current.onAdjust(next)
  }
  const up = (e: PointerEvent) => { e.stopPropagation(); hands.current.delete(e.pointerId); spread.current = 0 }
  useEffect(() => {
    // 화면이 함께 넘어가지 않게 직접 붙임
    const el = box.current!, wheel = (e: WheelEvent) => { e.preventDefault(); e.stopPropagation(); zoomTo(now.current.adjust[0] * Math.exp(-e.deltaY / 500)) }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  return <div ref={box} className="ce-crop" style={{ left: l.x * k, top: l.y * k, width: l.w * k, height: l.h * k, transform: `rotate(${l.r ?? 0}deg) scale(${l.fx ? -1 : 1}, ${l.fy ? -1 : 1})` }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    <canvas ref={at} style={{ left: (l.w - size.w) * px * k, top: (l.h - size.h) * py * k, width: size.w * k, height: size.h * k }} />
    <i className="ce-thirds" />
  </div>
}
