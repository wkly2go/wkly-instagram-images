// 사진 보정 (2026-12-24): 밝기 · 대비 · 채도 · 따뜻함. 아이폰 사파리는 캔버스 filter 를 못 써서 점마다 직접 계산
//  - 원본 사진은 그대로 두고 그릴 때만 바꿈. 흐리게(블러)는 넣지 않음 (대표 12/24 '사진에는 블러 처리하지마')
import type { Tone } from './layers'

export const TONES: { name: string; tone: Tone }[] = [
  { name: '원본', tone: [0, 0, 0, 0] }, { name: '밝게', tone: [0.22, 0.05, 0.08, 0] }, { name: '또렷하게', tone: [0.05, 0.3, 0.15, 0] }, { name: '생생하게', tone: [0.08, 0.15, 0.45, 0.05] },
  { name: '따뜻하게', tone: [0.08, 0.05, 0.1, 0.45] }, { name: '시원하게', tone: [0.08, 0.05, 0, -0.45] }, { name: '차분하게', tone: [0.05, -0.15, -0.35, 0.1] }, { name: '흑백', tone: [0.05, 0.15, -1, 0] },
]
export const plainTone = (t: Tone | undefined) => !t || t.every(v => !v)
/** 색 하나 계산. 밝기는 밝은 곳이 하얗게 날아가지 않게 가운데를 들어 올림 */
export function toneOf(r: number, g: number, b: number, t: Tone, curve = curveOf(t)): [number, number, number] {
  const warm = t[3] * 26
  r = curve[r] + warm; g = curve[g] + warm * 0.15; b = curve[b] - warm
  const y = 0.299 * r + 0.587 * g + 0.114 * b, s = 1 + t[2]
  return [y + (r - y) * s, y + (g - y) * s, y + (b - y) * s]
}
export function curveOf([bright, contrast]: Tone): Float32Array {
  const out = new Float32Array(256), gamma = 2 ** -bright, k = 1 + contrast
  for (let i = 0; i < 256; i++) out[i] = ((i / 255) ** gamma * k + 0.5 * (1 - k)) * 255
  return out
}
/** 그려 둔 그림 전체의 색을 바꿈 */
export function toneOn(x: CanvasRenderingContext2D, t: Tone) {
  const d = x.getImageData(0, 0, x.canvas.width, x.canvas.height), p = d.data, curve = curveOf(t), warm = t[3] * 26, s = 1 + t[2]
  for (let i = 0; i < p.length; i += 4) {
    const r = curve[p[i]] + warm, g = curve[p[i + 1]] + warm * 0.15, b = curve[p[i + 2]] - warm, y = 0.299 * r + 0.587 * g + 0.114 * b
    p[i] = y + (r - y) * s; p[i + 1] = y + (g - y) * s; p[i + 2] = y + (b - y) * s
  }
  x.putImageData(d, 0, 0)
}
const SIDE = 2000, made = new WeakMap<ImageBitmap, Map<string, HTMLCanvasElement>>()
export function toned(im: ImageBitmap, t: Tone): HTMLCanvasElement {
  const key = t.join(), have = made.get(im) ?? new Map<string, HTMLCanvasElement>(), old = have.get(key)
  if (old) return old
  const c = document.createElement('canvas'), k = Math.min(1, SIDE / Math.max(im.width, im.height))
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k)
  const x = c.getContext('2d', { willReadFrequently: true })!
  x.drawImage(im, 0, 0, c.width, c.height)
  toneOn(x, t)
  have.set(key, c)
  while (have.size > 3) have.delete(have.keys().next().value!)
  made.set(im, have)
  return c
}
