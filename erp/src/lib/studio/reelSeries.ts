// 시리즈 릴스(지시서의 series: CURATION · ROUTE · TIPS · SPOT · 2026-12-26 대표 '전체 확정')의 화면 · 끝 화면 · 커버
//  - tools/video-worker/reel/series.py 와 같은 그림 · 같은 자리. 한쪽을 고치면 함께 고칠 것
//  - 말 · 자막 · 컷의 때는 reelTwo.ts timelineTwo 가 그대로 정함
import { FPS, H, W, type ItemId, type ReelCard, type ReelCover, type ReelPlan, type ReelSeries, type Spot, type Timing } from './reelEdit.ts'
import { back, BLACK, HEAD, INTRO, INTRO_MOVE, PLAIN, topOf, WHITE, type Ctx } from './reelTwo.ts'

export const SERIES: { key: ReelSeries; name: string; hint: string; seconds: number }[] = [
  { key: 'curation', name: 'CURATION', hint: '우리가 고른 팝업 한 곳과 볼 것', seconds: 30 },
  { key: 'route', name: 'ROUTE', hint: '한 동네를 걷는 순서와 맛집 한 곳', seconds: 45 },
  { key: 'tips', name: 'TIPS', hint: '가서 바로 따라 할 세 단계', seconds: 20 },
  { key: 'spot', name: 'SPOT', hint: '이번 주 사진 찍을 자리 한 곳', seconds: 20 },
]
export const isSeries = (s: unknown): s is ReelSeries => s === 'curation' || s === 'route' || s === 'tips' || s === 'spot'
export const SERIES_END = 60
/** 모든 시리즈 릴스의 시작은 여는 장면과 질문, 커버 인트로, 본문 차례 (2026-12-27 대표 '장면과 질문 먼저'). f 는 여는 장면이 끝난 뒤 지난 프레임, 값은 커버가 위로 올라간 만큼. 맨 앞 세 프레임은 썸네일이 될 커버. tools/video-worker/reel/two.py · make.py 와 같은 값 */
export const introLift = (f: number, stop: number) => { if (f < 3) return 0; if (f < stop) return 1920; const k = Math.max(0, f - stop - INTRO + INTRO_MOVE) / INTRO_MOVE; return k >= 1 ? 1920 : Math.round(1920 * k * k) }
export const SLOGO = { x: 445, y: 350, w: 190 }, SSUB = { x: 540, y: 1483 }, SHERE = { x: 540, y: 1290 }
/** 두 줄 제목의 위와 높이 */
export const STITLE = [{ y: 446, h: 106 }, { y: 561, h: 106 }] as const
const STEP = 743, SHIFT = 150, YEL = '#ffeb00', INK = '16,17,20', EDGE = '#15161a', TALL = 101.03 / 320
const CLOSE: Record<ReelSeries, string> = { curation: '우리 팝업도 소개하고 싶다면', route: '우리 팝업도 코스에 넣고 싶다면', tips: '우리 공간도 소개하고 싶다면', spot: '우리 포토존도 소개하고 싶다면' }
const ASK = '기사 문의는 DM으로 보내 주세요', SITE = 'thewklyn.com · @theweekly_magazine'
type Mark = (left: number, top: number, width: number) => void
interface Box { id: ItemId; name: string; x: number; y: number; w: number; h: number }

const strong = (n: number) => `${n}px ${HEAD}`, plain = (n: number) => `700 ${n}px ${PLAIN}`
const wide = (x: Ctx, s: string, font: string) => { x.font = font; return x.measureText(s).width }
function small(x: Ctx, s: string, size: number, room: number, low = 30) { while (size > low && wide(x, s, strong(size)) > room) size -= 2; return size }
/** 가운데가 cx, 글자 몸통의 가운데가 cy */
function middle(x: Ctx, s: string, size: number, cx: number, cy: number) { x.fillText(s, cx - x.measureText(s).width / 2, cy + size * 0.356) }
function scaled(x: Ctx, cx: number, cy: number, k: number, draw: () => void) { if (k > 0.01) { x.save(); x.translate(cx, cy); x.scale(k, k); draw(); x.restore() } }
function round(x: Ctx, l: number, t: number, w: number, h: number, r: number, fill: string) { x.fillStyle = fill; x.beginPath(); x.roundRect(l, t, w, h, r); x.fill() }
function oval(x: Ctx, l: number, t: number, r: number, b: number, fill: string) { x.fillStyle = fill; x.beginPath(); x.ellipse((l + r) / 2, (t + b) / 2, (r - l) / 2, (b - t) / 2, 0, 0, Math.PI * 2); x.fill() }
function shape(x: Ctx, points: number[][], fill: string) { x.fillStyle = fill; x.beginPath(); points.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fill() }

// ── 위아래 끝: 흐림은 작게 줄였다 늘려서 (캔버스 filter 는 사파리에서 안 됨)
/** 가장자리에서 190 까지는 1, far 에서 0 */
const smooth = (d: number, far: number) => { const t = Math.min(1, Math.max(0, (d - 190) / (far - 190))); return 1 - t * t * (3 - 2 * t) }
const papers: HTMLCanvasElement[] = []
function paper(n: number, w: number, h: number): Ctx {
  const c = papers[n] ??= document.createElement('canvas')
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h } else c.getContext('2d')!.clearRect(0, 0, w, h)
  return c.getContext('2d')!
}
/** 지금 그려진 화면을 흐리게 줄인 것 */
function blurred(x: Ctx, w: number): HTMLCanvasElement {
  const m = x.getTransform(), first = paper(0, w * 3, Math.round(w * 3 * H / W)), next = paper(1, w, Math.round(w * H / W))
  first.imageSmoothingQuality = next.imageSmoothingQuality = 'high'
  first.drawImage(x.canvas, m.e, m.f, W * m.a, H * m.d, 0, 0, first.canvas.width, first.canvas.height)
  next.drawImage(first.canvas, 0, 0, next.canvas.width, next.canvas.height)
  return next.canvas
}
/** edge: 화면 위에서 이만큼 내려온 곳을 끝으로 봄 (커버는 3:4 로 잘리므로 240) */
function soften(x: Ctx, edge = 0) {
  const soft = blurred(x, 72), s = paper(2, W / 4, H / 4)
  const fade = (c: Ctx, k: number, far: number, much: number, ink: string) => {
    const g = c.createLinearGradient(0, 0, 0, H * k)
    for (let i = 0; i <= 96; i++) { const y = H * i / 96, d = Math.max(0, Math.min(y, H - y) - edge); g.addColorStop(i / 96, `rgba(${ink},${(much * smooth(d, far)).toFixed(3)})`) }
    return g
  }
  s.save(); s.imageSmoothingQuality = 'high'; s.drawImage(soft, 0, 0, W / 4, H / 4)
  s.globalCompositeOperation = 'destination-in'; s.fillStyle = fade(s, 0.25, 330, 1, '0,0,0'); s.fillRect(0, 0, W / 4, H / 4); s.restore()
  x.drawImage(s.canvas, 0, 0, W, H)
  x.fillStyle = fade(x, 1, 560, 0.45, INK); x.fillRect(0, 0, W, H)
}

// ── 장면
function titled(x: Ctx, rows: readonly string[], k: number) {
  scaled(x, W / 2, STITLE[0].y + 110, k, () => rows.forEach((s, i) => {
    if (!s.trim()) return
    const size = small(x, s, 76, 896), w = wide(x, s, strong(size)) + 52, top = STITLE[i].y - STITLE[0].y - 110
    x.fillStyle = i ? YEL : WHITE; x.fillRect(-w / 2, top, w, STITLE[i].h)
    x.fillStyle = BLACK; middle(x, s, size, 0, top + 49.5)
  }))
}
function pill(x: Ctx, n: number, label: string, k: number) {
  const size = small(x, label, 56, 800), w = wide(x, label, strong(size)) + 156
  scaled(x, W / 2, STEP, k, () => {
    round(x, -w / 2, -53, w, 106, 53, BLACK); round(x, -w / 2 + 6, -47, w - 12, 94, 47, WHITE)
    oval(x, -w / 2 + 18, -39, -w / 2 + 94, 37, BLACK); oval(x, -w / 2 + 23, -34, -w / 2 + 89, 32, YEL)
    x.fillStyle = BLACK; x.font = strong(56); middle(x, String(n), 56, -w / 2 + 56, -1)
    x.font = strong(size); x.fillText(label, -w / 2 + 114, -1 + size * 0.356)
  })
}
/** 바닥의 노란 동그라미와 '여기 서세요'. (cx, cy) 는 동그라미 조금 위, w 폭 */
function stand(x: Ctx, cx: number, cy: number, w: number, k = 1) {
  scaled(x, cx, cy - w * 0.24, w / 300 * k, () => {
    x.translate(-150, -108)
    oval(x, 4.5, 122.5, 295.5, 213.5, BLACK); oval(x, 11.5, 129.5, 288.5, 206.5, YEL); oval(x, 64.5, 141.5, 235.5, 194.5, BLACK); oval(x, 71.5, 148.5, 228.5, 187.5, YEL)
    round(x, 26.5, 2.5, 247, 95, 27.5, BLACK); shape(x, [[123, 95], [177, 95], [150, 129]], BLACK)
    round(x, 33.5, 9.5, 233, 81, 20.5, YEL); shape(x, [[132, 88], [168, 88], [150, 117.5]], YEL)
    x.fillStyle = BLACK; x.font = strong(46); x.fillText('여기 서세요', 150 - x.measureText('여기 서세요').width / 2, 66)
  })
}
/** 담을 자리: 노란 점선 네모 */
function dashed(x: Ctx, cx: number, cy: number, k: number) {
  const w = 840 * k, h = 680 * k, l = cx - w / 2, t = cy - h / 2
  x.fillStyle = YEL
  const run = (full: number, put: (a: number, len: number) => void) => { const n = Math.max(3, Math.round(full / 32)) | 1; for (let i = 0; i < n; i += 2) put(full * i / n, full / n) }
  run(w, (a, len) => { x.fillRect(l + a, t, len, 8); x.fillRect(l + a, t + h - 8, len, 8) })
  run(h, (a, len) => { x.fillRect(l, t + a, 8, len); x.fillRect(l + w - 8, t + a, 8, len) })
}

/** 촬영 화면은 이미 그려져 있다. card: 단계 말고 다른 움직이는 그림 (reelTwo.ts) */
export function dressSeries(x: Ctx, plan: ReelPlan, t: Timing, n: number, f: number, mark: Mark, card: (c: ReelCard) => void, texts: (items: Box[]) => void): Box[] {
  const time = t.blocks[n], b = plan.blocks[n], look = plan.look ?? {}, items: Box[] = [], sec = (from: number) => (f - from) / FPS
  const now = time.card && time.card.at <= f && f < time.card.end ? time.card : null
  if (now && now.card.kind !== 'steps') { x.save(); x.beginPath(); x.rect(0, 0, W, H); x.clip(); card(now.card); x.restore() }
  soften(x)
  const logo = look.logo ?? {}
  if (!logo.off) {
    const w = SLOGO.w * (logo.k || 1), lx = logo.x ?? SLOGO.x, ly = logo.y ?? SLOGO.y
    x.fillStyle = WHITE; mark(lx, ly, w); items.push({ id: 'logo', name: '로고', x: lx, y: ly, w, h: w * TALL })
  }
  titled(x, topOf(plan, b), b.top ? 0.85 + 0.15 * back(sec(time.start) / 0.25) : 1)
  if (now?.card.kind === 'steps') {
    const at = now.marks!, i = at.reduce((a, m, j) => (m <= f ? j : a), 0)
    pill(x, (now.card.from || 1) + i, now.card.steps[i].label, back(sec(at[i]) / 0.34))
  }
  if (b.here) {
    const hx = b.here.x ?? SHERE.x, hy = b.here.y ?? SHERE.y, k = b.here.k || 1
    if (b.here.frame) {
      x.save(); x.globalAlpha = Math.min(1, (f - time.start + 1) / 6); dashed(x, hx, hy, k); x.restore()
      items.push({ id: 'here', name: '담을 자리', x: hx - 420 * k, y: hy - 340 * k, w: 840 * k, h: 680 * k })
    } else {
      const w = 340 * k
      stand(x, hx, hy, w, back(sec(time.start) / 0.34)); items.push({ id: 'here', name: '서는 자리', x: hx - w / 2, y: hy - w * 0.6, w, h: w * 0.72 })
    }
  }
  texts(items)
  const said = time.says.find(s => s.at <= f && f < s.end)
  if (said) {
    const spot: Spot = b.put?.sub ?? look.sub ?? {}, rows = said.s.split('\n'), cx = spot.x ?? SSUB.x, cy = spot.y ?? SSUB.y
    const size = Math.min(...rows.map(r => small(x, r, Math.round(54 * (spot.k || 1)), 960, 34))), line = size * 1.36, w = Math.max(...rows.map(r => wide(x, r, strong(size))))
    const write = (s: string, px: number, y: number, edge: number) => {
      const left = cx - x.measureText(s).width / 2, low = y + px * 0.356, a = x.getTransform().a
      x.save(); x.lineJoin = 'round'; x.strokeStyle = EDGE; x.lineWidth = edge * 2; x.shadowColor = 'rgba(0,0,0,.67)'; x.shadowBlur = 14 * a; x.shadowOffsetY = 3 * a; x.strokeText(s, left, low); x.restore()
      x.fillStyle = WHITE; x.fillText(s, left, low)
    }
    x.font = strong(size); rows.forEach((r, i) => write(r, size, cy - line * (rows.length - 1 - i), 4.5 * size / 54))
    if (b.source) { x.font = strong(38); write(b.source, 38, cy + size * 0.5 + 44, 3.4) }
    items.push({ id: 'sub', name: '자막', x: cx - w / 2, y: cy - line * (rows.length - 1) - size * 0.65, w, h: line * (rows.length - 1) + size * 1.3 })
  }
  return items
}
/** 단계 말고 다른 그림은 제목과 겹치지 않게 내려서 */
export const shifted = (x: Ctx, draw: () => void) => { x.save(); x.translate(0, SHIFT); draw(); x.restore() }

/** 끝 화면. 마지막 장면은 이미 그려져 있다 */
export function endSeries(x: Ctx, series: ReelSeries, lockup: CanvasImageSource) {
  const soft = blurred(x, 48), k = 1.06
  x.save(); x.imageSmoothingQuality = 'high'; x.drawImage(soft, W * (1 - k) / 2, H * (1 - k) / 2, W * k, H * k); x.restore()
  x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(0, 0, W, H)
  const line = (s: string, font: string, size: number, em: number, y: number, more = 0) => {
    x.font = font; const gap = size * em, chars = [...s], w = x.measureText(s).width + gap * (chars.length - 1), left = W / 2 - w / 2 - more
    x.fillStyle = WHITE; chars.forEach((c, i) => x.fillText(c, left + x.measureText(s.slice(0, i)).width + gap * i, y))
    return left + w
  }
  line(CLOSE[series], strong(67), 67, -0.02, 516)
  const end = line(ASK, plain(50), 50, -0.04, 585, 59)
  for (let i = 0; i < 4; i++) shape(x, [[end + 32 + i * 21.5, 553], [end + 53 + i * 21.5, 568.5], [end + 32 + i * 21.5, 584]], WHITE)
  line(SITE, plain(40), 40, -0.01, 1510)
  // 검은 로고 그림을 흰색으로
  const w = paper(3, 872, 215)
  w.save(); w.drawImage(lockup, 0, 0, 840, 207, 0, 0, 872, 215); w.globalCompositeOperation = 'source-in'; w.fillStyle = WHITE; w.fillRect(0, 0, 872, 215); w.restore()
  x.drawImage(w.canvas, 104, 830)
}

// ── 커버 (2160×3840 자리)
const LETTER: Record<string, number[][]> = {
  R: [[1, 0, 4, 1], [0, 1, 1, 7], [5, 1, 1, 3], [1, 4, 4, 1], [5, 5, 1, 3]], O: [[1, 0, 4, 1], [0, 1, 1, 6], [5, 1, 1, 6], [1, 7, 4, 1]], U: [[0, 0, 1, 7], [5, 0, 1, 7], [1, 7, 4, 1]],
  T: [[0, 0, 6, 1], [2.5, 1, 1.1, 7]], C: [[1, 0, 5, 1], [0, 1, 1, 6], [1, 7, 5, 1]], A: [[1, 0, 4, 1], [0, 1, 1, 7], [5, 1, 1, 7], [1, 4, 4, 1]], N: [[0, 0, 1, 8], [5, 0, 1, 8], [1, 1, 1, 1.6], [2, 2.6, 1, 1.6], [3, 4.2, 1, 1.6], [4, 5.8, 1, 1.6]],
  E: [[1, 0, 5, 1], [0, 1, 1, 6], [1, 3.4, 4.4, 1], [1, 7, 5, 1]], I: [[0, 0, 3, 1], [1, 1, 1, 6], [0, 7, 3, 1]], P: [[1, 0, 4, 1], [0, 1, 1, 7], [5, 1, 1, 3], [1, 4, 4, 1]], S: [[1, 0, 5, 1], [0, 1, 1, 2.4], [1, 3.4, 4, 1], [5, 4.4, 1, 2.6], [0, 7, 5, 1]],
}
/** 기울인 노란 낱말. 바깥 네모의 오른쪽 아래가 (right, bottom) */
function word(x: Ctx, series: ReelSeries, right: number, bottom: number, unit = 24, edge = 1.4) {
  const turn = -17.5 * Math.PI / 180, c = Math.cos(turn), s = Math.sin(turn), cells: number[][] = []
  let left = 0
  for (const ch of series.toUpperCase()) { for (const [a, b, w, h] of LETTER[ch]) cells.push([left + a, b, w, h]); left += (ch === 'I' ? 3 : 6) + (series.length > 5 ? 0.6 : 0.9) }
  const xs: number[] = [], ys: number[] = []
  for (const [l, t, w, h] of cells) for (const a of [l - edge, l + w + edge]) for (const b of [t - edge, t + h + edge]) { xs.push(a * c - b * s); ys.push(a * s + b * c) }
  x.save(); x.translate(right - Math.max(...xs) * unit, bottom - Math.max(...ys) * unit); x.rotate(turn)
  for (const [pad, ink] of [[edge, BLACK], [0, '#ffff00']] as const) { x.fillStyle = ink; for (const [l, t, w, h] of cells) x.fillRect((l - pad) * unit, (t - pad) * unit, (w + 2 * pad) * unit, (h + 2 * pad) * unit) }
  x.restore()
}
/** 사진은 이미 그려져 있다. whats: What's 글자와 화살표 그림 */
export function coverSeries(x: Ctx, c: ReelCover, series: ReelSeries, mark: Mark, whats: HTMLImageElement) {
  soften(x, 240)
  x.save(); x.scale(0.5, 0.5)
  const box = (l: number, t: number, r: number, b: number, line: number) => { x.fillStyle = BLACK; x.fillRect(l, t, r - l, b - t); x.fillStyle = WHITE; x.fillRect(l + line, t + line, r - l - 2 * line, b - t - 2 * line) }
  x.fillStyle = WHITE; mark(890, 700, 380)
  const name = c.name.trim(), long = (n: number) => wide(x, name, strong(n)) - n * 0.03 * Math.max(0, name.length - 1)
  let size = 210
  while (size > 90 && long(size) > 1500) size -= 2
  const w = long(size), right = 1996, left = Math.max(326, Math.min(860, Math.round(right - w - 170)))
  box(164, 926, 1214, 1286, 14); box(left + 38, 1232, right + 38, 1580, 14); box(126, 892, 1176, 1252, 14); box(left, 1198, right, 1546, 14)
  x.fillStyle = WHITE; x.fillRect(left, 1198, 1162 - left, 40); x.fillRect(left + 14, 1238, 1148 - left, 14)
  x.fillStyle = BLACK; x.font = strong(size)
  ;[...name].forEach((ch, i) => x.fillText(ch, (left + right - w) / 2 + x.measureText(name.slice(0, i)).width - size * 0.03 * i, 1372 + size * 0.356))
  x.drawImage(whats, 0, 0, whats.width, whats.height * 1300 / 1910, 100, 902, 1980, 1300)
  const tags = c.tags.filter(t => t.trim())
  if (series === 'tips') tags.slice(0, 3).forEach((t, i) => {
    const l = 126, top = 1712 + i * 262, h = 226
    let n = 140
    while (n > 72 && wide(x, t, strong(n)) > 1560) n -= 2
    const long = wide(x, t, strong(n)) + 308
    round(x, l - 12, top - 12, long + 24, h + 24, 76, BLACK); round(x, l, top, long, h, 64, i ? WHITE : YEL); oval(x, l + 40, top + 37, l + 192, top + 189, BLACK)
    x.fillStyle = WHITE; x.font = strong(120); middle(x, String(i + 1), 120, l + 116, top + 113)
    x.fillStyle = BLACK; x.font = strong(n); x.fillText(t, l + 232, top + 114 + n * 0.356)
  })
  if (series === 'route' && tags.length) {
    // 걷는 순서: 번호를 선으로 잇고 세 번째(맛집)만 노랑
    const list = tags.slice(0, 5), at = (i: number) => 1712 + i * 168
    x.fillStyle = BLACK; x.fillRect(184, at(0) + 70, 24, at(list.length - 1) - at(0))
    list.forEach((t, i) => {
      let n = 92
      while (n > 56 && wide(x, t, strong(n)) > 760) n -= 2
      const top = at(i), long = wide(x, t, strong(n)) + 224
      round(x, 116, top - 10, long + 20, 160, 80, BLACK); round(x, 126, top, long, 140, 70, i === 2 ? YEL : WHITE); oval(x, 142, top + 16, 250, top + 124, BLACK)
      x.fillStyle = WHITE; x.font = strong(80); middle(x, String(i + 1), 80, 196, top + 70)
      x.fillStyle = BLACK; x.font = strong(n); x.fillText(t, 278, top + 70 + n * 0.356)
    })
  }
  if (series === 'spot') {
    const k = (c.here?.k || 1) * 660
    stand(x, (c.here?.x ?? 280) * 2, (c.here?.y ?? 1200) * 2, k)
    if (tags[0]) {
      let n = 112
      while (n > 60 && wide(x, tags[0], strong(n)) > 1560) n -= 2
      const l = 126, top = 1712, long = wide(x, tags[0], strong(n)) + 230
      round(x, l - 10, top - 10, long + 20, 216, 62, BLACK); round(x, l, top, long, 196, 54, WHITE)
      oval(x, l + 48, top + 40, l + 136, top + 128, BLACK); shape(x, [[l + 54, top + 104], [l + 130, top + 104], [l + 92, top + 164]], BLACK); oval(x, l + 75, top + 67, l + 109, top + 101, WHITE)
      x.fillStyle = BLACK; x.font = strong(n); x.fillText(tags[0], l + 170, top + 100 + n * 0.356)
    }
  }
  const [x0, y0, x1, y1] = [126, 2708, 1988, 3140]
  for (const n of [1, 0]) box(x0 + 46 * n, y0 - 52 * n, x1 + 46 * n, y1 - 52 * n, 12)
  x.strokeStyle = WHITE; x.lineWidth = 5
  for (let i = 0; i < 4; i++) { const q = x0 + 58 + i * 40, r = y0 - 96; x.beginPath(); x.moveTo(q, r - 20); x.lineTo(q + 24, r); x.lineTo(q, r + 20); x.closePath(); x.stroke() }
  const lines = c.lines.map(t => t.trim()).filter(Boolean).slice(0, 3)
  lines.forEach((t, i) => { const n = small(x, t, i ? 82 : 100, x1 - x0 - 150, 48); x.fillStyle = BLACK; x.font = strong(n); x.fillText(t, x0 + 76, y0 + 100 + [0, 122, 234][i] + (lines.length > 2 ? 0 : 56) + n * 0.356) })
  word(x, series, 2034, y0 + 36)
  x.restore()
}
