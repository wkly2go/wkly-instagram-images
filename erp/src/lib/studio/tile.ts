// 사진 나누기 (2026-12-24 대표 '사진을 넣으면 개수만큼 알아서 레이아웃을 짜서 · 가로이냐 세로이냐에 따라 예쁘게'): 칸을 가로 · 세로로 갈라 사진을 빈틈없이 채움
//  - 가를 수 있는 방법을 모두 견주어, 사진이 가장 덜 잘리고 크기가 고른 것을 고름. 같은 사진이면 늘 같은 모양
export type Rect = [number, number, number, number]
interface Node { a: number; q: number; l?: Node; r?: Node; down?: boolean; i?: number }
/** 비슷한 비율은 같은 비율로 보아 줄이 가지런히 맞게 */
const SNAP = [9 / 16, 2 / 3, 3 / 4, 1, 4 / 3, 3 / 2, 16 / 9]
const snapped = (r: number) => SNAP.reduce((a, b) => (Math.abs(Math.log(b / r)) < Math.abs(Math.log(a / r)) ? b : a))

function plan(ratios: number[], target: number): { node: Node; cost: number } {
  const n = ratios.length, best: Node[][][] = Array.from({ length: n }, () => [])
  for (let len = 1; len <= n; len++) for (let i = 0; i + len <= n; i++) {
    if (len === 1) { best[i][i] = [{ a: ratios[i], q: 1, i }]; continue }
    const keep = new Map<number, Node>(), j = i + len - 1
    for (let m = i; m < j; m++) for (const l of best[i][m]) for (const r of best[m + 1][j]) for (const down of [false, true]) {
      // q: 칸 넓이 비율의 제곱을 더한 값. 작을수록 크기가 고름
      const a = down ? 1 / (1 / l.a + 1 / r.a) : l.a + r.a, s = down ? a / l.a : l.a / a, q = s * s * l.q + (1 - s) ** 2 * r.q, k = Math.round(Math.log2(a) * 10)
      if (Math.abs(k) <= 30 && !(keep.get(k)?.q! <= q + 1e-9)) keep.set(k, { a, q, l, r, down })
    }
    best[i][j] = [...keep.values()]
  }
  const cost = (x: Node) => 3 * (1 - Math.exp(-Math.abs(Math.log(x.a / target)))) + 0.9 * (x.q * n - 1)
  const node = best[0][n - 1].reduce((a, b) => (cost(b) < cost(a) - 1e-9 ? b : a))
  return { node, cost: cost(node) }
}

const made = new Map<string, Rect[]>()
/** 사진마다 [왼쪽, 위, 폭, 높이]. ratios 는 폭 / 높이, 돌려주는 순서는 넣은 순서 */
export function tile(ratios: number[], w: number, h: number): Rect[] {
  if (!ratios.length) return []
  const rs = ratios.map(r => snapped(r > 0 ? r : 1)), key = `${w}x${h}:${rs.map(r => r.toFixed(2)).join()}`
  const old = made.get(key)
  if (old) return old
  const given = rs.map((_, i) => i), tall = given.filter(i => rs[i] < 1), wide = given.filter(i => rs[i] >= 1)
  // 넣은 순서가 먼저. 세로나 가로끼리 모으는 편이 훨씬 나을 때만 자리를 바꿈
  const all = [given, [...tall, ...wide], [...wide, ...tall]].map((order, i) => { const p = plan(order.map(k => rs[k]), w / h); return { ...p, order, cost: p.cost + (i ? 0.15 : 0) } })
  const { node, order } = all.reduce((a, b) => (b.cost < a.cost ? b : a)), out: Rect[] = []
  const put = (x: Node, l: number, t: number, r: number, b: number) => {
    if (x.i != null) { const [L, T, R, B] = [l, t, r, b].map(Math.round); out[order[x.i]] = [L, T, R - L, B - T]; return }
    if (x.down) { const m = t + (b - t) * (x.a / x.l!.a); put(x.l!, l, t, r, m); put(x.r!, l, m, r, b) } else { const m = l + (r - l) * (x.l!.a / x.a); put(x.l!, l, t, m, b); put(x.r!, m, t, r, b) }
  }
  put(node, 0, 0, w, h)
  if (made.size > 200) made.clear()
  made.set(key, out)
  return out
}
