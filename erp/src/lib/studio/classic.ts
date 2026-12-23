// 지금 인스타그램에 올라가는 캐러셀 네 가지를 그리는 코드 (2026-12-23) — 자료 모양은 classicModel.ts
//  - 단위는 완성본 그대로 1080 × 1440. 자리 · 크기 · 색은 회사 피그마의 최근 게시물에서 옮김. 새 디자인(engine.ts)과 섞지 말 것
import type { Pictures } from './pictures'
import type { Adjust, SeriesKey, StudioDoc } from './model'
import { classicPreview, classicSlots, HOURS, LEVELS, MAP, pinsOf } from './classicModel.ts'

const W = 1080, H = 1440
const INK = '#000', PAPER = '#fff', YELLOW = '#ff0', LIME = '#cf0', PINK = '#ff3b9d'
const NOTO = "'Noto Studio', 'Pretendard Studio', sans-serif", PRE = "'Pretendard Studio', 'Noto Studio', sans-serif"
const MONO = "'Space Mono Studio', 'Noto Studio', 'Pretendard Studio', monospace", JET = "'JetBrains Studio', 'Pretendard Studio', monospace"
const REGION: Record<string, { bg: string; map: string; en: string; round: 'tl' | 'tr' | '' }> = {
  성수: { bg: '#1d44f2', map: 'seongsu', en: 'Seongsu-dong,\nSeongdong-gu, Seoul', round: 'tl' },
  여의도: { bg: '#23833f', map: 'yeouido', en: 'Yeouido-dong,\nYeongdeungpo-gu, Seoul', round: '' },
  홍대: { bg: '#ff39b9', map: 'hongdae', en: 'Hongdae,\nMapo-gu, Seoul', round: 'tr' },
}

let x: CanvasRenderingContext2D
let art: Record<string, HTMLImageElement> = {}
let pics: Pictures = {}, moves: Record<string, Adjust> = {}

// ── 글꼴과 그림. 한 번만
let ready: Promise<void> | null = null
async function image(src: string) { const im = new Image(); im.src = src; await im.decode(); return im }
export function loadClassic(): Promise<void> {
  return ready ??= (async () => {
    const face = async (family: string, file: string, weight: number, more: FontFaceDescriptors = {}) => { document.fonts.add(await new FontFace(family, `url(${file})`, { weight: String(weight), ...more }).load()) }
    const at = '/studio/classic/', names = ['interview', 'venue', 'trend', 'cursor', 'weekly', 'weekly-tour', 'map-seongsu', 'map-yeouido', 'map-hongdae']
    const [imgs] = await Promise.all([
      Promise.all(names.map(n => image(`${at}${n}.webp`))),
      ...[500, 700, 900].flatMap(w => [face('Noto Studio', `${at}noto-${w}.woff2`, w), face('Noto Studio', `${at}noto-latin-${w}.woff2`, w, { unicodeRange: 'U+0000-00FF,U+2018-201F,U+2026' })]),
      ...([[400, 'Regular'], [700, 'Bold'], [800, 'ExtraBold'], [900, 'Black']] as const).map(([w, n]) => face('Pretendard Studio', `/fonts/board/Pretendard-${n}.woff2`, w)),
      face('Space Mono Studio', `${at}space-mono-700.woff2`, 700), face('JetBrains Studio', `${at}jetbrains-mono-700.woff2`, 700),
    ])
    art = Object.fromEntries(names.map((n, i) => [n, imgs[i]]))
  })().catch(e => { ready = null; throw e })
}

// ── 도형
function save(fn: () => void) { x.save(); fn(); x.restore() }
function box(l: number, t: number, w: number, h: number, c: string) { x.fillStyle = c; x.fillRect(l, t, w, h) }
/** 테 있는 판. out: 테가 상자 바깥에 */
function plate(l: number, t: number, w: number, h: number, c: string | null, line = 3, out = false, r: number | number[] = 0) {
  const d = out ? line / 2 : -line / 2
  x.beginPath()
  x.roundRect(l - d, t - d, w + 2 * d, h + 2 * d, r)
  if (c) { x.fillStyle = c; x.fill() }
  x.lineWidth = line; x.strokeStyle = INK; x.stroke()
}
function fade(l: number, t: number, w: number, h: number, stops: [number, string][]) {
  const g = x.createLinearGradient(0, t, 0, t + h)
  for (const [at, c] of stops) g.addColorStop(at, c)
  x.fillStyle = g; x.fillRect(l, t, w, h)
}
/** 오른쪽을 보는 세모 */
function tri(l: number, t: number, w: number, h: number, c: string, line = false) {
  x.beginPath(); x.moveTo(l, t); x.lineTo(l + w, t + h / 2); x.lineTo(l, t + h); x.closePath()
  if (line) { x.lineWidth = 2; x.strokeStyle = c; x.lineJoin = 'miter'; x.stroke() } else { x.fillStyle = c; x.fill() }
}
function checker(l: number, t: number, w: number, s: number, a: string, b: string | null) {
  if (b) box(l, t, w, 2 * s, b)
  x.fillStyle = a
  for (let i = 0; i * s < w; i++) x.fillRect(l + i * s, t + (i % 2) * s, Math.min(s, w - i * s), s)
}
let markPath: Path2D | undefined
/** 로고. 화면을 열 때가 아니라 처음 그릴 때 만듦 */
const mark = () => (markPath ??= new Path2D('M108.805 13.078L91.805 36.118L108.805 59.517H63.984V13.078ZM134.519 13.078V36.297H147.55V59.517H111.75V13.078ZM0 13.078V39.952L18.355 60.253L31.454 45.853L24.94 36.118L26.122 35.292L42.93 60.415L61.013 40.534V13.078ZM166.767 13.082V29.849H164.193V13.082H140.969L153.677 44.163V59.521H177.232V44.663L190 13.078ZM190 0H179.016V11.058H190Z'))
const logo = (l: number, t: number, w: number, c: string) => save(() => { x.translate(l, t); x.scale(w / 190, w / 190); x.fillStyle = c; x.fill(mark()) })
/** 검정 그림을 다른 색으로 */
function tint(name: string, l: number, t: number, c: string) {
  const im = art[name], q = document.createElement('canvas'), v = q.getContext('2d')!
  q.width = im.width; q.height = im.height
  v.drawImage(im, 0, 0); v.globalCompositeOperation = 'source-in'; v.fillStyle = c; v.fillRect(0, 0, q.width, q.height)
  x.drawImage(q, l, t)
}
/** 사진: 자리를 꽉 채움. whole 이면 자르지 않고 다 보임(도면) */
function photo(slot: string | undefined, l: number, t: number, w: number, h: number, whole = false) {
  const im = slot ? pics[slot] : undefined
  if (!im) { box(l, t, w, h, '#d3d5da'); say('사진', l, t + h / 2 - 28, w, { size: 40, wt: 700, col: '#6b6f78', align: 'center' }); return }
  const [zoom, px, py] = moves[slot!] ?? [1, 0.5, 0.5]
  const k = (whole ? Math.min : Math.max)(w / im.width, h / im.height) * zoom
  save(() => { x.beginPath(); x.rect(l, t, w, h); x.clip(); if (whole) box(l, t, w, h, PAPER); x.drawImage(im, l + (w - im.width * k) * px, t + (h - im.height * k) * py, im.width * k, im.height * k) })
}

// ── 글
interface Look {
  size: number; lh?: number; wt?: number; hotWt?: number; font?: string; col?: string; hotCol?: string
  /** 강조한 말 뒤에 칠할 색 */ mark?: string
  sp?: number; align?: 'left' | 'center' | 'right'; justify?: boolean
  /** 이 높이를 넘으면 글자를 줄임 */ fit?: number; rows?: number; gap?: number; mid?: boolean
}
interface Bit { s: string; hot: boolean; w: number }
interface Row { words: Bit[][]; w: number; last: boolean; gap: number }
const put = (size: number, wt: number, font: string, sp: number) => { x.font = `${wt} ${size}px ${font}`; x.letterSpacing = `${size * sp}px`; x.textAlign = 'left'; x.textBaseline = 'alphabetic' }
/** 낱말로 나눔. ** 사이는 강조 */
function words(line: string): { s: string; hot: boolean }[][] {
  const out: { s: string; hot: boolean }[][] = []
  let fresh = true
  line.split('**').forEach((part, i, all) => {
    const hot = i % 2 === 1 && i < all.length - 1
    part.split(/(\s+)/).forEach(s => {
      if (!s) return
      if (/^\s+$/.test(s)) { fresh = true; return }
      if (fresh || !out.length) out.push([])
      fresh = false
      out[out.length - 1].push({ s, hot })
    })
  })
  return out
}
function layout(text: string, w: number, size: number, o: Look): { rows: Row[]; wide: boolean; space: number } {
  const wt = o.wt ?? 700, font = o.font ?? NOTO, sp = o.sp ?? -0.03
  const width = (s: string, hot: boolean) => { put(size, hot ? o.hotWt ?? wt : wt, font, sp); return x.measureText(s).width }
  const space = width(' ', false), rows: Row[] = []
  let wide = false, gap = 0
  for (const line of text.replace(/\r/g, '').trim().split('\n')) {
    if (!line.trim()) { gap = o.gap ?? 0; continue }
    let cur: Bit[][] = [], len = 0
    const push = (last: boolean) => { rows.push({ words: cur, w: len, last, gap: rows.length ? gap : 0 }); gap = 0; cur = []; len = 0 }
    for (const word of words(line)) {
      const bits = word.map(b => ({ ...b, w: width(b.s, b.hot) })), ww = bits.reduce((a, b) => a + b.w, 0)
      if (ww > w + 0.5) wide = true
      if (cur.length && len + space + ww > w + 0.5) push(false)
      len += (cur.length ? space : 0) + ww
      cur.push(bits)
    }
    if (cur.length) push(true)
  }
  return { rows, wide, space }
}
/** 글 넣기. t 는 첫 줄 칸의 위. 쓴 높이를 돌려줌 */
function say(text: string | undefined, l: number, t: number, w: number, o: Look, dry = false): number {
  if (!text?.trim()) return 0
  const wt = o.wt ?? 700, font = o.font ?? NOTO, sp = o.sp ?? -0.03, ratio = (o.lh ?? o.size * 1.45) / o.size
  let size = o.size, got = layout(text, w, size, o)
  const tall = () => got.rows.length * size * ratio + got.rows.reduce((a, r) => a + r.gap, 0) * size / o.size
  // 낱말이 칸보다 넓거나, 줄이 많거나, 칸을 넘으면 글자를 줄임. 낱말 가운데를 자르지 않음
  while (size > 9 && (got.wide || got.rows.length > (o.rows ?? 99) || tall() > (o.fit ?? 1e9) + 1)) { size -= Math.max(0.5, size * 0.015); got = layout(text, w, size, o) }
  const total = tall()
  if (dry) return total
  let y = t + (o.mid && o.fit ? (o.fit - total) / 2 : 0)
  for (const row of got.rows) {
    y += row.gap * size / o.size
    put(size, wt, font, sp)
    const m = x.measureText('가'), base = y + (size * ratio - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent
    const trail = size * sp // 마지막 글자 뒤 자간은 빼고 맞춤
    let at = o.align === 'center' ? l + (w - row.w + trail) / 2 : o.align === 'right' ? l + w - row.w + trail : l
    const space = o.justify && !row.last && row.words.length > 1 ? got.space + (w - row.w) / (row.words.length - 1) : got.space
    const flat = row.words.flatMap((bits, i) => bits.map((b, j) => ({ ...b, lead: i && !j ? space : 0 })))
    if (o.mark) {
      let p = at
      flat.forEach((b, i) => {
        p += b.lead
        if (b.hot) { const joined = i > 0 && flat[i - 1].hot ? b.lead : 0; box(p - joined - 3, base - size * 0.92, b.w + joined + 6, size * 1.14, o.mark!) }
        p += b.w
      })
    }
    for (const b of flat) {
      at += b.lead
      put(size, b.hot ? o.hotWt ?? wt : wt, font, sp)
      x.fillStyle = b.hot ? o.hotCol ?? o.col ?? INK : o.col ?? INK
      x.fillText(b.s, at, base)
      at += b.w
    }
    y += size * ratio
  }
  return total
}
const wideOf = (text: string, w: number, o: Look) => Math.max(0, ...layout(text, w, o.size, o).rows.map(r => r.w))
const no = (n: number) => String(n).padStart(2, '0')

// ── 여러 곳에 함께 쓰는 것
function cursor(l: number, t: number) { x.drawImage(art.cursor, l, t) }
/** What's 표지의 겹친 판 둘 */
function whats(a: [number, number, number, number], b: [number, number, number, number], dx: number, dy: number, top: number, tight = false) {
  for (const [l, t, w, h] of [a, b]) plate(l + dx, t + dy, w, h, PAPER, 7, true)
  for (const [l, t, w, h] of [a, b]) plate(l, t, w, h, PAPER, 7, true)
  // 두 판이 만나는 곳의 테를 지워 한 덩이로
  box(b[0], b[1] - 8, a[0] + a[2] - b[0], 16, PAPER)
  const o: Look = { size: 140, lh: 150, font: MONO, sp: tight ? 0 : -0.08, rows: 1 }
  if (!tight) { say('What’s', a[0] + 20, top, a[2] - 24, o); return }
  // 고정폭 글꼴이라 ’ 앞뒤가 벌어짐 — 인터뷰 표지는 붙여 씀
  say('What', a[0] + 29, top, a[2], o); say('’', a[0] + 338, top, 140, o); say('s', a[0] + 400, top, 140, o)
}
function outro(bg: string, col: string, plates: string | null, tour = false) {
  box(0, 0, W, H, bg)
  const head: Look = { size: 67, lh: 80, wt: 900, font: PRE, col, sp: -0.02, rows: 1 }, sub: Look = { size: 50, lh: 60, wt: 700, font: PRE, col, sp: -0.04, rows: 1 }
  if (plates) { plate(86, 238, 907, 91, plates, 5); plate(86, 324, 807, 64, plates, 5) }
  say('매주 만나보는 새로운 팝업 NEWS', 104, tour ? 212 : 244, 872, head)
  say('WHAT’S NEW POP-UP THIS WEEK', 104, tour ? 297 : 327, 772, sub)
  for (let i = 0; i < 4; i++) tri(907 + 21.5 * i, tour ? 312 : 343, 21, 31, col)
  if (tour) tint('weekly-tour', 57, 579, col); else tint('weekly', 50, 655, col)
  say('POPUP NEWS', 0, tour ? 1166 : 1223, W, { size: 30, lh: 36, wt: 700, font: PRE, col, sp: -0.03, align: 'center' })
}

// ── 브랜드 인터뷰
const what = (d: StudioDoc) => ({ addr: d.info?.[0] ?? '', term: d.info?.[1] ?? '', by: d.info?.[2] ?? '' })
function interview(d: StudioDoc, n: number) {
  const v = d.pages[n], slots = classicSlots(d, n), { addr, term, by } = what(d)
  if (v[0] === 'end') return outro(YELLOW, INK, PAPER)
  box(0, 0, W, H, YELLOW)
  const small: Look = { size: 15, lh: 25, font: MONO, sp: 0 }
  const credit = (right: number, y: number) => { if (by) say(`사진 제공: ${by}`, right - 500, y, 500, { size: 15, lh: 22, wt: 500, align: 'right', rows: 1 }) }
  if (v[0] === 'cover') {
    photo(slots[0], 33, 33, 1014, 1347)
    fade(33, 33, 1014, 1347, [[0, '#000'], [0.19, '#000'], [0.39, 'rgba(0,0,0,0)'], [0.8, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,.45)']])
    logo(443, 82, 195, PAPER)
    const line: Look = { size: 30, lh: 43, wt: 900, col: PAPER, rows: 1 }
    say(v[2], 612, 246, 276, line)
    if (v[3]) say(`from. ${v[3]}`, 612, 289, 400, line)
    for (let i = 0; i < 4; i++) tri(903 + 22 * i, 254, 13, 20, PAPER, true)
    whats([77, 201, 512, 171], [501, 353, 503, 161], 19, 17, 212, true)
    if (v[5]) { say(v[4], 520, 362, 465, { size: 84, lh: 92, wt: 900, align: 'center', rows: 1, fit: 92, mid: true }); say(v[5], 520, 454, 465, { size: 30, lh: 44, wt: 900, align: 'center', rows: 1 }) }
    else say(v[4], 520, 362, 465, { size: 84, lh: 100, wt: 900, align: 'center', fit: 143, mid: true })
    cursor(77, 409)
    x.drawImage(art.interview, 420, 790)
    for (let i = 0; i < 4; i++) tri(142 + 23 * i, 963, 13, 20, PAPER, true)
    for (let i = 0; i < 5; i++) tri(892 + 23 * i, 963, 13, 20, PAPER, true)
    for (const [l, t] of [[139.4, 1001], [116.2, 1027.1], [93, 1053.2]]) plate(l, t, 847.6, 219.3, PAPER, 5, true)
    say(v[6], 130, 1076, 780, { size: 30, lh: 58, wt: 700, hotWt: 900, fit: 174, mid: true, rows: 3 })
    say(addr, 102, 1290, 400, { ...small, col: PAPER, lh: 24, rows: 2 })
    say(term, 578, 1290, 400, { ...small, col: PAPER, lh: 24, rows: 2, align: 'right' })
    checker(33, 1352, 1014, 14.08, YELLOW, null)
    return credit(1047, 1392)
  }
  say(addr, 62, 58, 290, { ...small, rows: 2 })
  say(term, 728, 58, 290, { ...small, rows: 2, align: 'right' })
  for (let i = 0; i < 12; i++) tri(361 + 33.5 * i, 77, 10, 14, INK)
  if (v[0] === 'photo') {
    for (const l of [-866, 1013]) plate(l, 150, 932, 1214, null, 7, false, 466)
    save(() => { x.beginPath(); x.roundRect(74, 150, 932, 1214, 466); x.clip(); photo(slots[0], 74, 150, 932, 1214); fade(74, 150, 932, 260, [[0, 'rgba(0,0,0,.28)'], [1, 'rgba(0,0,0,0)']]) })
    plate(74, 150, 932, 1214, null, 7, false, 466)
    logo(443, 167, 195, PAPER)
    const up = v[5] === '위', heads = [v[2], v[3]].filter(s => s?.trim())
    heads.forEach((s, i) => {
      const y = (up ? 261 : heads.length > 1 ? 1060 : 1115) + 111 * i, o: Look = { size: 80, lh: 111, wt: 900, align: 'center', rows: 1 }
      const w = Math.min(960, wideOf(s, 9999, o) + 48)
      plate(540 - w / 2, y, w, 114, PAPER, 6)
      say(s, 540 - w / 2 + 20, y + 1, w - 40, o)
    })
    if (v[4]?.trim()) {
      const o: Look = { size: 34, lh: 48, wt: 500, hotWt: 700, rows: 2 }, tall = say(v[4], 0, 0, 700, o, true), w = Math.min(804, wideOf(v[4], 700, o) + 104), h = tall + 104
      const l = up ? 142 : 74, y = up ? 1282 - h : 264, tip = l + w * (up ? 0.75 : 0.57)
      plate(l, y, w, h, PAPER, 6)
      x.beginPath()
      if (up) { x.moveTo(tip - 26, y + 6); x.lineTo(tip, y - 28); x.lineTo(tip + 26, y + 6) } else { x.moveTo(tip - 26, y + h - 6); x.lineTo(tip, y + h + 28); x.lineTo(tip + 26, y + h - 6) }
      x.fillStyle = PAPER; x.fill()
      x.beginPath()
      if (up) { x.moveTo(tip - 24, y + 3); x.lineTo(tip, y - 28); x.lineTo(tip + 24, y + 3) } else { x.moveTo(tip - 24, y + h - 3); x.lineTo(tip, y + h + 28); x.lineTo(tip + 24, y + h - 3) }
      x.lineWidth = 6; x.strokeStyle = INK; x.stroke()
      say(v[4], l + 52, y + 52, 700, o)
    }
    credit(1006, 1374)
  } else {
    plate(79, 171, 922, 133, PAPER, 6)
    { const o: Look = { size: 100, lh: 120, font: MONO, sp: -0.015, rows: 1 }; say('BRAND', 120, 178, 330, o); say('INTERVIEW', 454, 178, 560, { ...o, sp: -0.047 }) }
    const q = say(`Q. ${(v[2] ?? '').replace(/^Q\.\s*/, '')}`, 79, 330, 920, { size: 30, lh: 45, wt: 900, rows: 2 })
    const y = 347 + q, o: Look = { size: 29, lh: 45, wt: 500, hotWt: 900, justify: true, gap: 19, fit: 1238 - y - 72 }
    const h = say(v[3], 0, 0, 843, o, true) + 72
    plate(99, y + 16, 923, h, PAPER, 6); plate(78, y, 923, h, PAPER, 6)
    say(v[3], 118, y + 36, 843, o)
    logo(443, 1292, 195, INK)
  }
  checker(0, 1412, W, 14.2, INK, YELLOW)
}

// ── 공간 대관
function venue(d: StudioDoc, n: number) {
  const v = d.pages[n], s = classicSlots(d, n), [area = '', nameEn = '', townEn = '', from = ''] = d.info ?? []
  if (v[0] === 'end') return outro(PAPER, INK, YELLOW)
  if (v[0] === 'cover') {
    box(0, 0, W, H, YELLOW)
    photo(s[0], 33, 30, 1014, 1350)
    fade(33, 30, 1014, 1350, [[0, '#000'], [0.2, '#000'], [0.4, 'rgba(0,0,0,0)'], [0.6, 'rgba(0,0,0,0)'], [1, '#606060']])
    logo(443, 82, 195, PAPER)
    const line: Look = { size: 30, lh: 40, wt: 900, font: PRE, col: PAPER, rows: 1 }
    say(v[2], 650, 252, 240, line)
    say(v[3], 650, 292, 340, line)
    for (let i = 0; i < 4; i++) tri(909 + 22 * i, 262, 13, 20, PAPER, true)
    whats([77, 206, 534, 166], [343.8, 359, 620, 160], 19, 17, 214)
    say(v[4], 364, 372, 580, { size: 68, lh: 76, wt: 900, font: PRE, sp: -0.06, align: 'center', fit: 134, mid: true, rows: 2 })
    cursor(77, 409)
    x.drawImage(art.venue, 573, 841)
    for (let i = 0; i < 4; i++) tri(143 + 23 * i, 1022, 13, 20, PAPER, true)
    for (let i = 0; i < 6; i++) tri(853 + 23 * i, 1022, 13, 20, PAPER, true)
    for (const [l, t] of [[140, 1060], [117, 1086], [94, 1112]]) plate(l, t, 842, 156, PAPER, 5)
    say(v[5], 127, 1130, 780, { size: 30, lh: 51, font: PRE, fit: 120, mid: true, rows: 2 })
    const foot: Look = { size: 15, lh: 24, font: MONO, sp: 0, col: PAPER, rows: 1 }
    say(v[6], 100, 1279, 640, foot)
    say(`사진·${from}  /  THE WKLY`, 100, 1309, 640, foot)
    say(`SPACE 01 / ${no(d.pages.length - 1)}`, 748, 1298, 240, { ...foot, align: 'right' })
    return checker(33, 1352, 1014, 14, YELLOW, '#606060')
  }
  box(0, 0, W, H, PAPER)
  const top: Look = { size: 17, lh: 23, font: MONO, sp: 0, rows: 2 }
  say(`${area.toUpperCase()}\nSPACE CURATION`, 64, 80, 360, top)
  logo(443, 65, 195, INK)
  say(`${nameEn.toUpperCase()}\n${townEn.toUpperCase()}`, 656, 80, 360, { ...top, align: 'right' })
  const card = (l: number, t: number, w: number, h: number) => { plate(l + 10, t + 12, w, h, PAPER, 3); plate(l, t, w, h, PAPER, 3) }
  const shot = (slot: string, l: number, t: number, w: number, h: number, whole = false) => { photo(slot, l, t, w, h, whole); plate(l, t, w, h, null, 3) }
  const edge = (t: number, w: number, l: number, h: number) => plate(l + 10, t + 12, w, h, PAPER, 3)
  plate(74, 217, 952, 174, PAPER, 3); plate(64, 206, 952, 174, YELLOW, 3)
  say(v[2], 84, 216, 912, { size: 69, lh: 77, wt: 900, font: PRE, align: 'center', fit: 154, mid: true, rows: 2 })
  const body = (size: number, lh: number, more: Partial<Look> = {}): Look => ({ size, lh, wt: 700, font: PRE, mark: PINK, ...more })
  const mono = (size: number, more: Partial<Look> = {}): Look => ({ size, lh: size * 1.4, font: MONO, sp: 0, rows: 1, ...more })
  let note = ''
  if (v[0] === 'size') {
    edge(405, 952, 64, 856)
    shot(s[0], 64, 405, 952, 574); plate(64, 976, 952, 285, PAPER, 3)
    ;[93, 395, 697].forEach((l, i) => { say(v[3 + 2 * i], l, 1022, 290, mono(23, { align: 'center' })); say(v[4 + 2 * i], l, 1058, 290, body(62, 78, { wt: 900, align: 'center', rows: 1, fit: 78, mid: true })) })
    for (const l of [380, 697]) box(l, 1018, 5, 128, INK)
    say(v[9], 90, 1171, 900, body(30, 46, { align: 'center', rows: 1 }))
    note = v[10]
  } else if (v[0] === 'two') {
    ;[64, 554].forEach((l, i) => {
      edge(407, 462, l, 854); shot(s[i], l, 407, 462, 537); plate(l, 941, 462, 320, PAPER, 3)
      say(v[3 + 2 * i], l + 25, 968, 412, body(52, 66, { wt: 900, rows: 1, fit: 66, mid: true }))
      say(v[4 + 2 * i], l + 28, 1048, 408, body(27, 46, { fit: 196 }))
    })
    note = v[7]
  } else if (v[0] === 'plan') {
    edge(407, 952, 64, 852); shot(s[0], 64, 407, 952, 586, true); plate(64, 990, 952, 269, PAPER, 3)
    const o = body(21, 40, { col: YELLOW, rows: 1 }), w = Math.min(890, wideOf(v[3] ?? '', 9999, o) + 26)
    box(93, 1019, w, 40, INK); say(v[3], 106, 1019, w - 20, o)
    say(v[4], 93, 1080, 890, body(30, 48, { fit: 150, mid: true }))
    note = v[5]
  } else if (v[0] === 'use') {
    edge(410, 952, 64, 630); shot(s[0], 64, 410, 952, 577); box(64, 984, 952, 56, INK)
    say(v[3], 84, 984, 912, body(24, 56, { col: YELLOW, align: 'center', rows: 1 }))
    card(64, 1070, 952, 190)
    ;[87, 393, 699].forEach((l, i) => { say(v[4 + 2 * i], l, 1088, 288, mono(25, { align: 'center' })); say(v[5 + 2 * i], l, 1133, 288, body(31, 40, { wt: 900, align: 'center', rows: 2, fit: 100, mid: true })) })
    note = v[10]
  } else if (v[0] === 'four') {
    ;[[64, 410], [554, 410], [64, 867], [554, 867]].forEach(([l, t], i) => {
      edge(t, 462, l, 393); shot(s[i], l, t, 462, 286); plate(l, t + 283, 462, 110, PAPER, 3)
      say(v[3 + 2 * i], l + 13, t + 290, 436, body(35, 48, { wt: 900, rows: 1 }))
      say(v[4 + 2 * i], l + 13, t + 338, 436, body(30, 44, { rows: 1 }))
    })
    note = v[11]
  } else if (v[0] === 'keys') {
    ;[410, 660, 910].forEach((t, i) => {
      card(64, t, 952, 226)
      box(92, t + 28, 83, 83, INK); say(no(i + 1), 92, t + 28, 83, mono(35, { col: YELLOW, align: 'center', lh: 83 }))
      say(v[3 + 2 * i], 197, t + 26, 790, body(40, 56, { wt: 900, rows: 1 }))
      say(v[4 + 2 * i], 197, t + 87, 790, body(30, 46, { rows: 2, fit: 92 }))
    })
    edge(1167, 952, 64, 91); box(64, 1167, 952, 91, INK)
    say(v[9], 90, 1167, 900, body(30, 91, { col: YELLOW, align: 'center', rows: 1 }))
    note = v[10]
  } else if (v[0] === 'brands') {
    ;[443, 709, 975].forEach((t, i) => {
      card(64, t, 952, 242); shot(s[i], 85, t + 19, 204, 206)
      const name = v[3 + 3 * i] ?? ''
      say(name.includes('**') ? name : `**${name}**`, 313, t + 18, 680, body(50, 64, { wt: 900, rows: 1 }))
      say(v[4 + 3 * i], 313, t + 82, 680, body(38, 54, { rows: 1 }))
      say(v[5 + 3 * i], 313, t + 144, 680, body(25, 36, { rows: 2, fit: 74 }))
    })
    note = v[12]
  } else if (v[0] === 'save') {
    edge(410, 419, 64, 812); shot(s[0], 64, 410, 419, 812)
    say(nameEn.toUpperCase(), 523, 404, 493, { size: 85, lh: 90, font: MONO, sp: -0.06, fit: 190, rows: 2 })
    say(v[3], 523, 609, 493, body(31, 46, { rows: 1 }))
    box(523, 678, 493, 3, INK)
    say(v[4], 523, 762, 493, body(30, 48, { fit: 200 }))
    box(523, 1020, 493, 138, INK)
    say('**프로필 링크 → SPACE**', 543, 1044, 450, body(28, 42, { wt: 900 }))
    say('thewklyn.com', 543, 1092, 450, body(26, 40, { col: PAPER }))
    say(v[5], 523, 1180, 493, body(30, 46, { rows: 1 }))
    note = v[6]
  }
  if (from) say(`사진·공간 자료 ${from} · 편집 THE WKLY`, 64, 1290, 780, { size: 17, lh: 24, wt: 400, font: PRE, rows: 1 })
  say(note, 64, 1320, 780, { size: 15, lh: 22, wt: 400, font: PRE, rows: 1 })
  say(`${no(n + 1)} / ${no(d.pages.length - 1)}`, 816, 1318, 200, mono(19, { align: 'right' }))
}

// ── 팝업 순례
function tour(d: StudioDoc, n: number) {
  const v = d.pages[n], here = REGION[d.pages[0][2]] ?? REGION.성수, region = REGION[d.pages[0][2]] ? d.pages[0][2] : '성수'
  if (v[0] === 'end') return outro(here.bg, LIME, null, true)
  box(0, 0, W, H, here.bg)
  if (v[0] === 'map') {
    const r = here.round === 'tl' ? [150, 0, 0, 0] : here.round === 'tr' ? [0, 150, 0, 0] : 0
    plate(66, 164, 383, 122, PAPER, 5, true); plate(469, 164, 540, 122, PAPER, 5, true)
    plate(75, 173, 383, 122, LIME, 5, true); plate(478, 173, 540, 122, LIME, 5, true)
    box(455, 219, 28, 10, LIME)
    say(v[3], 88, 173, 357, { size: 80, lh: 122, wt: 900, font: PRE, sp: -0.05, align: 'center', rows: 1 })
    say(`${region} 팝업 순례`, 496, 173, 504, { size: 87, lh: 122, wt: 900, font: PRE, sp: -0.02, align: 'center', rows: 1 })
    plate(41, 315, MAP.w, 906, LIME, 5, true, r)
    save(() => { x.beginPath(); x.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, r); x.clip(); x.drawImage(art[`map-${here.map}`], MAP.x, MAP.y, MAP.w, MAP.h) })
    plate(MAP.x, MAP.y, MAP.w, MAP.h, null, 5, true, r)
    const pins = pinsOf(d)
    pins.forEach((p, i) => {
      const l = 84 + 316 * Math.floor(i / 3), t = 1026 + 50 * (i % 3)
      plate(l, t, 290, 39, PAPER, 3, true)
      say(p.letter, l + 6, t, 28, { size: 25, lh: 39, font: MONO, sp: 0, align: 'center' })
      box(l + 38, t + 4, 3, 31, INK)
      say(p.name, l + 49, t, 234, { size: 24, lh: 39, wt: 700, font: PRE, rows: 1 })
    })
    for (const p of pins) if (p.at) save(() => {
      x.translate(MAP.x + p.at![0] * MAP.w, MAP.y + p.at![1] * MAP.h); x.rotate(16.5 * Math.PI / 180)
      plate(-14, -14, 28, 28, LIME, 3, true)
      say(p.letter, -14, -16, 28, { size: 25, lh: 32, font: MONO, sp: 0, align: 'center' })
    })
  } else if (v[0] === 'crowd') {
    const small: Look = { size: 17, lh: 21, font: JET, sp: 0, col: PAPER, rows: 2 }
    say(here.en, 68, 131, 340, small)
    say([v[3], v[4] ? `${v[4]} UPDATE` : ''].filter(Boolean).join('\n'), 669, 131, 340, { ...small, align: 'right' })
    logo(442, 119, 194, PAPER)
    plate(130, 223, 818, 116, LIME, 5)
    say(`${region} 혼잡도 전망`, 150, 223, 778, { size: 76, lh: 116, wt: 900, font: PRE, align: 'center', rows: 1 })
    plate(130, 377, 818, 690, PAPER, 5)
    say(v[2], 164, 404, 750, { size: 21, lh: 32, rows: 1 })
    for (const t of [554, 658, 762, 866, 969]) box(164, t, 755, 1.5, '#d9d9d9')
    HOURS.forEach((h, i) => {
      const lv = Math.max(0, LEVELS.indexOf(v[5 + i])), tall = 103.8 * (lv + 1), l = 171 + 64 * i, name = LEVELS[lv].replace(' ', '\n'), rows = name.split('\n').length
      box(l, 969 - tall, 40, tall, INK)
      say(name, l - 12, 969 - tall - 8 - 20 * rows, 64, { size: 17, lh: 20, align: 'center' })
      say(`${h}시`, l - 12, 981, 64, { size: 17, lh: 24, align: 'center' })
    })
    say(v[17], 130, 1091, 818, { size: 25, lh: 36, col: PAPER, rows: 1 })
    say(v[18], 130, 1135, 818, { size: 32, lh: 48, wt: 900, col: PAPER, rows: 1 })
    say(v[19], 130, 1287, 818, { size: 14, lh: 20, col: PAPER, rows: 1 })
    return say(`${no(n + 1)} / ${no(d.pages.length)}`, 809, 1327, 200, { size: 19, lh: 26, font: JET, sp: 0, col: PAPER, align: 'right' })
  } else {
    plate(67, 137, 932, 122, PAPER, 5, true); plate(78, 148, 932, 122, LIME, 5, true)
    say(v[2], 100, 148, 888, { size: 80, lh: 122, wt: 800, font: PRE, align: 'center', rows: 1 })
    plate(743, 289, 258, 908, LIME, 5, true, [0, 60, 60, 0]); plate(67, 289, 676, 908, LIME, 5, true)
    const r = [0, 60, 60, 0]
    save(() => { x.beginPath(); x.roundRect(82, 303, 933, 874, r); x.clip(); photo(classicSlots(d, n)[0], 82, 303, 933, 874) })
    plate(82, 303, 933, 874, null, 5, true, r)
    if (v[5]) save(() => {
      x.translate(999, 1011); x.rotate(Math.PI / 2)
      x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 4
      say(v[5], 0, 0, 150, { size: 14, lh: 17, wt: 400, font: PRE, col: '#f2f2f2', rows: 1 })
    })
    plate(113, 1011, 851, 129, PAPER, 5, true); box(197, 1011, 5, 129, INK); box(113, 1073, 851, 5, INK)
    const cell: Look = { size: 35, lh: 62, wt: 700, font: PRE, rows: 1 }
    say('기간', 122, 1011, 70, { ...cell, wt: 800, align: 'center' }); say('장소', 122, 1078, 70, { ...cell, wt: 800, align: 'center' })
    say(v[3], 216, 1011, 735, cell); say(v[4], 216, 1078, 735, { ...cell, size: 32 })
    save(() => { x.transform(.747, .664, .664, -.747, 864.6, 972.4); const p = new Path2D('M20.98 0L0 48.6L15.86 42.46V67.39H26.1V42.46L41.48 48.6Z'); x.lineWidth = 9; x.strokeStyle = INK; x.lineJoin = 'miter'; x.stroke(p); x.fillStyle = PAPER; x.fill(p) })
  }
  logo(438.3, 1245.4, 203.7, LIME)
}

// ── 트렌드 리포트
function trend(d: StudioDoc, n: number) {
  const v = d.pages[n], s = classicSlots(d, n), kind = v[0], cover = kind === 'cover', insight = kind === 'insight'
  if (kind === 'end') return outro(YELLOW, INK, PAPER)
  fade(0, 0, W, H, [[0, '#1a2c56'], [0.54, '#1a2c56'], [1, '#10111e']])
  const [t, h] = cover ? [330, 900] : kind === 'wide' ? [410, 580] : [200, 1000]
  const glass = (y: number, tall: number) => {
    // 뒤 사진을 흐리게 비추는 판
    const q = document.createElement('canvas'), g = q.getContext('2d')!, at = x.getTransform()
    q.width = 214; q.height = Math.ceil(tall / 4)
    g.filter = 'blur(9px)'
    g.drawImage(x.canvas, 112 * at.a, y * at.d, 856 * at.a, tall * at.d, 0, 0, q.width, q.height)
    x.drawImage(q, 6, 6, q.width - 12, q.height - 12, 112, y, 856, tall)
    box(112, y, 856, tall, 'rgba(0,0,0,.34)'); box(112, y, 856, tall, 'rgba(255,255,255,.12)')
    x.lineWidth = 1.5; x.strokeStyle = 'rgba(255,255,255,.55)'; x.strokeRect(112.75, y + .75, 854.5, tall - 1.5)
  }
  const w = W / s.length
  s.forEach((slot, i) => { photo(slot, i * w, t, w, h); if (i) box(i * w, t, 4, h, YELLOW) })
  fade(0, 0, W, H, [[0, 'rgba(0,0,0,.5)'], [.14, 'rgba(0,0,0,.12)'], [.24, 'rgba(0,0,0,0)'], [.86, 'rgba(0,0,0,0)'], [.92, 'rgba(0,0,0,.8)'], [1, 'rgba(0,0,0,.92)']])
  save(() => { x.globalAlpha = cover ? .45 : 1; fade(32, 31, 1016, 1349, [[0, '#000'], [.19, '#000'], [.43, 'rgba(0,0,0,0)']]) })
  if (!cover) fade(32, 32, 1016, insight ? 330 : 508, [[0, 'rgba(0,0,0,.95)'], [.62, 'rgba(0,0,0,.78)'], [1, 'rgba(0,0,0,0)']])
  const tall = cover ? 255 : insight ? 415 : 285, y = 1290 - tall
  glass(y, tall)
  for (const [l, u, a, b] of [[0, 0, W, 32], [0, H - 32, W, 32], [0, 0, 32, H], [W - 32, 0, 32, H]]) box(l, u, a, b, YELLOW)
  const mono: Look = { size: 17, lh: 24, font: MONO, sp: .02, col: PAPER, rows: 2 }
  say('TREND NOW / POP-UP\nSeoul, Korea', 112, 58, 290, mono)
  say(`${d.info?.[0] ?? ''}\nTHE WEEKLY DATA`, 678, 58, 290, { ...mono, align: 'right' })
  const total = d.pages.length, gap = Math.min(28, 260 / total)
  for (let i = 0; i < total; i++) save(() => { x.globalAlpha = i > n ? .55 : 1; tri(540 - (gap * (total - 1) + 12) / 2 + gap * i, 75, 12, 14, i === n ? YELLOW : PAPER) })
  logo(445, 116, 190, PAPER)
  const head = (size: number, lh: number, rows: number): Look => ({ size, lh, wt: 900, sp: -.02, col: PAPER, hotCol: YELLOW, rows })
  const list = (text: string, top: number, step: number) => (text ?? '').split('\n').filter(l => l.trim()).slice(0, 3).forEach((l, i) => say(l, 156, top + step * i, 780, { size: 30, lh: 44, wt: 700, hotWt: 900, sp: 0, col: PAPER, hotCol: YELLOW, rows: 1 }))
  const grey: Look = { size: 17, lh: 24, wt: 500, sp: 0, col: 'rgba(255,255,255,.7)', rows: 1 }
  let cap = v[5]
  if (cover) {
    save(() => { x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 14; say(v[2], 112, 204, 856, head(92, 112, 1)); say(v[3], 112, 318, 856, { size: 34, lh: 48, sp: 0, col: PAPER, rows: 1 }) })
    box(112, 379, 856, 2, 'rgba(255,255,255,.55)')
    x.drawImage(art.trend, 659.4, 404, 308.6, 308.6 * art.trend.height / art.trend.width)
    list(v[4], y + 35, 56); say(v[5], 156, y + 203, 480, grey)
    say('넘겨서 보기 >>>', 740, y + 203, 200, { size: 20, lh: 28, wt: 900, sp: 0, col: YELLOW, rows: 1 })
    cap = v[6]
  } else if (insight) {
    say(v[2], 156, y + 39, 780, { size: 52, lh: 64, wt: 900, sp: 0, col: YELLOW, rows: 1 }); say(v[3], 156, y + 123, 780, { size: 22, lh: 32, sp: 0, col: YELLOW, rows: 1 })
    list(v[4], y + 169, 64); say(v[5], 156, y + 361, 780, grey)
    cap = v[6]
  } else {
    save(() => { x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 14; say(v[2], 112, 204, 856, { ...head(66, 84, 2), fit: 168 }) })
    box(112, 394, 856, 2, 'rgba(255,255,255,.55)')
    list(v[3], y + 39, 64); say(v[4], 156, y + 231, 780, grey)
  }
  say(cap, 112, 1322, 640, { size: 16, lh: 23, wt: 500, sp: 0, col: PAPER, rows: 1 })
  say(`${no(n + 1)} / ${no(total)}`, 768, 1320, 200, { size: 18, lh: 26, font: MONO, sp: 0, col: PAPER, align: 'right' })
  box(32, 1375.6, 1016, 32.4, INK); checker(32, 1375.6, 1016, 14.2, YELLOW, INK)
}

const DRAW: Partial<Record<SeriesKey, (d: StudioDoc, n: number) => unknown>> = { interview, venue, tour, trend }
/** 한 장 그리기 (1080 × 1440). preview 면 빈 칸에 칸 이름을 보여 줌 */
export function drawClassic(key: SeriesKey, doc: StudioDoc, page: number, photos: Pictures, preview: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  x = c.getContext('2d', { alpha: false })!
  x.imageSmoothingQuality = 'high'
  pics = photos; moves = doc.adjust
  try { DRAW[key]!(preview ? classicPreview(key, doc) : doc, page) } finally { pics = {}; moves = {} }
  return c
}
