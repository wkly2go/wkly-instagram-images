// 왼쪽 도구 판 (2026-12-24): 사진 · 글자 · 요소 · 순서. 누르면 가운데에, 끌면 놓은 자리에 들어감
import { useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, GripVertical, ImagePlus, Lock, LockOpen } from 'lucide-react'
import { friendlyError } from '../../../lib/api'
import { useApp } from '../../../lib/app'
import { grid, GRIDS, paper, placed, textSet, TEXT_SETS } from '../../../lib/studio/arrange'
import { art } from '../../../lib/studio/brush'
import { newSlot } from '../../../lib/studio/classicModel'
import { findIcons, iconName } from '../../../lib/studio/icons'
import { NEW, patch, reorder, sizeOf, type Layer, type ShapeKind } from '../../../lib/studio/layers'
import { ART_ADD, artName, DECK_ART, layerName, SHAPE_ADD, shapeName } from '../../../lib/studio/names'
import type { StudioDoc, StudioPhoto } from '../../../lib/studio/model'
import { PHOTO_ACCEPT } from '../../../lib/studio/pictures'
import { PATHS } from '../../../lib/studio/shapes'
import { Button } from '../../ui'
import { carrying, type Carry } from './acts'
import { Colors, Mini, Tool } from './bits'

/** 누르거나 끌어서 넣는 단추 */
function Put({ label, off, carry, onAdd, children, name }: { label: string; off: boolean; carry: () => Carry; onAdd: () => void; children: ReactNode; /** 아래에 이름을 보임 */ name?: boolean }) {
  const start = (e: DragEvent) => { carrying.now = carry(); e.dataTransfer.setData('text/plain', label); e.dataTransfer.effectAllowed = 'copy' }
  return <button type="button" className="dk-put" title={label} aria-label={label} disabled={off} draggable={!off} onDragStart={start} onDragEnd={() => { carrying.now = null }} onClick={onAdd}>{children}{name && <span>{label}</span>}</button>
}
/** 여러 번 넣어도 겹치지 않게 새 이름표로 */
const fresh = (list: Layer[], g = list.length > 1) => { const mark = `n${Math.random().toString(36).slice(2, 9)}`; return list.map(l => ({ ...l, id: `n${Math.random().toString(36).slice(2, 9)}`, ...(g ? { g: mark } : {}) })) }

export function PhotoPanel({ doc, off, holes, onUpload, onPhoto, onAdd }: { doc: StudioDoc; off: boolean; /** 이 콘텐츠의 빈 사진 자리 수 */ holes: number; onUpload: (f: File[]) => void; onPhoto: (p: StudioPhoto) => void; onAdd: (list: Layer[]) => void }) {
  const { w: W, h: H } = sizeOf(doc)
  const cells = (key: string) => { let n = Number(newSlot(doc).slice(1)); return placed(grid(key, W, H, GRIDS.find(g => g.key === key)!.at.map(() => `c${n++}`)), W, H) }
  return <>
    <label className="btn btn-primary btn-sm st-pick"><ImagePlus size={14} /> 사진 올리기<input type="file" multiple accept={PHOTO_ACCEPT} disabled={off} aria-label="사진 올리기" onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onUpload(f) }} /></label>
    <span className="rv-sub">{holes ? `빈 사진 자리가 ${holes}곳 있습니다. 여러 장을 한꺼번에 고르면 차례로 채웁니다.` : '여러 장을 한꺼번에 고르면 이 장에 나란히 놓습니다.'} 복사한 사진은 화면에 바로 붙여넣을 수 있습니다.</span>
    <h3>사진 자리 배열</h3>
    <ul className="dk-shapes">{GRIDS.map(g => <li key={g.key}><Put label={g.name} off={off} carry={() => ({ kind: 'layers', make: () => cells(g.key) })} onAdd={() => onAdd(cells(g.key))}><Mini w={52} h={52} list={g.at.map(([x, y, w, h], i) => ({ id: String(i), t: 'shape', k: 'box', x: x * 104, y: y * 104, w: w * 104 - 6, h: h * 104 - 6, fill: '#606060' }))} /></Put></li>)}</ul>
    <h3>올린 사진</h3>
    <span className="rv-sub">누르면 넣고, 사진 자리 위로 끌면 그 자리에 들어갑니다.</span>
    <Library off={off} onPick={onPhoto} stamp={Object.values(doc.photos).join()} />
  </>
}

/** 사진함: 제작실에 올린 사진을 다시 씀 */
function Library({ off, onPick, stamp }: { off: boolean; onPick: (p: StudioPhoto) => void; stamp: string }) {
  const { api, toast } = useApp()
  const [list, setList] = useState<StudioPhoto[]>([]), [end, setEnd] = useState(false), [busy, setBusy] = useState(false)
  const more = async (from: number) => {
    setBusy(true)
    try { const got = await api.studioLibrary(from); setList(l => [...l.slice(0, from), ...got]); setEnd(got.length < 12) } catch (e) { toast(friendlyError(e)) } finally { setBusy(false) }
  }
  useEffect(() => { void more(0) }, [stamp]) // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    {!list.length && !busy && <span className="rv-sub">아직 올린 사진이 없습니다.</span>}
    <ul className="ce-photos">{list.map(p => <li key={p.id}><Put label={p.name} off={off} carry={() => ({ kind: 'photo', id: p.id })} onAdd={() => onPick(p)}><Thumb photo={p} /></Put></li>)}</ul>
    {!end && <Button kind="outline" size="sm" disabled={busy} onClick={() => void more(list.length)}>{busy ? '불러오는 중' : '더 보기'}</Button>}
  </>
}
function Thumb({ photo }: { photo: StudioPhoto }) {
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
  return url ? <img src={url} alt="" draggable={false} /> : null
}

export function TextPanel({ doc, off, onAdd }: { doc: StudioDoc; off: boolean; onAdd: (list: Layer[]) => void }) {
  const { w: W, h: H } = sizeOf(doc), make = (key: string) => placed(textSet(key), W, H), deck = doc.size === 'a4', font = deck ? 'deck' : 'noto'
  return <>
    <Button kind="primary" size="sm" disabled={off} onClick={() => onAdd([NEW.text(W, H, true, font)])}>제목 넣기</Button>
    <Button kind="outline" size="sm" disabled={off} onClick={() => onAdd([NEW.text(W, H, false, font)])}>본문 넣기</Button>
    {!deck && <><h3>글 묶음</h3>
    <ul className="dk-sets">{TEXT_SETS.map(s => <li key={s.key}><Put name label={s.name} off={off} carry={() => ({ kind: 'layers', make: () => make(s.key) })} onAdd={() => onAdd(make(s.key))}><Mini w={250} h={84} list={s.make()} /></Put></li>)}</ul></>}
  </>
}

const LINES: { name: string; more: Partial<Layer> }[] = [{ name: '선', more: {} }, { name: '점선', more: { dash: true } }, { name: '화살표', more: { tips: 1 } }, { name: '양쪽 화살표', more: { tips: 2 } }]
export function PartPanel({ doc, layers, off, used, onAdd, onChange }: { doc: StudioDoc; layers: Layer[]; off: boolean; used: string[]; onAdd: (list: Layer[]) => void; onChange: (list: Layer[], tag?: string) => void }) {
  const { w: W, h: H } = sizeOf(doc), [q, setQ] = useState(''), [all, setAll] = useState(false)
  const icons = useMemo(() => findIcons(q), [q]), some = all || q ? icons : icons.slice(0, 40)
  const shape = (k: ShapeKind): Layer => ({ ...NEW.shape(k, W, H), ...(PATHS.some(p => p.key === k) ? { w: 260, h: k === 'pill' ? 110 : 260, x: W / 2 - 130, y: H / 2 - (k === 'pill' ? 55 : 130), fill: '#ffff00', line: undefined, ink: undefined } : {}) })
  const wordmark = (n: string) => { const im = art[n], w = n === 'logo' ? 300 : Math.min(im?.width ?? 300, 500); return NEW.art(n, w, n === 'logo' ? w * 60.415 / 190 : w * (im?.height ?? 100) / (im?.width ?? 300), W, H) }
  const put = (label: string, make: () => Layer[], face: ReactNode) => <Put label={label} off={off} carry={() => ({ kind: 'layers', make: () => fresh(make()) })} onAdd={() => onAdd(fresh(make()))}>{face}</Put>
  const base = layers.find(l => l.t === 'shape' && l.k === 'box' && l.lock && l.w >= W * 0.95 && l.h >= H * 0.95)
  return <>
    <Colors label="이 장의 바탕색" used={used} value={base?.fill ?? '#ffffff'} onPick={v => onChange(paper(layers, W, H, v ?? '#ffffff'), 'paper')} />
    <h3>선과 화살표</h3>
    <ul className="dk-shapes">{LINES.map(l => <li key={l.name}>{put(l.name, () => [NEW.line(W, H, l.more)], <Mini w={52} h={52} list={[{ id: 'l', t: 'shape', k: 'line', x: 0, y: 0, w: 100, h: 20, line: 5, ink: '#5a5f69', ...l.more }]} />)}</li>)}</ul>
    <h3>도형</h3>
    <ul className="dk-shapes">{[...SHAPE_ADD.filter(k => k !== 'glass'), ...PATHS.map(p => p.key)].map(k => <li key={k}>{put(shapeName(k), () => [shape(k)], <Mini w={52} h={52} list={[{ ...shape(k), fill: k === 'check' ? '#000000' : '#5a5f69', line: undefined, ...(k === 'tris' ? { n: 4, w: 160, h: 40, step: 40 } : k === 'check' ? { w: 112, cell: 14, fill2: '#ffff00' } : {}) }]} />)}</li>)}</ul>
    <h3>아이콘</h3>
    <input className="input" type="search" value={q} aria-label="아이콘 찾기" placeholder="찾기: 위치, 시계, 선물, 커피" onChange={e => setQ(e.target.value)} />
    {!icons.length && <span className="rv-sub">맞는 아이콘이 없습니다. 다른 말로 찾아 보세요.</span>}
    <ul className="dk-shapes">{some.map(n => <li key={n}>{put(iconName(n), () => [NEW.icon(n, W, H)], <Mini w={52} h={52} pad={12} list={[{ id: 'i', t: 'icon', name: n, x: 0, y: 0, w: 24, h: 24, fill: '#333842', line: 2 }]} />)}</li>)}</ul>
    {some.length < icons.length && <Button kind="outline" size="sm" onClick={() => setAll(true)}>아이콘 {icons.length}개 모두 보기</Button>}
    <h3>{doc.size === 'a4' ? '로고' : '더위클리 로고와 글자'}</h3>
    <ul className="dk-shapes two">{(doc.size === 'a4' ? DECK_ART : ART_ADD).map(n => <li key={n}>{put(artName(n), () => [wordmark(n)], <Mini w={112} h={60} list={[wordmark(n)]} />)}</li>)}</ul>
  </>
}

/** 이 장의 요소를 앞에서부터. 겹쳐 있거나 잠긴 것도 여기서 고르고, 끌어서 순서를 바꿈 */
export function OrderPanel({ doc, page, layers, picked, off, onPick, onChange }: { doc: StudioDoc; page: number; layers: Layer[]; picked: string[]; off: boolean; onPick: (ids: string[]) => void; onChange: (list: Layer[]) => void }) {
  const [held, setHeld] = useState<string | null>(null), [to, setTo] = useState<string | null>(null)
  const drop = () => {
    if (held && to && held !== to) { const me = layers.find(l => l.id === held)!, rest = layers.filter(l => l.id !== held), i = rest.findIndex(l => l.id === to), down = layers.indexOf(me) > layers.findIndex(l => l.id === to); onChange([...rest.slice(0, down ? i : i + 1), me, ...rest.slice(down ? i : i + 1)]) }
    setHeld(null); setTo(null)
  }
  return <>
    <span className="rv-sub">위에 있을수록 앞에 보입니다. 끌어서 순서를 바꿉니다.</span>
    <ol className="dk-order">{[...layers].reverse().map(l => <li key={l.id} className={to === l.id && held ? 'to' : ''} draggable={!off} onDragStart={e => { setHeld(l.id); e.dataTransfer.setData('text/plain', ''); e.dataTransfer.effectAllowed = 'move' }} onDragOver={e => { if (held) { e.preventDefault(); setTo(l.id) } }} onDrop={e => { if (held) { e.preventDefault(); e.stopPropagation(); drop() } }} onDragEnd={() => { setHeld(null); setTo(null) }}>
      <GripVertical size={14} aria-hidden="true" />
      <button type="button" aria-pressed={picked.includes(l.id)} onClick={() => onPick([l.id])}>{layerName(l, doc, page)}</button>
      {picked.includes(l.id) && <><Tool label="앞으로" off={off} onClick={() => onChange(reorder(layers, [l.id], 'up'))}><ChevronUp size={14} /></Tool><Tool label="뒤로" off={off} onClick={() => onChange(reorder(layers, [l.id], 'down'))}><ChevronDown size={14} /></Tool></>}
      <Tool label={l.lock ? '잠금 풀기' : '잠그기'} on={!!l.lock} off={off} onClick={() => onChange(patch(layers, [l.id], () => ({ lock: l.lock ? undefined : true })))}>{l.lock ? <Lock size={14} /> : <LockOpen size={14} />}</Tool>
    </li>)}</ol>
  </>
}
