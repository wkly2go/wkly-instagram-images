// 캐러셀을 그리는 붓 (2026-12-23): 글꼴 · 도형 · 사진 · 글. 지금 디자인(classic.ts)과 직접 편집한 장(layers.ts)이 같은 붓을 써서 모양이 똑같음
//  - 적기(record): 같은 그리기 코드를 돌리되 그리지 않고 요소 목록으로 받아 적음 → 화면에서 하나씩 고르고 옮길 수 있음
import type { Pictures } from './pictures'
import type { Adjust, StudioDoc } from './model'
import { tintOf, type Tint } from './proposalModel.ts'
import { textOf, WEIGHTS, type FontKey, type Layer, type Look } from './layers.ts'
import { ICONS } from './icons.ts'
import { isPath, trace } from './shapes.ts'
import { plainTone, toned } from './tone.ts'

export const INK = '#000000', PAPER = '#ffffff', YELLOW = '#ffff00', LIME = '#ccff00', PINK = '#ff3b9d'
const own = (name: string) => `'${name} Studio', 'Noto Studio', 'Pretendard Studio', sans-serif`
export const FAMILY: Record<FontKey, string> = { blackhan: own('BlackHan'), dohyeon: own('DoHyeon'), jua: own('Jua'), myeongjo: own('Myeongjo'), gowun: own('Gowun'), gaegu: own('Gaegu'), pen: own('Pen'), bebas: own('Bebas'), playfair: own('Playfair'), noto: "'Noto Studio', 'Pretendard Studio', sans-serif", pre: "'Pretendard Studio', 'Noto Studio', sans-serif", mono: "'Space Mono Studio', 'Noto Studio', 'Pretendard Studio', monospace", jet: "'JetBrains Studio', 'Pretendard Studio', monospace", deck: "'Pretendard Deck', 'Pretendard Studio', sans-serif", abo: "'Aboreto Studio', 'Pretendard Deck', 'Pretendard Studio', sans-serif", serif: "'Oranienbaum Studio', 'Pretendard Deck', serif" }

export let x: CanvasRenderingContext2D
export let art: Record<string, HTMLImageElement> = {}
let pics: Pictures = {}, moves: Record<string, Adjust> = {}
/** 그릴 곳과 사진을 정하고 fn 을 돌림 */
export function using(ctx: CanvasRenderingContext2D, photos: Pictures, adjust: Record<string, Adjust>, fn: () => void) {
  x = ctx; pics = photos; moves = adjust
  try { fn() } finally { pics = {}; moves = {} }
}

// ── 받아 적기
let notes: Layer[] | null = null, bundle: string | undefined, hue: Tint | undefined, cell = false
export function record(fn: () => void): Layer[] {
  const out: Layer[] = notes = []
  using(document.createElement('canvas').getContext('2d')!, {}, {}, () => { try { fn() } finally { notes = null; bundle = undefined } })
  return out
}
/** 지금 받아 적는 중인지. 장 번호를 글자 대신 {{p}} 로 남길 때 씀 */
export const noting = () => !!notes
/** 적는 중이면 요소로 적고 true. 지금의 기울기 · 투명도도 함께 */
function note(t: Layer['t'], l: number, y: number, w: number, h: number, more: Partial<Layer>): boolean {
  if (!notes) return false
  const m = x.getTransform(), r = Math.atan2(m.b, m.a) * 180 / Math.PI, c = m.transformPoint({ x: l + w / 2, y: y + h / 2 }), at = (v: number) => Math.round(v * 100) / 100
  notes.push({ id: `a${notes.length}`, t, x: at(c.x - w / 2), y: at(c.y - h / 2), w: at(w), h: at(h), ...(Math.abs(r) > 0.01 ? { r: at(r) } : {}), ...(x.globalAlpha < 1 ? { o: at(x.globalAlpha) } : {}), ...(bundle ? { g: bundle } : {}), ...(hue ? { tint: hue } : {}), ...(cell ? { auto: true } : {}), ...more })
  return true
}
/** 함께 움직일 것 묶기 */
export function together(fn: () => void) { const was = bundle; bundle ??= notes ? `g${notes.length}` : undefined; fn(); bundle = was }
/** 제안서: 색을 바꿀 수 있는 글 · 저절로 놓이는 사진이라고 함께 적음 */
export function hued(t: Tint, fn: () => void) { const was = hue; hue = t; fn(); hue = was }
export function celled(fn: () => void) { cell = true; fn(); cell = false }
/** 장 수 · 지도처럼 자료에서 그리는 조각 (classic.ts 가 채움) */
export const PARTS: Record<string, { box: (d: StudioDoc, n: number) => [number, number, number, number]; draw: (d: StudioDoc, n: number) => void }> = {}
export function part(name: string, d: StudioDoc, n: number) { const p = PARTS[name]; if (!note('art', ...p.box(d, n), { name })) p.draw(d, n) }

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

/** 제안서에만 쓰는 글꼴과 회사 로고 (proposal.ts) */
let deck: Promise<void> | null = null
export function loadDeck(): Promise<void> {
  return deck ??= (async () => {
    const at = '/studio/proposal/', names = ['arterior', 'arterior-wkly']
    const face = async (family: string, file: string, weight: number | string) => { document.fonts.add(await new FontFace(family, `url(${file})`, { weight: String(weight) }).load()) }
    const [imgs] = await Promise.all([
      Promise.all(names.map(n => image(`${at}${n}.webp`))), loadClassic(),
      ...([[300, `${at}Pretendard-Light`], [400, '/fonts/board/Pretendard-Regular'], [600, `${at}Pretendard-SemiBold`], [700, '/fonts/board/Pretendard-Bold']] as const).map(([w, f]) => face('Pretendard Deck', `${f}.woff2`, w)),
      // 굵기를 넓게 적어 두어야 브라우저가 억지로 굵게 그리지 않음
      face('Aboreto Studio', `${at}aboreto-400.woff2`, '100 900'),
      face('Oranienbaum Studio', `${at}oranienbaum-400.woff2`, 400),
    ])
    art = { ...art, ...Object.fromEntries(names.map((n, i) => [n, imgs[i]])) }
  })().catch(e => { deck = null; throw e })
}
/** 골라 쓰는 글꼴 (모두 OFL · public/studio/fonts/FONT-LICENSES.txt). 그 글꼴을 쓰는 장을 열 때만 받음 */
const faces = new Map<FontKey, Promise<void>>()
const more = (f: FontKey) => !['noto', 'pre', 'mono', 'jet', 'deck', 'abo', 'serif'].includes(f)
export function loadFonts(keys: FontKey[]): Promise<unknown> {
  return Promise.all([...new Set(keys)].filter(more).map(key => {
    if (!faces.has(key)) faces.set(key, Promise.all(WEIGHTS[key].map(async w => { document.fonts.add(await new FontFace(FAMILY[key].split("'")[1], `url(/studio/fonts/${key}-${w}.woff2)`, { weight: String(w) }).load()) })).then(() => undefined).catch(e => { faces.delete(key); throw e }))
    return faces.get(key)
  }))
}
/** 직접 편집한 장에서 쓰는 글꼴 */
export const fontsIn = (d: StudioDoc): FontKey[] => [...new Set((d.free ?? []).flatMap(p => (p ?? []).flatMap(l => (l.look?.font && more(l.look.font) ? [l.look.font] : []))))]

// ── 도형
export function save(fn: () => void) { x.save(); fn(); x.restore() }
export function box(l: number, t: number, w: number, h: number, c: string, lock = w >= 1080 && h > 1000) {
  if (note('shape', l, t, w, h, { k: 'box', fill: c, ...(lock ? { lock: true } : {}) })) return
  x.fillStyle = c; x.fillRect(l, t, w, h)
}
/** 테 있는 판. out: 테가 상자 바깥에 */
export function plate(l: number, t: number, w: number, h: number, c: string | null, line = 3, out = false, r: number | number[] = 0) {
  const d = out ? line / 2 : -line / 2, e = out ? line : 0
  if (note('shape', l - e, t - e, w + 2 * e, h + 2 * e, { k: 'box', fill: c, line, ink: INK, ...(r ? { rd: r } : {}) })) return
  x.beginPath()
  x.roundRect(l - d, t - d, w + 2 * d, h + 2 * d, r)
  if (c) { x.fillStyle = c; x.fill() }
  x.lineWidth = line; x.strokeStyle = INK; x.stroke()
}
export function fade(l: number, t: number, w: number, h: number, stops: [number, string][], r: number | number[] = 0, side = false) {
  if (note('shape', l, t, w, h, { k: 'fade', stops, lock: true, ...(side ? { side } : {}), ...(r ? { rd: r } : {}) })) return
  const g = side ? x.createLinearGradient(l, 0, l + w, 0) : x.createLinearGradient(0, t, 0, t + h)
  for (const [at, c] of stops) g.addColorStop(at, c)
  x.beginPath(); x.roundRect(l, t, w, h, r)
  x.fillStyle = g; x.fill()
}
/** 오른쪽을 보는 세모 */
export function tri(l: number, t: number, w: number, h: number, c: string, line = false) {
  x.beginPath(); x.moveTo(l, t); x.lineTo(l + w, t + h / 2); x.lineTo(l, t + h); x.closePath()
  if (line) { x.lineWidth = 2; x.strokeStyle = c; x.lineJoin = 'miter'; x.stroke() } else { x.fillStyle = c; x.fill() }
}
/** 세모 줄. line 이면 테만 */
export function tris(l: number, t: number, w: number, h: number, step: number, n: number, c: string, line = false) {
  if (note('shape', l, t, step * (n - 1) + w, h, { k: 'tris', n, step, cell: w, fill: c, ...(line ? { line: 2 } : {}) })) return
  for (let i = 0; i < n; i++) tri(l + step * i, t, w, h, c, line)
}
export function checker(l: number, t: number, w: number, s: number, a: string, b: string | null) {
  if (note('shape', l, t, w, 2 * s, { k: 'check', cell: s, fill: a, fill2: b })) return
  if (b) box(l, t, w, 2 * s, b)
  x.fillStyle = a
  for (let i = 0; i * s < w; i++) x.fillRect(l + i * s, t + (i % 2) * s, Math.min(s, w - i * s), s)
}
let markPath: Path2D | undefined
/** 로고. 화면을 열 때가 아니라 처음 그릴 때 만듦 */
const mark = () => (markPath ??= new Path2D('M108.805 13.078L91.805 36.118L108.805 59.517H63.984V13.078ZM134.519 13.078V36.297H147.55V59.517H111.75V13.078ZM0 13.078V39.952L18.355 60.253L31.454 45.853L24.94 36.118L26.122 35.292L42.93 60.415L61.013 40.534V13.078ZM166.767 13.082V29.849H164.193V13.082H140.969L153.677 44.163V59.521H177.232V44.663L190 13.078ZM190 0H179.016V11.058H190Z'))
export const logo = (l: number, t: number, w: number, c: string) => { if (!note('art', l, t, w, w * 60.415 / 190, { name: 'logo', fill: c })) save(() => { x.translate(l, t); x.scale(w / 190, w / 190); x.fillStyle = c; x.fill(mark()) }) }
/** 준비해 둔 그림. c 를 주면 그 색으로 */
export function stamp(name: string, l: number, t: number, c?: string, w = art[name].width, h = art[name].height) {
  if (note('art', l, t, w, h, { name, ...(c ? { fill: c } : {}) })) return
  const im = art[name]
  if (!c) { x.drawImage(im, l, t, w, h); return }
  const q = document.createElement('canvas'), v = q.getContext('2d')!
  q.width = im.width; q.height = im.height
  v.drawImage(im, 0, 0); v.globalCompositeOperation = 'source-in'; v.fillStyle = c; v.fillRect(0, 0, q.width, q.height)
  x.drawImage(q, l, t, w, h)
}
/** 말풍선: 네모에 꼬리. tip 은 꼬리 끝의 가로 자리(0~1), up 이면 위로 */
export function bubble(l: number, t: number, w: number, h: number, tip: number, up: boolean, c: string, line = 6, ink = INK) {
  if (note('shape', l, t, w, h, { k: 'bubble', tip, up, fill: c, line, ink })) return
  const at = l + w * tip, e = up ? t : t + h, s = up ? -1 : 1
  x.fillStyle = c; x.fillRect(l, t, w, h)
  x.lineWidth = line; x.strokeStyle = ink; x.strokeRect(l + line / 2, t + line / 2, w - line, h - line)
  x.beginPath(); x.moveTo(at - 26, e - 6 * s); x.lineTo(at, e + 28 * s); x.lineTo(at + 26, e - 6 * s); x.fillStyle = c; x.fill()
  if (!line) return
  x.beginPath(); x.moveTo(at - 24, e - 3 * s); x.lineTo(at, e + 28 * s); x.lineTo(at + 24, e - 3 * s); x.stroke()
}
/** 뒤 그림을 흐리게 비추는 판 */
export function glass(l: number, t: number, w: number, h: number) {
  if (note('shape', l, t, w, h, { k: 'glass' })) return
  const q = document.createElement('canvas'), g = q.getContext('2d')!, at = x.getTransform()
  q.width = Math.ceil(w / 4); q.height = Math.ceil(h / 4)
  g.filter = 'blur(9px)'
  g.drawImage(x.canvas, l * at.a, t * at.d, w * at.a, h * at.d, 0, 0, q.width, q.height)
  x.drawImage(q, 6, 6, q.width - 12, q.height - 12, l, t, w, h)
  box(l, t, w, h, 'rgba(0,0,0,.34)'); box(l, t, w, h, 'rgba(255,255,255,.12)')
  x.lineWidth = 1.5; x.strokeStyle = 'rgba(255,255,255,.55)'; x.strokeRect(l + .75, t + .75, w - 1.5, h - 1.5)
}
/** 사진: 자리를 꽉 채움. whole 이면 자르지 않고 다 보임(도면) */
export function photo(slot: string | undefined, l: number, t: number, w: number, h: number, whole = false, r: number | number[] = 0, more: Pick<Layer, 'mask' | 'tone' | 'mul'> = {}) {
  if (note('photo', l, t, w, h, { slot, ...(whole ? { whole } : {}), ...(more.mul ? { mul: true } : {}), ...(r ? { rd: r } : {}) })) return
  const im = slot ? pics[slot] : undefined
  const frame = () => { x.beginPath(); if (more.mask === 'oval') x.ellipse(l + w / 2, t + h / 2, w / 2, h / 2, 0, 0, 7); else if (more.mask) trace(x, more.mask, l, t, w, h); else x.roundRect(l, t, w, h, r) }
  if (!im) { x.fillStyle = '#d3d5da'; frame(); x.fill(); if (w < 1400) say('사진', l, t + h / 2 - 28, w, { size: Math.min(40, w / 5), wt: 700, col: '#6b6f78', align: 'center' }); return }
  const [zoom, px, py] = moves[slot!] ?? [1, 0.5, 0.5]
  const k = (whole ? Math.min : Math.max)(w / im.width, h / im.height) * zoom
  save(() => { frame(); x.clip(); if (more.mul) x.globalCompositeOperation = 'multiply'; else if (whole) box(l, t, w, h, PAPER); x.drawImage(plainTone(more.tone) ? im : toned(im, more.tone!), l + (w - im.width * k) * px, t + (h - im.height * k) * py, im.width * k, im.height * k) })
}

// ── 글
interface Bit { s: string; hot: boolean; w: number }
interface Row { words: Bit[][]; w: number; last: boolean; gap: number }
const put = (size: number, wt: number, font: FontKey, sp: number) => { x.font = `${wt} ${size}px ${FAMILY[font]}`; x.letterSpacing = `${size * sp}px`; x.textAlign = 'left'; x.textBaseline = 'alphabetic' }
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
  const wt = o.wt ?? 700, font = o.font ?? 'noto', sp = o.sp ?? -0.03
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
/** 칸에 들어가는 글자 크기를 찾음 */
function fitIn(text: string, w: number, o: Look) {
  const ratio = (o.lh ?? o.size * 1.45) / o.size
  let size = o.size, got = layout(text, w, size, o)
  const tall = () => got.rows.length * size * ratio + got.rows.reduce((a, r) => a + r.gap, 0) * size / o.size
  // 낱말이 칸보다 넓거나, 줄이 많거나, 칸을 넘으면 글자를 줄임. 낱말 가운데를 자르지 않음
  while (size > 9 && (got.wide || got.rows.length > (o.rows ?? 99) || tall() > (o.fit ?? 1e9) + 1)) { size -= Math.max(0.5, size * 0.015); got = layout(text, w, size, o) }
  return { size, got, ratio, total: tall() }
}
/** 글 넣기. t 는 첫 줄 칸의 위. 쓴 높이를 돌려줌 */
export function say(text: string | undefined, l: number, t: number, w: number, o: Look, dry = false): number {
  if (!text?.trim()) return 0
  const wt = o.wt ?? 700, font = o.font ?? 'noto', sp = o.sp ?? -0.03, { size, got, ratio, total } = fitIn(text, w, o)
  if (dry) return total
  if (note('text', l, t, w, o.fit ?? total, { s: text, look: { ...o, ...(x.shadowBlur ? { sh: [String(x.shadowColor), x.shadowBlur] } : {}) } })) return total
  if (o.sh) { x.shadowColor = o.sh[0]; x.shadowBlur = o.sh[1] }
  let y = t + (o.mid && o.fit ? (o.fit - total) / 2 : 0)
  for (const row of got.rows) {
    y += row.gap * size / o.size
    put(size, wt, font, sp)
    const m = x.measureText('가'), base = y + (size * ratio - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent
    const trail = size * sp // 마지막 글자 뒤 자간은 빼고 맞춤
    let at = o.align === 'center' ? l + (w - row.w + trail) / 2 : o.align === 'right' ? l + w - row.w + trail : l
    const space = o.justify && !row.last && row.words.length > 1 ? got.space + (w - row.w) / (row.words.length - 1) : got.space
    if (o.chip) { const pad = o.chip[1]; box(at - pad, y, row.w - trail + 2 * pad, size * ratio, o.chip[0]) }
    let ink: string | CanvasGradient = o.col ?? INK
    if (o.col2) { ink = x.createLinearGradient(at, 0, at + row.w, 0); ink.addColorStop(0, o.col ?? INK); ink.addColorStop(1, o.col2) }
    const flat = row.words.flatMap((bits, i) => bits.map((b, j) => ({ ...b, lead: i && !j ? space : 0 })))
    if (o.mark) {
      let p = at
      flat.forEach((b, i) => {
        p += b.lead
        if (b.hot) { const joined = i > 0 && flat[i - 1].hot ? b.lead : 0; box(p - joined - 3, base - size * 0.92, b.w + joined + 6, size * 1.14, o.mark!) }
        p += b.w
      })
    }
    // 줄마다 까는 바탕 · 밑줄 · 테두리 (글자를 줄이면 함께 줄어듦)
    const wide = flat.reduce((a, b) => a + b.lead + b.w, 0) - trail, z = size / o.size
    if (o.bg) { const pad = size * 0.24, tall = size * 1.32; x.fillStyle = o.bg[0]; x.beginPath(); x.roundRect(at - pad, y + (size * ratio - tall) / 2, wide + 2 * pad, tall, Math.min(o.bg[1] * z, tall / 2)); x.fill() }
    if (o.un) { x.fillStyle = o.col ?? INK; x.fillRect(at, base + size * 0.13, wide, Math.max(2, size * 0.06)) }
    if (o.out) {
      let p = at
      x.lineWidth = o.out[1] * z; x.strokeStyle = o.out[0]; x.lineJoin = 'round'
      for (const b of flat) { p += b.lead; put(size, b.hot ? o.hotWt ?? wt : wt, font, sp); x.strokeText(b.s, p, base); p += b.w }
    }
    for (const b of flat) {
      at += b.lead
      put(size, b.hot ? o.hotWt ?? wt : wt, font, sp)
      x.fillStyle = b.hot ? o.hotCol ?? ink : ink
      x.fillText(b.s, at, base)
      at += b.w
    }
    y += size * ratio
  }
  if (o.sh) x.shadowBlur = 0
  return total
}
export const wideOf = (text: string, w: number, o: Look) => Math.max(0, ...layout(text, w, o.size, o).rows.map(r => r.w))
export const no = (n: number) => String(n).padStart(2, '0')


// ── 요소 그리기 (직접 편집한 장)
/** 색을 따로 고를 수 있는 요소에 지금 색을 입힘 */
export const tinted = (l: Layer, d: StudioDoc, n: number): Layer => { if (!l.tint) return l; const c = tintOf(d, n, l.tint); return l.t === 'text' ? { ...l, look: { ...l.look!, col: c } } : { ...l, fill: c } }
function draw(was: Layer, d: StudioDoc, n: number) {
  const l = tinted(was, d, n)
  const { x: a, y: b, w, h } = l, r = l.rd ?? 0, line = l.line ?? 0
  if (l.t === 'text') say(textOf(l, d, n), a, b, w, l.look!)
  else if (l.t === 'photo') photo(l.slot, a, b, w, h, l.whole, r, l)
  else if (l.t === 'art') {
    const p = PARTS[l.name!]
    if (p) { const [pl, pt, pw, ph] = p.box(d, n); x.translate(a, b); x.scale(w / pw, h / ph); x.translate(-pl, -pt); p.draw(d, n) }
    else if (l.name === 'logo') logo(a, b, w, l.fill ?? INK)
    else if (art[l.name!]) stamp(l.name!, a, b, l.fill ?? undefined, w, h)
  }
  else if (l.t === 'icon') icon(l.name!, a, b, w, h, l.fill ?? INK, line || 2)
  else if (l.k === 'line') rule(l)
  else if (l.k === 'fade') fade(a, b, w, h, l.stops!, r, l.side)
  else if (l.k === 'glass') glass(a, b, w, h)
  else if (l.k === 'bubble') bubble(a, b, w, h, l.tip ?? 0.5, !!l.up, l.fill ?? 'transparent', line, l.ink)
  else if (l.k === 'check') { if (Math.abs(h - 2 * l.cell!) > 0.5) { x.beginPath(); x.rect(a, b, w, h); x.clip() } for (let y = 0; y < h - 0.5; y += 2 * l.cell!) checker(a, b + y, w, l.cell!, l.fill!, l.fill2 ?? null) }
  else if (l.k === 'tris') { const k = Math.max(1, l.n ?? 1), one = Math.min(l.cell ?? w, w), step = k > 1 ? (w - one) / (k - 1) : 0; tris(a, b, one, h, step, k, l.fill!, !!line) }
  else {
    x.beginPath()
    if (isPath(l.k)) trace(x, l.k, a + line / 2, b + line / 2, Math.max(0, w - line), Math.max(0, h - line))
    else if (l.k === 'oval') x.ellipse(a + w / 2, b + h / 2, Math.max(0, w - line) / 2, Math.max(0, h - line) / 2, 0, 0, 7)
    else x.roundRect(a + line / 2, b + line / 2, w - line, h - line, r)
    if (l.fill) { x.fillStyle = l.fill; x.fill() }
    if (line) { x.lineWidth = line; x.strokeStyle = l.ink ?? INK; if (isPath(l.k)) x.lineJoin = 'round'; if (l.dash) x.setLineDash([line * 3, line * 2]); x.stroke() }
  }
}
const drawn = new Map<string, Path2D>()
/** 24×24 칸에 그린 선 아이콘. line 은 그 칸에서의 굵기 */
export function icon(name: string, l: number, t: number, w: number, h: number, c: string, line = 2) {
  const d = ICONS[name]?.[1]
  if (!d) return
  let p = drawn.get(name)
  if (!p) { p = new Path2D(); for (const one of d.split('|')) p.addPath(new Path2D(one)); drawn.set(name, p) }
  save(() => { x.translate(l, t); x.scale(w / 24, h / 24); x.lineWidth = line; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = c; x.stroke(p!) })
}
/** 곧은 선: 칸의 가운데를 가로지름. 기울이면 어느 쪽으로든 */
function rule(l: Layer) {
  const line = l.line ?? 6, tip = Math.max(14, line * 3.2), y = l.y + l.h / 2, ends = l.tips ?? 0, a = l.x + (ends > 1 ? tip * 0.8 : 0), b = l.x + l.w - (ends ? tip * 0.8 : 0)
  x.strokeStyle = x.fillStyle = l.ink ?? INK; x.lineWidth = line
  if (l.dash) x.setLineDash([line * 3, line * 2])
  x.beginPath(); x.moveTo(a, y); x.lineTo(b, y); x.stroke()
  const head = (at: number, to: 1 | -1) => { x.beginPath(); x.moveTo(at, y); x.lineTo(at - to * tip, y - tip * 0.62); x.lineTo(at - to * tip, y + tip * 0.62); x.closePath(); x.fill() }
  if (ends) head(l.x + l.w, 1)
  if (ends > 1) head(l.x, -1)
}
export function drawLayers(list: Layer[], d: StudioDoc, n: number, skip?: string) {
  for (const l of list) if (l.id !== skip) save(() => {
    if (l.r) { const cx = l.x + l.w / 2, cy = l.y + l.h / 2; x.translate(cx, cy); x.rotate(l.r * Math.PI / 180); x.translate(-cx, -cy) }
    if ((l.fx || l.fy) && l.t !== 'text') { const cx = l.x + l.w / 2, cy = l.y + l.h / 2; x.translate(cx, cy); x.scale(l.fx ? -1 : 1, l.fy ? -1 : 1); x.translate(-cx, -cy) }
    if (l.o != null) x.globalAlpha = l.o
    draw(l, d, n)
  })
}
/** 칸보다 글이 길어 글자가 줄었으면 [원래 크기, 줄어든 크기] */
export function shrunk(l: Layer, d: StudioDoc, n: number): [number, number] | null {
  const s = l.t === 'text' ? textOf(l, d, n) : ''
  if (!s.trim()) return null
  let size = 0
  using(x ?? document.createElement('canvas').getContext('2d')!, {}, {}, () => { size = fitIn(s, l.w, l.look!).size })
  return size < l.look!.size - 0.01 ? [l.look!.size, size] : null
}
/** 글의 실제 높이 (글 상자는 높이를 적어 두지 않고 글에 맞춤) */
export function textHeight(l: Layer, d: StudioDoc, n: number): number {
  let h = 0
  using(x ?? document.createElement('canvas').getContext('2d')!, {}, {}, () => { h = say(textOf(l, d, n) || '가', l.x, l.y, l.w, l.look!, true) })
  // 제안서는 글 칸을 넉넉히 잡아 두어, 고른 테는 실제 글 높이로
  return l.look!.fit && (l.look!.mid || d.size !== 'a4') ? Math.max(l.look!.fit, h) : h
}
