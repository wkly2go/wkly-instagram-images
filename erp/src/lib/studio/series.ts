// 2026-12-26 대표가 '전체 확정'한 인스타그램 시리즈 디자인을 그리는 코드 — 자료 모양은 classicModel.ts · 붓은 brush.ts
//  - 장 종류 이름이 2 로 끝나는 것(cover2 · end2 …)과 ROUTE · 하우투가 이 디자인. 그 전에 만든 장은 classic.ts 가 예전 모양 그대로 그림
//  - 높이 규칙(1080 × 1440): 로고 110 · 제목 206 부터 550 안 · 마지막 글과 박스는 1330 안 · 좌우 66 ~ 1014
//  - 커버에는 체크를 넣지 않음. 안쪽 장은 맨 아래 24px 체크 두 줄과 테두리 12px(인터뷰는 테두리 없이 체크만). 마지막 장은 둘 다 없음
import { art, box, checker, haze, INK, LIME, logo, no, PAPER, part, PARTS, photo, plate, save, say, stamp, together, tris, wideOf, x, YELLOW, bubble, fade } from './brush.ts'
import { classicSlots, dateAt, MAP2, pinsOf, spotsOf, type ClassicKey } from './classicModel.ts'
import type { Look } from './layers.ts'
import type { StudioDoc } from './model'

const W = 1080, H = 1440, L = 66, R = 1014, WIDE = R - L, END = 1330
const PRE = 'pre', MONO = 'mono', JET = 'jet'
/** 안쪽 장의 노랑 (사진 위에서 덜 튀게 표지 상자보다 조금 진함) */
const GOLD = '#ffeb00'
export const REGION: Record<string, { bg: string; map: string; en: string; round: 'tl' | 'tr' | '' }> = {
  성수: { bg: '#1d44f2', map: 'seongsu', en: 'Seongsu-dong,\nSeongdong-gu, Seoul', round: 'tl' },
  여의도: { bg: '#23833f', map: 'yeouido', en: 'Yeouido-dong,\nYeongdeungpo-gu, Seoul', round: '' },
  홍대: { bg: '#ff39b9', map: 'hongdae', en: 'Hongdae,\nMapo-gu, Seoul', round: 'tr' },
}
export const regionOf = (d: StudioDoc) => (REGION[d.pages[0][2]] ? d.pages[0][2] : '성수')
export const placeOf = (d: StudioDoc) => REGION[regionOf(d)]
export const corner = (here: (typeof REGION)[string]) => (here.round === 'tl' ? [150, 0, 0, 0] : here.round === 'tr' ? [0, 150, 0, 0] : 0)

// ── 함께 쓰는 것
const rowsOf = (v: string | undefined) => (v ?? '').split('\n').filter(l => l.trim())
/** 가운데 높이 cy 에 한 줄 */
const line = (text: string | undefined, l: number, cy: number, w: number, o: Look) => { const h = (o.lh ?? o.size * 1.2); return say(text, l, cy - h / 2, w, { sp: -.035, font: PRE, rows: 1, ...o, lh: h }) }
/** 강조한 말 아래쪽에만 노랑을 칠함 */
const UNDER: Partial<Look> = { mark: GOLD, low: true }
const shadow: [string, number] = ['rgba(0,0,0,.6)', 24]
/** 커버 맨 위 줄 */
function coverTop(key: ClassicKey, d: StudioDoc, col: string) {
  const o: Look = { size: 19, lh: 25, font: MONO, sp: 0, col, rows: 1 }
  say('THE WEEKLY DATA', L, 112, 330, o); say(d.info?.[dateAt(key, d)], R - 330, 112, 330, { ...o, align: 'right' })
  logo(445, 110, 190, col)
}
/** 안쪽 장 맨 위 두 줄 */
function pageTop(key: ClassicKey, d: StudioDoc, n: number, name: string) {
  const o: Look = { size: 21, lh: 27, font: JET, sp: 0, col: PAPER, rows: 1 }
  say('THE WEEKLY DATA', L, 116, 350, o); say(name, L, 143, 350, o)
  say(d.info?.[dateAt(key, d)], R - 350, 116, 350, { ...o, align: 'right' }); say(`${no(n + 1)} / ${no(d.pages.length)}`, R - 350, 143, 350, { ...o, align: 'right' })
  logo(445, 110, 190, PAPER)
}
/** 안쪽 장의 테두리와 체크. 체크 사이는 바탕이 비침 */
function frame(c: string, edge = true) {
  const o = edge ? 12 : 0
  together(() => {
    if (edge) for (const [l, t, w, h] of [[0, 0, W, 12], [0, H - 12, W, 12], [0, 12, 12, H - 24], [W - 12, 12, 12, H - 24]]) box(l, t, w, h, c)
    checker(o, H - 48 - o, W - 2 * o, 24, c, null)
  })
}
/** 사진을 가득 깔고 위아래 끝을 흐리고 어둡게. deep 은 제목 뒤까지 흐림 */
function ground(slot: string | undefined, deep = false) {
  photo(slot, 0, 0, W, H)
  haze(0, 0, W, H)
  if (deep) haze(0, 0, W, 570, true)
}
/** 사진을 제목 아래로 조금 내려 간판이 제목에 덮이지 않게 하고, 제목 뒤는 흐림 (주간 하우투 · 월말 결산) */
function lower(slot: string | undefined) {
  photo(slot, 0, 0, W, H); photo(slot, 0, 130, W, H)
  haze(0, 0, W, H); haze(0, 0, W, 540, true)
}
/** 번호 동그라미 */
function dot(l: number, t: number, s: number, edge: number, n: number, size: number, fill = GOLD) {
  plate(l, t, s, s, fill, edge, false, s / 2)
  line(String(n), l, t + s / 2, s, { size, wt: 700, sp: 0, align: 'center' })
}
/** 캐러셀 마지막 장: 모두 가운데 맞춤, 바탕은 시리즈의 키 컬러 */
function outro(bg: string, col: string, first: string | undefined, second: string | undefined) {
  box(0, 0, W, H, bg)
  const sub: Look = { size: 50, lh: 60, wt: 700, font: PRE, col, sp: -.04, rows: 1 }
  say(first, L, 212, WIDE, { size: 67, lh: 80, wt: 900, font: PRE, col, sp: -.02, align: 'center', rows: 1 })
  const w = Math.min(830, wideOf(second ?? '', 9999, sub)), l = (W - w - 118) / 2
  say(second, l, 297, w + 20, sub)
  tris(l + w + 32, 312, 21, 31, 21.5, 4, col)
  stamp('lockup', 104, 590, col, 872, 260)
  say('thewklyn.com · @theweekly_magazine', L, 1284, WIDE, { size: 40, lh: 48, wt: 700, font: PRE, col, sp: -.01, align: 'center', rows: 1 })
}

// ── What's 시리즈
/** 표지: What's 상자와 이름 상자, 아래 두 겹 박스에 글 세 줄, 오른쪽 위에 걸친 노란 낱말 */
function whatsCover(key: ClassicKey, d: StudioDoc, n: number, word: string, name: string, first: string, more: string, extra: () => void) {
  ground(classicSlots(d, n)[0])
  coverTop(key, d, PAPER)
  const o: Look = { size: 105, lh: 126, wt: 800, font: PRE, sp: -.03, align: 'center', rows: 1 }
  const l = Math.max(L + 7, Math.min(430, 998 - wideOf(name, 9999, o) - 85)), w = 998 - l
  together(() => {
    plate(82, 223, 525, 180, PAPER, 7); plate(l + 19, 376, w, 174, PAPER, 7)
    plate(63, 206, 525, 180, PAPER, 7); plate(l, 359, w, 174, PAPER, 7)
    // 두 판이 만나는 곳의 테를 지워 한 덩이로
    box(l, 358, 581 - l, 21, PAPER); box(l + 7, 378, 574 - l, 9, PAPER)
    // 이름이 길어 상자가 왼쪽까지 오면 화살표가 첫 글자를 가리니, 화살표만 상자 아래 모서리로 내림
    const low = l < 175 ? 105 : 0
    for (const [y, h, dy] of low ? [[248, 147, 0], [395, 124, low]] : [[248, 271, 0]]) save(() => { x.beginPath(); x.rect(102, y + dy, 443, h); x.clip(); stamp('whats', 102, 248 + dy, undefined, 443, 270.5) })
  })
  line(name, l + 20, 446, w - 40, o)
  extra()
  together(() => { plate(86, 1088, 931, 216, PAPER, 6); plate(63, 1114, 931, 216, PAPER, 6) })
  tris(92, 1056, 12, 20, 20, 4, PAPER, true)
  const rest = rowsOf(more).slice(0, 2), down = rest.length > 1 ? 0 : 28
  line(first, 101, 1167 + down, 856, { size: 50, wt: 800, sp: -.02, ...UNDER })
  rest.forEach((s, i) => line(s, 101, 1228 + 56 * i + down, 856, { size: 41, wt: 800, sp: -.02, ...UNDER }))
  const b = art[word], bw = (b?.width ?? 0) / 2, bh = (b?.height ?? 0) / 2
  stamp(word, 1017 - bw, 1132 - bh, undefined, bw, bh)
}
/** 안쪽 장의 큰 제목 두 줄 */
const title = (a: string, b: string) => { const o: Look = { size: 96, lh: 116, wt: 700, font: PRE, sp: -.05, col: PAPER, rows: 1, sh: ['rgba(16,17,20,.45)', 22] }; say(a, L, 200, WIDE, o); say(b, L, 316, WIDE, { ...o, col: GOLD }) }
/** 아래 흰 박스. 바닥은 늘 1330 */
const sheet = (h: number) => { plate(L, END - h, WIDE, h, PAPER, 6); return END - h }
function whatsPage(key: ClassicKey, d: StudioDoc, n: number, name: string) {
  const v = d.pages[n], s = classicSlots(d, n), kind = v[0]
  if (kind === 'end2' || kind === 'end') return outro(YELLOW, INK, v[2], v[3])
  ground(s[0], true)
  pageTop(key, d, n, name)
  title(v[2], v[3])
  if (kind === 'place' || kind === 'meal') {
    // 코스의 몇째인지 상자 왼쪽 위에. 맛집은 이름표를 하나 더
    const o: Look = { size: 42, lh: 63, wt: 700, font: PRE, sp: -.035, rows: 3, ...UNDER }, h = say(v[4], 0, 0, 868, o, true), t = sheet(h + 92)
    say(v[4], L + 40, t + 56, 868, o)
    together(() => {
      dot(L + 34, t - 46, 88, 6, d.pages.slice(0, n + 1).filter(p => p[0] === 'place' || p[0] === 'meal').length, 46, kind === 'meal' ? GOLD : PAPER)
      if (kind === 'meal') { plate(L + 136, t - 38, 176, 72, GOLD, 6, false, 36); line('맛집', L + 136, t - 1, 176, { size: 40, wt: 800, align: 'center' }) }
    })
  } else if (kind === 'spec2') {
    const a = rowsOf(v[4]).slice(0, 5), b = rowsOf(v[5]).slice(0, 5), t = sheet(70 + 62 * Math.max(1, a.length, b.length)) + 34, o: Look = { size: 39, lh: 62, wt: 700, font: PRE, sp: -.035, rows: 1, ...UNDER }
    a.forEach((r, i) => say(r, L + 40, t + 62 * i, 122, { ...o, wt: 800 })); b.forEach((r, i) => say(r, L + 172, t + 62 * i, 736, o))
  } else if (kind === 'plan2') {
    const t = sheet(716) + 6
    ;[72, 526].forEach((l, i) => { line(v[4 + i], l + 34 - 28 * i, t + 53, 420, { size: 44, wt: 800 }); photo(s[1 + i], l + 28 - 28 * i, t + 92, 426, 470, true) })
    say(v[6], L + 40, t + 584, 868, { size: 39, lh: 54, wt: 700, font: PRE, sp: -.035, rows: 2, fit: 108, ...UNDER })
  } else if (kind === 'days') {
    const [day, week, who, where] = [4, 5, 6, 7].map(i => rowsOf(v[i]).slice(0, 4)), k = Math.max(1, day.length, who.length), t = sheet(120 * k + 12) + 6
    box(L + 6, t, WIDE - 12, 120, GOLD)
    for (let i = 1; i < k; i++) box(L + 6, t + 120 * i, WIDE - 12, 4, INK)
    day.forEach((s, i) => line(s, L + 40, t + 120 * i + 60, 160, { size: 66, wt: 700, sp: -.05 }))
    week.forEach((s, i) => line(s, L + 212, t + 120 * i + 61, 70, { size: 36, wt: 700 }))
    who.forEach((s, i) => line(s, L + 306, t + 120 * i + 60, 430, { size: 52, wt: 700 }))
    where.forEach((s, i) => line(s, R - 230, t + 120 * i + 61, 190, { size: 36, wt: 700, align: 'right' }))
  } else if (kind === 'course') {
    const who = rowsOf(v[4]).slice(0, 5), where = rowsOf(v[5]).slice(0, 5), k = Math.max(1, who.length), t = sheet(268) + 6, one = (WIDE - 12) / k
    if (k > 1) box(L + 6 + one / 2, t + 66, one * (k - 1), 8, INK)
    for (let i = 0; i < k; i++) dot(L + 6 + one * (i + .5) - 38, t + 32, 76, 6, i + 1, 40, i ? PAPER : GOLD)
    who.forEach((s, i) => line(s, L + 10 + one * i, t + 152, one - 8, { size: 46, wt: 700, align: 'center' }))
    where.forEach((s, i) => line(s, L + 10 + one * i, t + 206, one - 8, { size: 34, wt: 700, align: 'center' }))
  } else if (kind === 'compare') {
    const [who, what, why] = [4, 5, 6].map(i => rowsOf(v[i]).slice(0, 4)), t = sheet(412) + 6
    box(L + 466, t, 4, 400, INK); box(L + 6, t + 198, WIDE - 12, 4, INK)
    const at = (i: number): [number, number] => [L + 36 + (i % 2) * 464, t + (i >> 1) * 202]
    who.forEach((s, i) => line(s, at(i)[0], at(i)[1] + 42, 410, { size: 30, wt: 700 }))
    what.forEach((s, i) => line(`**${s}**`, at(i)[0], at(i)[1] + 96, 410, { size: 54, wt: 700, ...UNDER }))
    why.forEach((s, i) => line(s, at(i)[0], at(i)[1] + 160, 420, { size: 33, wt: 700 }))
  }
  frame(GOLD)
}
export function route(d: StudioDoc, n: number) {
  const v = d.pages[n]
  if (v[0] !== 'cover') return whatsPage('route', d, n, 'WHAT’S ROUTE')
  whatsCover('route', d, n, 'word-route', v[4], v[3], v[5], () => {
    // 몇 곳을 도는 코스인지
    const l = 69, t = 660, w = 425
    together(() => { plate(l + 12, t - 12, w, 227, PAPER, 6, true); plate(l, t, w, 227, GOLD, 6, true); box(l, t, w, 62, INK) })
    line(v[2], l + 18, t + 32, w - 36, { size: 36, wt: 800, col: PAPER, align: 'center' })
    line(v[6], l + 26, t + 147, 118, { size: 158, wt: 800, align: 'center' })
    line(v[7], l + 160, t + 114, 250, { size: 68, wt: 800 }); line(v[8], l + 160, t + 181, 250, { size: 41, wt: 800 })
  })
}
export function venue2(d: StudioDoc, n: number) {
  const v = d.pages[n]
  if (v[0] !== 'cover2') return whatsPage('venue', d, n, 'WHAT’S VENUE')
  whatsCover('venue', d, n, 'word-venue', v[4], v[3], v[5], () => {
    if (!v[2]?.trim()) return
    const o: Look = { size: 70, wt: 800 }, w = Math.min(860, wideOf(v[2], 9999, { ...o, font: PRE, sp: -.035 }) + 56)
    plate(71, 621, w, 108, GOLD, 5, true, 31); line(v[2], 75, 675, w - 8, { ...o, align: 'center' })
  })
}
export function interview2(d: StudioDoc, n: number) {
  const v = d.pages[n], [addr, term, by] = d.info ?? []
  if (v[0] === 'end2') return outro(YELLOW, INK, v[2], v[3])
  if (v[0] === 'cover2') return whatsCover('interview', d, n, 'word-interview', v[4], v[5], v[6], () => {
    const o: Look = { size: 31, wt: 800, col: PAPER, sh: ['rgba(0,0,0,.45)', 12] }
    line(v[2], 625, 276, 290, o); if (v[3]?.trim()) line(`from. ${v[3]}`, 625, 321, 380, o)
    tris(925, 266, 12, 20, 20, 4, PAPER, true)
  })
  box(0, 0, W, H, YELLOW)
  const small: Look = { size: 15, lh: 25, font: MONO, sp: 0, rows: 2 }
  say(addr, 62, 58, 290, small); say(term, 728, 58, 290, { ...small, align: 'right' })
  tris(361, 77, 10, 14, 33.5, 12, INK)
  if (v[0] === 'photo2') {
    const slot = classicSlots(d, n)[0]
    for (const l of [-866, 1013]) plate(l, 150, 932, 1180, null, 7, false, 466)
    photo(slot, 74, 150, 932, 1180, false, 466)
    fade(74, 150, 932, 1180, [[0, 'rgba(0,0,0,.28)'], [.22, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']], 466)
    plate(74, 150, 932, 1180, null, 7, false, 466)
    logo(443, 167, 195, PAPER)
    const up = v[5] === '위', heads = [v[2], v[3]].filter(s => s?.trim())
    heads.forEach((s, i) => {
      const y = (up ? 261 : heads.length > 1 ? 1060 : 1115) + 111 * i, o: Look = { size: 80, lh: 111, wt: 900, align: 'center', rows: 1 }, w = Math.min(960, wideOf(s, 9999, o) + 48)
      plate(540 - w / 2, y, w, 114, PAPER, 6); say(s, 540 - w / 2 + 20, y + 1, w - 40, o)
    })
    if (v[4]?.trim()) {
      const o: Look = { size: 34, lh: 48, wt: 500, hotWt: 700, rows: 3 }, tall = say(v[4], 0, 0, 700, o, true), w = Math.min(804, wideOf(v[4], 700, o) + 104), h = tall + 104, l = up ? 142 : 74, y = up ? 1282 - h : 264
      bubble(l, y, w, h, up ? .75 : .57, up, PAPER); say(v[4], l + 52, y + 52, 700, o)
    }
    if (by) say(`사진 제공: ${by}`, 506, 1304, 500, { size: 15, lh: 22, wt: 500, align: 'right', rows: 1 })
  } else {
    plate(79, 171, 922, 133, PAPER, 6)
    const o: Look = { size: 100, lh: 120, font: MONO, sp: -.015, rows: 1 }; say('BRAND', 120, 178, 330, o); say('INTERVIEW', 454, 178, 560, { ...o, sp: -.047 })
    // 한 장에 질문 하나 또는 둘. 둘이면 글자를 줄이고, 그래도 길면 남은 높이에 맞춤
    const list = [[v[2], v[3]], [v[4], v[5]]].filter(([q, a]) => q?.trim() || a?.trim()), two = list.length > 1, each = (1250 - 330 - 44 * (list.length - 1)) / Math.max(1, list.length)
    let y = 330
    for (const [q, a] of list) {
      const t: Look = { ...(two ? { size: 27, lh: 40.5 } : { size: 34, lh: 54 }), wt: 500, hotWt: 900, gap: 19, fit: each - 60 - 92 }, h = say(a, 0, 0, 843, t, true) + 76
      say(`Q. ${(q ?? '').replace(/^Q\.\s*/, '')}`, 79, y, 920, { size: 30, lh: 45, wt: 900, rows: 1 })
      plate(99, y + 76, 923, h, PAPER, 6); plate(78, y + 60, 923, h, PAPER, 6)
      say(a, 118, y + 98, 843, t)
      y += 60 + h + 44
    }
    logo(443, 1268, 195, INK)
  }
  frame(INK, false)
}

// ── 팝업 순례
const mapAt = (d: StudioDoc) => ({ ...MAP2, x: regionOf(d) === '성수' ? 83 : 71 })
Object.assign(PARTS, {
  map2: {
    box: d => { const m = mapAt(d); return [m.x, m.y, m.w, m.h] },
    draw: d => {
      const here = placeOf(d), r = corner(here), m = mapAt(d)
      // 지도 그림의 양옆을 잘라 좌우 여백을 맞춤. 여의도만 잘리는 자리가 달라야 지명이 끊기지 않음
      save(() => { x.beginPath(); x.roundRect(m.x, m.y, m.w, m.h, r); x.clip(); x.drawImage(art[`map-${here.map}`], here.map === 'yeouido' ? 86 : 43, 0, 846, 873, m.x, m.y, m.w, m.h) })
      plate(m.x, m.y, m.w, m.h, null, 5, true, r)
      for (const p of pinsOf(d)) if (p.at) save(() => {
        x.translate(m.x + p.at![0] * m.w, m.y + p.at![1] * m.h); x.rotate(16.5 * Math.PI / 180)
        plate(-14, -14, 28, 28, LIME, 3, true)
        say(p.letter, -14, -16, 28, { size: 25, lh: 32, font: MONO, sp: 0, align: 'center' })
      })
    },
  },
  pins2: {
    box: d => { const k = Math.max(1, pinsOf(d).length); return [mapAt(d).x + 20, 1142, 286 + 300 * Math.floor((k - 1) / 3), 45 + 50 * Math.min(2, k - 1)] },
    draw: d => pinsOf(d).forEach((p, i) => {
      const l = mapAt(d).x + 23 + 300 * Math.floor(i / 3), t = 1145 + 50 * (i % 3)
      plate(l, t, 280, 39, PAPER, 3, true)
      say(p.letter, l + 6, t, 28, { size: 25, lh: 39, font: MONO, sp: 0, align: 'center' })
      box(l + 38, t + 4, 3, 31, INK)
      say(p.name, l + 49, t, 224, { size: 24, lh: 39, wt: 700, font: PRE, rows: 1 })
    }),
  },
} satisfies typeof PARTS)
export function tour2(d: StudioDoc, n: number) {
  const v = d.pages[n], here = placeOf(d), region = regionOf(d)
  if (v[0] === 'end2') return outro(here.bg, LIME, `${region} 팝업을 알리고 싶다면`, v[2])
  box(0, 0, W, H, here.bg)
  if (v[0] === 'map2') {
    // 성수만 그림자가 왼쪽 아래. 어느 쪽이든 그림자까지 넣은 바깥 끝이 66 ~ 1014
    const left = region === '성수', o = left ? 83 : 71, sh = left ? -12 : 12
    coverTop('tour', d, LIME)
    for (const [dx, dy, c] of [[sh, 12, PAPER], [0, 0, LIME]] as const) { plate(o + dx, 206 + dy, 375, 122, c, 5, true); plate(o + 395 + dx, 206 + dy, 531, 122, c, 5, true) }
    box(o + 372, 252, 26, 10, LIME)
    const t: Look = { size: 80, lh: 122, wt: 900, font: PRE, sp: -.05, align: 'center', rows: 1 }
    say(v[3], o + 12, 206, 351, t); say(`${region} 팝업 순례`, o + 411, 206, 499, { ...t, size: region.length > 2 ? 80 : 87, sp: -.02 })
    plate(o + sh, MAP2.y + 12, MAP2.w, MAP2.h, LIME, 5, true, corner(here))
    part('map2', d, n); part('pins2', d, n)
    return
  }
  if (v[0] === 'crowd2') {
    const small: Look = { size: 17, lh: 21, font: JET, sp: 0, col: PAPER, rows: 2 }
    say(here.en, 68, 131, 340, small)
    say([v[3], v[4] ? `${v[4]} UPDATE` : ''].filter(Boolean).join('\n'), 669, 131, 340, { ...small, align: 'right' })
    logo(442, 119, 194, PAPER)
    plate(130, 223, 818, 116, LIME, 5); say(`${region} 혼잡도 전망`, 150, 223, 778, { size: 76, lh: 116, wt: 900, font: PRE, align: 'center', rows: 1 })
    plate(130, 377, 818, 690, PAPER, 5); say(v[2], 164, 404, 750, { size: 21, lh: 32, rows: 1 })
    part('bars', d, n)
    say(v[17], 130, 1091, 818, { size: 25, lh: 36, col: PAPER, rows: 1 }); say(v[18], 130, 1135, 600, { size: 32, lh: 48, wt: 900, col: PAPER, rows: 1 })
    say(`${no(n + 1)} / ${no(d.pages.length)}`, 748, 1146, 200, { size: 19, lh: 26, font: JET, sp: 0, col: PAPER, align: 'right' })
    plate(130, 1190, 409, 114, LIME, 5); plate(534, 1190, 414, 114, PAPER, 5)
    const big: Look = { size: 42, lh: 54, wt: 900, font: PRE, align: 'center', rows: 1 }, sub: Look = { ...big, size: 27, lh: 38, wt: 700 }
    say(v[20], 140, 1197, 389, big); say(v[21], 140, 1253, 389, sub); say(v[22], 544, 1197, 394, big); say(v[23], 544, 1253, 394, sub)
    say(v[19], 130, 1309, 818, { size: 14, lh: 20, col: PAPER, rows: 1 })
  } else {
    plate(67, 137, 932, 122, PAPER, 5, true); plate(78, 148, 932, 122, LIME, 5, true)
    say(v[2], 100, 148, 888, { size: 80, lh: 122, wt: 800, font: PRE, align: 'center', rows: 1 })
    plate(67, 289, 934, 908, LIME, 5, true)
    photo(classicSlots(d, n)[0], 82, 303, 933, 874); plate(82, 303, 933, 874, null, 5, true)
    if (v[5]) save(() => {
      x.translate(999, 1011); x.rotate(Math.PI / 2)
      x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 4
      say(v[5], 0, 0, 150, { size: 14, lh: 17, wt: 400, font: PRE, col: '#f2f2f2', rows: 1 })
    })
    plate(113, 1011, 851, 129, PAPER, 5, true); box(197, 1011, 5, 129, INK); box(113, 1073, 851, 5, INK)
    const cell: Look = { size: 35, lh: 62, wt: 700, font: PRE, rows: 1 }
    say('기간', 122, 1011, 70, { ...cell, wt: 800, align: 'center' }); say('장소', 122, 1078, 70, { ...cell, wt: 800, align: 'center' })
    say(v[3], 216, 1011, 735, cell); say(v[4], 216, 1078, 735, { ...cell, size: 32 })
    part('arrow', d, n)
    logo(438.3, 1245.4, 203.7, LIME)
  }
  frame(LIME)
}

// ── 하우투
/** 사진 위 번호. 자리는 화면에서 찍음 */
for (const i of [0, 1, 2]) PARTS[`spot${i + 1}`] = {
  box: (d, n) => { const p = spotsOf(d, n)[i]?.at ?? [.5, .5], s = d.pages[n][0] === 'cover' ? 94 : 84; return [p[0] * W - s / 2, p[1] * H - s / 2, s, s] },
  draw: (d, n) => {
    const p = spotsOf(d, n)[i]?.at ?? [.5, .5], big = d.pages[n][0] === 'cover', s = big ? 80 : 72, e = big ? 7 : 6, cx = p[0] * W, cy = p[1] * H
    plate(cx - s / 2 - e, cy - s / 2 - e, s + 2 * e, s + 2 * e, PAPER, 0, false, s / 2 + e)
    dot(cx - s / 2, cy - s / 2, s, e, i + 1, big ? 46 : 42)
  },
}
/** 한 주의 홈페이지 팝업 아이템 모음의 안쪽 장 (2026-12-31): 숫자로 결산하는 장, 이름을 한눈에 보는 장, 아이템 한 곳씩. 표지는 아래 howto 의 표지와 같은 그림 */
function weekly(d: StudioDoc, n: number) {
  const v = d.pages[n], list = v[0] === 'list' || v[0] === 'count', best = v[0] === 'best', head: Look = { size: list ? 96 : 88, lh: list ? 110 : 100, wt: 700, font: PRE, sp: -.04, col: PAPER, hotCol: GOLD, rows: 2, sh: shadow }
  if (list) ground(classicSlots(d, n)[0], true)
  else lower(classicSlots(d, n)[0])
  if (list) box(0, 0, W, H, 'rgba(16,17,20,.35)')
  pageTop('howto', d, n, d.pages[0][0] === 'month' ? 'HOW TO MONTHLY' : 'HOW TO WEEKLY')
  if (list) {
    say(v[2], 64, 206, 950, head)
    if (v[0] === 'count') {
      const a = rowsOf(v[3]).slice(0, 9), b = rowsOf(v[4]).map(Number), step = Math.min(105, 760 / Math.max(1, a.length)), h = 116 + step * a.length, t = END - h, most = Math.max(1, ...b.map(x => x || 0))
      plate(L, t, WIDE, h, PAPER, 0, false, 24)
      a.forEach((s, i) => { const y = t + 30 + step * (i + .5), w = b[i] ? Math.max(24, 500 * b[i] / most) : 0; line(s, 100, y, 235, { size: 42, wt: 800 }); if (w) box(350, y - 26, w, 52, GOLD); line(String(b[i] || 0), 350 + (w && w + 20), y, 120, { size: 42, wt: 800, sp: 0 }) })
      line(v[5], 100, END - 52, 880, { size: 30, wt: 700, col: '#555b64' })
      return frame(GOLD)
    }
    const a = rowsOf(v[3]).slice(0, 6), b = rowsOf(v[4]), step = Math.min(150, 800 / Math.max(1, a.length)), h = 56 + step * a.length, t = END - h
    plate(L, t, WIDE, h, PAPER, 0, false, 24)
    a.forEach((s, i) => { const y = t + 28 + step * (i + .5); dot(98, y - 28, 56, 5, i + 1, 32); line(s, 178, y - 22, 800, { size: 42, wt: 800 }); line(b[i], 178, y + 26, 800, { size: 29, wt: 700, col: '#555b64' }) })
    return frame(GOLD)
  }
  const nth = d.pages.slice(0, n + 1).filter(p => p[0] === 'item').length, all = d.pages.filter(p => p[0] === 'item').length, c: Look = { size: 44, lh: 60, wt: 700, font: PRE, sp: -.035, align: 'center', rows: 1 }, count = best ? v[5] ?? '' : [v[5], `${nth} / ${all}`].filter(Boolean).join('  '), w = wideOf(count, 9999, c) + 52
  plate(L, 206, w, 65, GOLD, 0, false, 14); say(count, L, 206, w, c)
  say(v[2], 64, 290, 950, head)
  const o: Look = { size: 41, lh: 58, wt: 700, font: PRE, sp: -.035, rows: 6, ...UNDER }, from = rowsOf(v[4]).slice(0, 2), tall = say(v[3], 100, 0, 880, o, true), h = 64 + tall + (from.length ? 12 + 42 * from.length : 0), t = END - h
  plate(L, t, WIDE, h, PAPER, 0, false, 24)
  say(v[3], 100, t + 30, 880, o)
  from.forEach((s, i) => line(s, 100, t + 64 + tall + 42 * i, 880, { size: 30, lh: 36, wt: 700, col: '#555b64' }))
  frame(GOLD)
}
export function howto(d: StudioDoc, n: number) {
  const v = d.pages[n]
  if (v[0] === 'end') return outro(YELLOW, INK, v[2], v[3])
  if (/^(list|item|count|best)$/.test(v[0])) return weekly(d, n)
  if (v[0] === 'month') {
    // 월말 결산 표지: 한 달 사진 아홉 장을 노란 줄로 나눔
    box(0, 0, W, H, GOLD)
    classicSlots(d, n).slice(0, 9).forEach((s, i) => photo(s, (i % 3) * 366, Math.floor(i / 3) * 486, 348, 468))
    haze(0, 0, W, H); fade(0, 0, W, 760, [[0, 'rgba(16,17,20,.62)'], [.75, 'rgba(16,17,20,.55)'], [1, 'rgba(16,17,20,0)']])
  } else if (v[0] === 'week') lower(classicSlots(d, n)[0])
  else ground(classicSlots(d, n)[0])
  if (v[0] === 'cover' || v[0] === 'week' || v[0] === 'month') {
    coverTop('howto', d, PAPER)
    plate(L, 206, 260, 94, PAPER, 0, false, 16); say('How to', L, 206, 260, { size: 60, lh: 90, font: JET, sp: -.03, align: 'center', rows: 1 })
    const c: Look = { size: 60, lh: 92, wt: 700, font: PRE, sp: -.04, align: 'center', rows: 1 }, w = Math.min(660, wideOf(v[2] ?? '', 9999, c) + 52)
    plate(R - w, 206, w, 94, GOLD, 0, false, 16); say(v[2], R - w + 10, 206, w - 20, c)
    const t: Look = { size: 112, lh: 125, wt: 700, font: PRE, sp: -.04, col: PAPER, hotCol: GOLD, rows: 2, sh: shadow }
    say(v[4], 63, rowsOf(v[4]).length > 1 ? 313 : 438, 951, t)
    if (v[0] === 'month') {
      plate(L, 1130, WIDE, 200, PAPER, 0, false, 24)
      line(v[5], 100, 1192, 880, { size: 62, wt: 800, sp: -.04, align: 'center' }); line(v[3], 100, 1272, 880, { size: 42, wt: 700, align: 'center' })
      return
    }
    spotsOf(d, n).forEach((_, i) => part(`spot${i + 1}`, d, n))
    plate(L, 1086, WIDE, 132, PAPER, 0, false, 24)
    // 세 낱말을 양끝에 맞춰 벌림. 길면 세 칸으로 똑같이 나눔
    const o: Look = { size: 48, wt: 800, sp: -.04 }, list = rowsOf(v[5]).slice(0, 3), ws = list.map(s => wideOf(s, 9999, { ...o, font: PRE })), sum = ws.reduce((a, b) => a + b + 72, 0), fits = sum <= 840
    let l = 100
    list.forEach((s, i) => { const one = fits ? ws[i] + 72 : 880 / list.length - 12; dot(l, 1123, 58, 5, i + 1, 34); line(s, l + 72, 1152, one - 70, o); l += one + (fits ? (880 - sum) / Math.max(1, list.length - 1) : 12) })
    line(v[3], L, 1303, WIDE, { size: 62, wt: 800, col: PAPER, sp: -.04, sh: shadow })
    return
  }
  pageTop('howto', d, n, 'HOW TO')
  const nth = d.pages.slice(0, n + 1).filter(p => p[0] === 'corner').length, c: Look = { size: 44, lh: 60, wt: 700, font: PRE, sp: -.035, align: 'center', rows: 1 }, name = `${nth}번째 코너`, w = wideOf(name, 9999, c) + 44
  plate(L, 206, w, 65, GOLD, 0, false, 14); say(name, L, 206, w, c)
  say(v[2], 64, 290, 950, { size: 88, lh: 100, wt: 700, font: PRE, sp: -.035, col: PAPER, hotCol: GOLD, rows: 2, sh: shadow })
  spotsOf(d, n).forEach((_, i) => part(`spot${i + 1}`, d, n))
  const list = rowsOf(v[3]).slice(0, 3), h = 58 + 68 * list.length + (v[4]?.trim() ? 48 : 0), t = END - h
  plate(L, t, WIDE, h, PAPER, 0, false, 24)
  list.forEach((s, i) => { dot(100, t + 36 + 68 * i, 52, 5, i + 1, 30); line(s, 172, t + 62 + 68 * i, 808, { size: 42, wt: 700, ...UNDER }) })
  say(v[4], 100, t + 40 + 68 * list.length, 880, { size: 30, lh: 36, wt: 700, font: PRE, sp: -.035, col: '#555b64', rows: 1 })
  frame(GOLD)
}

// ── TREND NOW
export function trend2(d: StudioDoc, n: number) {
  const v = d.pages[n], slot = classicSlots(d, n)[0], kind = v[0]
  if (kind === 'end2') return outro(YELLOW, INK, v[2], v[3])
  if (kind === 'search2') {
    ground(slot)
    coverTop('trend', d, PAPER)
    together(() => { plate(L, 206, WIDE, 176, YELLOW, 0); box(L + 10, 216, WIDE - 20, 156, PAPER); save(() => { x.translate(0, 70); part('search', d, n) }) })
    line(v[2], 108, 294, 746, { size: 112, lh: 156, wt: 700 })
    line(v[3], L, 467, WIDE, { size: 92, wt: 700, col: PAPER, hotCol: GOLD, sh: shadow })
    // 낱말과 그 위 이름표는 오른쪽 끝을 맞춤
    const b = art['word-trend'], bw = (b?.width ?? 0) / 2, bh = (b?.height ?? 0) / 2, o: Look = { size: 59, wt: 800, sp: -.03 }, w = Math.min(WIDE, wideOf(v[4] ?? '', 9999, { ...o, font: PRE }) + 48)
    stamp('word-trend', R - bw, END - bh, undefined, bw, bh)
    if (v[4]?.trim()) { plate(R - w, END - bh - 104, w, 94, PAPER, 6); line(v[4], R - w + 14, END - bh - 57, w - 28, { ...o, align: 'center' }) }
    const s: Look = { size: 42, wt: 700, col: YELLOW, sh: shadow }
    line(v[5], L, 1240, 200, s); line('넘겨서 보기 >>>', L, 1284, 200, { ...s, size: 26 }); line(v[6], L, 1319, 200, { ...s, size: 22, col: 'rgba(255,255,255,.85)' })
    return
  }
  const stat = kind === 'tall2' && !!v[6]?.trim()
  photo(slot, 0, 0, W, H)
  if (stat) box(0, 0, W, H, 'rgba(16,17,20,.45)')
  haze(0, 0, W, H)
  fade(0, 0, W, 640, [[0, 'rgba(16,17,20,.42)'], [.55, 'rgba(16,17,20,.42)'], [1, 'rgba(16,17,20,0)']])
  pageTop('trend', d, n, 'TREND NOW')
  const t: Look = { size: 84, lh: 101, wt: 700, font: PRE, sp: -.035, col: PAPER, hotCol: GOLD, rows: 2, sh: shadow }
  if (kind === 'insight2') { say(v[2], 64, 206, 950, { ...t, rows: 1 }); say(v[3], 64, 307, 950, { ...t, col: GOLD, rows: 1 }) } else say(v[2], 64, 206, 950, t)
  if (stat) {
    line(v[6], 60, 575, 954, { size: 210, wt: 700, sp: -.05, col: GOLD }); line(v[7], L, 714, WIDE, { size: 34, wt: 700, col: PAPER })
    // 막대: 값 글에서 숫자만 읽어 가장 큰 값을 기준으로 길이를 정함
    const names = rowsOf(v[8]).slice(0, 3), vals = rowsOf(v[9]).slice(0, 3), num = vals.map(s => Number(s.replace(/[^\d.]/g, '')) || 0), top = Math.max(...num, 1), s: Look = { size: 36, wt: 700, col: PAPER }
    names.forEach((a, i) => line(a, L, 802 + 74 * i, 172, s))
    vals.forEach((a, i) => { const w = Math.max(6, 560 * num[i] / top); box(246, 778 + 74 * i, w, 48, GOLD); line(a, 262 + w, 802 + 74 * i, 752 - w, s) })
  }
  const list = rowsOf(kind === 'insight2' ? v[4] : v[3]).slice(0, 3), h = 48 + 69 * Math.max(1, list.length), y = 1228 - h
  together(() => { plate(L + 12, y + 12, 936, h, PAPER, 6); plate(L, y, 936, h, PAPER, 6) })
  list.forEach((s, i) => line(s, 104, y + 56 + 69 * i, 860, { size: 43, wt: 700, ...UNDER }))
  const [data, cap] = kind === 'insight2' ? [v[5], v[6]] : [v[4], v[5]], s: Look = { size: 26, wt: 700, col: PAPER, sh: shadow }
  line(data, L, 1272, WIDE, s); line(cap, L, 1311, WIDE, s)
  frame(GOLD)
}
