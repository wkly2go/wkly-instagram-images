// 위클리 보드 '디자인' 칸의 동작 — 만든 뼈대를 보드에 놓고, 사진을 칸에 넣고, 보정하고, 색 · 크기를 바꿈 (규칙은 lib/boardDesign.ts)
//  - 모두 되돌리기(Ctrl+Z) 한 번에 돌아감 · 사진 원본은 지우지 않음(보정 · 모양은 새 그림으로 만들고 원본을 가리킴)
import type { PEl } from '../lib/boardProps'
import { CaptureUpdateAction, convertToExcalidrawElements, exportToBlob, type Excalidraw } from '@excalidraw/excalidraw'
import { boxOfEl, build, buildPage, coverCrop, isSlot, photoInfo, refit, applyPalette, scaleCrop, shapePoints, slotFor, type Built, type Crop, type DEl, type Item, type Mask, type Palette, type PhotoInfo, type Template } from '../lib/boardDesign'
import { atScale } from '../lib/board'
import { installBoardFonts } from '../lib/boardFonts'
import { keepFrameBoxes } from '../lib/boardFrames'
import { pageList, type PageBox } from '../lib/boardPages'
import { arrangeSlides, cloneSlide, moveAfter, placeSlides, removeSlide, type SEl } from '../lib/slideMaker'
import { placeTexts } from '../lib/figmaToBoard'
import { ICONS } from '../lib/studio/icons'
import { plainTone, toned } from '../lib/studio/tone'
import type { Tone } from '../lib/studio/layers'

export type ExApi = Parameters<NonNullable<React.ComponentProps<typeof Excalidraw>['excalidrawAPI']>>[0]
type FileIn = { id: string; mimeType: string; dataURL: string; created: number }
export interface DesignHost {
  x: () => ExApi | null
  /** 지금 페이지 id (없으면 null) */
  page: () => string | null
  goPage: (id: string) => void
  toast: (t: string) => void
}
/** 보관함이 한 장에 10MB 까지 받음 */
const MAX_BYTES = 9_500_000
const SIDE = 2000
const rid = () => Math.random().toString(36).slice(2, 12)
const toUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(b) })
const canvasBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('사진을 만들지 못했습니다.'))), type, q))
/** 로고 같은 SVG 는 선명하게 크게 그려서 */
async function fromSvg(b: Blob): Promise<ImageBitmap> {
  const url = URL.createObjectURL(b)
  try {
    const im = new Image(); im.src = url; await im.decode()
    const w = im.naturalWidth || 300, h = im.naturalHeight || w, k = 1200 / Math.max(w, h), c = document.createElement('canvas')
    c.width = Math.round(w * k); c.height = Math.round(h * k)
    c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height)
    return await createImageBitmap(c)
  } finally { URL.revokeObjectURL(url) }
}
const bitmapOf = async (url: string) => createImageBitmap(await (await fetch(url)).blob())

export function designActs(h: DesignHost) {
  const need = () => { const x = h.x(); if (!x) throw new Error('보드가 아직 열리지 않았습니다.'); return x }
  const all = () => need().getSceneElementsIncludingDeleted() as never as DEl[]
  const live = () => need().getSceneElements() as never as DEl[]
  const commit = (els: readonly DEl[], select?: string[]) => need().updateScene({
    elements: els as never, captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    ...(select ? { appState: { selectedElementIds: Object.fromEntries(select.map(i => [i, true])), selectedGroupIds: {} } as never } : {}),
  })
  /** 규칙 함수로 한꺼번에 바꾸기 (바뀐 것이 없으면 그대로) */
  const put = (fn: (els: readonly PEl[]) => readonly PEl[]) => { const now = all() as never as PEl[], next = fn(now); if (next !== now) commit(next as never) }
  const pageEl = () => { const id = h.page(); return id ? live().find(e => e.id === id) ?? null : null }
  const elsOf = (b: Built) => placeTexts(keepFrameBoxes(convertToExcalidrawElements(b.skeleton as never, { regenerateIds: false }) as never, b.skeleton) as never, b.texts) as never as DEl[]
  /** 새 장을 '지금 장 뒤'로. 지금 장이 빈 장이면 그 자리를 대신함 */
  const settle = (added: DEl[], before: string[], after: string | null, keep = false) => {
    const id = added.find(e => e.type === 'frame')!.id
    const els = live()
    const empty = !keep && after && !els.some(e => e.frameId === after && !e.customData?.frameBg)
    let next: readonly DEl[] = [...all(), ...added]
    let order = after ? moveAfter([...before, id], id, after) : [...before, id]
    if (empty) { next = removeSlide(next as never as SEl[], after) as never; order = order.filter(v => v !== after) }
    // 맨 뒤에 붙은 것이면 다른 장은 건드리지 않음
    if (empty || order[order.length - 1] !== id) next = arrangeSlides(next as never as SEl[], order) as never
    commit(next, [])
    h.goPage(id)
    return id
  }
  const pagesNow = () => pageList(live() as never as PageBox[]).map(p => p.id)
  const spot = () => placeSlides(live() as never as PageBox[], 1, 'slide')[0]

  async function addPage(t: Pick<Template, 'name' | 'w' | 'h' | 'items'>, c: Palette) {
    await installBoardFonts()
    const at = spot()
    settle(elsOf(buildPage(t, c, at, rid())), pagesNow(), h.page())
  }
  /** 요소 묶음을 지금 페이지 가운데에 (페이지가 없으면 화면 가운데) */
  async function addItems(items: readonly Item[], c: Palette, o: { w: number; h: number; group?: boolean; fit?: number }) {
    await installBoardFonts()
    const x = need(), page = pageEl(), app = x.getAppState()
    const box = page ?? { x: -app.scrollX, y: -app.scrollY, width: app.width / app.zoom.value, height: app.height / app.zoom.value }
    const k = o.fit ? Math.min(box.width * o.fit / o.w, box.height * o.fit / o.h) : Math.min(box.width, box.height) / 1080
    const n = live().filter(e => e.frameId === page?.id && !e.customData?.frameBg).length % 6
    const at = { x: box.x + (box.width - o.w * k) / 2 + n * 18 * k, y: box.y + (box.height - o.h * k) / 2 + n * 18 * k, k }
    const tag = rid()
    const added = elsOf(build(items, c, at, i => `ds-${tag}-${i}`, o.group && items.length > 1 ? `dg-${tag}` : undefined)).map(e => (page ? { ...e, frameId: page.id } : e))
    commit([...all(), ...added], added.map(e => e.id))
  }

  // ── 사진 ──
  const addFile = (f: FileIn) => need().addFiles([f] as never)
  const fileOf = (id: string) => (need().getFiles() as never as Record<string, FileIn>)[id]
  /** 사진을 보드에 맞는 크기(긴 쪽 2000px)로 줄여 넣어 둠 */
  async function takePhoto(b: Blob): Promise<PhotoInfo> {
    let im: ImageBitmap
    try { im = b.type === 'image/svg+xml' ? await fromSvg(b) : await createImageBitmap(b) } catch { throw new Error('열 수 없는 사진입니다. JPG · PNG · WEBP 로 바꿔 다시 넣어 주세요.') }
    const k = Math.min(1, SIDE / Math.max(im.width, im.height)), c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k))
    c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height); im.close()
    const file = await bake(c, /png|webp|svg|gif/.test(b.type))
    return { src: file.id, w: c.width, h: c.height }
  }
  /** 캔버스 → 보드 그림 파일. 비치는 그림은 PNG, 너무 크면 흰 바탕 JPG */
  async function bake(c: HTMLCanvasElement, alpha: boolean): Promise<FileIn> {
    let out = await canvasBlob(c, alpha ? 'image/png' : 'image/jpeg', 0.9)
    if (out.size > MAX_BYTES) {
      const w = document.createElement('canvas'); w.width = c.width; w.height = c.height
      const g = w.getContext('2d')!; g.fillStyle = '#ffffff'; g.fillRect(0, 0, w.width, w.height); g.drawImage(c, 0, 0)
      out = await canvasBlob(w, 'image/jpeg', 0.85)
    }
    const f = { id: `ph${rid()}${rid()}`, mimeType: out.type, dataURL: await toUrl(out), created: Date.now() }
    addFile(f)
    return f
  }
  /** 원본 + 보정 + 모양 → 그 칸에 놓을 그림 값 */
  async function dress(p: PhotoInfo, w: number, ht: number, crop?: Crop | null): Promise<Partial<DEl>> {
    const src = fileOf(p.src)
    if (!src) throw new Error('원본 사진을 아직 받는 중입니다. 잠시 뒤 다시 눌러 주세요.')
    const tone = (p.tone ?? [0, 0, 0, 0]) as Tone, plain = plainTone(tone)
    const keep = (cr: Crop | null | undefined, nw: number, nh: number) => (cr ? coverCrop(nw, nh, w, ht, scaleCrop(cr, nw, nh)) : coverCrop(nw, nh, w, ht))
    if (plain && !p.mask) return { fileId: p.src, crop: keep(crop, p.w, p.h), customData: { photo: { src: p.src, w: p.w, h: p.h } } }
    const im = await bitmapOf(src.dataURL)
    const alpha = !/jpeg/.test(src.mimeType)
    const pic: CanvasImageSource & { width: number; height: number } = plain ? im : toned(im, tone)
    let f: FileIn, cr: Crop | null = null
    if (p.mask) {
      const k = Math.min(2, SIDE / Math.max(w, ht)), c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(ht * k))
      const g = c.getContext('2d')!, s = keep(crop, pic.width, pic.height)
      g.beginPath()
      if (p.mask === 'oval') g.ellipse(c.width / 2, c.height / 2, c.width / 2, c.height / 2, 0, 0, Math.PI * 2)
      else shapePoints(p.mask, c.width, c.height).forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)))
      g.clip()
      g.drawImage(pic, s.x, s.y, s.width, s.height, 0, 0, c.width, c.height)
      f = await bake(c, true)
    } else {
      const c = document.createElement('canvas'); c.width = pic.width; c.height = pic.height
      c.getContext('2d')!.drawImage(pic, 0, 0)
      f = await bake(c, alpha)
      cr = keep(crop, c.width, c.height)
    }
    im.close()
    return { fileId: f.id, crop: cr, customData: { photo: { src: p.src, w: p.w, h: p.h, ...(p.mask ? { mask: p.mask, ...(crop ? { crop } : {}) } : {}), ...(plain ? {} : { tone }) } } }
  }
  const imageEl = (x: number, y: number, width: number, height: number, fileId: string) => (convertToExcalidrawElements([{ type: 'image', fileId, x, y, width, height }] as never)[0] as never as DEl)
  /** customData 는 합침 — 피그마에서 온 표시 · 레이어 이름을 지우면 다음 맞추기 때 고친 것이 덮임 */
  const bumped = (e: DEl, p: Partial<DEl>): DEl => ({ ...e, ...p, ...(p.customData ? { customData: { ...e.customData, ...p.customData } } : {}), version: e.version + 1, versionNonce: Math.floor(Math.random() * 2e9) + 1, updated: Date.now() })
  /** 고른 사진 한 장 (아이콘 제외) */
  const pickedPhoto = (ids: readonly string[]) => { const e = ids.length === 1 ? live().find(v => v.id === ids[0]) : undefined; return e?.type === 'image' && !e.customData?.icon ? e : null }

  /** 사진 넣기: 고른 사진 바꾸기 → 고른 칸 → 이 페이지의 빈칸 → 새 사진 */
  async function putPhoto(b: Blob, ids: readonly string[]) {
    const p = await takePhoto(b)
    const old = pickedPhoto(ids), slot = old ? null : slotFor(live(), ids, h.page())
    if (old) {
      const patch = await dress({ ...p, mask: photoInfo(old)?.mask, tone: photoInfo(old)?.tone }, old.width, old.height)
      commit(all().map(e => (e.id === old.id ? bumped(e, { ...patch, status: 'pending' }) : e)), [old.id])
      return
    }
    if (slot) {
      const box = boxOfEl(slot), patch = await dress({ ...p, mask: (slot.customData?.photoSlot as { mask?: Mask | null }).mask }, box.w, box.h)
      const made = { ...imageEl(box.x, box.y, box.w, box.h, patch.fileId as string), ...patch, frameId: slot.frameId ?? null, groupIds: slot.groupIds, angle: slot.angle ?? 0, roundness: slot.type === 'rectangle' ? slot.roundness ?? null : null } as DEl
      commit(all().flatMap(e => (e.id === slot.id ? [bumped(e, { isDeleted: true }), made] : [e])), [made.id])
      return
    }
    const x = need(), page = pageEl(), app = x.getAppState()
    const box = page ?? { x: -app.scrollX, y: -app.scrollY, width: app.width / app.zoom.value, height: app.height / app.zoom.value }
    const k = Math.min(box.width * 0.6 / p.w, box.height * 0.6 / p.h), w = p.w * k, ht = p.h * k
    const n = live().filter(e => e.frameId === page?.id && e.type === 'image').length % 6
    const made = { ...imageEl(box.x + (box.width - w) / 2 + n * 20, box.y + (box.height - ht) / 2 + n * 20, w, ht, p.src), customData: { photo: p }, ...(page ? { frameId: page.id } : {}) } as DEl
    commit([...all(), made], [made.id])
  }
  /** 고른 사진의 보정 · 모양을 바꿈. 이 칸에서 넣지 않은 사진도 그 자리에서 원본을 기억함 */
  /** 아직 굽는 중인 바꿈 — 막대를 옮기고 바로 모양을 눌러도 앞의 것이 빠지지 않게 함께 적용 */
  const pend = new Map<string, { tone?: Tone; mask?: Mask | null }>()
  async function restyle(id: string, change: { tone?: Tone; mask?: Mask | null }) {
    const want = { ...pend.get(id), ...change }
    pend.set(id, want)
    try {
    const e = live().find(v => v.id === id)
    if (!e) return
    let p = photoInfo(e)
    if (!p) { const f = fileOf(e.fileId as string); if (!f) throw new Error('사진을 아직 받는 중입니다. 잠시 뒤 다시 눌러 주세요.'); const im = await bitmapOf(f.dataURL); p = { src: e.fileId as string, w: im.width, h: im.height }; im.close() }
    const next = { ...p, ...want }
    const patch = await dress(next, e.width, e.height, p.mask ? p.crop : (e.crop as Crop | null))
    // 그 사이 더 새 값을 골랐거나 사진이 바뀌었으면 버림
    const now = live().find(v => v.id === id)
    if (pend.get(id) !== want || !now || now.fileId !== e.fileId) return
    commit(all().map(v => (v.id === id ? bumped(v, { ...patch, ...(next.mask ? { roundness: null } : {}), status: 'pending' }) : v)), [id])
    } finally { if (pend.get(id) === want) pend.delete(id) }
  }
  /** 고른 사진을 이 페이지 바탕으로 */
  async function asBackground(id: string) {
    const e = live().find(v => v.id === id), page = e?.frameId ? live().find(v => v.id === e.frameId) : pageEl()
    if (!e || !page) throw new Error('사진을 페이지 안에 놓은 뒤 눌러 주세요.')
    let p = photoInfo(e)
    if (!p) { const f = fileOf(e.fileId as string); if (!f) throw new Error('사진을 아직 받는 중입니다.'); const im = await bitmapOf(f.dataURL); p = { src: e.fileId as string, w: im.width, h: im.height }; im.close() }
    const patch = await dress({ ...p, mask: null }, page.width, page.height, p.mask ? p.crop : (e.crop as Crop | null))
    const rest = all().filter(v => v.id !== id), made = bumped(e, { ...patch, x: page.x, y: page.y, width: page.width, height: page.height, angle: 0, roundness: null, frameId: page.id, groupIds: [], index: null, status: 'pending' })
    const at = rest.findIndex(v => !v.isDeleted && v.frameId === page.id && !v.customData?.frameBg)
    commit(at < 0 ? [...rest, made] : [...rest.slice(0, at), made, ...rest.slice(at)], [id])
  }
  /** 선 아이콘 — 색이 든 그림 한 장 (고른 것이 아이콘이면 그 아이콘의 색 · 모양만 바꿈) */
  async function addIcon(key: string, color: string, ids: readonly string[] = []) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[key][1].split('|').map(d => `<path d="${d}"/>`).join('')}</svg>`
    // PNG 로 — 협업방 손님은 SVG 를 올릴 수 없어 저장이 막혔음
    const f = { id: (await takePhoto(new Blob([svg], { type: 'image/svg+xml' }))).src }
    const old = ids.length === 1 ? live().find(e => e.id === ids[0] && !!e.customData?.icon) : undefined
    if (old) { commit(all().map(e => (e.id === old.id ? bumped(e, { fileId: f.id, customData: { icon: { key, color } }, status: 'pending' }) : e)), [old.id]); return }
    const x = need(), page = pageEl(), app = x.getAppState()
    const box = page ?? { x: -app.scrollX, y: -app.scrollY, width: app.width / app.zoom.value, height: app.height / app.zoom.value }
    const s = Math.min(box.width, box.height) * 0.14, n = live().filter(e => e.customData?.icon && e.frameId === page?.id).length
    const made = { ...imageEl(box.x + box.width * 0.12 + (n % 5) * s * 1.2, box.y + box.height * 0.12 + (Math.floor(n / 5) % 5) * s * 1.2, s, s, f.id), customData: { icon: { key, color } }, ...(page ? { frameId: page.id } : {}) } as DEl
    commit([...all(), made], [made.id])
  }

  // ── 색 · 크기 · 내려받기 ──
  function recolor(c: Palette) {
    const id = h.page()
    if (!id) throw new Error('먼저 페이지를 만들어 주세요.')
    const els = all(), next = applyPalette(els, id, c)
    if (next !== els) commit(next)
  }
  function resizeCopy(size: { name: string; w: number; h: number }) {
    const src = pageEl()
    if (!src) throw new Error('먼저 페이지를 만들어 주세요.')
    const at = spot(), name = String(src.name || '페이지').slice(0, 40)
    const copy = cloneSlide(live() as never as SEl[], src.id, at.x - src.x, at.y - src.y, () => `sl${rid()}`, `${name} · ${size.name}`) as never as DEl[]
    settle(refit(copy, copy[copy.length - 1].id, size.w, size.h) as DEl[], pagesNow(), src.id, true)
  }
  /** 지금 페이지를 그림 파일로 */
  async function pageImage(type: 'image/png' | 'image/jpeg', scale: number) {
    const x = need(), frame = pageEl()
    if (!frame) throw new Error('먼저 페이지를 만들어 주세요.')
    const left = live().some(e => e.frameId === frame.id && isSlot(e))
    const blob = await exportToBlob({ elements: x.getSceneElements(), appState: { ...x.getAppState(), exportBackground: true, viewBackgroundColor: '#ffffff' }, getDimensions: atScale(scale), files: x.getFiles(), mimeType: type, quality: 0.92, exportPadding: 0, exportingFrame: frame } as never)
    return { blob, name: String(frame.name || '페이지'), left }
  }
  /** 회사 템플릿의 한 장을 이 보드로 */
  function pastePage(els: readonly DEl[], pageId: string, files: FileIn[]) {
    if (files.length) need().addFiles(files as never)
    const src = els.find(e => e.id === pageId)
    if (!src) return
    const at = spot()
    settle(cloneSlide(els as never as SEl[], pageId, at.x - src.x, at.y - src.y, () => `sl${rid()}`) as never as DEl[], pagesNow(), h.page())
  }
  return { addPage, addItems, putPhoto, restyle, asBackground, addIcon, recolor, resizeCopy, pageImage, pastePage, pickedPhoto, live, put }
}
export type DesignActs = ReturnType<typeof designActs>
