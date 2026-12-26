// 제작실 도형의 테두리 (2026-12-24 대표 '인트라넷 제작소를 켄바처럼 완벽하게 개발시켜') — 도형과 사진 틀이 함께 씀. 0~1 칸의 점을 이어 어떤 크기로도 늘어남
export type PathKind = 'tri' | 'diamond' | 'star' | 'heart' | 'arch' | 'pill' | 'hexa' | 'burst' | 'arrow' | 'cross'
export const PATHS: { key: PathKind; name: string }[] = [
  { key: 'pill', name: '알약' }, { key: 'arch', name: '아치' }, { key: 'tri', name: '세모' }, { key: 'diamond', name: '마름모' }, { key: 'hexa', name: '육각형' },
  { key: 'star', name: '별' }, { key: 'heart', name: '하트' }, { key: 'burst', name: '톱니 스티커' }, { key: 'arrow', name: '굵은 화살표' }, { key: 'cross', name: '더하기' },
]
/** 사진 틀로 쓸 수 있는 모양 */
export const MASKS: PathKind[] = ['pill', 'arch', 'heart', 'star', 'diamond', 'hexa', 'burst']
/** 캔버스에서 쓰는 만큼만 (서버 함수도 이 파일을 함께 읽어 화면 전용 타입을 쓰지 않음) */
interface Pen { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; bezierCurveTo(a: number, b: number, c: number, d: number, x: number, y: number): void; closePath(): void; roundRect(x: number, y: number, w: number, h: number, r?: number | number[]): void }

const ring = (n: number, r: (i: number) => number, from = -Math.PI / 2): [number, number][] => Array.from({ length: n }, (_, i) => { const a = from + i * 2 * Math.PI / n; return [0.5 + r(i) * Math.cos(a), 0.5 + r(i) * Math.sin(a)] })
/** 바깥 테두리에 꽉 차게 늘림 */
const full = (p: [number, number][]): [number, number][] => { const xs = p.map(q => q[0]), ys = p.map(q => q[1]), l = Math.min(...xs), t = Math.min(...ys), w = Math.max(...xs) - l, h = Math.max(...ys) - t; return p.map(([a, b]) => [(a - l) / w, (b - t) / h]) }
export const POINTS: Partial<Record<PathKind, [number, number][]>> = {
  tri: [[0.5, 0], [1, 1], [0, 1]],
  diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
  hexa: [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]],
  star: full(ring(10, i => (i % 2 ? 0.2 : 0.5))),
  burst: full(ring(32, i => (i % 2 ? 0.43 : 0.5))),
  arrow: [[0, 0.3], [0.6, 0.3], [0.6, 0], [1, 0.5], [0.6, 1], [0.6, 0.7], [0, 0.7]],
  cross: [[0.33, 0], [0.67, 0], [0.67, 0.33], [1, 0.33], [1, 0.67], [0.67, 0.67], [0.67, 1], [0.33, 1], [0.33, 0.67], [0, 0.67], [0, 0.33], [0.33, 0.33]],
}
/** 지금 길(path)에 모양을 더함 */
export function trace(x: Pen, k: PathKind, l: number, t: number, w: number, h: number) {
  const at = (a: number, b: number): [number, number] => [l + a * w, t + b * h]
  if (k === 'pill') { x.roundRect(l, t, w, h, Math.min(w, h) / 2); return }
  if (k === 'arch') { x.roundRect(l, t, w, h, [Math.min(w / 2, h), Math.min(w / 2, h), 0, 0]); return }
  if (k === 'heart') {
    x.moveTo(...at(0.5, 1))
    x.bezierCurveTo(...at(0.1, 0.72), ...at(0, 0.5), ...at(0, 0.3))
    x.bezierCurveTo(...at(0, 0.08), ...at(0.14, 0), ...at(0.27, 0))
    x.bezierCurveTo(...at(0.38, 0), ...at(0.46, 0.06), ...at(0.5, 0.17))
    x.bezierCurveTo(...at(0.54, 0.06), ...at(0.62, 0), ...at(0.73, 0))
    x.bezierCurveTo(...at(0.86, 0), ...at(1, 0.08), ...at(1, 0.3))
    x.bezierCurveTo(...at(1, 0.5), ...at(0.9, 0.72), ...at(0.5, 1))
    x.closePath()
    return
  }
  POINTS[k]!.forEach((p, i) => (i ? x.lineTo(...at(...p)) : x.moveTo(...at(...p))))
  x.closePath()
}
export const isPath = (k: string | undefined): k is PathKind => PATHS.some(p => p.key === k)
