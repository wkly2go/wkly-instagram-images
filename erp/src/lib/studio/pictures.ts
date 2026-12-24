// 제작실 사진과 그림 (2026-12-22) — 사진 받기 · 줄인 사본 만들기 · 한 장을 JPG 로
import type { StudioApi } from './studioApi'
import { fontsIn, loadDeck, loadFonts } from './brush'
import { drawClassic, loadClassic } from './classic'
import { drawPage, loadStudio } from './engine'
import { drawData, isReel, type SeriesKey, type StudioDoc } from './model'

export type Pictures = Record<string, ImageBitmap>
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp'
export const PHOTO_MAX = 40 * 1024 * 1024
// 사진 id → 그림. 화면을 오가도 다시 받지 않음(너무 많으면 오래된 것부터 놓음)
const got = new Map<string, Promise<ImageBitmap>>()
const keep = (id: string, p: Promise<ImageBitmap>, box = got, most = 80) => {
  box.delete(id)
  box.set(id, p)
  p.catch(() => box.delete(id))
  while (box.size > most) box.delete(box.keys().next().value!)
  return p
}
// 제안서는 사진이 80장이 넘어 화면에서는 줄인 것을 씀. 완성본(PDF)은 deckPictures 가 장마다 원본 사본으로
const SMALL = 1100, small = new Map<string, Promise<ImageBitmap>>()
async function shrink(b: Blob): Promise<ImageBitmap> {
  const im = await createImageBitmap(b), k = SMALL / Math.max(im.width, im.height)
  if (k >= 1) return im
  try { return await createImageBitmap(im, { resizeWidth: Math.round(im.width * k), resizeHeight: Math.round(im.height * k), resizeQuality: 'high' }) } finally { im.close() }
}
/** 한 번에 여섯 장씩만 (큰 사진을 한꺼번에 풀면 메모리가 모자람) */
let turn: Promise<unknown>[] = Array(6).fill(Promise.resolve())
const inTurn = <T,>(fn: () => Promise<T>): Promise<T> => { const p = turn[0].then(fn, fn); turn = [...turn.slice(1), p.catch(() => undefined)]; return p }
export async function loadPictures(api: StudioApi, doc: StudioDoc, slots: string[]): Promise<Pictures> {
  const deck = doc.size === 'a4', box = deck ? small : got, need = slots.filter(s => doc.photos[s]), ids = [...new Set(need.map(s => doc.photos[s]))]
  // 받는 동안 오래된 것이 밀려나도 이번에 쓸 것은 놓치지 않게 따로 들고 있음
  const mine = new Map(ids.flatMap(id => (box.has(id) ? [[id, box.get(id)!] as const] : [])))
  for (const p of await api.studioPhotos(ids.filter(id => !mine.has(id)))) mine.set(p.id, box.get(p.id) ?? (deck ? keep(p.id, inTurn(() => api.studioPhotoFile(p).then(shrink)), small, 240) : keep(p.id, api.studioPhotoFile(p).then(b => createImageBitmap(b)))))
  const out: Pictures = {}
  await Promise.all(need.map(async s => { const p = mine.get(doc.photos[s]); if (p) out[s] = await p }))
  return out
}
/** 제안서 완성본 한 장: 줄이지 않은 사진으로 두 배 촘촘하게 (3056 × 2160). 그린 뒤 사진을 바로 놓음 */
export async function deckPage(api: StudioApi, doc: StudioDoc, n: number, slots: string[]): Promise<{ jpeg: Blob; width: number; height: number }> {
  await loadDeck()
  const files = await api.studioPhotos([...new Set(slots.flatMap(s => doc.photos[s] ?? []))]), made = new Map<string, ImageBitmap>()
  try {
    for (const p of files) made.set(p.id, await api.studioPhotoFile(p).then(b => createImageBitmap(b)))
    const lost = slots.find(s => doc.photos[s] && !made.has(doc.photos[s]))
    if (lost) throw new Error(`${n + 1}번째 장의 사진을 찾지 못했습니다. 그 사진을 다시 넣어 주세요.`)
    const c = drawClassic('proposal', doc, n, Object.fromEntries(slots.flatMap(s => (doc.photos[s] ? [[s, made.get(doc.photos[s])!]] : []))), false, undefined, 2), out = { jpeg: await toJpg(c, 0.88), width: c.width, height: c.height }
    c.width = c.height = 0
    return out
  } finally { made.forEach(im => im.close()) }
}

export const photoProblem = (f: File) => (!PHOTO_ACCEPT.split(',').includes(f.type) ? `${f.name}: JPG, PNG, WEBP 사진만 올릴 수 있습니다.` : f.size > PHOTO_MAX ? `${f.name}: 40MB가 넘습니다.` : null)
/** 원본은 드라이브로, 화면에서는 긴 변 2400 사본을 씀 */
export async function addPicture(api: StudioApi, item: string, file: File, fine = true, size?: (w: number, h: number) => void): Promise<string> {
  const raw = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error(`${file.name}: 이 사진을 읽지 못했습니다.`) })
  size?.(raw.width, raw.height)
  const k = Math.min(1, 2400 / Math.max(raw.width, raw.height))
  const c = document.createElement('canvas')
  c.width = Math.round(raw.width * k)
  c.height = Math.round(raw.height * k)
  const x = c.getContext('2d')!
  x.fillStyle = '#fff' // 투명한 PNG 바탕
  x.fillRect(0, 0, c.width, c.height)
  x.drawImage(raw, 0, 0, c.width, c.height)
  raw.close()
  const work = await toJpg(c, 0.92)
  const p = await api.addStudioPhoto(item, work, file)
  if (fine) void keep(p.id, createImageBitmap(work)); else void keep(p.id, shrink(work), small, 240)
  return p.id
}

const toJpg = (c: HTMLCanvasElement, q: number, type = 'image/jpeg') => new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('그림을 만들지 못했습니다.'))), type, q))
/** 그리기 전에 글꼴과 그림 받기 */
export const loadArt = (doc: StudioDoc): Promise<unknown> => (doc.size === 'a4' ? loadDeck() : doc.classic ? Promise.all([loadClassic(), loadFonts(fontsIn(doc))]) : loadStudio())
export function paint(key: SeriesKey, doc: StudioDoc, pics: Pictures, n: number, preview: boolean, skip?: string): HTMLCanvasElement {
  if (doc.classic) return drawClassic(key, doc, n, pics, preview, skip)
  return drawPage(key, drawData(key, doc, preview), n, pics, doc.adjust, { feed: !isReel(key) }) as HTMLCanvasElement
}
/** 검수함에 올릴 한 장 (JPG). 이름이 .png 면 PNG */
export async function pageFile(key: SeriesKey, doc: StudioDoc, pics: Pictures, n: number, name: string): Promise<File> {
  await loadArt(doc)
  const type = name.endsWith('.png') ? 'image/png' : 'image/jpeg'
  return new File([await toJpg(paint(key, doc, pics, n, false), 0.95, type)], name, { type })
}
