// 제안서를 그리는 코드 (2026-12-24) — 자료 모양은 proposalModel.ts · 붓은 brush.ts
//  - 단위는 완성본 그대로 1528 × 1080. 회사 16:9 제안서(1920 폭)의 글자 크기는 그대로 두고 칸 폭과 사진만 다시 짬 → 줄여 담은 것이 아니라 줄이 늘어남
//  - 글마다 fit(높이)를 주어 넘치면 자르지 않고 글자를 줄임. 줄어든 글은 편집 화면이 알려 줌(brush.ts shrunk)
import type { StudioDoc } from './model'
import { box, fade, no, noting, PAPER, photo, say, stamp, tri, tris } from './brush.ts'
import type { Look } from './layers.ts'

export const PW = 1528, PH = 1080
const INK = '#0e0f11', SUB = '#6b6e73', RULE = '#dad5cf', BROWN = '#a8705a', SKY = '#7fb2e4', TAN = '#dbba9d', DIM = '#a0a3a8'
const L = 96, R = PW - 96, FULL = R - L, END = 1000
const deck = (size: number, wt: number, col = INK, more: Partial<Look> = {}): Look => ({ size, lh: Math.round(size * 1.4), wt, font: 'deck', col, sp: 0, ...more })
const serif = (size: number, lh: number, col: string, more: Partial<Look> = {}): Look => ({ size, lh, wt: 400, font: 'serif', col, sp: -0.02, ...more })
const rows = (v: string | undefined) => (v ?? '').split('\n').filter(l => l.trim())
const pageNo = (n: number) => (noting() ? '{{p}}' : no(n + 1))
const hex = (v: string | undefined) => (/^#?[0-9a-f]{6}$/i.test(v?.trim() ?? '') ? `#${v!.trim().replace('#', '')}` : '#e4e4e4')
/** 어두운 색 위에는 흰 글자 */
const on = (c: string) => { const v = parseInt(c.slice(1), 16); return (v >> 16) * 0.3 + (v >> 8 & 255) * 0.59 + (v & 255) * 0.11 > 140 ? INK : PAPER }

function head(d: StudioDoc, n: number, name: string) {
  say(d.info?.[0], L, 50, 700, deck(14, 600, INK, { lh: 20, rows: 1 }))
  say(name, R - 460, 50, 400, deck(14, 600, INK, { lh: 20, rows: 1, align: 'right' }))
  say(pageNo(n), R - 40, 50, 40, deck(14, 600, INK, { lh: 20, rows: 1, align: 'right' }))
}
const small = (text: string, l: number, t: number, w: number, col = BROWN, more: Partial<Look> = {}) => say(text, l, t, w, deck(16, 600, col, { lh: 22, rows: 1, ...more }))
/** 사진과 왼쪽 아래 이름표 */
function shot(slot: string | undefined, tag: string | undefined, l: number, t: number, w: number, h: number) {
  photo(slot, l, t, w, h)
  say(tag, l + 12, t + h - 30, w - 24, deck(13, 600, PAPER, { lh: 30, rows: 1, chip: ['rgba(14,15,17,.72)', 12] }))
}
/** 이름과 내용이 짝인 표. 줄 높이 안에서 내용은 두 줄까지 저절로 나뉨 */
function table(names: string, values: string, l: number, t: number, w: number, col: number, h: number, count: number) {
  const a = rows(names), b = rows(values)
  for (let i = 0; i < count; i++) {
    const y = t + h * i
    box(l, y, w, 1, RULE)
    say(a[i], l, y + 6, col - 14, deck(13, 600, DIM, { lh: 18, fit: h - 12, mid: true }))
    say(b[i], l + col, y + 6, w - col, deck(18, 600, INK, { lh: 25, fit: h - 12, mid: true }))
  }
  box(l, t + h * count, w, 1, RULE)
}
const pairs = (a: string, b: string) => Math.max(rows(a).length, rows(b).length)

type Draw = (d: StudioDoc, n: number, v: string[], s: string[]) => void
/** 구역 장의 사진 자리 [왼쪽, 위, 폭, 높이] — 왼쪽 판 다음부터 끝까지 */
const PANEL = 440, WIDE = PW - PANEL
type Cell = [number, number, number, number]
const third = [0, 363, 726], span = [363, 363, 362]
const CELLS: Record<string, Cell[]> = {
  zone4: [[0, 0, 568, 1080], [568, 0, 260, 540], [828, 0, 260, 540], [568, 540, 520, 540]],
  zone4x: [[0, 0, 548, 1080], [548, 0, 270, 540], [818, 0, 270, 540], [548, 540, 540, 540]],
  zone5: [[0, 0, 352, 1080], [352, 0, 346, 540], [698, 0, 390, 540], [352, 540, 346, 540], [698, 540, 390, 540]],
  zone5r: [[0, 0, 346, 540], [346, 0, 276, 540], [0, 540, 346, 540], [346, 540, 276, 540], [622, 0, WIDE - 622, 1080]],
  zone6: [0, 540].flatMap(y => third.map((x, i): Cell => [x, y, span[i], 540])),
}
const zone: Draw = (d, n, v, s) => {
  const cells = CELLS[v[0]], blue = v[8] === '하늘', col = blue ? SKY : BROWN, l = 40, w = PANEL - 80
  box(0, 0, PANEL, PH, blue ? '#f2f7fb' : '#f9f8f6', true)
  say(d.info?.[0], l, 50, 232, deck(14, 600, INK, { lh: 20, rows: 1 }))
  say(v[2], l + 236, 50, w - 266, deck(14, 600, INK, { lh: 20, rows: 1, align: 'right' }))
  say(pageNo(n), l + w - 26, 50, 26, deck(14, 600, INK, { lh: 20, rows: 1, align: 'right' }))
  small(v[3], l, 127, w, col)
  const title = deck(48, 700, INK, { lh: 60, fit: 60 }), h = say(v[4], l, 155, w, title)
  say(v[5], l, 164 + h, w, deck(20, 400, SUB, { lh: 28, fit: 56 }))
  box(l, 300, w, 1, INK)
  const plan = cells.length < s.length, body = deck(17, 300, INK, { lh: 30, fit: plan ? 270 : 600 })
  say(v[6], l, 317, w, deck(13, 600, col, { lh: 18, rows: 1 }))
  box(l, 366 + say(v[7], l, 346, w, body), w, 1, RULE)
  cells.forEach(([x, y, cw, ch], i) => shot(s[i], v[9 + i], PANEL + x, y, cw, ch))
  if (!plan) return
  const at = 9 + cells.length
  say(v[at], l, 657, w, deck(16, 600, DIM, { lh: 22, rows: 1 }))
  photo(s[cells.length], l + 14, 692, w - 28, 318, true, 0, true)
  rows(v[at + 1]).forEach((t, i) => marker(t, l + 16 + (i % 9) * 36, 1026 + Math.floor(i / 9) * 26, 10))
}
/** 도면 위에 끌어다 놓는 검은 번호표 */
const marker = (t: string, l: number, y: number, size: number) => say(t, l + size * 0.6, y, 60, deck(size, 700, PAPER, { lh: size * 2, rows: 1, chip: [INK, size * 0.6] }))

const DRAW: Record<string, Draw> = {
  cover(d, _, v) {
    box(0, 0, PW, PH, '#000000')
    stamp('arterior', 60, 69, undefined, 246, 45.5)
    say(d.info?.[1]?.trim() ? `Version. ${d.info[1]}` : '', 868, 86, 600, deck(24, 600, PAPER, { lh: 32, rows: 1, align: 'right' }))
    // 아래에서부터 쌓음: 영문 제목이 한 줄이어도 아래 여백이 같게
    const o = serif(158, 152, PAPER, { fit: 304, rows: 2 }), h = say(v[3], 54, 0, 1420, o, true), y = 1012 - h
    say(v[3], 54, y, 1420, o)
    say(v[2], 60, y - 62, 1408, deck(40, 600, PAPER, { lh: 54, rows: 1 }))
  },
  brand(d, n, v, s) {
    const w = 508, count = pairs(v[7], v[8]), h = Math.min(64, 380 / Math.max(1, count)), t = END - h * count
    head(d, n, v[2]); small(v[3], L, 127, w)
    say(v[4], L, 178, w, serif(92, 110, INK, { fit: 110, rows: 1 }))
    const y = 318 + say(v[5], L, 318, w, deck(26, 400, INK, { lh: 36, fit: 72 }))
    say(v[6], L, y + 28, w, deck(18, 400, INK, { lh: 31, fit: Math.max(60, t - y - 58) }))
    table(v[7], v[8], L, t, w, 130, h, count)
    photo(s[0], 652, 130, 500, 870); photo(s[1], 1168, 130, R - 1168, 427); photo(s[2], 1168, 573, R - 1168, 427)
  },
  site(d, n, v, s) {
    title(d, n, v)
    shot(s[0], v[6], L, 290, 444, 710); shot(s[1], v[7], 556, 290, 444, 347); shot(s[2], v[8], 556, 653, 444, 347)
    const count = pairs(v[9], v[10])
    table(v[9], v[10], 1032, 290, R - 1032, 100, 709 / Math.max(8, count), count)
  },
  analysis(d, n, v, s) {
    title(d, n, v)
    photo(s[0], L, 290, 600, 710)
    const l = 728, w = R - l, o = deck(18, 400, INK, { lh: 30 }), tall = [0, 1, 2, 3].map(i => say(v[7 + i * 2], l, 0, w, o, true))
    const room = 710 - 4 * 56, sum = tall.reduce((a, b) => a + b, 0), k = Math.min(1, room / Math.max(1, sum)), gap = Math.min(44, (room - sum * k) / 3)
    let y = 290
    for (let i = 0; i < 4; i++) {
      const col = i === 3 ? SKY : TAN
      box(l, y, w, 1, i === 3 ? SKY : RULE)
      small(v[6 + i * 2], l, y + 16, w, col)
      say(v[7 + i * 2], l, y + 52, w, k < 1 ? { ...o, fit: Math.max(30, tall[i] * k) } : { ...o, fit: Math.max(30, tall[i]) })
      y += 56 + tall[i] * k + gap
    }
  },
  divider(_, __, v) {
    box(0, 0, PW, PH, INK)
    say(v[2], L, 297, 600, deck(26, 600, '#4f86c0', { lh: 36, rows: 1 }))
    box(L, 350, 80, 1.5, '#5f97cf')
    say(v[3], L - 8, 380, 1300, deck(150, 300, PAPER, { lh: 160, sp: -0.03, rows: 1 }))
    say(v[4], L, 568, 1300, deck(40, 700, PAPER, { lh: 56, rows: 1 }))
    stamp('arterior-wkly', R - 347, 949, undefined, 347, 58)
  },
  key(d, n, v, s) {
    photo(s[0], 0, 0, PW, PH)
    fade(0, 0, PW, PH, [[0, 'rgba(255,255,255,.72)'], [0.6, 'rgba(255,255,255,.42)'], [1, 'rgba(255,255,255,0)']], 0, true)
    head(d, n, v[2])
    say(v[3], L, 416, FULL, deck(24, 600, BROWN, { lh: 32, align: 'center', rows: 1 }))
    say(v[4], L, 458, FULL, deck(112, 600, '#8b8b8b', { lh: 136, sp: -0.02, col2: '#000000', align: 'center', rows: 1 }))
    say(v[5], L + 100, 606, FULL - 200, deck(32, 600, '#5c5c5c', { lh: 44, align: 'center', fit: 132 }))
  },
  scenario(d, n, v, s) {
    const w = 556, o = deck(18, 400, INK, { lh: 32, hotWt: 700, fit: 520 })
    head(d, n, v[2]); small(v[3], L, 127, w)
    say(v[4], L - 3, 156, w, deck(64, 700, INK, { lh: 76, sp: -0.02, fit: 152, rows: 2 }))
    const y = END - say(v[6], L, 0, w, o, true)
    say(v[6], L, y, w, o)
    const q = deck(26, 600, '#d7ab88', { lh: 36, fit: 72 })
    say(v[5], L, y - 26 - say(v[5], L, 0, w, q, true), w, q)
    const l = 692, a = 243, g = 14, b = R - l - a - g, x = l + b + g, half = (b - g) / 2
    photo(s[0], l, 130, b, 576); photo(s[1], x, 130, a, 281); photo(s[2], x, 425, a, 281)
    photo(s[3], l, 720, half, 280); photo(s[4], l + half + g, 720, half, 280); photo(s[5], x, 720, a, 280)
  },
  keywords(d, n, v, s) {
    head(d, n, v[2]); small(v[3], 564, 49, 400, BROWN, { align: 'center' })
    say(v[4], L, 108, FULL, deck(48, 700, INK, { lh: 64, align: 'center', rows: 1 }))
    const g = 16, w = (FULL - 2 * g) / 3
    for (let i = 0; i < 3; i++) {
      const l = L + (w + g) * i
      photo(s[i], l, 230, w, 548)
      say(v[5 + i * 2], l, 812, w, deck(22, 700, INK, { lh: 30, align: 'center', rows: 1 }))
      say(v[6 + i * 2], l + 6, 862, w - 12, deck(18, 400, SUB, { lh: 30, align: 'center', fit: 180 }))
    }
  },
  space(d, n, v, s) {
    const l = 366, g = 14, w = (FULL - 4 * g) / 5
    head(d, n, v[2]); small(v[3], L, 127, 250)
    say(v[4], l, 112, R - l, deck(44, 700, INK, { lh: 56, rows: 1 }))
    say(v[5], l, 186, R - l, deck(19, 400, INK, { lh: 33, fit: 165 }))
    for (let i = 0; i < 5; i++) shot(s[i], v[6 + i], L + (w + g) * i, 372, w, 398)
    small(v[11], L, 819, 160)
    const m = 262, c = (R - m - 5 * g) / 6
    for (let i = 0; i < 6; i++) {
      const x = m + (c + g) * i
      photo(s[5 + i], x, 820, c, 96)
      const h = say(v[12 + i * 2], x, 928, c, deck(15, 600, INK, { lh: 21, fit: 42 }))
      say(v[13 + i * 2], x, 932 + h, c, deck(14, 400, SUB, { lh: 20, fit: 40 }))
    }
  },
  mood(d, n, v, s) {
    head(d, n, v[2]); small(v[3], L, 127, 250)
    say(v[4], 366, 112, 446, deck(44, 700, INK, { lh: 56, fit: 112 }))
    const l = 852, a = rows(v[5]), b = rows(v[6]), g = 14, w = (FULL - 4 * g) / 5, count = Math.max(a.length, b.length), room = 222 / Math.max(1, count)
    let y = 126
    for (let i = 0; i < count; i++) {
      say(a[i], l, y, 106, deck(17, 600, INK, { lh: 28, rows: 1 }))
      y += Math.max(28, say(b[i], l + 118, y, R - l - 118, deck(19, 400, INK, { lh: 28, fit: Math.max(28, Math.floor((room - 10) / 28) * 28) }))) + 10
    }
    const names = rows(v[12]), codes = rows(v[13])
    for (let i = 0; i < 5; i++) {
      const x = L + (w + g) * i, c = hex(codes[i])
      shot(s[i], v[7 + i], x, 370, w, 540)
      box(x, 924, w, 58, c)
      say(names[i], x + 14, 943, w - 106, deck(14, 600, on(c), { lh: 20, rows: 1 }))
      say(codes[i], x + w - 90, 943, 76, deck(14, 400, on(c), { lh: 20, rows: 1, align: 'right' }))
    }
  },
  plan(d, n, v, s) {
    head(d, n, v[2]); small(v[3], L, 127, 600)
    say(v[4], L, 155, FULL, deck(48, 700, INK, { lh: 64, rows: 1 }))
    box(L, 260, FULL, 750, '#f3f3f1', true)
    let k = 0
    const half = FULL / 2
    ;[[v[5], v[6], s[0]], [v[7], v[8], s[1]]].forEach(([floor, list, slot], side) => {
      const l = L + half * side, x = l + 484, w = side ? 156 : 160, all = rows(list), h = Math.min(42, 560 / Math.max(1, all.length))
      say(floor, l + 24, 282, 200, deck(20, 700, INK, { lh: 28, rows: 1 }))
      photo(slot, l + 24, 322, 440, 600, true, 0, true)
      all.forEach((t, i) => {
        box(x, 322 + h * i, w, 1, RULE)
        say(no(k + i + 1), x, 322 + h * i, 26, deck(14, 600, BROWN, { lh: h, rows: 1 }))
        say(t, x + 30, 322 + h * i, w - 30, deck(16, 600, INK, { lh: h, rows: 1 }))
        marker(no(k + i + 1), l + 26 + i % 12 * 36, 940 + Math.floor(i / 12) * 34, 13)
      })
      k += all.length
      box(x, 322 + h * all.length, w, 1, RULE)
      if (!side || !v[9]?.trim()) return
      const y = 346 + h * all.length
      tris(x, y + 6, 6, 8, 11, 3, '#c0573a'); tri(x + 33, y + 4, 11, 12, '#c0573a')
      say(v[9], x + 54, y, w - 54, deck(14, 600, INK, { lh: 20, rows: 1 }))
    })
  },
  end(_, __, v) {
    box(0, 0, PW, PH, '#000000')
    say(v[2], 184, 380, 1160, deck(24, 600, PAPER, { lh: 42, align: 'center', fit: 168 }))
    say(v[3], 364, 618, 800, deck(17, 600, PAPER, { lh: 33, align: 'center', fit: 264 }))
    say(v[4], 264, 896, 1000, deck(14, 400, DIM, { lh: 22, align: 'center', rows: 1 }))
    stamp('arterior', 641, 955, undefined, 246, 45.5)
  },
  zone4: zone, zone5: zone, zone5r: zone, zone6: zone, zone4x: zone,
}
/** 작은 제목 · 큰 제목 · 한 줄 설명이 왼쪽 위에 있는 장 */
function title(d: StudioDoc, n: number, v: string[]) {
  head(d, n, v[2]); small(v[3], L, 127, 600)
  say(v[4], L, 155, FULL, deck(48, 700, INK, { lh: 64, rows: 1 }))
  say(v[5], L, 228, FULL, deck(22, 400, SUB, { lh: 32, rows: 1 }))
}
export function proposal(d: StudioDoc, n: number) {
  const v = d.pages[n]
  DRAW[v[0]]?.(d, n, v, v[1] ? v[1].split(',') : [])
}
