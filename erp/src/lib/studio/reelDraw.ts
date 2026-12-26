// 릴스 편집 화면의 그림: 촬영 화면 위에 로고 · 글 · 포인터를 완성본(tools/video-worker/reel)과 같은 자리 · 크기로 얹는다
//  - 흔들림 잡기 · 색 맞추기 · 얼굴 흐리기는 완성본에서만. 여기서는 자리와 때를 보는 것
import { CLICK, FPS, H, LOGO, NOTE, noteHome, SUB, W, type BlockTime, type ItemId, type ReelPlan, type Spot, type Timing } from './reelEdit'
import { dressTwo, isTwo } from './reelTwo'
import { coverSeries, endSeries, isSeries } from './reelSeries'
import { closer, drawHook, drawRoute } from './reelCovers'

const YELLOW = '#ffff00', WHITE = '#ffffff', BLACK = '#000000'
const TITLE = "'Reel Title', 'Pretendard Studio', sans-serif", BODY = "'Reel Body', monospace", PLAIN = "'Reel Plain', sans-serif"
const MARK: [number, number][][] = [
  [[0, 21.9], [0, 66.8], [30.9, 101], [53, 76.7], [42, 60.4], [44, 59], [72.3, 101], [102.8, 67.8], [102.8, 21.9]],
  [[183.3, 21.9], [154.6, 60.4], [183.3, 99.5], [107.8, 99.5], [107.8, 21.9]],
  [[226.6, 21.9], [226.6, 60.7], [248.5, 60.7], [248.5, 99.5], [188.2, 99.5], [188.2, 21.9]],
  [[280.9, 21.9], [280.9, 49.9], [276.5, 49.9], [276.5, 21.9], [237.4, 21.9], [258.8, 73.8], [258.8, 99.5], [298.5, 99.5], [298.5, 74.7], [320, 21.9]],
  [[301.5, 0], [320, 0], [320, 18.5], [301.5, 18.5]],
]
const TALL = 101.03 / 320

let ready: Promise<void> | null = null
let art: { lockup: HTMLImageElement; cover: HTMLImageElement }
export function loadReelArt(): Promise<void> {
  return ready ??= (async () => {
    const face = async (family: string, file: string, weight = 'normal') => { document.fonts.add(await new FontFace(family, `url(${file})`, { weight }).load()) }
    const image = async (src: string) => { const im = new Image(); im.src = src; await im.decode(); return im }
    const [lockup, cover] = await Promise.all([image('/studio/reel/lockup.webp'), image('/studio/reel/cover.webp'),
      face('Reel Title', '/fonts/board/Pretendard-ExtraBold.woff2'), face('Reel Hook', '/studio/reel/BlackHanSans.woff2'), face('Reel Body', '/studio/reel/D2Coding-Bold.woff2'), face('Reel Plain', '/fonts/board/Pretendard-Regular.woff2', '400'), face('Reel Plain', '/fonts/board/Pretendard-Bold.woff2', '700')])
    art = { lockup, cover }
  })().catch(e => { ready = null; throw e })
}

type Ctx = CanvasRenderingContext2D
const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3
function mark(x: Ctx, left: number, top: number, width: number, shapes = MARK) {
  const k = width / 320
  x.beginPath()
  for (const s of shapes) { s.forEach(([a, b], i) => (i ? x.lineTo(left + a * k, top + b * k) : x.moveTo(left + a * k, top + b * k))); x.closePath() }
  x.fill()
}
function fit(x: Ctx, text: string, family: string, size: number, limit: number, low: number): { size: number; wide: number } {
  for (let s = size; ; s -= 2) { x.font = `${s}px ${family}`; const wide = x.measureText(text).width; if (s <= low || wide <= limit) return { size: s, wide } }
}
/** 글의 가운데 높이를 y 에 맞춘다 (파이썬 anchor 'lm' 과 같은 자리) */
function write(x: Ctx, text: string, left: number, y: number) { const m = x.measureText(text); x.fillText(text, left, y + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2) }
function shaded(x: Ctx, text: string, left: number, y: number) { x.save(); x.shadowColor = 'rgba(0,0,0,.75)'; x.shadowBlur = 14 * x.getTransform().a; x.fillStyle = WHITE; write(x, text, left, y); write(x, text, left, y); x.restore() }

export interface Item { id: ItemId; name: string; x: number; y: number; w: number; h: number }
interface Row { text: string; family: string; size: number; low: number }
/** 글 그림의 그림자 자리 (look.shaded). 적힌 자리는 그림의 왼쪽 끝이고 글은 이만큼 안에서 시작한다 */
const PAD = 26
/** reel/make.py lines_at · look.Lines */
function rows(x: Ctx, list: Row[], spot: Spot, home: { x: number; y: number }) {
  const k = spot.k || 1, left = spot.x ?? home.x, room = Math.max(200, Math.min(900 * Math.max(1, k), W - 40 - left)), top = spot.y ?? home.y
  let y = top, wide = 0
  const out = list.map(r => { const f = fit(x, r.text, r.family, Math.round(r.size * k), room, Math.round(r.low * Math.min(1, k))), row = { text: r.text, font: `${f.size}px ${r.family}`, x: left + PAD, y: y + f.size * 0.65 }; y += Math.round(f.size * 1.3); wide = Math.max(wide, f.wide); return row })
  return { out, box: { x: left + PAD, y: top, w: wide, h: y - top } }
}
function noteRows(plan: ReelPlan, n: number): Row[] {
  const home = noteHome(plan, n), b = plan.blocks[home]
  if (b.role === 'open') return [{ text: plan.place, family: BODY, size: 46, low: 30 }, { text: plan.title, family: TITLE, size: 118, low: 48 }].filter(r => r.text)
  if (b.role === 'close') return (b.facts ?? []).filter(f => f[1]).map(f => ({ text: f[1], family: TITLE, size: 58, low: 36 }))
  return [{ text: b.label, family: TITLE, size: 76, low: 48 }]
}
const noteSpot = (plan: ReelPlan, n: number): Spot => plan.blocks[noteHome(plan, n)].put?.note ?? plan.look?.note ?? {}
const subSpot = (plan: ReelPlan, n: number): Spot => plan.blocks[n].put?.sub ?? plan.look?.sub ?? {}

export const blockAt = (t: Timing, f: number) => { const n = t.blocks.findIndex(b => f < b.end); return n }
export function cutAt(b: BlockTime, f: number) { return b.cuts.find(c => f < c.at + c.frames) ?? b.cuts[b.cuts.length - 1] }

/** f 프레임의 화면 하나. source: 그 컷의 촬영 화면(없으면 회색 바탕). 고를 수 있는 것의 자리를 돌려준다 */
export function drawReel(x: Ctx, plan: ReelPlan, t: Timing, f: number, source: CanvasImageSource | null): Item[] {
  const n = blockAt(t, f), items: Item[] = []
  if (n < 0) {
    if (!plan.series) { ending(x); return items }
    // 마지막 장면을 흐리게 깔고
    if (source) x.drawImage(source, (W - 1168) / 2, (H - 2076) / 2, 1168, 2076); else { x.fillStyle = '#8f95a1'; x.fillRect(0, 0, W, H) }
    endSeries(x, plan.series, art.lockup)
    return items
  }
  const time = t.blocks[n], b = plan.blocks[n], cut = cutAt(time, f)
  if (source) {
    const p = Math.min(1, (f - cut.at) / Math.max(1, cut.frames - 1)), s = p * p * (3 - 2 * p), z = 1 + Math.abs(cut.push) * (cut.push > 0 ? s : 1 - s), w = 1168 * z, h = 2076 * z
    x.drawImage(source, (W - w) / 2, (H - h) / 2, w, h)
  } else { x.fillStyle = '#8f95a1'; x.fillRect(0, 0, W, H) }

  if (isTwo(plan)) return dressTwo(x, plan, t, n, f, (left, top, width) => mark(x, left, top, width))

  const pointing = time.click != null && b.point && cut.index === b.point.shot ? b.point : null
  // 완성본(make.py picture)처럼 포인터 위에 글자가 온다
  if (pointing) pointer(x, f - cut.at, pointing.x * W, pointing.y * H, cut.frames)
  const logo = plan.look?.logo ?? {}, lw = LOGO.w * (logo.k || 1), lx = Math.min(W - lw, logo.x ?? LOGO.x), ly = logo.y ?? LOGO.y
  if (time.intro && f < time.intro.end) {
    const go = ease((f - time.intro.leave) / 15)
    x.fillStyle = `rgba(0,0,0,${0.5 * (1 - go)})`; x.fillRect(0, 0, W, H); x.fillStyle = WHITE
    if (f >= time.intro.leave) {
      const w = 640 + (lw - 640) * go, cx = W / 2 + (lx + lw / 2 - W / 2) * go, cy = 860 + (ly + lw * TALL / 2 - 860) * go
      x.save(); if (logo.off) x.globalAlpha = 1 - go; mark(x, cx - w / 2, cy - w * TALL / 2, w); x.restore()
    } else MARK.forEach((shape, i) => { const k = ease((f - 2 - i * 4) / 11); if (k > 0) { x.save(); x.globalAlpha = k; mark(x, W / 2 - 320, 860 - 640 * TALL / 2 + 46 * (1 - k), 640, [shape]); x.restore() } })
  } else if (!logo.off) {
    x.save(); x.fillStyle = WHITE; x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 10 * x.getTransform().a; mark(x, lx, ly, lw); x.restore()
    items.push({ id: 'logo', name: '로고', x: lx, y: ly, w: lw, h: lw * TALL })
  }
  strip(x, H, 27)

  const lines = (id: ItemId, name: string, list: Row[], spot: Spot, home: { x: number; y: number }, from: number, end: number) => {
    const show = Math.min(1, (f - from + 1) / 9, (end - f) / 9)
    if (show <= 0 || !list.length) return
    const r = rows(x, list, spot, home)
    x.save(); x.globalAlpha = show
    for (const row of r.out) { x.font = row.font; shaded(x, row.text, row.x, row.y) }
    x.restore()
    items.push({ id, name, ...r.box })
  }
  if (time.note) lines('note', b.role === 'close' ? '안내' : n <= 1 ? '제목' : '아이템 이름', noteRows(plan, n), noteSpot(plan, n), NOTE, time.note.at, time.note.end)
  b.texts?.forEach((s, i) => { if (s.s.trim()) lines(`text${i}`, '더한 글', [{ text: s.s, family: TITLE, size: 60, low: 28 }], s, s, time.start + 2, time.end) })
  const said = time.says.find(s => s.at <= f && f < s.end), sub = subSpot(plan, n)
  if (said) {
    const k = sub.k || 1, r = fit(x, said.s, TITLE, Math.round(60 * k), k <= 1 ? 920 : 1000, Math.round(40 * Math.min(1, k))), cx = sub.x ?? SUB.x, cy = sub.y ?? SUB.y
    x.save(); x.globalAlpha = Math.max(0, Math.min(1, (f - said.at + 1) / 3, (said.end - f) / 3)); shaded(x, said.s, cx - r.wide / 2, cy); x.restore()
    items.push({ id: 'sub', name: '자막', x: cx - r.wide / 2, y: cy - r.size * 0.65, w: r.wide, h: r.size * 1.3 })
  }
  if (pointing && f - cut.at > CLICK - 15) items.push({ id: 'point', name: '포인터', x: pointing.x * W - 14, y: pointing.y * H - 10, w: 104, h: 140 })
  return items
}

function pointer(x: Ctx, k: number, px: number, py: number, frames: number) {
  if (k < CLICK - 15) return
  const go = ease((k - CLICK + 15) / 12), show = Math.min(1, (k - CLICK + 16) / 5, (frames - k) / 5), after = k - CLICK
  x.save()
  if (after >= 0 && after < 12) { const t = ease(after / 12); x.globalAlpha = (1 - t) * 0.95; x.strokeStyle = WHITE; x.lineWidth = Math.max(2, 9 * (1 - t)); x.beginPath(); x.arc(px, py, 24 + 70 * t, 0, Math.PI * 2); x.stroke() }
  const press = after >= -2 && after < 2 ? 0.82 : after === -3 || after === 2 ? 0.92 : 1, s = 128 / 19.6 * press
  x.globalAlpha = Math.max(0, show); x.translate(px + (1 - go) * 300, py + (1 - go) ** 1.5 * 380)
  x.beginPath(); [[0, 0], [0, 17], [3.9, 13.4], [6.6, 19.6], [9.3, 18.4], [6.7, 12.4], [12.2, 12.4]].forEach(([a, b], i) => (i ? x.lineTo(a * s, b * s) : x.moveTo(a * s, b * s))); x.closePath()
  x.lineJoin = 'round'; x.lineWidth = 13 * press; x.strokeStyle = BLACK; x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 14 * x.getTransform().a; x.stroke(); x.shadowBlur = 0; x.fillStyle = WHITE; x.fill()
  x.restore()
}
/** 아래 체크 띠: 노란 칸만 그리고 나머지는 영상이 그대로 비친다 */
function strip(x: Ctx, bottom: number, cell: number) {
  x.fillStyle = YELLOW
  for (let r = 0; r < 2; r++) for (let c = r; c * cell < W; c += 2) x.fillRect(c * cell, bottom - (2 - r) * cell, cell, cell)
}
function ending(x: Ctx) { x.fillStyle = YELLOW; x.fillRect(0, 0, W, H); x.drawImage(art.lockup, (W - art.lockup.width) / 2, (H - art.lockup.height) / 2) }

/** 표지. '왓츠 루트'(예전 모양은 왓츠 아이템)는 reel/cover.py, 나머지 모양은 reel/hooks.py(reelCovers.ts) 와 같은 자리. photos: photosOf 와 같은 순서. 예전 모양의 지시서와 '왓츠 아이템' 은 첫 사진만 쓴다 */
export function drawCover(x: Ctx, plan: ReelPlan, photos: (CanvasImageSource | null)[], c = plan.cover) {
  const source = photos[0] ?? null
  if (isTwo(plan) && isSeries(c.style)) {
    const [px, py, k] = closer(c.photo.ring)
    if (source) x.drawImage(source, -px * k * W, -py * k * H, k * W, k * H); else { x.fillStyle = '#8f95a1'; x.fillRect(0, 0, W, H) }
    coverSeries(x, c, c.style, (left, top, width) => mark(x, left, top, width), art.cover)
    return
  }
  if (isTwo(plan) && c.style !== 'item') { drawHook(x, c, photos, (left, top, width) => mark(x, left, top, width)); return }
  const two = isTwo(plan), [px, py, k] = closer(two ? c.photo.ring : undefined)
  if (source) x.drawImage(source, -px * k * W, -py * k * H, k * W, k * H); else { x.fillStyle = '#8f95a1'; x.fillRect(0, 0, W, H) }
  const g = x.createLinearGradient(0, 0, 0, H)
  for (const [y, v] of two ? [] : [[540, 0], [660, .13], [720, .25], [840, .41], [960, .53], [1080, .65], [1200, .76], [1380, .92], [1560, 1]]) g.addColorStop(y / 3840, `rgba(0,0,0,${1 - v})`)
  if (!two) { x.fillStyle = g; x.fillRect(0, 0, W, H) }
  x.save(); x.scale(0.5, 0.5)
  // 로고 뒤만 옅게 어둡게 (cover.py VEIL)
  if (two) { x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 144 * x.getTransform().a; x.shadowOffsetX = 9000; x.fillStyle = BLACK; x.fillRect(870 - 9000 / x.getTransform().a, 640, 420, 135); x.restore() }
  const box = (l: number, t: number, r: number, b: number, line: number) => { x.fillStyle = BLACK; x.fillRect(l, t, r - l, b - t); x.fillStyle = WHITE; x.fillRect(l + line, t + line, r - l - 2 * line, b - t - 2 * line) }
  const tight = (text: string, size: number, font: string) => { x.font = font; x.letterSpacing = `${-size * 0.03}px`; const w = x.measureText(text).width + size * 0.03; return w }
  x.fillStyle = WHITE; mark(x, 884, 644, 392)
  box(164, 904, 1214, 1264, 14); box(126, 870, 1176, 1230, 14)
  if (two) {
    // 두 칸은 늘 같은 크기 · 같은 자리(아래 칸은 화면 오른쪽 끝)이고, 글이 칸에 맞춰 작아져 가운데에 (cover.py names · PLATE)
    const name = c.name.trim(), slogan = c.lines.find(l => l.trim())?.trim() ?? '', left = 2160 - 1050, mid = left + 525
    const sized = (s: string, size: number, low: number, font: (n: number) => string) => { while (size > low && tight(s, size, font(size)) > 930) size -= 2; return { s, font: font(size), size, w: s ? tight(s, size, font(size)) : 0 } }
    const big = sized(name, slogan ? 196 : 216, 72, n => `${n}px ${TITLE}`), small = sized(slogan, 96, 48, n => `700 ${n}px ${PLAIN}`)
    box(left + 38, 1210, 2198, 1570, 14); box(left, 1176, 2160, 1536, 14)
    x.fillStyle = WHITE; x.fillRect(left, 1176, 1162 - left, 40)
    x.fillStyle = BLACK
    for (const [t, y] of [[big, slogan ? 1312 : 1356], [small, 1454]] as const) if (t.s) { tight(t.s, t.size, t.font); write(x, t.s, mid - t.w / 2, y) }
    x.letterSpacing = '0px'
    x.drawImage(art.cover, 0, 0, art.cover.width, art.cover.height * 1300 / 1910, 100, 880, 1980, 1300)
    drawRoute(x); x.restore()
    return
  }
  const f = fit(x, c.name, TITLE, 216, 1190, 72), wide = tight(c.name, f.size, `${f.size}px ${TITLE}`), right = Math.max(1400, Math.min(2008, Math.round(674 + 84 + wide + 116)))
  box(712, 1210, right + 38, 1558, 14); box(674, 1176, right, 1524, 14)
  x.fillStyle = WHITE; x.fillRect(674, 1176, 488, 40); x.fillRect(688, 1216, 474, 14)
  x.fillStyle = BLACK; tight(c.name, f.size, `${f.size}px ${TITLE}`); write(x, c.name, 750, 1350)
  let left = 1252
  for (const col of [c.tags.slice(0, 3), c.tags.slice(3, 6)]) {
    let most = 0
    x.fillStyle = WHITE; x.strokeStyle = WHITE; x.lineWidth = 2
    col.forEach((tag, i) => { most = Math.max(most, tight(tag, 54, `400 54px ${PLAIN}`)); write(x, tag, left, 952 + 68 * i); const m = x.measureText(tag); x.strokeText(tag, left, 952 + 68 * i + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2) })
    left += most + 46
  }
  x.letterSpacing = '0px'
  for (const [l, t] of [[269, 2798], [223, 2851], [176, 2903]]) box(l, t, l + 1715, t + 342, 10)
  const list = c.lines.filter(l => l.trim()).slice(0, 3)
  let size = 64
  for (; size > 44; size -= 2) { x.font = `700 ${size}px ${PLAIN}`; if (list.every(l => x.measureText(l).width <= 1560)) break }
  x.font = `700 ${size}px ${PLAIN}`; x.fillStyle = BLACK
  list.forEach((l, i) => write(x, l, 256, 2982 + 93 * i + (3 - list.length) * 46))
  x.drawImage(art.cover, 100, 880)
  x.restore()
  strip(x, H, 26)
}
export const seconds = (frames: number) => `${(frames / FPS).toFixed(1)}초`
