// 고른 요소 고치기 · 요소 넣기 (2026-12-23). 화면에서 끄는 일은 CanvasEdit.tsx
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignLeft, AlignRight, ArrowDownToLine, ArrowUpToLine, Copy, Group, ImagePlus, Images, Lock, LockOpen, MoveDown, MoveUp, Shapes, Trash2, Type, Ungroup, X } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp } from '../../lib/app'
import { art, textHeight, tinted } from '../../lib/studio/brush'
import { around, ART_ADD, artName, cloned, COLORS, DECK_ART, fontsOf, layerName, moved, NEW, newId, patch, reorder, SHAPE_ADD, shapeName, sizeOf, typedOf, WEIGHTS, type Layer, type Look, type ShapeKind } from '../../lib/studio/layers'
import type { StudioDoc, StudioPhoto } from '../../lib/studio/model'
import { PHOTO_ACCEPT } from '../../lib/studio/pictures'
import { Button } from '../ui'

type Edit = (list: Layer[], tag?: string) => void
const Tool = ({ label, on, off, onClick, children }: { label: string; on?: boolean; off?: boolean; onClick: () => void; children: ReactNode }) => <button type="button" className="ce-tool" aria-label={label} title={label} aria-pressed={on} disabled={off} onClick={onClick}>{children}</button>

function Colors({ label, value, none, onPick }: { label: string; value: string | null | undefined; none?: string; onPick: (v: string | null) => void }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value ?? '') ? value! : '#000000'
  return (
    <div className="ce-colors" role="group" aria-label={label}><span>{label}</span>
      <div>
        {none && <button type="button" className="ce-none" aria-pressed={!value} onClick={() => onPick(null)}>{none}</button>}
        {COLORS.map(([c, name]) => <button key={c} type="button" style={{ background: c }} aria-label={name} title={name} aria-pressed={value?.toLowerCase() === c} onClick={() => onPick(c)} />)}
        <label className="ce-any" title="다른 색"><input type="color" aria-label={`${label} 다른 색`} value={hex} onChange={e => onPick(e.target.value)} /></label>
      </div>
    </div>
  )
}
function Num({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const [raw, setRaw] = useState<string | null>(null)
  return <label className="ce-num">{label}<input className="input" type="number" inputMode="decimal" min={min} max={max} step={step} value={raw ?? String(Math.round(value * 100) / 100)} onChange={e => { setRaw(e.target.value); const v = Number(e.target.value); if (e.target.value && v >= min && v <= max) onChange(v) }} onBlur={() => setRaw(null)} /></label>
}
const Range = ({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) => <label className="ce-range">{label}<input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} /></label>

export function LayerPanel({ doc, names, page, layers, picked, busy, onChange, onType, onPick, onPhoto, onTint, photo }: {
  doc: StudioDoc; /** 빈 칸에 칸 이름을 넣은 것 */ names: StudioDoc; page: number; layers: Layer[]; picked: string[]; busy: boolean
  onChange: Edit; onType: (id: string, v: string) => void; onPick: (ids: string[]) => void
  onPhoto: (slot: string, f: File) => void
  /** 제안서에서 색을 바꿀 수 있는 글: 장의 '글자 색'과 같은 곳에 저장 */ onTint: (keys: string[], c: string) => void
  /** 사진 자르기 칸 */ photo: (slot: string) => ReactNode
}) {
  const mine = layers.filter(l => picked.includes(l.id)).map(l => tinted(l, doc, page)), one = mine.length === 1 ? mine[0] : null, { w: W, h: H } = sizeOf(doc)
  const area = useRef<HTMLTextAreaElement>(null)
  if (!mine.length) return null
  const ids = mine.map(l => l.id), lock = mine.every(l => l.lock), texts = mine.filter(l => l.t === 'text'), look = texts[0]?.look
  const set = (fn: (l: Layer) => Partial<Layer>, tag?: string) => onChange(patch(layers, ids, fn), tag)
  const style = (o: Partial<Look>, tag?: string) => onChange(patch(layers, texts.map(l => l.id), l => ({ look: { ...l.look!, ...o } })), tag)
  const box = around(mine.map(l => ({ ...l, h: l.t === 'text' ? textHeight(l, doc, page) : l.h })))
  const grouped = mine.length > 1 && !!mine[0].g && mine.every(l => l.g === mine[0].g)
  // 고른 말만 강조: 앞뒤에 ** 를 붙이거나 뗌
  const strong = () => {
    const t = area.current
    if (!t || !one) return
    const [a, b] = [t.selectionStart, t.selectionEnd], v = t.value, cut = v.slice(a, b)
    if (a === b) return
    onType(one.id, /^\*\*[^*]+\*\*$/.test(cut) ? v.slice(0, a) + cut.slice(2, -2) + v.slice(b) : `${v.slice(0, a)}**${cut.replaceAll('**', '')}**${v.slice(b)}`)
  }
  return (
    <section className="ce-panel" aria-label="고른 요소">
      <header><b>{one ? layerName(one, names, page) : `요소 ${mine.length}개`}</b><button type="button" className="icon-btn" aria-label="고르기 끝내기" onClick={() => onPick([])}><X size={16} /></button></header>
      <div className="ce-tools">
        <Tool label="맨 앞으로" onClick={() => onChange(reorder(layers, ids, 'front'))}><ArrowUpToLine size={16} /></Tool>
        <Tool label="앞으로" onClick={() => onChange(reorder(layers, ids, 'up'))}><MoveUp size={16} /></Tool>
        <Tool label="뒤로" onClick={() => onChange(reorder(layers, ids, 'down'))}><MoveDown size={16} /></Tool>
        <Tool label="맨 뒤로" onClick={() => onChange(reorder(layers, ids, 'back'))}><ArrowDownToLine size={16} /></Tool>
        <Tool label="좌우 가운데" off={lock} onClick={() => onChange(moved(layers, ids, W / 2 - box.x - box.w / 2, 0))}><AlignCenterVertical size={16} /></Tool>
        <Tool label="위아래 가운데" off={lock} onClick={() => onChange(moved(layers, ids, 0, H / 2 - box.y - box.h / 2))}><AlignCenterHorizontal size={16} /></Tool>
        {mine.length > 1 && !grouped && <Tool label="묶기" onClick={() => { const g = newId(); set(() => ({ g })) }}><Group size={16} /></Tool>}
        {grouped && <Tool label="묶음 풀기" onClick={() => set(() => ({ g: undefined }))}><Ungroup size={16} /></Tool>}
        <Tool label={lock ? '잠금 풀기' : '잠그기'} onClick={() => set(() => ({ lock: lock ? undefined : true }))}>{lock ? <Lock size={16} /> : <LockOpen size={16} />}</Tool>
        <Tool label="복제" off={lock} onClick={() => { const add = cloned(mine); onChange([...layers, ...add]); onPick(add.map(l => l.id)) }}><Copy size={16} /></Tool>
        <Tool label="지우기" off={lock} onClick={() => { onChange(layers.filter(l => !ids.includes(l.id))); onPick([]) }}><Trash2 size={16} /></Tool>
      </div>
      {lock && <span className="rv-sub">잠겨 있어 움직이지 않습니다. 옮기거나 지우려면 잠금을 풀어 주세요.</span>}
      {one?.t === 'text' && <label>글<textarea ref={area} className="input" rows={3} maxLength={900} value={typedOf(one, doc, page)} onChange={e => onType(one.id, e.target.value)} /></label>}
      {look && <>
        <div className="ce-row">
          <label>글꼴<select className="select" value={look.font ?? 'noto'} onChange={e => { const font = e.target.value as Look['font'], has = WEIGHTS[font!]; style({ font, wt: has.includes(look.wt ?? 700) ? look.wt : has.at(-1), hotWt: undefined }) }}>{fontsOf(doc).map(f => <option key={f.key} value={f.key}>{f.name}</option>)}</select></label>
          <label>굵기<select className="select" value={look.wt ?? 700} onChange={e => style({ wt: Number(e.target.value) })}>{WEIGHTS[look.font ?? 'noto'].map(w => <option key={w} value={w}>{{ 300: '더 얇게', 600: '조금 굵게', 400: '얇게', 500: '보통', 700: '굵게', 800: '더 굵게', 900: '가장 굵게' }[w]}</option>)}</select></label>
        </div>
        <div className="ce-row three">
          <Num label="크기" value={look.size} min={8} max={400} onChange={v => style({ size: v, lh: (look.lh ?? look.size * 1.45) / look.size * v, fit: undefined }, 'size')} />
          <Num label="줄 간격" value={(look.lh ?? look.size * 1.45) / look.size} min={0.8} max={3} step={0.05} onChange={v => style({ lh: v * look.size }, 'lh')} />
          <Num label="글자 간격" value={(look.sp ?? -0.03) * 100} min={-10} max={50} onChange={v => style({ sp: v / 100 }, 'sp')} />
        </div>
        <div className="ce-tools">
          {([['left', '왼쪽 맞춤', AlignLeft], ['center', '가운데 맞춤', AlignCenter], ['right', '오른쪽 맞춤', AlignRight]] as const).map(([k, name, Icon]) => <Tool key={k} label={name} on={(look.align ?? 'left') === k} onClick={() => style({ align: k, justify: undefined })}><Icon size={16} /></Tool>)}
          {one?.t === 'text' && <Button kind="outline" size="sm" onMouseDown={e => e.preventDefault()} onClick={strong}>고른 말 강조</Button>}
        </div>
        <Colors label="글자색" value={look.col ?? '#000000'} onPick={v => { const c = v ?? '#000000'; if (texts.every(l => l.tint && l.tint[0][0] !== '~')) onTint(texts.map(l => l.tint![0]), c); else onChange(patch(layers, texts.map(l => l.id), l => ({ tint: undefined, look: { ...l.look!, col: c } })), 'col') }} />
        <details><summary>강조한 말</summary>
          <Colors label="글자색" value={look.hotCol} none="같게" onPick={v => style({ hotCol: v ?? undefined }, 'hot')} />
          <Colors label="뒤에 칠할 색" value={look.mark} none="없음" onPick={v => style({ mark: v ?? undefined }, 'mark')} />
        </details>
      </>}
      {one?.t === 'photo' && <>
        {one.slot && photo(one.slot)}
        {!one.slot && <label className="btn btn-outline btn-sm st-pick"><ImagePlus size={13} /> 사진 넣기<input type="file" accept={PHOTO_ACCEPT} disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPhoto('', f) }} /></label>}
      </>}
      {one?.t === 'shape' && one.k !== 'fade' && one.k !== 'glass' && <>
        <Colors label="채우기" value={one.fill} none={one.k === 'check' || one.k === 'tris' ? undefined : '없음'} onPick={v => { if (one.tint && v) onTint([one.tint[0]], v); else set(() => ({ fill: v, tint: undefined }), 'fill') }} />
        {one.k === 'check' && <Colors label="사이 색" value={one.fill2} none="없음" onPick={v => set(() => ({ fill2: v }), 'fill2')} />}
        {one.k !== 'check' && one.k !== 'tris' && <><Range label={`테 굵기 ${one.line ?? 0}`} value={one.line ?? 0} min={0} max={30} step={1} onChange={v => set(() => ({ line: v || undefined, ink: one.ink ?? '#000000' }), 'line')} />{!!one.line && <Colors label="테 색" value={one.ink} onPick={v => set(() => ({ ink: v ?? '#000000' }), 'ink')} />}</>}
        {one.k === 'tris' && <Num label="개수" value={one.n ?? 1} min={1} max={60} onChange={v => set(() => ({ n: Math.round(v) }), 'n')} />}
        {one.k === 'bubble' && <><Range label="꼬리 자리" value={one.tip ?? 0.5} min={0.08} max={0.92} step={0.01} onChange={v => set(() => ({ tip: v }), 'tip')} /><Button kind="outline" size="sm" onClick={() => set(l => ({ up: !l.up }))}>꼬리 위아래 바꾸기</Button></>}
      </>}
      {one && (one.t === 'photo' || (one.t === 'shape' && one.k === 'box')) && <Range label="모서리 둥글게" value={typeof one.rd === 'number' ? one.rd : one.rd ? Math.max(...one.rd) : 0} min={0} max={Math.round(Math.min(one.w, one.h) / 2)} step={1} onChange={v => set(() => ({ rd: v || undefined }), 'rd')} />}
      {one?.t === 'art' && one.fill && <Colors label="색" value={one.fill} onPick={v => set(() => ({ fill: v ?? '#000000' }), 'fill')} />}
      <Range label={`투명도 ${Math.round((mine[0].o ?? 1) * 100)}%`} value={mine[0].o ?? 1} min={0.05} max={1} step={0.05} onChange={v => set(() => ({ o: v < 1 ? v : undefined }), 'o')} />
    </section>
  )
}

/** 넣기: 글 · 사진 · 도형 · 로고 */
export function AddBar({ doc, busy, layers, onAdd, onPhotos, onLibrary }: { doc: StudioDoc; busy: boolean; layers: Layer[]; onAdd: (l: Layer) => void; onPhotos: (f: File) => void; onLibrary: () => void }) {
  const { w: W, h: H } = sizeOf(doc), deck = doc.size === 'a4', font = deck ? 'deck' : 'noto'
  const [open, setOpen] = useState(false), box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const shut = (e: Event) => { if (!(e.target instanceof Node && box.current?.contains(e.target))) setOpen(false) }, esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', shut); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', shut); document.removeEventListener('keydown', esc) }
  }, [open])
  const add = (l: Layer) => { setOpen(false); onAdd(l) }, off = busy || !layers.length
  return (
    <div className="ce-add" role="toolbar" aria-label="넣기">
      <Button kind="outline" size="sm" disabled={off} onClick={() => add(NEW.text(W, H, true, font))}><Type size={13} /> 제목</Button>
      <Button kind="outline" size="sm" disabled={off} onClick={() => add(NEW.text(W, H, false, font))}><Type size={13} /> 글</Button>
      <label className="btn btn-outline btn-sm st-pick"><ImagePlus size={13} /> 사진<input type="file" accept={PHOTO_ACCEPT} disabled={off} aria-label="사진 넣기" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPhotos(f) }} /></label>
      <Button kind="outline" size="sm" disabled={off} onClick={onLibrary}><Images size={13} /> 사진함</Button>
      <span className="ce-menu" ref={box}><Button kind="outline" size="sm" disabled={off} aria-expanded={open} onClick={() => setOpen(!open)}><Shapes size={13} /> 도형 · 로고</Button>
        {open && <div>
          {SHAPE_ADD.map((k: ShapeKind) => <button key={k} type="button" onClick={() => add(NEW.shape(k, W, H))}>{shapeName(k)}</button>)}
          {(deck ? DECK_ART : ART_ADD).map(n => <button key={n} type="button" onClick={() => { const im = art[n], w = n === 'logo' ? 300 : Math.min(im.width, 500); add(NEW.art(n, w, n === 'logo' ? w * 60.415 / 190 : w * im.height / im.width, W, H)) }}>{artName(n)}</button>)}
        </div>}
      </span>
    </div>
  )
}

/** 이 장의 요소를 앞에서부터. 겹쳐 있거나 잠긴 것도 여기서 고름 */
export function LayerList({ doc, page, layers, picked, onPick }: { doc: StudioDoc; page: number; layers: Layer[]; picked: string[]; onPick: (ids: string[]) => void }) {
  return <details className="ce-list"><summary>요소 순서 {layers.length}개 (앞에서부터)</summary>
    <ol>{[...layers].reverse().map(l => <li key={l.id}><button type="button" aria-pressed={picked.includes(l.id)} onClick={() => onPick([l.id])}>{l.lock && <Lock size={12} aria-label="잠김" />}{layerName(l, doc, page)}</button></li>)}</ol>
  </details>
}

/** 사진함: 제작실에 올린 사진을 다시 씀 */
export function PhotoLibrary({ onPick, onClose }: { onPick: (p: StudioPhoto) => void; onClose: () => void }) {
  const { api, toast } = useApp()
  const [list, setList] = useState<StudioPhoto[]>([]), [end, setEnd] = useState(false), [busy, setBusy] = useState(false)
  const more = async (from: number) => {
    setBusy(true)
    try { const got = await api.studioLibrary(from); setList(l => [...l.slice(0, from), ...got]); setEnd(got.length < 12) } catch (e) { toast(friendlyError(e)) } finally { setBusy(false) }
  }
  useEffect(() => { void more(0) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="ce-panel" aria-label="사진함">
      <header><b>사진함</b><button type="button" className="icon-btn" aria-label="사진함 닫기" onClick={onClose}><X size={16} /></button></header>
      <span className="rv-sub">제작실에 올린 사진입니다. 누르면 이 장에 들어갑니다.</span>
      {!list.length && !busy && <span className="rv-sub">아직 올린 사진이 없습니다.</span>}
      <ul className="ce-photos">{list.map(p => <li key={p.id}><Thumb photo={p} onPick={() => onPick(p)} /></li>)}</ul>
      {!end && <Button kind="outline" size="sm" disabled={busy} onClick={() => void more(list.length)}>{busy ? '불러오는 중' : '더 보기'}</Button>}
    </section>
  )
}
function Thumb({ photo, onPick }: { photo: StudioPhoto; onPick: () => void }) {
  const { api } = useApp()
  const [url, setUrl] = useState('')
  useEffect(() => {
    let live = true, made = ''
    api.studioPhotoFile(photo).then(b => createImageBitmap(b)).then(im => {
      // 큰 그림을 여러 장 들고 있지 않게 작게 줄여 둠
      const c = document.createElement('canvas'), k = 240 / Math.min(im.width, im.height)
      c.width = c.height = 240
      c.getContext('2d')!.drawImage(im, (240 - im.width * k) / 2, (240 - im.height * k) / 2, im.width * k, im.height * k)
      im.close()
      c.toBlob(b => { if (b && live) { made = URL.createObjectURL(b); setUrl(made) } }, 'image/jpeg', 0.8)
    }).catch(() => undefined)
    return () => { live = false; if (made) URL.revokeObjectURL(made) }
  }, [api, photo])
  return <button type="button" title={photo.name} aria-label={photo.name} onClick={onPick}>{url ? <img src={url} alt="" /> : null}</button>
}
