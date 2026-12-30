// 지금 인스타그램에 올라가는 캐러셀 네 가지를 그리는 코드 (2026-12-23) — 자료 모양은 classicModel.ts · 붓은 brush.ts
//  - 단위는 완성본 그대로 1080 × 1440. 자리 · 크기 · 색은 회사 피그마의 최근 게시물에서 옮김. 새 디자인(engine.ts)과 섞지 말 것
import type { Pictures } from './pictures'
import type { SeriesKey, StudioDoc } from './model'
import { art, box, bubble, checker, drawLayers, fade, glass, INK, LIME, logo, no, PAPER, part, PARTS, photo, PINK, plate, record, save, say, stamp, together, tri, tris, using, wideOf, x, YELLOW } from './brush.ts'
import { classicFields, classicPreview, classicSlots, HOURS, LEVELS, MAP, pinsOf, QA_TALL } from './classicModel.ts'
import { boundIn, freeOf, refit, sizeOf, type Layer, type Look } from './layers.ts'
import { howto, interview2, REGION, route, tour2, trend2, venue2 } from './series.ts'
export { loadClassic } from './brush.ts'

const W = 1080, H = 1440
type Draw = (d: StudioDoc, n: number) => unknown
const PRE = 'pre', MONO = 'mono', JET = 'jet'

// ── 여러 곳에 함께 쓰는 것
const cursor = (l: number, t: number) => stamp('cursor', l, t)
/** What's 표지의 겹친 판 둘 */
function whats(a: [number, number, number, number], b: [number, number, number, number], dx: number, dy: number, top: number, tight = false) {
  together(() => {
    for (const [l, t, w, h] of [a, b]) plate(l + dx, t + dy, w, h, PAPER, 7, true)
    for (const [l, t, w, h] of [a, b]) plate(l, t, w, h, PAPER, 7, true)
    // 두 판이 만나는 곳의 테를 지워 한 덩이로
    box(b[0], b[1] - 8, a[0] + a[2] - b[0], 16, PAPER)
    const o: Look = { size: 140, lh: 150, font: MONO, sp: tight ? 0 : -0.08, rows: 1 }
    if (!tight) say('What’s', a[0] + 20, top, a[2] - 24, o)
    else {
      // 고정폭 글꼴이라 ’ 앞뒤가 벌어짐 — 인터뷰 표지는 붙여 씀
      say('What', a[0] + 29, top, a[2], o); say('’', a[0] + 338, top, 140, o); say('s', a[0] + 400, top, 140, o)
    }
  })
}
function outro(bg: string, col: string, plates: string | null, tour = false) {
  box(0, 0, W, H, bg)
  const head: Look = { size: 67, lh: 80, wt: 900, font: PRE, col, sp: -0.02, rows: 1 }, sub: Look = { size: 50, lh: 60, wt: 700, font: PRE, col, sp: -0.04, rows: 1 }
  if (plates) { plate(86, 238, 907, 91, plates, 5); plate(86, 324, 807, 64, plates, 5) }
  say('매주 만나보는 새로운 팝업 NEWS', 104, tour ? 212 : 244, 872, head)
  say('WHAT’S NEW POP-UP THIS WEEK', 104, tour ? 297 : 327, 772, sub)
  tris(907, tour ? 312 : 343, 21, 31, 21.5, 4, col)
  if (tour) stamp('weekly-tour', 57, 579, col); else stamp('weekly', 50, 655, col)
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
    tris(903, 254, 13, 20, 22, 4, PAPER, true)
    whats([77, 201, 512, 171], [501, 353, 503, 161], 19, 17, 212, true)
    if (v[5]) { say(v[4], 520, 362, 465, { size: 84, lh: 92, wt: 900, align: 'center', rows: 1, fit: 92, mid: true }); say(v[5], 520, 454, 465, { size: 30, lh: 44, wt: 900, align: 'center', rows: 1 }) }
    else say(v[4], 520, 362, 465, { size: 84, lh: 100, wt: 900, align: 'center', fit: 143, mid: true })
    cursor(77, 409)
    stamp('interview', 420, 790)
    tris(142, 963, 13, 20, 23, 4, PAPER, true)
    tris(892, 963, 13, 20, 23, 5, PAPER, true)
    for (const [l, t] of [[139.4, 1001], [116.2, 1027.1], [93, 1053.2]]) plate(l, t, 847.6, 219.3, PAPER, 5, true)
    say(v[6], 130, 1076, 780, { size: 30, lh: 58, wt: 700, hotWt: 900, fit: 174, mid: true, rows: 3 })
    say(addr, 102, 1290, 400, { ...small, col: PAPER, lh: 24, rows: 2 })
    say(term, 578, 1290, 400, { ...small, col: PAPER, lh: 24, rows: 2, align: 'right' })
    checker(33, 1352, 1014, 14.08, YELLOW, null)
    return credit(1047, 1392)
  }
  say(addr, 62, 58, 290, { ...small, rows: 2 })
  say(term, 728, 58, 290, { ...small, rows: 2, align: 'right' })
  tris(361, 77, 10, 14, 33.5, 12, INK)
  if (v[0] === 'photo') {
    for (const l of [-866, 1013]) plate(l, 150, 932, 1214, null, 7, false, 466)
    photo(slots[0], 74, 150, 932, 1214, false, 466)
    fade(74, 150, 932, 1214, [[0, 'rgba(0,0,0,.28)'], [260 / 1214, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']], 466)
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
      const l = up ? 142 : 74, y = up ? 1282 - h : 264
      bubble(l, y, w, h, up ? 0.75 : 0.57, up, PAPER)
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

/** 브랜드 인터뷰 (2026-12-30 대표 '앞으로 작업 시 오늘 인터뷰 큐레이션 작업물 기준으로'). 수치는 그날 완성본 세 편의 피그마에서 옮김. 끝 장은 예전 그대로 */
function interview3(d: StudioDoc, n: number) {
  const v = d.pages[n], slots = classicSlots(d, n), { addr, term, by } = what(d)
  if (v[0] === 'end3') return outro(YELLOW, INK, PAPER)
  box(0, 0, W, H, YELLOW)
  const small: Look = { size: 15, lh: 25, font: MONO, sp: 0 }
  const credit = (right: number, y: number, size: number) => { if (by) say(by.includes('@') || /^사진/.test(by) ? by : `사진 제공: ${by}`, right - 640, y, 640, { size, lh: 22, wt: 500, align: 'right', rows: 1 }) }
  if (v[0] === 'cover3') {
    photo(slots[0], 33, 31, 1014, 1349)
    fade(33, 31, 1014, 1349, [[0, '#000'], [0.09, '#000'], [0.24, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']])
    fade(33, 1130, 1014, 250, [[0, 'rgba(0,0,0,0)'], [0.61, 'rgba(0,0,0,.8)'], [1, 'rgba(0,0,0,.88)']])
    logo(443, 82, 195, PAPER)
    const line: Look = { size: 30, lh: 43, wt: 900, col: PAPER, sp: -0.02, rows: 1 }
    say(v[2], 633, 246, 258, line)
    if (v[3]) say(`from. ${v[3]}`, 633, 289, 392, line)
    tris(903, 254, 13, 20, 22, 4, PAPER, true)
    whats([77, 201, 511, 166], [431, 354, 573, 212], 19, 17, 212, true)
    // 제목은 뜻이 끊기지 않는 곳에서 사람이 줄을 나눔. 두 줄까지, 오른쪽 맞춤
    say(v[4], 437, 358, 548, { size: 54.9, lh: 75, wt: 900, align: 'right', rows: 2, fit: 208, mid: true })
    cursor(77, 409)
    stamp('interview', 420, 790)
    tris(142, 963, 13, 20, 23, 4, PAPER, true)
    tris(853, 963, 13, 20, 23, 6, PAPER, true)
    for (const [l, t] of [[139.4, 1001], [116.2, 1027.1], [93, 1053.2]]) plate(l, t, 847.6, 219.3, PAPER, 5, true)
    together(() => { for (const [l, t, w, h] of [[70, 1033, 32, 4], [70, 1033, 4, 39], [952, 1267, 32, 4], [980, 1232, 4, 39]]) box(l, t, w, h, PAPER) })
    say(v[5], 130, 1078, 780, { size: 30, lh: 58, wt: 900, hotWt: 900, fit: 174, mid: true, rows: 3 })
    say(addr.replace(/\s*\n\s*/g, ' '), 90, 1293, 370, { ...small, col: PAPER, lh: 24, rows: 1 })
    // 가운데 화살표는 늘 체크 위의 보이는 자리에
    tris(472, 1298, 11, 16, 15.6, 9, PAPER, true)
    say(term, 622, 1293, 360, { ...small, col: PAPER, lh: 24, rows: 2, align: 'right' })
    checker(33, 1352, 1014, 14.08, YELLOW, null)
    return credit(1047, 1392, 15)
  }
  say(addr, 62, 60, 290, { ...small, rows: 2 })
  say(term, 728, 60, 290, { ...small, rows: 2, align: 'right' })
  tris(361, 77, 10, 14, 33.5, 12, INK)
  if (v[0] === 'photo3') {
    for (const l of [-866, 1013]) plate(l, 143, 932, 1228, null, 7, false, 466)
    photo(slots[0], 74, 143, 932, 1228, false, 466)
    fade(74, 143, 932, 1228, [[0, 'rgba(0,0,0,.28)'], [260 / 1228, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']], 466)
    plate(74, 143, 932, 1228, null, 7, false, 466)
    logo(443, 167, 195, PAPER)
    const up = v[5] !== '아래', heads = [v[2], v[3]].filter(s => s?.trim())
    heads.forEach((s, i) => {
      const y = (up ? 261 : heads.length > 1 ? 1060 : 1115) + 111 * i, o: Look = { size: 80, lh: 111, wt: 900, align: 'center', rows: 1 }
      const w = Math.min(960, wideOf(s, 9999, o) + 48)
      plate(540 - w / 2, y, w, 114, PAPER, 6)
      say(s, 540 - w / 2 + 20, y + 1, w - 40, o)
    })
    if (v[4]?.trim()) {
      const o: Look = { size: 34, lh: 48, wt: 500, hotWt: 700, sp: -0.02, rows: 2 }, tall = say(v[4], 0, 0, 700, o, true), w = Math.min(780, wideOf(v[4], 700, o) + 64), h = Math.max(200, tall + 104)
      const l = up ? 142 : 74, y = up ? 1282 - h : 264
      bubble(l, y, w, h, up ? 0.85 : 0.57, up, PAPER)
      say(v[4], l + 32, y + (h - tall) / 2, 716, o)
    }
    credit(1006, 1374, 12)
  } else {
    plate(79, 171, 922, 127, PAPER, 6, true)
    { const o: Look = { size: 100, lh: 120, font: MONO, sp: -0.015, rows: 1 }; say('BRAND', 120, 175, 330, o); say('INTERVIEW', 454, 175, 560, { ...o, sp: -0.047 }) }
    say(`Q. ${(v[2] ?? '').replace(/^Q\.\s*/, '')}`, 75, 330, 925, { size: 30, lh: 45, wt: 900, sp: -0.03, col: '#1C1C1C', rows: 1 })
    // 답변은 왼쪽 맞춤만. 양쪽 맞춤은 낱말 사이가 들쭉날쭉해져 쓰지 않음
    const o: Look = { size: 31, lh: 48.05, wt: 500, hotWt: 900, sp: -0.02, gap: 19, fit: QA_TALL - 72 }, h = Math.round(say(v[3], 0, 0, 843, o, true) + 72)
    plate(99, 404, 923, h, PAPER, 6, true); plate(78, 392, 923, h, PAPER, 6, true)
    say(v[3], 118, 428, 843, o)
    logo(454, 1292, 195, INK)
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
    tris(909, 262, 13, 20, 22, 4, PAPER, true)
    whats([77, 206, 534, 166], [343.8, 359, 620, 160], 19, 17, 214)
    say(v[4], 364, 372, 580, { size: 68, lh: 76, wt: 900, font: PRE, sp: -0.06, align: 'center', fit: 134, mid: true, rows: 2 })
    cursor(77, 409)
    stamp('venue', 573, 841)
    tris(143, 1022, 13, 20, 23, 4, PAPER, true)
    tris(853, 1022, 13, 20, 23, 6, PAPER, true)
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

// ── 자료에서 그리는 조각: 지도 · 이름표 · 혼잡도 막대 · 장 표시 (직접 편집할 때는 한 덩이로 움직임)
const placeOf = (d: StudioDoc) => REGION[d.pages[0][2]] ?? REGION.성수
const corner = (here: (typeof REGION)[string]) => (here.round === 'tl' ? [150, 0, 0, 0] : here.round === 'tr' ? [0, 150, 0, 0] : 0)
const gapOf = (d: StudioDoc) => Math.min(28, 260 / d.pages.length)
Object.assign(PARTS, {
  map: {
    box: () => [MAP.x, MAP.y, MAP.w, MAP.h],
    draw: d => {
      const here = placeOf(d), r = corner(here)
      save(() => { x.beginPath(); x.roundRect(MAP.x, MAP.y, MAP.w, MAP.h, r); x.clip(); x.drawImage(art[`map-${here.map}`], MAP.x, MAP.y, MAP.w, MAP.h) })
      plate(MAP.x, MAP.y, MAP.w, MAP.h, null, 5, true, r)
      for (const p of pinsOf(d)) if (p.at) save(() => {
        x.translate(MAP.x + p.at![0] * MAP.w, MAP.y + p.at![1] * MAP.h); x.rotate(16.5 * Math.PI / 180)
        plate(-14, -14, 28, 28, LIME, 3, true)
        say(p.letter, -14, -16, 28, { size: 25, lh: 32, font: MONO, sp: 0, align: 'center' })
      })
    },
  },
  pins: {
    box: d => { const k = Math.max(1, pinsOf(d).length); return [81, 1023, 296 + 316 * Math.floor((k - 1) / 3), 45 + 50 * Math.min(2, k - 1)] },
    draw: d => pinsOf(d).forEach((p, i) => {
      const l = 84 + 316 * Math.floor(i / 3), t = 1026 + 50 * (i % 3)
      plate(l, t, 290, 39, PAPER, 3, true)
      say(p.letter, l + 6, t, 28, { size: 25, lh: 39, font: MONO, sp: 0, align: 'center' })
      box(l + 38, t + 4, 3, 31, INK)
      say(p.name, l + 49, t, 234, { size: 24, lh: 39, wt: 700, font: PRE, rows: 1 })
    }),
  },
  bars: {
    box: () => [159, 500, 764, 510],
    draw: (d, n) => {
          for (const t of [554, 658, 762, 866, 969]) box(164, t, 755, 1.5, '#d9d9d9')
          HOURS.forEach((h, i) => {
            const lv = Math.max(0, LEVELS.indexOf(d.pages[n][5 + i])), tall = 103.8 * (lv + 1), l = 171 + 64 * i, name = LEVELS[lv].replace(' ', '\n'), rows = name.split('\n').length
            box(l, 969 - tall, 40, tall, INK)
            say(name, l - 12, 969 - tall - 8 - 20 * rows, 64, { size: 17, lh: 20, align: 'center' })
            say(`${h}시`, l - 12, 981, 64, { size: 17, lh: 24, align: 'center' })
          })
    },
  },
  arrow: {
    box: () => [864, 921, 82, 82],
    draw: () => save(() => { x.transform(.747, .664, .664, -.747, 864.6, 972.4); const p = new Path2D('M20.98 0L0 48.6L15.86 42.46V67.39H26.1V42.46L41.48 48.6Z'); x.lineWidth = 9; x.strokeStyle = INK; x.lineJoin = 'miter'; x.stroke(p); x.fillStyle = PAPER; x.fill(p) }),
  },
  dots: {
    box: d => { const w = gapOf(d) * (d.pages.length - 1) + 12; return [540 - w / 2, 75, w, 14] },
    draw: (d, n) => d.pages.forEach((_, i) => save(() => { x.globalAlpha *= i > n ? .55 : 1; tri(540 - (gapOf(d) * (d.pages.length - 1) + 12) / 2 + gapOf(d) * i, 75, 12, 14, i === n ? YELLOW : PAPER) })),
  },
  // 검색창의 돋보기
  search: {
    box: () => [876, 176, 96, 96],
    draw: () => save(() => { x.strokeStyle = INK; x.lineWidth = 13; x.beginPath(); x.arc(916, 216, 29, 0, 7); x.moveTo(937, 237); x.lineTo(966, 266); x.stroke() }),
  },
} satisfies typeof PARTS)

// ── 팝업 순례
function tour(d: StudioDoc, n: number) {
  const v = d.pages[n], here = placeOf(d), region = REGION[d.pages[0][2]] ? d.pages[0][2] : '성수'
  if (v[0] === 'end') return outro(here.bg, LIME, null, true)
  box(0, 0, W, H, here.bg)
  if (v[0] === 'map') {
    const r = corner(here)
    plate(66, 164, 383, 122, PAPER, 5, true); plate(469, 164, 540, 122, PAPER, 5, true)
    plate(75, 173, 383, 122, LIME, 5, true); plate(478, 173, 540, 122, LIME, 5, true)
    box(455, 219, 28, 10, LIME)
    say(v[3], 88, 173, 357, { size: 80, lh: 122, wt: 900, font: PRE, sp: -0.05, align: 'center', rows: 1 })
    say(`${region} 팝업 순례`, 496, 173, 504, { size: 87, lh: 122, wt: 900, font: PRE, sp: -0.02, align: 'center', rows: 1 })
    plate(41, 315, MAP.w, 906, LIME, 5, true, r)
    part('map', d, n); part('pins', d, n)
  } else if (v[0] === 'crowd') {
    const small: Look = { size: 17, lh: 21, font: JET, sp: 0, col: PAPER, rows: 2 }
    say(here.en, 68, 131, 340, small)
    say([v[3], v[4] ? `${v[4]} UPDATE` : ''].filter(Boolean).join('\n'), 669, 131, 340, { ...small, align: 'right' })
    logo(442, 119, 194, PAPER)
    plate(130, 223, 818, 116, LIME, 5)
    say(`${region} 혼잡도 전망`, 150, 223, 778, { size: 76, lh: 116, wt: 900, font: PRE, align: 'center', rows: 1 })
    plate(130, 377, 818, 690, PAPER, 5)
    say(v[2], 164, 404, 750, { size: 21, lh: 32, rows: 1 })
    part('bars', d, n)
    say(v[17], 130, 1091, 818, { size: 25, lh: 36, col: PAPER, rows: 1 })
    say(v[18], 130, 1135, 818, { size: 32, lh: 48, wt: 900, col: PAPER, rows: 1 })
    say(v[19], 130, 1287, 818, { size: 14, lh: 20, col: PAPER, rows: 1 })
    return say(`${no(n + 1)} / ${no(d.pages.length)}`, 809, 1327, 200, { size: 19, lh: 26, font: JET, sp: 0, col: PAPER, align: 'right' })
  } else {
    plate(67, 137, 932, 122, PAPER, 5, true); plate(78, 148, 932, 122, LIME, 5, true)
    say(v[2], 100, 148, 888, { size: 80, lh: 122, wt: 800, font: PRE, align: 'center', rows: 1 })
    plate(743, 289, 258, 908, LIME, 5, true, [0, 60, 60, 0]); plate(67, 289, 676, 908, LIME, 5, true)
    const r = [0, 60, 60, 0]
    photo(classicSlots(d, n)[0], 82, 303, 933, 874, false, r)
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
    part('arrow', d, n)
  }
  logo(438.3, 1245.4, 203.7, LIME)
}

// ── 트렌드 리포트
/** 검색창 표지: 흰 검색창에 검색어, 아래에 질문. 사진이 가리지 않게 글은 위와 맨 아래에만 */
function searchCover(v: string[], slot: string, d: StudioDoc, n: number) {
  box(0, 0, W, H, YELLOW)
  photo(slot, 16, 16, 1048, 1408)
  fade(16, 16, 1048, 1408, [[0, 'rgba(16,17,30,.96)'], [.28, 'rgba(16,17,30,.8)'], [.44, 'rgba(16,17,30,0)'], [.78, 'rgba(16,17,30,0)'], [1, 'rgba(16,17,30,.92)']])
  const mono: Look = { size: 19, lh: 25, font: MONO, sp: 0, col: PAPER, rows: 1 }
  say('THE WEEKLY DATA', 66, 54, 300, mono); say(d.info?.[0], 714, 54, 300, { ...mono, align: 'right' })
  logo(445, 52, 190, PAPER)
  together(() => { box(66, 136, 948, 176, YELLOW); box(76, 146, 928, 156, PAPER); part('search', d, n) })
  say(v[2], 108, 146, 746, { size: 112, lh: 156, wt: 900, sp: -.035, rows: 1, fit: 156, mid: true })
  say(v[3], 66, 342, 948, { size: 92, lh: 105, wt: 900, sp: -.035, col: PAPER, hotCol: YELLOW, rows: 1, fit: 105, mid: true })
  stamp('trend', 580, 468, undefined, 440, 440 * art.trend.height / art.trend.width)
  const line: Look = { size: 42, lh: 61, wt: 700, sp: -.035, col: PAPER, hotCol: YELLOW, rows: 1, fit: 61, mid: true }, gap = v[5]?.trim() ? wideOf(v[5], 300, line) + 20 : 0
  say(v[5], 66, 1259, 300, { ...line, col: YELLOW }); say(v[4], 66 + gap, 1259, 948 - gap, line)
  say(v[6], 66, 1342, 700, { size: 22, lh: 32, wt: 500, sp: -.02, col: 'rgba(255,255,255,.85)', rows: 1 })
  say('넘겨서 보기 >>>', 774, 1339, 240, { size: 26, lh: 38, wt: 900, sp: -.035, col: YELLOW, align: 'right', rows: 1 })
  box(16, 1392, 1048, 32, INK); checker(16, 1392, 1048, 16, YELLOW, INK)
}
function trend(d: StudioDoc, n: number) {
  const v = d.pages[n], s = classicSlots(d, n), kind = v[0], cover = kind === 'cover', insight = kind === 'insight'
  if (kind === 'end') return outro(YELLOW, INK, PAPER)
  if (kind === 'search') return searchCover(v, s[0], d, n)
  fade(0, 0, W, H, [[0, '#1a2c56'], [0.54, '#1a2c56'], [1, '#10111e']])
  const [t, h] = cover ? [330, 900] : kind === 'wide' ? [410, 580] : [200, 1000]
  const w = W / s.length
  s.forEach((slot, i) => { photo(slot, i * w, t, w, h); if (i) box(i * w, t, 4, h, YELLOW) })
  fade(0, 0, W, H, [[0, 'rgba(0,0,0,.5)'], [.14, 'rgba(0,0,0,.12)'], [.24, 'rgba(0,0,0,0)'], [.86, 'rgba(0,0,0,0)'], [.92, 'rgba(0,0,0,.8)'], [1, 'rgba(0,0,0,.92)']])
  save(() => { x.globalAlpha = cover ? .45 : 1; fade(32, 31, 1016, 1349, [[0, '#000'], [.19, '#000'], [.43, 'rgba(0,0,0,0)']]) })
  if (!cover) fade(32, 32, 1016, insight ? 330 : 508, [[0, 'rgba(0,0,0,.95)'], [.62, 'rgba(0,0,0,.78)'], [1, 'rgba(0,0,0,0)']])
  // 큰 숫자를 적은 장은 숫자 뒤까지 그늘을 내림
  if (kind === 'tall' && v[6]?.trim()) fade(32, 330, 1016, 450, [[0, 'rgba(0,0,0,.2)'], [.3, 'rgba(0,0,0,.6)'], [.75, 'rgba(0,0,0,.5)'], [1, 'rgba(0,0,0,0)']])
  const tall = cover ? 255 : insight ? 415 : 285, y = 1290 - tall
  glass(112, y, 856, tall)
  for (const [l, u, a, b] of [[0, 0, W, 32], [0, H - 32, W, 32], [0, 0, 32, H], [W - 32, 0, 32, H]]) box(l, u, a, b, YELLOW)
  const mono: Look = { size: 17, lh: 24, font: MONO, sp: .02, col: PAPER, rows: 2 }
  say('TREND NOW / POP-UP\nSeoul, Korea', 112, 58, 290, mono)
  say(`${d.info?.[0] ?? ''}\nTHE WEEKLY DATA`, 678, 58, 290, { ...mono, align: 'right' })
  const total = d.pages.length
  part('dots', d, n)
  logo(445, 116, 190, PAPER)
  const head = (size: number, lh: number, rows: number): Look => ({ size, lh, wt: 900, sp: -.02, col: PAPER, hotCol: YELLOW, rows })
  const list = (text: string, top: number, step: number) => (text ?? '').split('\n').filter(l => l.trim()).slice(0, 3).forEach((l, i) => say(l, 156, top + step * i, 780, { size: 30, lh: 44, wt: 700, hotWt: 900, sp: 0, col: PAPER, hotCol: YELLOW, rows: 1 }))
  const grey: Look = { size: 17, lh: 24, wt: 500, sp: 0, col: 'rgba(255,255,255,.7)', rows: 1 }
  let cap = v[5]
  if (cover) {
    save(() => { x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 14; say(v[2], 112, 204, 856, head(92, 112, 1)); say(v[3], 112, 318, 856, { size: 34, lh: 48, sp: 0, col: PAPER, rows: 1 }) })
    box(112, 379, 856, 2, 'rgba(255,255,255,.55)')
    stamp('trend', 659.4, 404, undefined, 308.6, 308.6 * art.trend.height / art.trend.width)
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
    if (v[6]?.trim()) say(v[6], 112, 440, 856, { size: 150, lh: 200, wt: 900, sp: -.03, col: YELLOW, hotCol: YELLOW, rows: 1 })
    if (v[7]?.trim()) say(v[7], 112, 648, 856, { size: 28, lh: 40, wt: 700, sp: 0, col: PAPER, hotCol: YELLOW, rows: 1 })
  }
  say(cap, 112, 1322, 640, { size: 16, lh: 23, wt: 500, sp: 0, col: PAPER, rows: 1 })
  say(`${no(n + 1)} / ${no(total)}`, 768, 1320, 200, { size: 18, lh: 26, font: MONO, sp: 0, col: PAPER, align: 'right' })
  box(32, 1375.6, 1016, 32.4, INK); checker(32, 1375.6, 1016, 14.2, YELLOW, INK)
}

/** 2026-12-26 확정 디자인의 장은 series.ts, 그 전에 만든 장은 여기 예전 모양 그대로 */
const pick = (old: Draw, next: Draw): Draw => (d, n) => (/2$/.test(d.pages[n][0]) ? next : old)(d, n)
const talk: Draw = (d, n) => (/3$/.test(d.pages[n][0]) ? interview3 : pick(interview, interview2))(d, n)
const DRAW: Partial<Record<SeriesKey, Draw>> = { interview: talk, venue: pick(venue, venue2), tour: pick(tour, tour2), trend: pick(trend, trend2), route, howto, free: () => box(0, 0, W, H, PAPER) }

/** 이 장을 요소로 나눔: 직접 편집한 장이면 적어 둔 것, 아니면 지금 디자인을 받아 적은 것. 글은 장의 글 칸과 이어 둠 */
const seen = new WeakMap<StudioDoc, (Layer[] | undefined)[]>()
export function layersOf(key: SeriesKey, doc: StudioDoc, n: number): Layer[] {
  const own = freeOf(doc, n)
  if (own) return own
  const kept = seen.get(doc) ?? []
  if (kept[n]) return kept[n]
  const full = classicPreview(key, doc), marked: StudioDoc = { ...full, info: [...(full.info ?? [])], pages: full.pages.map(p => [...p]) }
  // 같은 그림을 글 칸마다 표시를 넣어 한 번 더 받아 적어, 어느 글이 어느 칸에서 왔는지 앎
  const sign = (v: string, k: string) => (v.trim() ? v.split('\n').filter(l => l.trim()).map((_, i, all) => `\u0001a${k}${all.length > 1 ? `:${i}` : ''}\u0002`).join('\n') : v)
  for (const f of classicFields(key, { ...full, free: undefined }, n)) if (!f.options) {
    if (f.at[0] === 'info') marked.info![f.at[1]] = sign(f.value, `i${f.at[1]}`)
    else marked.pages[n][f.at[2]] = sign(f.value, String(f.at[2]))
  }
  const MARK = /\u0001(a|A)([iI]?\d+(?::\d+)?)\u0002/g, link = (_: string, a: string, k: string) => `{{${a === 'A' ? '^' : ''}${k.toLowerCase()}}}`
  const list = record(() => DRAW[key]!(full, n)), names = record(() => DRAW[key]!(marked, n)), count = doc.pages.length
  const out = refit(list.map((l, i): Layer => {
    const s = l.t === 'text' && names.length === list.length ? names[i].s ?? '' : ''
    if (!s.includes('\u0001')) return l.t === 'text' ? { ...l, s: l.s!.replace(new RegExp(`${no(n + 1)} / (${no(count)}|${no(count - 1)})$`), (_, t: string) => `{{p}} / ${t === no(count) ? '{{t}}' : '{{t1}}'}`) } : l
    // 여러 줄 칸이 통째로 들어간 글은 칸 하나로
    return { ...l, s: s.replace(/(\u0001[aA]i?\d+):0\u0002(?:\n\u0001[aA]i?\d+:\d+\u0002)+/gi, '$1\u0002').replace(MARK, link) }
  }), { w: W, h: H }, sizeOf(doc))
  // 비워 둔 칸(없으면 비움)의 글도 자리를 남겨 둠 — 직접 편집한 뒤에 적어도 나오게
  const has = boundIn(out), blank = classicFields(key, { ...full, free: undefined }, n).filter(f => !f.options && !f.value.trim())
  if (blank.length) {
    const all: StudioDoc = { ...full, info: [...(full.info ?? [])], pages: full.pages.map(p => [...p]) }
    for (const f of blank) if (f.at[0] === 'info') all.info![f.at[1]] = `\u0001ai${f.at[1]}\u0002`; else all.pages[n][f.at[2]] = `\u0001a${f.at[2]}\u0002`
    const more = record(() => DRAW[key]!(all, n)).map(l => ({ ...l, id: `b${l.id}`, g: undefined, s: l.s?.replace(MARK, link) }))
    out.push(...refit(more.filter(l => l.t === 'text' && [...boundIn([l])].some(k => !has.has(k))), { w: W, h: H }, sizeOf(doc)))
  }
  kept[n] = out
  seen.set(doc, kept)
  return out
}

/** 한 장 그리기. preview 면 빈 칸에 칸 이름을 보여 줌 · skip 은 그리지 않을 요소(글을 고치는 동안) */
export function drawClassic(key: SeriesKey, doc: StudioDoc, page: number, photos: Pictures, preview: boolean, skip?: string): HTMLCanvasElement {
  const c = document.createElement('canvas'), { w, h } = sizeOf(doc), d = preview ? classicPreview(key, doc) : doc
  c.width = w; c.height = h
  const ctx = c.getContext('2d', { alpha: false })!
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, w, h)
  const own = freeOf(doc, page) ?? (skip || h !== H ? layersOf(key, doc, page) : null)
  using(ctx, photos, doc.adjust, () => { if (own) drawLayers(own, d, page, skip); else DRAW[key]!(d, page) })
  return c
}
