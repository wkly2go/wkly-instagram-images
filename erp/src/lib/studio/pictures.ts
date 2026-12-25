// 제작실 사진과 그림 (2026-12-22) — 사진 받기 · 줄인 사본 만들기 · 한 장을 JPG 로
import type { StudioApi } from './studioApi'
import { fontsIn, loadFonts } from './brush'
import { drawClassic, loadClassic } from './classic'
import { drawPage, loadStudio } from './engine'
import { drawData, isReel, type SeriesKey, type StudioDoc } from './model'

export type Pictures = Record<string, ImageBitmap>
export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp'
export const PHOTO_MAX = 40 * 1024 * 1024
// 사진 id → 그림. 화면을 오가도 다시 받지 않음(너무 많으면 오래된 것부터 놓음)
const got = new Map<string, Promise<ImageBitmap>>()
const keep = (id: string, p: Promise<ImageBitmap>) => {
  got.delete(id)
  got.set(id, p)
  p.catch(() => got.delete(id))
  while (got.size > 80) got.delete(got.keys().next().value!)
  return p
}
export async function loadPictures(api: StudioApi, doc: StudioDoc, slots: string[]): Promise<Pictures> {
  const need = slots.filter(s => doc.photos[s])
  const miss = [...new Set(need.map(s => doc.photos[s]))].filter(id => !got.has(id))
  for (const p of await api.studioPhotos(miss)) if (!got.has(p.id)) void keep(p.id, api.studioPhotoFile(p).then(b => createImageBitmap(b)))
  const out: Pictures = {}
  await Promise.all(need.map(async s => { const p = got.get(doc.photos[s]); if (p) out[s] = await p }))
  return out
}

export const photoProblem = (f: File) => (!PHOTO_ACCEPT.split(',').includes(f.type) ? `${f.name}: JPG, PNG, WEBP 사진만 올릴 수 있습니다.` : f.size > PHOTO_MAX ? `${f.name}: 40MB가 넘습니다.` : null)
/** 화면에서 쓰는 긴 변 2400 사본 */
export async function workCopy(file: File): Promise<Blob> {
  const raw = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error(`${file.name}: 이 사진을 읽지 못했습니다.`) })
  const k = Math.min(1, 2400 / Math.max(raw.width, raw.height))
  const c = document.createElement('canvas')
  c.width = Math.round(raw.width * k)
  c.height = Math.round(raw.height * k)
  const x = c.getContext('2d')!
  x.fillStyle = '#fff' // 투명한 PNG 바탕
  x.fillRect(0, 0, c.width, c.height)
  x.drawImage(raw, 0, 0, c.width, c.height)
  raw.close()
  return toJpg(c, 0.92)
}
/** 원본은 드라이브로, 화면에서는 줄인 사본을 씀 */
export async function addPicture(api: StudioApi, item: string, file: File): Promise<string> {
  const work = await workCopy(file)
  const p = await api.addStudioPhoto(item, work, file)
  void keep(p.id, createImageBitmap(work))
  return p.id
}

export const toJpg = (c: HTMLCanvasElement, q: number, type = 'image/jpeg') => new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('그림을 만들지 못했습니다.'))), type, q))
/** 홈페이지에 넣을 16:9 사진. 세로 사진은 자르지 않고 같은 사진을 흐리게 깐 바탕 가운데에 둠 (캔버스 filter 는 사파리가 못 써서 아주 작게 줄였다가 키움) */
export async function widePhoto(photo: Blob, name: string): Promise<File> {
  const img = await createImageBitmap(photo), W = 1440, H = 810
  const c = document.createElement('canvas'), x = c.getContext('2d')!
  c.width = W; c.height = H
  x.imageSmoothingQuality = 'high'
  const fit = (g: CanvasRenderingContext2D, w: number, h: number, k: number) => g.drawImage(img, (w - img.width * k) / 2, (h - img.height * k) / 2, img.width * k, img.height * k)
  if (img.width / img.height >= 1.2) fit(x, W, H, Math.max(W / img.width, H / img.height))
  else {
    const s = document.createElement('canvas'); s.width = 24; s.height = 14
    fit(s.getContext('2d')!, 24, 14, Math.max(24 / img.width, 14 / img.height))
    x.drawImage(s, 0.5, 0.5, 23, 13, 0, 0, W, H)
    fit(x, W, H, Math.min(W / img.width, H / img.height))
  }
  img.close()
  return new File([await toJpg(c, 0.92)], name, { type: 'image/jpeg' })
}

/** 그리기 전에 글꼴과 그림 받기 */
export const loadArt = (doc: StudioDoc): Promise<unknown> => (doc.classic ? Promise.all([loadClassic(), loadFonts(fontsIn(doc))]) : loadStudio())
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
