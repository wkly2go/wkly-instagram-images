// 캐러셀 편집 화면 (2026-12-24 대표 '인트라넷 제작소를 켄바처럼 완벽하게 개발시켜'): 왼쪽 도구 판 · 위 도구 줄 · 가운데 그림 · 아래 장 목록
//  - 저장 · 되돌리기 · 사진 올리기 · 검수 보내기는 StudioEditor 가 맡고, 여기는 배치와 손놀림만
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useWide } from './wide'
import { FileText, Image as Picture, Layers, MessageSquareText, Minus, Plus, Settings2, Shapes, Type, X } from 'lucide-react'
import { NEW, sizeOf, typedOf, type Layer } from '../../../lib/studio/layers'
import { fieldsOf, pageName, type Adjust, type SeriesKey, type StudioDoc, type StudioPhoto } from '../../../lib/studio/model'
import type { Pictures } from '../../../lib/studio/pictures'
import { Button } from '../../ui'
import './Desk.css'
import { CanvasEdit, placedOf, useFonts } from '../CanvasEdit'
import { actsOf, board, type Acts } from './acts'
import { Tool } from './bits'
import { PageStrip } from './PageStrip'
import { OrderPanel, PartPanel, PhotoPanel, TextPanel } from './SidePanels'
import { TopTools, usedColors } from './TopTools'

export type Tab = '내용' | '사진' | '글자' | '요소' | '순서' | '게시글' | '설정'
const TABS: { key: Tab; Icon: typeof Type }[] = [{ key: '내용', Icon: FileText }, { key: '사진', Icon: Picture }, { key: '글자', Icon: Type }, { key: '요소', Icon: Shapes }, { key: '순서', Icon: Layers }, { key: '게시글', Icon: MessageSquareText }, { key: '설정', Icon: Settings2 }]
const STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3]
export interface Landing { frame?: Layer | null; at?: { x: number; y: number }; /** 고른 사진을 바꾸지 않고 늘 새로 */ fresh?: boolean }

export function Desk({ series, doc, names, pics, page, layers, picked, off, locked, holes, blank, tab, header, notes, fields, caption, settings, onTab, onPick, onGo, onChange, onType, onTint, onAdjust, onUndo, onRedo, onPoint, onFiles, onPhoto, onMove, onCopy, onRemove, onAddPage }: {
  series: SeriesKey; doc: StudioDoc; /** 빈 칸에 칸 이름을 넣은 것 */ names: StudioDoc; pics: Pictures; page: number; layers: Layer[]; picked: string[]; off: boolean; locked: boolean
  holes: { page: number; text: string }[]; /** 빈 사진 자리 수 */ blank: number; tab: Tab | null
  header: (wide: ReactNode) => ReactNode; notes: ReactNode; fields: ReactNode; caption: ReactNode; settings: ReactNode
  onTab: (t: Tab | null) => void; onPick: (ids: string[]) => void; onGo: (n: number) => void
  onChange: (list: Layer[], tag?: string) => void; onType: (id: string, v: string) => void; /** 제안서에서 색을 바꿀 수 있는 글 */ onTint: (keys: string[], c: string) => void; onAdjust: (slot: string, a: Adjust) => void
  onUndo: () => void; onRedo: () => void; onPoint?: (x: number, y: number) => void
  onFiles: (f: File[], to?: Landing) => void; onPhoto: (id: string, to?: Landing) => void
  onMove: (from: number, to: number) => void; onCopy: () => void; onRemove: () => void; onAddPage: (kind: string) => void
}) {
  const { w: W, h: H } = sizeOf(doc), deck = doc.size === 'a4', tick = useFonts(doc), root = useRef<HTMLDivElement>(null)
  useEffect(() => { root.current?.scrollIntoView({ block: 'start' }) }, []) // 목록에서 내려온 자리 그대로 열리면 그림이 가려짐
  const { wide, button, over } = useWide()
  const [zoom, setZoom] = useState<number | null>(null), [room, setRoom] = useState({ w: 0, h: 0 }), stage = useRef<HTMLDivElement>(null)
  const [crop, setCrop] = useState<string | null>(null), [menu, setMenu] = useState<{ x: number; y: number; at: { x: number; y: number } } | null>(null)
  useLayoutEffect(() => {
    const el = stage.current!, see = () => { const w = el.clientWidth, h = el.clientHeight; setRoom(r => (r.w === w && r.h === h ? r : { w, h })) }
    see()
    const o = new ResizeObserver(see)
    o.observe(el)
    return () => o.disconnect()
  }, [wide])
  const pad = room.w < 700 ? 16 : 56, fit = Math.max(0.05, Math.min((room.w - pad) / W, (room.h - pad) / H)), scale = zoom ?? fit
  const stepZoom = (by: 1 | -1) => setZoom((by > 0 ? STEPS.find(s => s > scale + 0.01) : [...STEPS].reverse().find(s => s < scale - 0.01)) ?? scale)
  const zoomNow = useRef(scale)
  zoomNow.current = scale
  useEffect(() => {
    const el = stage.current!, wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); setZoom(Math.min(3, Math.max(0.1, zoomNow.current * Math.exp(-e.deltaY / 400)))) }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [wide])
  useEffect(() => { setCrop(null); setMenu(null) }, [page])
  useEffect(() => { if (crop && !picked.includes(crop)) setCrop(null) }, [crop, picked])

  const boxes = () => placedOf(layers, doc, page)
  const acts = actsOf({ doc, page, layers, picked, boxes, onChange, onPick })
  const add = (list: Layer[]) => { onChange([...layers, ...list]); onPick(list.map(l => l.id)) }
  const used = useMemo(() => usedColors(doc), [doc]), busy = off || locked
  const text = acts.one?.t === 'text' ? acts.one : null
  const panel = tab && <section className="dk-panel" aria-label={tab}>
    <header><h2>{tab === '내용' ? `${page + 1}번째 장${series === 'free' ? '' : ` · ${pageName(series, doc, page)}`}` : tab}</h2><button type="button" className="icon-btn" aria-label="판 접기" onClick={() => onTab(null)}><X size={16} /></button></header>
    {locked && tab !== '게시글' && tab !== '설정' ? <span className="rv-sub">승인한 콘텐츠라 고칠 수 없습니다.</span> : tab === '내용' ? <>
      {text && <Words layer={text} value={typedOf(text, doc, page)} onType={v => onType(text.id, v)} />}
      {fields}
      {!text && !fieldsOf(series, doc, page).length && !layers.some(l => l.t === 'photo') && <span className="rv-sub">이 장에는 채울 칸이 없습니다. '글자'나 '사진'에서 넣거나, 화면의 글을 두 번 눌러 고치세요.</span>}
    </> : tab === '사진' ? <PhotoPanel doc={doc} off={busy} holes={blank} onUpload={f => onFiles(f)} onPhoto={(p: StudioPhoto) => onPhoto(p.id)} onAdd={add} />
      : tab === '글자' ? <TextPanel doc={doc} off={busy} onAdd={add} />
      : tab === '요소' ? <PartPanel doc={doc} layers={layers} used={used} off={busy} onAdd={add} onChange={onChange} />
      : tab === '순서' ? <OrderPanel doc={names} page={page} layers={layers} picked={picked} off={busy} onPick={onPick} onChange={onChange} />
      : tab === '게시글' ? caption : settings}
  </section>

  // 마우스 · 손으로 단추를 누른 뒤에는 화면으로 돌아가 단축키(지우기 · 복사 · 방향 글쇠)가 바로 먹게. 글쇠로 누른 단추와 글 칸은 그대로
  const back = (e: MouseEvent) => {
    if (!e.detail || !(e.target instanceof Element && e.target.closest('button'))) return
    requestAnimationFrame(() => {
      const on = document.activeElement, stage = root.current?.querySelector<HTMLElement>('.ce-top')
      if (stage && (on === document.body || (on?.tagName === 'BUTTON' && root.current?.contains(on)))) stage.focus({ preventScroll: true })
    })
  }
  const view = (
    <div ref={root} className={`dk${wide ? ' wide' : ''}${deck ? ' deck' : ''}`} onClick={back}>
      {header(button)}
      {notes}
      <div className={`dk-body${tab ? '' : ' shut'}`}>
        <nav className="dk-rail" aria-label="도구">{TABS.filter(t => !deck || t.key !== '게시글').map(({ key, Icon }) => <button key={key} type="button" aria-pressed={tab === key} onClick={() => onTab(tab === key ? null : key)}><Icon size={18} aria-hidden="true" /><span>{key}</span></button>)}</nav>
        {panel}
        <div className="dk-main">
          <div className="dk-bar">{locked ? <p className="dk-hint">보기만 할 수 있습니다.</p> : <TopTools doc={doc} page={page} onTint={onTint} pics={pics} acts={acts} off={off} crop={crop} onCrop={setCrop} onAdjust={onAdjust} onPhoto={f => onFiles([f], { frame: acts.one })} onStrong={() => { onTab('내용'); window.setTimeout(() => document.querySelector<HTMLTextAreaElement>('.dk-words textarea')?.focus(), 60) }} />}</div>
          <div ref={stage} className={`dk-stage${zoom && zoom > fit ? ' big' : ''}`} onPointerDown={e => { if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('dk-hold')) { setCrop(null); onPick([]) } }}>
            <div className="dk-hold">{room.w > 0 && <CanvasEdit series={series} doc={doc} pics={pics} page={page} layers={layers} picked={picked} width={Math.round(W * scale)} tick={tick} acts={acts} crop={crop} onCrop={setCrop} onPick={onPick} onChange={onChange} onType={onType} onAdjust={onAdjust} onUndo={onUndo} onRedo={onRedo} onPoint={onPoint}
              onMenu={(x, y, at) => setMenu({ x, y, at })} onDropped={(what, at, frame) => { if (what instanceof File) onFiles([what], { frame, at, fresh: !frame }); else if (what.kind === 'photo') onPhoto(what.id, { frame, at, fresh: !frame }); else { const list = what.make(), l = Math.min(...list.map(b => b.x)), r = Math.max(...list.map(b => b.x + b.w)), t = Math.min(...list.map(b => b.y)), b = Math.max(...list.map(q => q.y + q.h)); add(list.map(q => ({ ...q, x: Math.round(q.x + at.x - (l + r) / 2), y: Math.round(q.y + at.y - (t + b) / 2) }))) } }}
              onPasteFile={f => onFiles([f], { fresh: !(acts.one?.t === 'photo' && !(acts.one.slot && doc.photos[acts.one.slot])) })} onPasteText={s => { const l = NEW.text(W, H, false, deck ? 'deck' : 'noto'); add([{ ...l, s: s.slice(0, 900) }]) }} locked={locked} label={`${page + 1}번째 장`} />}</div>
          </div>
          <div className="dk-zoom" role="group" aria-label="화면 크기 보기"><Tool label="작게 보기" onClick={() => stepZoom(-1)}><Minus size={14} /></Tool><button type="button" className="ce-tool wide" title="화면에 맞추기" aria-label={`지금 ${Math.round(scale * 100)}%. 누르면 화면에 맞춤`} onClick={() => setZoom(null)}>{Math.round(scale * 100)}%</button><Tool label="크게 보기" onClick={() => stepZoom(1)}><Plus size={14} /></Tool></div>
          <PageStrip series={series} doc={doc} pics={pics} page={page} holes={new Set(holes.map(h => h.page))} off={busy} onGo={onGo} onMove={onMove} onCopy={onCopy} onRemove={onRemove} onAdd={onAddPage} />
        </div>
      </div>
      {menu && <Menu {...menu} acts={acts} canCrop={!!(acts.one?.t === 'photo' && acts.one.slot && pics[acts.one.slot])} onCrop={() => setCrop(acts.one!.id)} onClose={() => setMenu(null)} />}
    </div>
  )
  return over(view)
}

/** 고른 글: 길게 고치거나 일부만 강조 */
function Words({ layer, value, onType }: { layer: Layer; value: string; onType: (v: string) => void }) {
  const at = useRef<HTMLTextAreaElement>(null)
  // 고른 말만 강조: 앞뒤에 ** 를 붙이거나 뗌
  const strong = () => {
    const t = at.current!, [a, b] = [t.selectionStart, t.selectionEnd], cut = value.slice(a, b)
    if (a === b) return
    onType(/^\*\*[^*]+\*\*$/.test(cut) ? value.slice(0, a) + cut.slice(2, -2) + value.slice(b) : `${value.slice(0, a)}**${cut.replaceAll('**', '')}**${value.slice(b)}`)
  }
  return <div className="dk-words"><label>고른 글<textarea ref={at} key={layer.id} className="input" rows={4} maxLength={900} value={value} onChange={e => onType(e.target.value)} /></label>
    <Button kind="outline" size="sm" onMouseDown={e => e.preventDefault()} onClick={strong}>끌어서 고른 말 강조</Button></div>
}

/** 오른쪽 누르면 나오는 목록 */
function Menu({ x, y, at, acts, canCrop, onCrop, onClose }: { x: number; y: number; at: { x: number; y: number }; acts: Acts; canCrop: boolean; onCrop: () => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), shut = useRef(onClose), [to, setTo] = useState({ x, y })
  shut.current = onClose
  useLayoutEffect(() => { const r = box.current!.getBoundingClientRect(); setTo({ x: Math.max(8, Math.min(x, innerWidth - r.width - 8)), y: Math.max(8, Math.min(y, innerHeight - r.height - 8)) }); box.current!.querySelector('button')?.focus({ preventScroll: true }) }, [x, y])
  useEffect(() => {
    const out = (e: Event) => { if (!(e.target instanceof Node && box.current?.contains(e.target))) shut.current() }
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); shut.current() } }
    document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', esc, true); window.addEventListener('blur', onClose)
    return () => { document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', esc, true); window.removeEventListener('blur', onClose) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const { mine, one, locked, grouped } = acts, some = mine.length > 0
  const rows: ([string, string, () => void] | null)[] = [
    ...(some ? [['복사', 'Ctrl C', acts.copy] as [string, string, () => void]] : []),
    ...(board.layers.length ? [['여기에 붙이기', 'Ctrl V', () => acts.paste(at)] as [string, string, () => void]] : []),
    ...(some && !locked ? [['복제', 'Ctrl D', acts.double], ['지우기', 'Delete', acts.remove]] as [string, string, () => void][] : []), null,
    ...(canCrop && !locked ? [['자르기', 'Enter', onCrop]] as [string, string, () => void][] : []), ...(one?.t === 'photo' && !locked ? [['이 장 바탕으로', '', acts.behind]] as [string, string, () => void][] : []),
    ...(some ? [['맨 앞으로', '', () => acts.order('front')], ['앞으로', 'Ctrl ]', () => acts.order('up')], ['뒤로', 'Ctrl [', () => acts.order('down')], ['맨 뒤로', '', () => acts.order('back')], null] as ([string, string, () => void] | null)[] : []),
    ...(mine.length > 1 && !grouped ? [['묶기', 'Ctrl G', acts.group]] as [string, string, () => void][] : []), ...(grouped ? [['묶음 풀기', 'Ctrl Shift G', acts.ungroup]] as [string, string, () => void][] : []),
    ...(one ? [['모양 복사', 'Ctrl Alt C', acts.copyStyle]] as [string, string, () => void][] : []), ...(some && board.style && !locked ? [['모양 붙이기', 'Ctrl Alt V', acts.pasteStyle]] as [string, string, () => void][] : []),
    ...(some ? [[locked ? '잠금 풀기' : '잠그기', '', acts.lock]] as [string, string, () => void][] : []),
  ]
  const clean = rows.filter((r, i, all) => r || (i > 0 && i < all.length - 1 && all[i - 1]))
  return createPortal(<div ref={box} className="dk-menu" role="menu" style={{ left: to.x, top: to.y }} onContextMenu={e => e.preventDefault()}>
    {clean.length ? clean.map((r, i) => (r ? <button key={r[0]} type="button" role="menuitem" onClick={() => { onClose(); r[2]() }}><span>{r[0]}</span><kbd>{r[1]}</kbd></button> : <hr key={i} />)) : <span className="rv-sub">글이나 사진 위에서 눌러 주세요.</span>}
  </div>, document.body)
}
