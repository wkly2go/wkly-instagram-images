// 질문으로 여는 릴스의 커버 여러 장 (2026-12-24 대표 '커버는 다양하게 만들어서 선택할 수 있게해')
//  - tools/video-worker/reel/hooks.py 와 같은 그림 · 같은 자리 — 한쪽을 고치면 함께 고칠 것
//  - 글 칸은 모양이 달라도 같다: name 첫 줄 · lines[0] 둘째 줄 · lines[1] 맨 아래 한 줄 · tags 숫자와 단위 (item '왓츠 루트' 는 name 브랜드명 · lines[0] 슬로건)
import { clip, H, round, W, type CoverPhoto, type CoverStyle, type ReelCover, type ReelPlan, type Ring } from './reelEdit.ts'
import { SERIES } from './reelSeries.ts'
import { at, big, BLACK, fitted, han, head, middle, plate, soft, WHITE, YELLOW, type Ctx } from './reelTwo.ts'

export const COVERS: { key: CoverStyle; name: string }[] = [
  ...SERIES.map(s => ({ key: s.key, name: s.name })), { key: 'item', name: '왓츠 상자 두 칸' }, { key: 'ask', name: '동그라미와 질문' }, { key: 'number', name: '큰 숫자' }, { key: 'grid', name: '네 칸 고르기' }, { key: 'lens', name: '돋보기' }, { key: 'band', name: '노란 판' },
]
export const coverName = (s: CoverStyle | undefined) => COVERS.find(c => c.key === s)?.name ?? '커버'
type Mark = (left: number, top: number, width: number) => void
type Source = CanvasImageSource | null
/** 커버에 쓰는 사진들 (네 칸은 넷, 나머지는 하나) */
export const photosOf = (c: ReelCover): CoverPhoto[] => [c.photo, ...(c.style === 'grid' ? c.more ?? [] : [])]
/** 고를 수 있는 커버들. 지금 고른 것은 고친 내용 그대로 */
export const coversOf = <P extends Pick<ReelPlan, 'cover' | 'covers'>>(p: P): ReelCover[] => (p.covers?.length ? p.covers.map(c => (c.style === p.cover.style ? p.cover : c)) : [p.cover])
/** 다른 모양으로 바꾼다. 고치던 문구는 그 모양에 남겨 둔다 */
export function pickCover<P extends Pick<ReelPlan, 'cover' | 'covers'>>(p: P, style: CoverStyle | undefined): P {
  const covers = coversOf(p), cover = covers.find(c => c.style === style)
  return cover ? { ...p, cover, covers } : p
}

const LOGO = 101.03 / 320
function logo(x: Ctx, mark: Mark, y: number, w = 190) { x.save(); soft(x); x.fillStyle = WHITE; mark(540 - w / 2, y - w * LOGO / 2, w); x.restore() }
function dim(x: Ctx, stops: [number, number][]) {
  const g = x.createLinearGradient(0, 0, 0, H)
  for (const [y, k] of stops) g.addColorStop(y / H, `rgba(0,0,0,${1 - k})`)
  x.fillStyle = g; x.fillRect(0, 0, W, H)
}
function sized(x: Ctx, s: string, size: number, ink: string, edge: number, y: number, lean = 3) {
  at(x, 540, y, 1, lean, 1, () => { x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 18 * x.getTransform().a; big(x, s, size, ink, edge); x.restore(); x.fillStyle = ink; x.font = han(size); middle(x, s, 0, 0) })
}
function titles(x: Ctx, c: ReelCover, y: number, most = 230) {
  for (const [s, ink] of [[c.name, WHITE], [c.lines[0] ?? '', YELLOW]] as const) if (s.trim()) {
    const size = fitted(x, s, most, 960, han)
    sized(x, s, size, ink, Math.max(10, Math.floor(size / 13)), y, -3)
    y += Math.round(size * 1.12)
  }
}
function foot(x: Ctx, c: ReelCover) { const s = c.lines[1] ?? ''; if (s.trim()) at(x, 540, 1615, 1, 0, 1, () => plate(x, s, head(fitted(x, s, 46, 940, head)), BLACK, WHITE, 28, 16, 6)) }
function burst(x: Ctx, c: ReelCover) {
  const [value, unit] = [(c.tags[0] ?? '').trim(), (c.tags[1] ?? '').trim()]
  if (value) at(x, 880, 1430, 1, 10, 1, () => {
    x.save(); soft(x); x.fillStyle = YELLOW; x.beginPath()
    for (let i = 0; i < 36; i++) { const r = i % 2 ? 138 : 160, a = i * Math.PI / 18; x.lineTo(r * Math.cos(a), r * Math.sin(a)) }
    x.fill(); x.restore(); x.fillStyle = BLACK; x.font = han(fitted(x, value, 88, 250, han)); middle(x, value, 0, unit ? -25 : 0)
    if (unit) { x.font = han(fitted(x, unit, 52, 170, han)); middle(x, unit, 0, 47) }
  })
}
/** 물건을 가운데로 당겨 (l, t) 에 w×h 로 */
function crop(x: Ctx, photo: Source, l: number, t: number, w: number, h: number, ring?: Ring) {
  if (!photo) { x.fillStyle = '#8f95a1'; x.fillRect(l, t, w, h); return }
  const r = ring ?? { x: 0.5, y: 0.5, w: 1, h: 1 }, zoom = clip(Math.max(r.w * W / w, r.h * H / h) * 1.25, 0.55, Math.min(W / w, H / h)), a = w * zoom, b = h * zoom
  const sx = clip(r.x * W - a / 2, 0, W - a), sy = clip(r.y * H - b / 2, 0, H - b), size = photo as { width: number; height: number }, kx = size.width / W, ky = size.height / H
  x.drawImage(photo, sx * kx, sy * ky, a * kx, b * ky, l, t, w, h)
}

/** photos 는 photosOf 와 같은 순서 */
export function drawHook(x: Ctx, c: ReelCover, photos: Source[], mark: Mark) {
  const ring = c.photo.ring, style = c.style ?? 'ask'
  if (style === 'grid') {
    x.fillStyle = WHITE; x.fillRect(0, 0, W, H)
    const all = photosOf(c)
    for (let i = 0; i < 4; i++) crop(x, photos[i % all.length] ?? null, i % 2 * 544, Math.floor(i / 2) * 964, 536, 956, all[i % all.length].ring)
    x.fillStyle = BLACK; x.beginPath(); x.roundRect(425, 590, 230, 100, 8); x.fill()
    x.fillStyle = WHITE; mark(540 - 85, 640 - 85 * LOGO, 170)
    titles(x, c, 840); foot(x, c)
    return
  }
  if (photos[0]) x.drawImage(photos[0], 0, 0, W, H); else { x.fillStyle = '#8f95a1'; x.fillRect(0, 0, W, H) }
  if (style === 'number') {
    dim(x, [[0, 0.4], [H, 0.4]]); logo(x, mark, 330)
    if (c.name.trim()) at(x, 540, 520, 1, 0, 1, () => plate(x, c.name, han(fitted(x, c.name, 110, 900, han)), WHITE, BLACK, 24, 16, 10))
    const value = (c.tags[0] ?? '').trim(), unit = (c.tags[1] ?? '').trim(), size = fitted(x, value, 460, 960, han), s = c.lines[0] ?? ''
    sized(x, value, size, YELLOW, Math.max(12, Math.floor(size / 18)), 830, -3)
    if (unit) sized(x, unit, 150, YELLOW, 11, 830 + size * 0.46 + 110, -3)
    if (s.trim()) sized(x, s, fitted(x, s, 150, 960, han), WHITE, 11, 1370, -3)
    foot(x, c)
  } else if (style === 'lens') {
    dim(x, [[0, 0.35], [H, 0.35]])
    const r = 350, mid = 1180
    x.lineCap = 'round'
    for (const [color, w] of [[BLACK, 84], [YELLOW, 60]] as const) { x.strokeStyle = color; x.lineWidth = w; x.beginPath(); x.moveTo(785, mid + 245); x.lineTo(885, mid + 345); x.stroke() }
    for (const [color, more] of [[BLACK, 26], [YELLOW, 18]] as const) { x.fillStyle = color; x.beginPath(); x.arc(540, mid, r + more, 0, Math.PI * 2); x.fill() }
    x.save(); x.beginPath(); x.arc(540, mid, r, 0, Math.PI * 2); x.clip(); crop(x, photos[0], 540 - r, mid - r, 2 * r, 2 * r, ring); x.restore()
    logo(x, mark, 330); titles(x, c, 480, 190); foot(x, c)
  } else if (style === 'band') {
    dim(x, [[0, 0.55], [420, 1], [H, 1]]); logo(x, mark, 330)
    const rows = [c.name, c.lines[0] ?? ''].filter(s => s.trim()).map(s => ({ s, size: fitted(x, s, 170, 920, han) })), small = c.lines[1] ?? ''
    const high = 110 + rows.reduce((a, r) => a + round(r.size * 1.16), 0) + (small.trim() ? 90 : 0), top = 1680 - high
    x.fillStyle = YELLOW; x.fillRect(0, top, W, H - top)
    let y = top + 60
    for (const { s, size } of rows) { x.fillStyle = BLACK; x.font = han(size); middle(x, s, 540, y + size * 0.58); y += round(size * 1.16) }
    if (small.trim()) { x.fillStyle = BLACK; x.fillRect(80, y + 12, 920, 5); x.font = head(fitted(x, small, 46, 900, head)); middle(x, small, 540, y + 62) }
  } else {
    dim(x, [[0, 0.45], [1000, 1], [1450, 1], [H, 0.45]])
    if (ring) {
      const rx = clip(ring.w * W * 0.58, 120, 470), mid = clip(ring.x * W, rx * 1.09 + 24, W - rx * 1.09 - 24), tall = clip(ring.h * H * 0.58, 110, 400), foot = ring.y * H + tall, top = Math.max(ring.y * H - tall, 930), low = (top + foot) / 2, ry = Math.max(110, (foot - top) / 2)
      x.beginPath()
      for (let i = 0; i < 120; i++) { const t = -2.2 + 6.65 * i / 119, w = 1 + 0.035 * Math.sin(t * 1.7) + 0.012 * (t + 2.2); x.lineTo(mid + rx * w * Math.cos(t), low + ry * w * Math.sin(t)) }
      x.lineCap = 'round'; x.lineJoin = 'round'
      for (const [color, w] of [[BLACK, 24], [YELLOW, 14]] as const) { x.strokeStyle = color; x.lineWidth = w; x.stroke() }
    }
    logo(x, mark, 372); titles(x, c, 560); burst(x, c); foot(x, c)
  }
}

// 왓츠 루트의 ROUTE (cover.py ROUTE 와 같은 칸)
const ROUTE = [
  [[1, 0, 4, 1], [0, 1, 1, 7], [5, 1, 1, 3], [1, 4, 4, 1], [5, 5, 1, 3]], [[1, 0, 4, 1], [0, 1, 1, 6], [5, 1, 1, 6], [1, 7, 4, 1]], [[0, 0, 1, 7], [5, 0, 1, 7], [1, 7, 4, 1]],
  [[0, 0, 6, 1], [2.5, 1, 1.1, 7]], [[1, 0, 5, 1], [0, 1, 1, 6], [1, 3.4, 4.4, 1], [1, 7, 5, 1]],
].flatMap((letter, i) => letter.map(([x, y, w, h]) => [i * 6.9 + x, y, w, h]))
/** 노란 ROUTE. 바깥 네모의 가운데가 (cx, cy) 에 오게 기울여 그린다 (2160×3840 자리) */
export function drawRoute(x: Ctx, cx = 1579, cy = 3033, unit = 24, edge = 1.4) {
  const turn = -17.5 * Math.PI / 180, [c, s] = [Math.cos(turn), Math.sin(turn)], xs: number[] = [], ys: number[] = []
  for (const [l, t, w, h] of ROUTE) for (const a of [l - edge, l + w + edge]) for (const b of [t - edge, t + h + edge]) { xs.push(a * c - b * s); ys.push(a * s + b * c) }
  x.save(); x.translate(cx - (Math.min(...xs) + Math.max(...xs)) / 2 * unit, cy - (Math.min(...ys) + Math.max(...ys)) / 2 * unit); x.rotate(turn)
  for (const [pad, ink] of [[edge, BLACK], [0, YELLOW]] as const) { x.fillStyle = ink; for (const [l, t, w, h] of ROUTE) x.fillRect((l - pad) * unit, (t - pad) * unit, (w + 2 * pad) * unit, (h + 2 * pad) * unit) }
  x.restore()
}
/** 물건이 제목 아래를 크게 채우게 사진에서 쓸 자리: 왼쪽 · 위 · 배율 */
export function closer(ring?: Ring): [number, number, number] {
  if (!ring) return [0, 0, 1]
  const k = clip(Math.min(0.92 / ring.w, 0.56 / ring.h), 1, 2)
  return [clip(ring.x - 0.5 / k, 0, 1 - 1 / k), clip(ring.y - 0.68 / k, 0, 1 - 1 / k), k]
}
