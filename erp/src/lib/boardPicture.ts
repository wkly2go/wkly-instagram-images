// 보드의 그림 → 피그마에 넣을 사진 (양방향 연결 · 2027-01-02): 보이는 만큼 자르고, 뒤집고, 줄여서 PNG · JPEG 로.
//  - 원본 파일은 바꾸지 않음. 크기 계산(cutOf)은 시험 tests/board-picture.test.ts 가 봄.

/** 긴 변의 픽셀 — 피그마가 받는 한도(4096)보다 넉넉히 작게 · 플러그인이 보내는 사진과 같음 */
export const PICTURE_SIDES = [1600, 1100, 700] as const
/** 보낼 사진의 크기 한도 (base64 글자 수 · 나눠 보내므로 넘으면 더 줄임) */
export const PICTURE_MAX = 1_600_000
export interface PictureOf { width: number; height: number; crop?: { x: number; y: number; width: number; height: number; naturalWidth: number; naturalHeight: number } | null; scale?: readonly [number, number] | null }
export interface Cut { sx: number; sy: number; sw: number; sh: number; w: number; h: number; flipX: boolean; flipY: boolean }

/** 원본(nw × nh)의 어디를 잘라 몇 픽셀로 그릴지 — 비율은 보드에 놓인 그대로(눌러 놓은 것도 보이는 대로), 원본보다 크게 늘리지 않음 */
export function cutOf(e: PictureOf, nw: number, nh: number, side: number): Cut {
  const c = e.crop, kx = c ? nw / (c.naturalWidth || nw) : 1, ky = c ? nh / (c.naturalHeight || nh) : 1
  const sx = c ? Math.min(nw - 1, Math.max(0, c.x * kx)) : 0, sy = c ? Math.min(nh - 1, Math.max(0, c.y * ky)) : 0
  const sw = c ? Math.max(1, Math.min(nw - sx, c.width * kx)) : nw, sh = c ? Math.max(1, Math.min(nh - sy, c.height * ky)) : nh
  const ew = Math.max(1, e.width), eh = Math.max(1, e.height)
  const k = Math.min(side / Math.max(ew, eh), Math.max(sw / ew, sh / eh))
  return { sx, sy, sw, sh, w: Math.max(1, Math.round(ew * k)), h: Math.max(1, Math.round(eh * k)), flipX: (e.scale?.[0] ?? 1) < 0, flipY: (e.scale?.[1] ?? 1) < 0 }
}
const load = (url: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('그림을 열지 못했습니다.')); i.src = url })
function clear(g: CanvasRenderingContext2D, w: number, h: number): boolean {
  const d = g.getImageData(0, 0, w, h).data
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true
  return false
}
/** 못 만들면 null */
export async function boardPicture(e: PictureOf, dataURL: string | undefined): Promise<{ mime: string; data: string } | null> {
  if (!dataURL) return null
  const img = await load(dataURL)
  // 크기를 안 적은 SVG 는 0 으로 나오기도 함 → 보드에 놓인 크기의 두 배로
  const nw = img.naturalWidth || Math.round(e.width * 2), nh = img.naturalHeight || Math.round(e.height * 2)
  for (const side of PICTURE_SIDES) {
    const c = cutOf(e, nw, nh, side), cv = document.createElement('canvas')
    cv.width = c.w; cv.height = c.h
    const g = cv.getContext('2d')
    if (!g) return null
    g.imageSmoothingQuality = 'high'
    g.translate(c.flipX ? c.w : 0, c.flipY ? c.h : 0); g.scale(c.flipX ? -1 : 1, c.flipY ? -1 : 1)
    g.drawImage(img, c.sx, c.sy, c.sw, c.sh, 0, 0, c.w, c.h)
    // 비치는 데가 있으면 PNG, 없으면 JPEG (사진은 훨씬 작음)
    const url = /^data:image\/jpe?g/i.test(dataURL) || !clear(g, c.w, c.h) ? cv.toDataURL('image/jpeg', 0.9) : cv.toDataURL('image/png')
    const [head, data] = url.split(',')
    if (data && data.length <= PICTURE_MAX) return { mime: head.slice(5, head.indexOf(';')), data }
  }
  return null
}
