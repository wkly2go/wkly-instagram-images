// 위클리 보드 '디자인' 칸 (2026-12-26 대표 '위클리보드에 켄바 기능넣어')
//  템플릿 · 글자 · 요소 · 사진 · 색 · 크기 — 고르면 지금 페이지에 들어가고, 넣은 것은 하나하나 고칠 수 있음
//  규칙은 lib/boardDesign.ts · 동작은 boardDesignActs.ts · 이 칸을 열 때만 불러옴
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Download, ImagePlus, LayoutTemplate, Palette as PaletteIcon, Scaling, Shapes, Type, X } from 'lucide-react'
import { BOARD_SHAPES, DESIGN_SIZES, GRIDS, MASK_LIST, PALETTES, TEMPLATES, TEXT_SETS, gridItems, isSlot, photoInfo, shapePoints, type BoardShape, type DEl, type Item, type Palette, type Template } from '../lib/boardDesign'
import { pageList, type PageBox } from '../lib/boardPages'
import { ICONS, findIcons, iconName } from '../lib/studio/icons'
import { TONES } from '../lib/studio/tone'
import type { Tone } from '../lib/studio/layers'
import { designActs, type DesignHost } from './boardDesignActs'
import { BoardStyles, type StyleSource } from './BoardStyles'
import type { BoardStyle } from '../lib/boardStyles'
import type { PEl } from '../lib/boardProps'
import './BoardDesign.css'

export interface DesignPhoto { id: string; title: string; url: string }
export interface TeamTemplate { id: string; title: string }
type FileIn = { id: string; mimeType: string; dataURL: string; created: number }
const toUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(b) })
/** 팀원 화면만 넘김: 회사 사진 · 회사 템플릿 */
export interface DesignSource {
  photos?: () => Promise<DesignPhoto[]>
  templates?: () => Promise<TeamTemplate[]>
  styles?: StyleSource
  open?: (id: string) => Promise<{ elements: DEl[]; file: (fileId: string) => Promise<{ mimeType: string; blob: Blob } | null> } | null>
}
export interface DesignProps extends DesignHost {
  selIds: readonly string[]
  /** 고른 것 · 보드가 바뀔 때마다 달라지는 값 */
  selKey: string
  source?: DesignSource
  styles: readonly BoardStyle[]
  /** 목록을 다시 받음 */
  onStyles: () => void
  /** 이어진 곳을 새 값으로 */
  onStyleSync: (s: BoardStyle) => void
  editSel: (fn: (els: readonly PEl[], ids: readonly string[]) => readonly PEl[]) => void
  pageFrame: string | null
  /** 지금 페이지를 회사 템플릿으로 저장 */
  onSaveTemplate?: (name: string) => Promise<void>
  onClose: () => void
}
type Tab = 'tpl' | 'text' | 'el' | 'photo' | 'color' | 'size'
const TABS: { key: Tab; name: string; icon: ReactNode }[] = [
  { key: 'tpl', name: '템플릿', icon: <LayoutTemplate size={15} /> }, { key: 'text', name: '글자', icon: <Type size={15} /> }, { key: 'el', name: '요소', icon: <Shapes size={15} /> },
  { key: 'photo', name: '사진', icon: <ImagePlus size={15} /> }, { key: 'color', name: '색', icon: <PaletteIcon size={15} /> }, { key: 'size', name: '크기', icon: <Scaling size={15} /> },
]
const remember = (k: string, v?: string) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch { /* 기억 못 해도 동작 */ } return null }

/** 템플릿 · 글 묶음 미리보기 */
function Thumb({ items, w, h, c, pad = 0 }: { items: readonly Item[]; w: number; h: number; c: Palette; pad?: number }) {
  return (
    <svg className="bd-thumb" viewBox={`${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`} aria-hidden="true">
      <rect x={-pad} y={-pad} width={w + pad * 2} height={h + pad * 2} fill={c.bg} />
      {items.map((it, i) => {
        if (it.k === 'text') {
          const lh = (it.lh ?? 1.35) * it.fs, al = it.al ?? 'left'
          return <text key={i} fontSize={it.fs} fontWeight={it.b ? 700 : 400} fill={c[it.c ?? 'ink']} textAnchor={al === 'center' ? 'middle' : al === 'right' ? 'end' : 'start'}>
            {it.t.split('\n').map((l, n) => <tspan key={n} x={al === 'center' ? it.x + it.w / 2 : al === 'right' ? it.x + it.w : it.x} y={it.y + lh * (n + 0.5) + it.fs * 0.35}>{l}</tspan>)}</text>
        }
        if (it.k === 'line') return <line key={i} x1={it.x} y1={it.y} x2={it.x + it.w} y2={it.y + it.h} stroke={c[it.c ?? 'ink']} strokeWidth={Math.max(it.sw ?? 3, w / 300)} />
        const shape = it.k === 'path' ? it.shape : it.k === 'photo' && it.mask && it.mask !== 'oval' ? it.mask : null
        const paint = it.k === 'photo' ? { fill: c.soft, stroke: c.sub, strokeWidth: w / 400 } : { fill: it.fill ? c[it.fill] : 'none', stroke: it.line ? c[it.line] : 'none', strokeWidth: it.sw ?? 2 }
        const body = shape ? <polygon points={shapePoints(shape, it.w, it.h).map(([a, b]) => `${it.x + a},${it.y + b}`).join(' ')} {...paint} />
          : it.k === 'oval' || (it.k === 'photo' && it.mask === 'oval') ? <ellipse cx={it.x + it.w / 2} cy={it.y + it.h / 2} rx={it.w / 2} ry={it.h / 2} {...paint} />
            : <rect x={it.x} y={it.y} width={it.w} height={it.h} rx={(it as { r?: number }).r ?? 0} {...paint} />
        const s = Math.min(it.w, it.h) * 0.16, cx = it.x + it.w / 2, cy = it.y + it.h / 2
        return <g key={i}>{body}{it.k === 'photo' && <path d={`M${cx - s} ${cy + s * 0.7} L${cx - s * 0.2} ${cy - s * 0.4} L${cx + s * 0.35} ${cy + s * 0.25} L${cx + s * 0.6} ${cy} L${cx + s} ${cy + s * 0.7} Z`} fill={c.sub} opacity=".45" />}</g>
      })}
    </svg>
  )
}

export default function BoardDesign({ x, page, goPage, toast, selIds, selKey, source, styles, onStyles, onStyleSync, editSel, pageFrame, onSaveTemplate, onClose }: DesignProps) {
  const [tab, setTab] = useState<Tab>(() => { const t = remember('wkly-board-design'); return TABS.some(v => v.key === t) ? t as Tab : 'tpl' })
  const pick = (t: Tab) => { setTab(t); remember('wkly-board-design', t) }
  const [pal, setPal] = useState(() => PALETTES.find(p => p.key === remember('wkly-board-palette')) ?? PALETTES[0])
  const host = useRef({ x, page, goPage, toast }); host.current = { x, page, goPage, toast }
  const acts = useMemo(() => designActs({ x: () => host.current.x(), page: () => host.current.page(), goPage: id => host.current.goPage(id), toast: t => host.current.toast(t) }), [])
  const [busy, setBusy] = useState('')
  const run = async (what: string, fn: () => void | Promise<unknown>) => {
    if (busy) return
    setBusy(what)
    try { await fn() } catch (e) { toast(e instanceof Error ? e.message : '넣지 못했습니다.') } finally { setBusy('') }
  }
  const wide = TEMPLATES.filter((t, i, a) => a.findIndex(v => v.group === t.group) === i).map(t => t.group)
  const [group, setGroup] = useState('전체')
  const [q, setQ] = useState('')
  const icons = useMemo(() => findIcons(q), [q])
  const shapes = BOARD_SHAPES.filter(s => q.trim().split(/\s+/).every(w => s.name.includes(w)))

  // 회사 템플릿 · 회사 사진은 그 칸을 열 때 한 번
  const [team, setTeam] = useState<TeamTemplate[] | null>(null)
  const [photos, setPhotos] = useState<DesignPhoto[] | null>(null)
  const [failed, setFailed] = useState<{ tpl?: boolean; photo?: boolean }>({})
  useEffect(() => {
    let on = true
    if (tab === 'tpl' && !team && !failed.tpl && source?.templates) void source.templates().then(t => on && setTeam(t), () => on && setFailed(f => ({ ...f, tpl: true })))
    if (tab === 'photo' && !photos && !failed.photo && source?.photos) void source.photos().then(p => on && setPhotos(p), () => on && setFailed(f => ({ ...f, photo: true })))
    return () => { on = false }
  }, [tab, team, photos, source, failed])
  const retry = (k: 'tpl' | 'photo') => <p className="bd-note" role="status">불러오지 못했습니다. <button type="button" className="link-btn" onClick={() => setFailed(f => ({ ...f, [k]: false }))}>다시 불러오기</button></p>
  const useTeam = (t: TeamTemplate) => run(t.id, async () => {
    const got = await source?.open?.(t.id)
    const list = got ? pageList(got.elements as never as PageBox[]) : []
    if (!got || !list.length) { toast('이 템플릿에는 페이지가 없습니다.'); return }
    for (const p of list) {
      const inside = got.elements.filter(e => !e.isDeleted && (e.id === p.id || e.frameId === p.id))
      const need = new Set(inside.flatMap(e => [e.fileId as string | undefined, photoInfo(e)?.src]).filter((v): v is string => !!v))
      const files = (await Promise.all([...need].map(async id => { const f = await got.file(id); return f ? { id, mimeType: f.mimeType, dataURL: await toUrl(f.blob), created: Date.now() } : null }))).filter((f): f is FileIn => !!f)
      acts.pastePage(inside, p.id, files)
    }
    toast(`'${t.title}' ${list.length}장을 넣었습니다.`)
  })

  // 고른 것
  const picked = acts.pickedPhoto(selIds)
  void selKey
  const icon = selIds.length === 1 ? acts.live().find(e => e.id === selIds[0])?.customData?.icon as { key: string; color: string } | undefined : undefined
  const slot = selIds.length === 1 && acts.live().some(e => e.id === selIds[0] && isSlot(e))
  const info = picked ? photoInfo(picked) : null
  const tone = (info?.tone ?? [0, 0, 0, 0]) as Tone
  const [draft, setDraft] = useState<Tone | null>(null)
  const toneTimer = useRef(0)
  useEffect(() => { window.clearTimeout(toneTimer.current); setDraft(null) }, [picked?.id])
  useEffect(() => setDraft(d => (d && d.join() !== tone.join() ? d : null)), [picked?.fileId]) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = draft ?? tone
  const setTone = (t: Tone) => picked && run('보정', () => acts.restyle(picked.id, { tone: t }))
  /** 막대: 잠그지 않고 바로 — 잠그면 초점이 빠져 화살표 · 되돌리기가 멈춤. 늦게 끝난 앞 값은 restyle 이 버림 */
  const slideTone = (wait: number) => { window.clearTimeout(toneTimer.current); const id = picked?.id, t = draft; if (id && t && t.join() !== tone.join()) toneTimer.current = window.setTimeout(() => void acts.restyle(id, { tone: t }).catch(e => toast(e instanceof Error ? e.message : '바꾸지 못했습니다.')), wait) }
  const fileIn = useRef<HTMLInputElement>(null)
  const putFiles = (list: File[]) => run('사진', async () => {
    let ids: readonly string[] = selIds, n = 0
    for (const f of list.slice(0, 20)) { await acts.putPhoto(f, ids); ids = []; n++ }
    if (n > 1) toast(`사진 ${n}장을 넣었습니다.`)
    if (list.length > 20) toast('한 번에 20장까지 넣습니다. 나머지는 다시 골라 주세요.')
  })
  const putUrl = (p: DesignPhoto) => run(p.id, async () => {
    const r = await fetch(p.url)
    if (!r.ok) throw new Error('사진을 받지 못했습니다.')
    await acts.putPhoto(await r.blob(), selIds)
  })
  const [color, setColor] = useState('#141414')
  const [mix, setMix] = useState<string | null>(null)
  const download = (type: 'image/png' | 'image/jpeg', scale: number) => run('내려받기', async () => {
    const { blob, name, left } = await acts.pageImage(type, scale)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = `${name.replace(/[\\/:*?"<>|]/g, ' ').trim() || '페이지'}.${type === 'image/png' ? 'png' : 'jpg'}`; a.click()
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
    toast(left ? '내려받았습니다. 사진을 넣지 않은 칸이 남아 있습니다.' : '내려받았습니다.')
  })
  const [naming, setNaming] = useState<string | null>(null)
  const saveTpl = () => run('템플릿', async () => { await onSaveTemplate!(naming!.trim()); setNaming(null); setTeam(null) })
  const shared = (kind: '색' | '글자') => source?.styles && <BoardStyles kind={kind} list={styles.filter(s => s.kind === kind)} source={source.styles} els={acts.live() as never as PEl[]} selIds={selIds} page={pageFrame} edit={editSel} commit={acts.put} onChanged={onStyles} onSync={onStyleSync} toast={toast} />
  const label = (t: string) => <h6 className="bd-h">{t}</h6>
  const tpl = (t: Template) => <button key={t.id} type="button" className="bd-card" disabled={!!busy} onClick={() => void run(t.id, () => acts.addPage(t, pal.c))} title={`${t.name} — 지금 페이지 뒤에 넣기`}><Thumb items={t.items} w={t.w} h={t.h} c={pal.c} /><span>{t.name}</span></button>

  return (
    <aside className="bd" aria-label="디자인" onPointerDown={e => e.stopPropagation()} onWheel={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
      <div className="bd-head"><b>디자인</b>{busy && <span role="status">넣는 중</span>}<button type="button" className="icon-btn" onClick={onClose} title="디자인 칸 닫기" aria-label="디자인 칸 닫기"><X size={14} /></button></div>
      <div className="bd-tabs" role="tablist" aria-label="디자인 종류">{TABS.map(t => <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'on' : ''} onClick={() => pick(t.key)}>{t.icon}{t.name}</button>)}</div>
      <div className="bd-body" role="tabpanel">
        {tab === 'tpl' && <>
          <div className="bd-chips">{['전체', ...wide].map(g => <button key={g} type="button" className={group === g ? 'on' : ''} aria-pressed={group === g} onClick={() => setGroup(g)}>{g.replace(/ \(.*/, '')}</button>)}</div>
          {source?.templates && group === '전체' && <>
            {label('회사 템플릿')}
            {failed.tpl ? retry('tpl') : team === null ? <p className="bd-note" role="status">불러오는 중입니다.</p> : team.length === 0 ? <p className="bd-note">아직 없습니다. 아래 단추로 지금 페이지를 저장하면 여기에 모입니다.</p>
              : <ul className="bd-list">{team.map(t => <li key={t.id}><button type="button" disabled={!!busy} onClick={() => void useTeam(t)}>{t.title}</button></li>)}</ul>}
            {onSaveTemplate && (naming === null ? <button type="button" className="btn btn-outline btn-sm" onClick={() => setNaming('')}>지금 페이지를 템플릿으로 저장</button>
              : <form className="bd-save" onSubmit={e => { e.preventDefault(); if (naming.trim()) void saveTpl() }}><input autoFocus value={naming} maxLength={60} placeholder="템플릿 이름" aria-label="템플릿 이름" onChange={e => setNaming(e.target.value)} /><button type="submit" className="btn btn-primary btn-sm" disabled={!naming.trim() || !!busy}>저장</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => setNaming(null)}>취소</button></form>)}
          </>}
          {wide.filter(g => group === '전체' || group === g).map(g => <section key={g}>{label(g)}<div className={`bd-grid${/16:9/.test(g) ? ' wide' : ''}`}>{TEMPLATES.filter(t => t.group === g).map(tpl)}</div></section>)}
        </>}
        {tab === 'text' && <>{shared('글자')}<p className="bd-note">누르면 지금 페이지 가운데에 들어갑니다. 두 번 누르면 글을 고칩니다.</p>
          <div className="bd-grid one">{TEXT_SETS.map(s => {
            const h = Math.max(...s.items.map(i => (i.k === 'text' ? i.y + i.fs * (i.lh ?? 1.35) : i.y + i.h)))
            return <button key={s.id} type="button" className="bd-card" disabled={!!busy} onClick={() => void run(s.id, () => acts.addItems(s.items, pal.c, { w: s.w, h, group: true }))} aria-label={s.name} title={s.name}><Thumb items={s.items} w={860} h={Math.max(h, 150)} c={pal.c} pad={30} /></button>
          })}</div></>}
        {tab === 'el' && <>
          <input className="bd-find" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="찾기 — 화살표, 시계, 매장" aria-label="요소 찾기" />
          {shapes.length > 0 && label('도형')}
          <div className="bd-icons">{shapes.map(s => <button key={s.key} type="button" disabled={!!busy} title={s.name} aria-label={s.name} onClick={() => void run(s.key, () => acts.addItems([{ k: 'path', shape: s.key, x: 0, y: 0, ...shapeBox(s.key), fill: 'accent' }], pal.c, shapeBox(s.key)))}>
            <svg viewBox={`-6 -6 ${shapeBox(s.key).w + 12} ${shapeBox(s.key).h + 12}`} aria-hidden="true"><polygon points={shapePoints(s.key, shapeBox(s.key).w, shapeBox(s.key).h).map(p => p.join()).join(' ')} fill="currentColor" /></svg></button>)}</div>
          {label(`아이콘 ${icons.length}`)}
          <div className="bd-colors">{[...new Set(['#141414', pal.c.ink, pal.c.accent, pal.c.sub, '#ffffff', '#e03131'])].map(v => <button key={v} type="button" className={`bd-dot${(icon?.color ?? color) === v ? ' on' : ''}`} style={{ background: v }} aria-label={`아이콘 색 ${v}`} title={v} aria-pressed={(icon?.color ?? color) === v} onClick={() => { setColor(v); if (icon) void run('색', () => acts.addIcon(icon.key, v, selIds)) }} />)}
            <input type="color" value={mix ?? icon?.color ?? color} aria-label="아이콘 색 고르기" title="아이콘 색 고르기" onChange={e => { setMix(e.target.value); setColor(e.target.value) }} onBlur={() => { if (icon && mix && icon.color !== mix) void run('색', () => acts.addIcon(icon.key, mix, selIds)); setMix(null) }} /></div>
          {icons.length === 0 && shapes.length === 0 && <p className="bd-note">찾는 요소가 없습니다. 다른 낱말로 찾아 주세요.</p>}
          <div className="bd-icons">{icons.map(k => <button key={k} type="button" disabled={!!busy} title={iconName(k)} aria-label={iconName(k)} onClick={() => void run(k, () => acts.addIcon(k, color))}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[k][1].split('|').map((d, i) => <path key={i} d={d} />)}</svg></button>)}</div>
        </>}
        {tab === 'photo' && <>
          <button type="button" className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => fileIn.current?.click()}><ImagePlus size={13} /> {picked ? '고른 사진 바꾸기' : slot ? '고른 칸에 사진 넣기' : '사진 넣기'}</button>
          <input ref={fileIn} type="file" accept="image/*" multiple hidden onChange={e => { const l = [...(e.target.files ?? [])]; e.target.value = ''; if (l.length) void putFiles(l) }} />
          {!picked && <p className="bd-note">빈 사진 칸이 있으면 칸부터 채웁니다. 사진을 고르면 보정과 모양이 나옵니다.</p>}
          {picked && <>
            {label('보정')}
            <div className="bd-chips">{TONES.map(t => <button key={t.name} type="button" disabled={!!busy} className={t.tone.join() === tone.join() ? 'on' : ''} aria-pressed={t.tone.join() === tone.join()} onClick={() => void setTone(t.tone)}>{t.name}</button>)}</div>
            <div className="bd-sliders">{['밝기', '대비', '채도', '따뜻함'].map((n, i) => {
              return <label key={n}><span>{n}</span><input type="range" min={-1} max={1} step={0.05} value={shown[i]} onChange={e => setDraft(shown.map((v, j) => (j === i ? Number(e.target.value) : v)) as Tone)} onPointerUp={e => { slideTone(0); e.currentTarget.closest('.board-canvas')?.querySelector<HTMLElement>('.excalidraw-container')?.focus({ preventScroll: true }) }} onKeyUp={() => slideTone(300)} /><output>{Math.round(shown[i] * 100)}</output></label>
            })}</div>
            {label('모양')}
            <div className="bd-icons">
              <button type="button" disabled={!!busy} className={!info?.mask ? 'on' : ''} title="네모" aria-label="네모" aria-pressed={!info?.mask} onClick={() => void run('모양', () => acts.restyle(picked.id, { mask: null }))}><svg viewBox="0 0 100 100" aria-hidden="true"><rect x="8" y="8" width="84" height="84" fill="currentColor" /></svg></button>
              {MASK_LIST.map(m => <button key={m.key} type="button" disabled={!!busy} className={info?.mask === m.key ? 'on' : ''} title={m.name} aria-label={m.name} aria-pressed={info?.mask === m.key} onClick={() => void run('모양', () => acts.restyle(picked.id, { mask: m.key }))}><svg viewBox="-8 -8 116 116" aria-hidden="true">{m.key === 'oval' ? <circle cx="50" cy="50" r="50" fill="currentColor" /> : <polygon points={shapePoints(m.key, 100, m.key === 'pill' ? 60 : 100).map(p => p.join()).join(' ')} fill="currentColor" />}</svg></button>)}
            </div>
            <button type="button" className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => void run('바탕', () => acts.asBackground(picked.id))}>페이지 바탕으로 깔기</button>
          </>}
          {label('사진 칸')}
          <div className="bd-icons three">{GRIDS.map(g => <button key={g.id} type="button" disabled={!!busy} title={g.name} aria-label={g.name} onClick={() => void run(g.id, () => acts.addItems(gridItems(g.id, 800, 800), pal.c, { w: 800, h: 800, fit: 0.86 }))}><svg viewBox="0 0 100 100" aria-hidden="true">{g.at.map(([a, b, w, h], n) => <rect key={n} x={a * 104} y={b * 104} width={w * 104 - 4} height={h * 104 - 4} fill="currentColor" opacity=".35" />)}</svg></button>)}</div>
          <div className="bd-icons">{MASK_LIST.map(m => <button key={m.key} type="button" disabled={!!busy} title={`${m.name} 사진 칸`} aria-label={`${m.name} 사진 칸`} onClick={() => void run(m.key, () => acts.addItems([{ k: 'photo', x: 0, y: 0, w: 420, h: m.key === 'arch' ? 520 : m.key === 'pill' ? 250 : 420, mask: m.key }], pal.c, { w: 420, h: m.key === 'arch' ? 520 : m.key === 'pill' ? 250 : 420 }))}><svg viewBox="-8 -8 116 116" aria-hidden="true">{m.key === 'oval' ? <circle cx="50" cy="50" r="50" className="line" /> : <polygon className="line" points={shapePoints(m.key, 100, m.key === 'pill' ? 60 : 100).map(p => p.join()).join(' ')} />}</svg></button>)}</div>
          {source?.photos && <>{label('회사 사진')}{failed.photo ? retry('photo') : photos === null ? <p className="bd-note" role="status">불러오는 중입니다.</p> : photos.length === 0 ? <p className="bd-note">회사 사진이 없습니다.</p>
            : <div className="bd-grid">{photos.map(p => <button key={p.id} type="button" className="bd-card" disabled={!!busy} onClick={() => void putUrl(p)} title={p.title}><img src={p.url} alt="" loading="lazy" /><span>{p.title}</span></button>)}</div>}</>}
        </>}
        {tab === 'color' && <>{shared('색')}{label('색 조합')}<p className="bd-note">누르면 지금 페이지의 색이 한 번에 바뀝니다. 직접 칠한 도형과 사진은 그대로입니다.</p>
          <ul className="bd-pals">{PALETTES.map(p => <li key={p.key}><button type="button" className={pal.key === p.key ? 'on' : ''} aria-pressed={pal.key === p.key} disabled={!!busy} onClick={() => { setPal(p); remember('wkly-board-palette', p.key); void run('색', () => acts.recolor(p.c)) }}><i>{(['bg', 'soft', 'accent', 'sub', 'ink'] as const).map(r => <b key={r} style={{ background: p.c[r] }} />)}</i><span>{p.name}</span></button></li>)}</ul></>}
        {tab === 'size' && <>
          {label('이 페이지를 다른 크기로 복사')}
          <p className="bd-note">지금 페이지는 그대로 두고, 고른 크기로 다시 놓은 새 페이지를 만듭니다.</p>
          <ul className="bd-list">{DESIGN_SIZES.map(s => <li key={s.name}><button type="button" disabled={!!busy} onClick={() => void run(s.name, () => { acts.resizeCopy(s); toast(`${s.name} 크기로 복사했습니다.`) })}><b>{s.name}</b><small>{s.use}</small></button></li>)}</ul>
          {label('이 페이지 내려받기')}
          <div className="bd-dl"><button type="button" className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => void download('image/png', 1)}><Download size={13} /> PNG</button><button type="button" className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => void download('image/png', 2)}><Download size={13} /> PNG 두 배</button><button type="button" className="btn btn-outline btn-sm" disabled={!!busy} onClick={() => void download('image/jpeg', 1)}><Download size={13} /> JPG</button></div>
        </>}
      </div>
    </aside>
  )
}
const shapeBox = (k: BoardShape) => (['pill', 'arrow', 'ribbon', 'ticket', 'step', 'para'].includes(k) ? { w: 360, h: 180 } : k === 'bubble' ? { w: 360, h: 270 } : { w: 260, h: 260 })
