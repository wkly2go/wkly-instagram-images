// 팝업 아이템 사진: 세로 4:5 로 자르기 · 색 보정 · 방문객 얼굴 흐리게. 원본은 그대로 두고 그릴 때만
//  얼굴 말고 다른 곳을 흐리게 하는 데 쓰지 말 것 (대표 2026-12-24 '사진에는 블러 처리하지마')
import type { PopupItem } from './popup'
import type { PopupApi, PopupPhoto } from './popupApi'
import { toJpg, workCopy } from './pictures'
import { plainTone, toneOn } from './tone'

export const ITEM_W = 1080, ITEM_H = 1350
const got = new Map<string, Promise<ImageBitmap>>()
const keep = (id: string, p: Promise<ImageBitmap>) => { got.set(id, p); p.catch(() => got.delete(id)); while (got.size > 40) got.delete(got.keys().next().value!); return p }
export async function popupBitmap(api: PopupApi, id: string): Promise<ImageBitmap> {
  return got.get(id) ?? keep(id, (async () => { const [p] = await api.popupPhotos([id]); if (!p) throw new Error('사진을 찾지 못했습니다.'); return createImageBitmap(await api.popupPhotoFile(p)) })())
}
export async function addPopupPicture(api: PopupApi, popup: string, file: File): Promise<PopupPhoto> {
  const work = await workCopy(file), p = await api.addPopupPhoto(popup, work, file)
  void keep(p.id, createImageBitmap(work))
  return p
}
/** 원본에서 쓰는 자리 */
export function cropOf(w: number, h: number, [zoom, x, y]: PopupItem['crop']): { x: number; y: number; w: number; h: number } {
  const fit = Math.min(w / ITEM_W, h / ITEM_H) / Math.max(1, zoom), cw = ITEM_W * fit, ch = ITEM_H * fit
  return { x: (w - cw) * x, y: (h - ch) * y, w: cw, h: ch }
}
export function drawItem(im: ImageBitmap, item: Pick<PopupItem, 'crop' | 'tone' | 'faces'>, width = ITEM_W): HTMLCanvasElement {
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true })!
  c.width = width; c.height = Math.round(width * ITEM_H / ITEM_W)
  const at = cropOf(im.width, im.height, item.crop), k = c.width / at.w
  x.imageSmoothingQuality = 'high'
  x.drawImage(im, at.x, at.y, at.w, at.h, 0, 0, c.width, c.height)
  // 캔버스 filter 는 사파리가 못 써서, 아주 작게 줄였다가 키워 흐리게 함
  const small = document.createElement('canvas')
  small.width = small.height = 7
  for (const [fx, fy, size] of item.faces) {
    const r = size * im.width / 2, sx = fx * im.width, sy = fy * im.height, g = small.getContext('2d')!
    g.clearRect(0, 0, 7, 7)
    g.drawImage(im, sx - r, sy - r, r * 2, r * 2, 0, 0, 7, 7)
    x.save()
    x.beginPath()
    x.arc((sx - at.x) * k, (sy - at.y) * k, r * k, 0, Math.PI * 2)
    x.clip()
    x.drawImage(small, 0.5, 0.5, 6, 6, (sx - r - at.x) * k, (sy - r - at.y) * k, r * 2 * k, r * 2 * k)
    x.restore()
  }
  if (!plainTone(item.tone)) toneOn(x, item.tone)
  return c
}
export const itemJpg = async (im: ImageBitmap, item: PopupItem, name: string) => new File([await toJpg(drawItem(im, item), 0.92)], name, { type: 'image/jpeg' })
