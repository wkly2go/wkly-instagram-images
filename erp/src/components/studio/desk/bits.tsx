// 제작실 편집 화면의 작은 부품 (2026-12-24)
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { drawLayers, fontsIn, loadClassic, loadDeck, loadFonts, using } from '../../../lib/studio/brush'
import { around, COLORS, type Layer } from '../../../lib/studio/layers'
import type { StudioDoc } from '../../../lib/studio/model'

export const Tool = ({ label, on, off, onClick, children, wide }: { label: string; on?: boolean; off?: boolean; onClick: () => void; children: ReactNode; /** 글자가 든 단추 */ wide?: boolean }) => <button type="button" className={`ce-tool${wide ? ' wide' : ''}`} aria-label={label} title={label} aria-pressed={on} disabled={off} onClick={onClick}>{children}</button>

/** 누르면 아래로 펼치는 칸. 밖을 누르거나 Esc 로 닫힘 */
export function Pop({ label, face, off, wide, right, children, onOpen }: { label: string; face: ReactNode; off?: boolean; wide?: boolean; /** 오른쪽 끝에 맞춤 */ right?: boolean; children: (shut: () => void) => ReactNode; onOpen?: () => void }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLSpanElement>(null), pane = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: Event) => { if (!(e.target instanceof Node && box.current?.contains(e.target))) setOpen(false) }
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) } }
    document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', esc, true)
    return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', esc, true) }
  }, [open])
  // 화면 밖으로 나가지 않게 옆으로 밀고, 아래로 넘치면 안에서 넘김
  useLayoutEffect(() => {
    const p = pane.current
    if (!open || !p) return
    p.style.transform = ''
    const r = p.getBoundingClientRect(), by = r.right > innerWidth - 8 ? innerWidth - 8 - r.right : r.left < 8 ? 8 - r.left : 0
    p.style.transform = by ? `translateX(${by}px)` : ''
    p.style.maxHeight = `${Math.max(160, innerHeight - r.top - (innerWidth <= 760 ? 88 : 12))}px`
  }, [open])
  return <span className={`dk-pop${right ? ' right' : ''}`} ref={box}>
    <button type="button" className={`ce-tool${wide ? ' wide' : ''}`} aria-label={label} title={label} aria-expanded={open} disabled={off} onClick={() => { if (!open) onOpen?.(); setOpen(!open) }}>{face}</button>
    {open && <div ref={pane} role="group" aria-label={label}>{children(() => setOpen(false))}</div>}
  </span>
}

export function Colors({ label, value, none, used = [], onPick }: { label: string; value: string | null | undefined; none?: string; /** 이 콘텐츠에 이미 쓴 색 */ used?: string[]; onPick: (v: string | null) => void }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value ?? '') ? value! : '#000000', more = used.filter(c => !COLORS.some(([k]) => k === c))
  return (
    <div className="ce-colors" role="group" aria-label={label}><span>{label}</span>
      <div>
        {none && <button type="button" className="ce-none" aria-pressed={!value} onClick={() => onPick(null)}>{none}</button>}
        {COLORS.map(([c, name]) => <button key={c} type="button" style={{ background: c }} aria-label={name} title={name} aria-pressed={value?.toLowerCase() === c} onClick={() => onPick(c)} />)}
        {more.map(c => <button key={c} type="button" style={{ background: c }} aria-label={`쓰고 있는 색 ${c}`} title={`쓰고 있는 색 ${c}`} aria-pressed={value?.toLowerCase() === c} onClick={() => onPick(c)} />)}
        <label className="ce-any" title="다른 색"><input type="color" aria-label={`${label} 다른 색`} value={hex} onChange={e => onPick(e.target.value)} /></label>
      </div>
    </div>
  )
}
export function Num({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const [raw, setRaw] = useState<string | null>(null)
  return <label className="ce-num">{label}<input className="input" type="number" inputMode="decimal" min={min} max={max} step={step} value={raw ?? String(Math.round(value * 100) / 100)} onChange={e => { setRaw(e.target.value); const v = Number(e.target.value); if (e.target.value && v >= min && v <= max) onChange(v) }} onBlur={() => setRaw(null)} /></label>
}
export const Range = ({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) => <label className="ce-range">{label}<input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} /></label>

/** 요소 묶음의 작은 그림. 완성본과 같은 붓으로 그려 누르기 전에 모양을 앎 */
const EMPTY: StudioDoc = { classic: true, pages: [['page', '']], lead: '', caption: null, photos: {}, adjust: {} }
export function Mini({ list, w, h, pad = 8 }: { list: Layer[]; w: number; h: number; pad?: number }) {
  const at = useRef<HTMLCanvasElement>(null), key = JSON.stringify(list.map(({ id: _id, g: _g, slot: _s, ...l }) => l))
  useEffect(() => {
    let live = true
    void Promise.all([list.some(l => l.name?.startsWith('arterior')) ? loadDeck() : loadClassic(), loadFonts(fontsIn({ ...EMPTY, free: [list] }))]).then(() => {
      const c = at.current
      if (!live || !c) return
      const z = 2, x = c.getContext('2d')!, b = around(list), k = Math.min((w - 2 * pad) / b.w, (h - 2 * pad) / b.h)
      c.width = w * z; c.height = h * z
      x.scale(z, z); x.translate((w - b.w * k) / 2, (h - b.h * k) / 2); x.scale(k, k); x.translate(-b.x, -b.y)
      using(x, {}, {}, () => drawLayers(list.map(l => ({ ...l, slot: undefined })), EMPTY, 0))
    }).catch(() => undefined)
    return () => { live = false }
  }, [key, w, h, pad]) // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={at} style={{ width: w, height: h }} aria-hidden="true" />
}
