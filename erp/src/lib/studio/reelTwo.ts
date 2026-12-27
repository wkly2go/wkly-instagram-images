// 질문으로 여는 릴스(지시서 form 'two' · 2026-12-24 대표 '2안만 사용해')의 시간표와 화면 그림
//  - tools/video-worker/reel/two.py 와 같은 계산 · 같은 자리 — 한쪽을 고치면 함께 고칠 것 (tests/reel-edit.test.ts 가 시간표를 견줌)
//  - 종이 결 · 찢은 가장자리 · 빙글 도는 넘김 · 로고가 깨졌다 맞춰지는 것은 완성본에서만
import { cutsOf, FPS, H, held, clip, round, split, W, chunks, wordTimes, type BlockTime, type CutTime, type ItemId, type Line, type ReelBlock, type ReelCard, type ReelPlan, type ReelStep, type Spot, type Timing } from './reelEdit.ts'
import { dressSeries, SERIES_END, shifted } from './reelSeries.ts'
import art from '../../../tools/video-worker/reel/icons.json' with { type: 'json' }

export const ICONS = art as unknown as Record<string, { name: string; art: unknown[][] }>
/** 시리즈 릴스: 질문 뒤에 커버가 나오는 1.2초와 그 끝에서 위로 올라가는 동안. tools/video-worker/reel/two.py 와 같은 값 */
export const INTRO = 36, INTRO_MOVE = 8
const LEAD = 4, REST = 3, LOGO = 40, TAIL = 10, END = 30, MID = 800, TITLE_Y = 400
const NOTE = '*이해를 돕기 위한 그래픽입니다'
export const MARK2 = { x: 465, y: 176, w: 150 }, NAME = { x: 540, y: 1022 }, SUB2 = { x: 540, y: 1192 }
/** 위쪽 제목 두 줄의 [글자, 바탕] (two.py BARS). bar 가 없는 예전 릴스는 검정 바탕 그대로 (2026-12-25 대표 '검정바탕말고') */
const LIGHT = [['#000', '#fff'], ['#000', '#ff0']] as const, DARK = [['#fff', '#000'], ['#ff0', '#000']] as const
/** 그 장면의 위쪽 제목 두 줄: 따로 적은 것이 없으면 첫 제목 */
export const topOf = (p: ReelPlan, b: ReelBlock): [string, string] => b.top ?? [p.title, p.place]
export const isTwo = (p: { form?: string }) => p.form === 'two'

// ── 시간표 (two.py timeline · cues)
export function captions(say: string): number[][][] {
  const words = say.trim().split(/\s+/).filter(Boolean), out: number[][][] = []
  let joined = false
  for (const part of chunks(say)) {
    if (joined && out[out.length - 1].length < 2) out[out.length - 1].push(part); else out.push([part])
    joined = !/[.,!?…]$/.test(words[part[part.length - 1]])
  }
  return out
}
export interface CardTime { card: ReelCard; at: number; end: number; first: number; second: number; /** 단계마다 나타나는 때 */ marks?: number[] }
/** 이름의 첫 낱말이 말에 나오는 때, 없으면 고르게 나눈 자리. 뒤 단계는 늘 앞 단계보다 뒤 (two.py marks) */
function marks(steps: ReelStep[], times: [string, number][]): number[] {
  let last = -1
  return steps.map((s, i) => {
    const key = s.label.split(/\s/)[0], room = times.length - steps.length + i
    let at = times.findIndex(([w], j) => j > last && j <= room && w.startsWith(key))
    if (at < 0) at = Math.max(last + 1, Math.min(room, Math.floor(times.length * (i + 0.5) / steps.length)))
    last = Math.min(at, times.length - 1)
    return times[last][1]
  })
}
function when(times: [string, number][], test: RegExp | null, share: number): number {
  const hit = test && times.find(([w]) => test.test(w))
  return hit ? hit[1] : times[Math.min(times.length - 1, Math.floor(times.length * share))][1]
}
function cardTime(card: ReelCard | undefined, times: [string, number][], at: number, end: number): CardTime | null {
  if (!card || !times.length) return null
  if (card.kind === 'number') return { card, at, end, first: at + 27, second: end }
  if (card.kind === 'news') return { card, at, end, first: when(times, null, 0.4), second: end }
  if (card.kind === 'turn') return { card, at, end, first: when(times, null, 0.55), second: end }
  if (card.kind === 'steps') { const m = marks(card.steps, times); return { card, at, end, first: m[0], second: m[Math.min(1, m.length - 1)], marks: m } }
  if (card.kind === 'when') return { card, at, end, first: when(times, /까지/, 0.3), second: when(times, /예약|예매/, 0.6) }
  const from = when(times, /왜/, 0), stop = times.findIndex(([w, t], i) => i < times.length - 1 && t >= from && /[.!?…]$/.test(w))
  return { card, at: from, end: stop < 0 ? end : times[stop + 1][1], first: from, second: end }
}
export function timelineTwo(plan: ReelPlan): Timing {
  const last = plan.blocks.length - 1, look = plan.look ?? {}, blocks: BlockTime[] = [], sounds: [number, string][] = [], extra: [number, string][] = []
  const logo = plan.series ? INTRO - INTRO_MOVE : LOGO // 시리즈 릴스는 로고 화면 대신 커버가 인트로로 덮는다(올라가는 동안은 다음 장면 위)
  let at = 0, turn = 0
  plan.blocks.forEach((b, i) => {
    const { seconds, words } = wordTimes(b, 6.5), lead = i ? 0 : LEAD, said = round(seconds * FPS), put = { ...look, ...b.put }
    const turns = words.slice(1).filter((_, n) => /[.!?…]$/.test(words[n][0])).map(w => w[1])
    const wants = b.shots.map(s => Math.max(0.5, s.seconds || 2)), size = lead + said + (i === last ? TAIL : REST)
    const frames = b.hold ? held(size, wants) : split(size, wants, turns.length ? lead + round(turns[0] * FPS) : 0), stop = at + frames.reduce((a, f) => a + f, 0)
    if (!i) frames[frames.length - 1] += logo
    const cuts: CutTime[] = cutsOf(plan, b, frames, at, turn)
    turn += cuts.length
    const end = stop + (i ? 0 : logo), times = words.map(([w, t]): [string, number] => [w, at + lead + round(t * FPS)]), rows = put.sub?.off || !times.length ? [] : captions(b.say)
    const says = rows.map((row, n): Line => {
      const lines = row.map(l => l.map(j => times[j][0]).join(' ').replace(/[.,]$/, ''))
      return { s: lines.join('\n'), at: n ? Math.max(at, times[row[0][0]][1] - 1) : at, end: n + 1 < rows.length ? times[rows[n + 1][0][0]][1] - 1 : Math.min(stop, at + lead + said + 4) }
    })
    const card = cardTime(b.card, times, at, stop), ask = i || plan.series ? null : plan.hook ? stop : times[times.length - 1]?.[1] ?? at
    if (plan.series && card?.card.kind === 'steps') { card.marks = [at, ...card.marks!.slice(1)]; card.first = at } // 첫 단계는 장면과 함께 나온다
    const note = b.label && !plan.series && !card && !put.note?.off ? { at: at + 3, end: stop } : null
    for (const c of cuts) if (c.shot.sound) extra.push([c.at, c.shot.sound])
    if (ask != null) sounds.push([stop + 2, 'chime'])
    else if (end > stop) sounds.push([stop, 'chime']) // 시리즈: 커버가 나올 때
    if (!b.quiet) {
      if (ask != null && ask < stop) sounds.push([ask, 'title'])
      if (card && !plan.series && ['number', 'turn', 'when', 'steps'].includes(card.card.kind)) sounds.push([Math.max(0, at - 3), 'label'])
      if (note) sounds.push([note.at, 'label'])
      if (card) { for (const m of card.marks ?? [card.first]) sounds.push([m, 'title']); if (card.second < stop && card.card.kind === 'when' && card.card.book) sounds.push([card.second, 'label']) }
    }
    blocks.push({ start: at, end, voice: at + lead, seconds, cuts, says, note, intro: null, click: null, card, ask, stop })
    at = end
  })
  const total = at + (plan.outro === false ? 0 : plan.series ? SERIES_END : END), mute = plan.look?.mute ?? []
  if (total > at) sounds.push([at - 12, 'finish'])
  return { blocks, total, sounds: [...sounds.filter(([, k]) => !mute.includes((k === 'chime' ? 'logo' : k === 'finish' ? 'end' : k) as never)), ...extra] }
}

// ── 그림
export const HAN = "'Reel Hook', 'Pretendard Studio', sans-serif", HEAD = "'Reel Title', 'Pretendard Studio', sans-serif", PLAIN = "'Reel Plain', sans-serif"
export const YELLOW = '#ffff00', WHITE = '#ffffff', BLACK = '#000000'
export type Ctx = CanvasRenderingContext2D
interface Box { id: ItemId; name: string; x: number; y: number; w: number; h: number }
const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3
export const back = (v: number) => { const t = Math.min(1, Math.max(0, v)); return 1 + 2.9 * (t - 1) ** 3 + 1.9 * (t - 1) ** 2 }
const wide = (x: Ctx, s: string, font: string) => { x.font = font; return x.measureText(s).width }
export function fitted(x: Ctx, s: string, size: number, room: number, font: (n: number) => string, low = 30) { while (size > low && wide(x, s, font(size)) > room) size -= 2; return size }
export const han = (n: number) => `${n}px ${HAN}`, head = (n: number) => `${n}px ${HEAD}`, bold = (n: number) => `700 ${n}px ${PLAIN}`
/** 글자 몸통의 가운데를 (cx, cy) 에 */
export function middle(x: Ctx, s: string, cx: number, cy: number, draw: 'fill' | 'both' = 'fill') {
  const m = x.measureText('가힣'), left = cx - x.measureText(s).width / 2, y = cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
  if (draw === 'both') x.strokeText(s, left, y)
  x.fillText(s, left, y)
}
export function at(x: Ctx, cx: number, cy: number, k: number, turn: number, show: number, draw: () => void) {
  if (k <= 0.01 || show <= 0) return
  x.save(); x.globalAlpha *= show; x.translate(cx, cy); x.rotate(-turn * Math.PI / 180); x.scale(k, k); draw(); x.restore()
}
export function big(x: Ctx, s: string, size: number, fill: string, edge: number) { x.font = han(size); x.lineJoin = 'round'; x.lineWidth = edge * 2; x.strokeStyle = BLACK; x.fillStyle = fill; middle(x, s, 0, 0, 'both') }
function plateSize(x: Ctx, s: string, font: string, px: number, py: number) { x.font = font; const m = x.measureText('가힣'); return { w: x.measureText(s).width + 2 * px, h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent + 2 * py } }
export function plate(x: Ctx, s: string, font: string, ink: string, paper: string, px: number, py: number, r = 8) {
  const b = plateSize(x, s, font, px, py)
  x.fillStyle = paper; x.beginPath(); x.roundRect(-b.w / 2, -b.h / 2, b.w, b.h, r); x.fill(); x.fillStyle = ink; middle(x, s, 0, 0)
  return b
}

function headline(x: Ctx, text: string, mark: string, room = 844) {
  const a = mark ? text.indexOf(mark) : -1, b = a + mark.length, gap = x.measureText(' ').width, rows: { w: string; on: boolean; x: number; wide: number }[][] = [[]]
  let spot = 0, left = 0
  for (const w of text.split(' ')) {
    const size = x.measureText(w).width
    if (rows[rows.length - 1].length && left + size > room) { rows.push([]); left = 0 }
    rows[rows.length - 1].push({ w, on: a >= 0 && spot < b && spot + w.length > a, x: left, wide: size })
    left += size + gap; spot += w.length + 1
  }
  return rows
}
/** 운영 시간 글에서 쉬는 요일(월=0). '월 휴관' 이나, 하루만 빠진 '화~일 11:00~19:00' 이면 월요일. '월~목 …' 은 평일 시간만 적은 것일 수 있어 쉬는 날로 보지 않는다. tools/video-worker/reel/two.py shut 과 같은 규칙 */
export function shut(hours = ''): Set<number> {
  const names = '월화수목금토일', rest = new Set([...hours.matchAll(/(?<![가-힣])([월화수목금토일])(?:요일)?\s*휴[관무점]/g)].map(m => names.indexOf(m[1]))), open = new Set<number>()
  for (const [, a, b] of hours.replace(/(?<![가-힣])[월화수목금토일](?:요일)?\s*휴[관무점]/g, '').matchAll(/(?<![가-힣])([월화수목금토일])(?:요일)?(?:\s*[~–-]\s*([월화수목금토일])(?:요일)?)?(?![가-힣])/g)) {
    const x = names.indexOf(a), y = names.indexOf(b ?? a)
    for (let n = 0; n <= (y - x + 7) % 7; n++) open.add((x + n) % 7)
  }
  if (open.size === 6) for (let d = 0; d < 7; d++) if (!open.has(d)) rest.add(d)
  return rest
}
export function weeks(open: string | undefined, until: string): { from: Date; to: Date; rows: Date[] } {
  const day = (s: string) => new Date(`${s}T00:00:00Z`), monday = (d: Date) => new Date(d.getTime() - (d.getUTCDay() + 6) % 7 * 864e5)
  const to = day(until), from = day(open || until), last = monday(to), n = Math.min(3, Math.max(2, Math.floor((last.getTime() - monday(from).getTime()) / 6048e5) + 1))
  return { from, to, rows: Array.from({ length: n }, (_, i) => new Date(last.getTime() - (n - 1 - i) * 6048e5)) }
}

function icon(x: Ctx, name: string) {
  x.save(); x.scale(1.15, 1.15); x.translate(-100, -100)
  for (const [kind, ...v] of ICONS[name].art as [string, ...unknown[]][]) {
    x.beginPath()
    if (kind === 'r') { const [a, b, c, d, r, ink] = v as [number, number, number, number, number, string]; x.fillStyle = ink; x.roundRect(a, b, c - a, d - b, r); x.fill() }
    else if (kind === 'e') { const [a, b, c, d, ink] = v as [number, number, number, number, string]; x.fillStyle = ink; x.ellipse((a + c) / 2, (b + d) / 2, (c - a) / 2, (d - b) / 2, 0, 0, Math.PI * 2); x.fill() }
    else {
      const spots = v[0] as number[]
      for (let i = 0; i < spots.length; i += 2) x.lineTo(spots[i], spots[i + 1])
      if (kind === 'p') { x.fillStyle = v[1] as string; x.fill() } else { x.lineWidth = v[1] as number; x.lineCap = 'butt'; x.strokeStyle = v[2] as string; x.stroke() }
    }
  }
  x.restore()
}
function drawSteps(x: Ctx, steps: ReelStep[], now: number, at0: number[]) {
  const three = steps.length > 2, xs = three ? [200, 540, 880] : [310, 770]
  steps.forEach((s, i) => {
    const u = now - at0[i] / FPS, cx = xs[i], on = u > 0
    if (i && on) for (let j = -1; j < 2; j++) if (ease(u / 0.3) * 3 > j + 1) { x.fillStyle = WHITE; x.beginPath(); x.arc((xs[i - 1] + cx) / 2 + j * 20, MID, 6, 0, Math.PI * 2); x.fill() }
    at(x, cx, MID - 180, 1 + 0.25 * Math.max(0, 1 - Math.abs(u) / 0.15), 0, 1, () => plate(x, String(i + 1), han(46), on ? WHITE : '#c8beeb', on ? BLACK : '#6048aa', 22, 10, 30))
    if (!on) return
    at(x, cx, MID + (1 - ease(u / 0.3)) * 120, back(u / 0.34), 3 * Math.sin(Math.floor(now * 12) / 2.4 + i), 1, () => (s.icon && ICONS[s.icon] ? icon(x, s.icon) : big(x, String(i + 1), 190, YELLOW, 9)))
    at(x, cx, MID + 172, back((u - 0.12) / 0.3), [-2, 1, 2][i], 1, () => plate(x, s.label, han(fitted(x, s.label, 54, three ? 270 : 380, han)), BLACK, YELLOW, 18, 12))
  })
}

function drawCard(x: Ctx, c: ReelCard, t: number, first: number, second: number) {
  if (c.kind === 'number') {
    const value = c.value || '0', unit = c.unit ?? '', whole = value.replace(/,/g, '')
    if (c.name) at(x, 540, MID - 170 + 20 * (1 - ease(t / 0.3)), 1, 0, ease(t / 0.3), () => plate(x, c.name!, bold(40), WHITE, 'rgba(0,0,0,.82)', 20, 14))
    const size = fitted(x, value, 210, 860 - 90 * unit.length, han), w = wide(x, value, han(size)), small = Math.round(size * 0.44), more = unit ? wide(x, unit, han(small)) + 14 : 0, left = 540 - (w + more) / 2
    at(x, left + w / 2, MID, 1 + 0.12 * Math.max(0, 1 - Math.abs(first) / 0.12), 0, 1, () => big(x, /^\d+$/.test(whole) ? Math.round(Number(whole) * ease(t / 0.9)).toLocaleString('en-US') : value, size, YELLOW, 8))
    if (unit) at(x, left + w + more / 2 + 8, MID + size * 0.2, 1, 0, ease((t - 0.1) / 0.3), () => big(x, unit, small, YELLOW, 6))
  } else if (c.kind === 'news') {
    const show = ease(t / 0.3), up = 40 * (1 - ease(t / 0.35))
    let size = 62
    for (x.font = head(size); size > 40 && headline(x, c.head, c.mark ?? '').length > 3; x.font = head(size)) size -= 4
    const rows = headline(x, c.head, c.mark ?? ''), line = size * 1.55
    let y = MID - line * (rows.length - 1) / 2 + 40 + up, done = 0
    const top = y - line / 2 - 60, b = plateSize(x, c.press || '매체', bold(34), 16, 10)
    x.save(); x.globalAlpha *= show
    at(x, 118 + b.w / 2, top, 1, 0, 1, () => plate(x, c.press || '매체', bold(34), BLACK, WHITE, 16, 10, 4))
    if (c.date) { x.font = `400 30px ${PLAIN}`; x.fillStyle = '#e1e1e1'; middle(x, c.date, 118 + b.w + 20 + x.measureText(c.date).width / 2, top) }
    for (const row of rows) {
      const hot = row.filter(w => w.on), tail = hot[hot.length - 1], x0 = hot.length ? 118 + hot[0].x - 8 : 0
      const e = hot.length ? (tail.x + tail.wide - hot[0].x + 16) * ease((first - done++ * 0.38) / 0.42) : 0
      if (e > 6) { x.fillStyle = YELLOW; x.fillRect(x0, y - size * 0.7, e, size * 1.36) }
      x.font = head(size)
      for (const w of row) {
        x.fillStyle = WHITE; middle(x, w.w, 118 + w.x + w.wide / 2, y)
        if (w.on && e > 0) { x.save(); x.beginPath(); x.rect(x0, y - size, e, size * 2); x.clip(); x.fillStyle = BLACK; middle(x, w.w, 118 + w.x + w.wide / 2, y); x.restore() }
      }
      y += line
    }
    x.fillStyle = '#969696'; x.fillRect(118, y - line / 2 + 15, 844 * ease(t / 0.7), 2); x.restore()
  } else if (c.kind === 'why') at(x, 540, MID, back(t / 0.35), 4 * Math.sin(Math.floor(t * 12) / 2), 1, () => big(x, '왜?', 250, YELLOW, 10))
  else if (c.kind === 'turn') {
    for (const [cx, color, ink, sheet, s, when] of [[292, '#262e5c', WHITE, BLACK, c.from, t], [788, '#96c434', BLACK, YELLOW, c.to, first]] as const) {
      const lean = cx < 540 ? -2 : 2, p = ease((t - (cx < 540 ? 0 : 0.12)) / 0.3)
      at(x, cx, MID + (1 - p) * 560, 1, lean, 1, () => { x.fillStyle = '#f6f6f6'; x.fillRect(-200, -210, 400, 420); x.fillStyle = color; x.fillRect(-191, -201, 382, 402) })
      at(x, cx, MID, back((when - 0.15) / 0.32), lean * 1.5, 1, () => plate(x, s, han(fitted(x, s, 84, 310, han)), ink, sheet, 24, 16))
    }
    const go = ease(first / 0.35)
    if (go > 0) for (const [color, w] of [[WHITE, 34], ['#eb3c32', 18]] as const) {
      const end = 470 + 140 * go, tip = 140 * go * 0.42
      x.strokeStyle = color; x.lineWidth = w; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(470, MID); x.lineTo(end, MID); x.moveTo(end - tip, MID - tip); x.lineTo(end, MID); x.lineTo(end - tip, MID + tip); x.stroke()
    }
  } else if (c.kind === 'when' && /^\d{4}-\d\d-\d\d$/.test(c.until)) {
    const w = weeks(c.open, c.until), high = 130 + 84 * w.rows.length, y0 = MID - (high + 70) / 2, drop = (1 - ease(t / 0.3)) * 700, off = shut(c.hours)
    x.fillStyle = '#faf8f0'; x.fillRect(90, y0 - drop, 900, high)
    at(x, 540, y0 + 56, back((t - 0.12) / 0.3), 0, 1, () => { x.font = han(60); x.fillStyle = BLACK; middle(x, `${w.to.getUTCMonth() + 1}월 ${w.to.getUTCDate()}일까지`, 0, 0) })
    w.rows.forEach((monday, r) => { for (let d = 0; d < 7; d++) {
      const day = new Date(monday.getTime() + d * 864e5), cx = 186 + d * 118, cy = y0 + 138 + r * 84, on = day >= w.from && day <= w.to && !off.has(d), lit = day.getTime() === w.to.getTime() && first > 0
      at(x, cx, cy, back((t - 0.22 - (r * 7 + d) * 0.02) / 0.25) * (1 + (lit ? 0.24 * ease(first / 0.2) : 0)), 0, 1, () => plate(x, String(day.getUTCDate()), han(46), on ? BLACK : '#aaaaaa', on ? YELLOW : '#e8e6de', 20, 10, 10))
      if (lit) { x.strokeStyle = '#eb2828'; x.lineWidth = 7; x.beginPath(); x.ellipse(cx, cy, 58, 50, -0.14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ease((first - 0.1) / 0.35)); x.stroke() }
    } })
    const y = y0 + high + 34
    if (c.hours) at(x, c.book ? 300 : 540, y, back((first - 0.3) / 0.3), -1.5, 1, () => plate(x, c.hours!, han(fitted(x, c.hours!, 46, c.book ? 420 : 860, han)), WHITE, BLACK, 22, 12))
    if (c.book && second > 0) at(x, c.hours ? 776 : 540, y, back(second / 0.3), 1.5, 1, () => plate(x, c.book!, han(fitted(x, c.book!, 46, c.hours ? 420 : 860, han)), BLACK, YELLOW, 22, 12))
  }
}

const DIM: Partial<Record<ReelCard['kind'], number>> = { number: 0.33, news: 0.48, why: 0.36 }
const SHEET: Partial<Record<ReelCard['kind'], string>> = { turn: '#ece8de', when: '#4860e2', steps: '#8062d6' }

/** 사람이 더 넣은 글 */
function moreTexts(x: Ctx, plan: ReelPlan, t: Timing, n: number, f: number, items: Box[]) {
  const time = t.blocks[n], b = plan.blocks[n], stop = time.stop ?? time.end
  b.texts?.forEach((s, i) => {
    if (!s.s.trim() || f >= stop) return
    const size = fitted(x, s.s, Math.round(60 * (s.k || 1)), W - 40 - s.x, head, 28), w = wide(x, s.s, head(size))
    x.save(); x.globalAlpha = Math.min(1, (f - time.start + 1) / 9); soft(x); x.fillStyle = WHITE; middle(x, s.s, s.x + 26 + w / 2, s.y + size * 0.65); x.restore()
    items.push({ id: `text${i}`, name: '더한 글', x: s.x + 26, y: s.y, w, h: size * 1.3 })
  })
}
/** 촬영 화면은 이미 그려져 있다. 그 위에 이 릴스의 모든 것을 얹고, 고를 수 있는 것의 자리를 돌려준다. mark: 로고 도형 그리기 */
export function dressTwo(x: Ctx, plan: ReelPlan, t: Timing, n: number, f: number, mark: (left: number, top: number, width: number) => void): Box[] {
  if (plan.series) return dressSeries(x, plan, t, n, f, mark, c => {
    const now = t.blocks[n].card!, since = (from: number) => (f - from) / FPS
    x.fillStyle = SHEET[c.kind] ?? `rgba(0,0,0,${DIM[c.kind]! * (c.kind === 'why' ? ease(since(now.at) / 0.15) : 1)})`; x.fillRect(0, 0, W, H)
    shifted(x, () => drawCard(x, c, since(now.at), since(now.first), since(now.second)))
  }, items => moreTexts(x, plan, t, n, f, items))
  const time = t.blocks[n], b = plan.blocks[n], look = plan.look ?? {}, items: Box[] = [], sec = (from: number) => (f - from) / FPS
  const card = time.card && time.card.at <= f && f < time.card.end ? time.card : null
  if (card) {
    const kind = card.card.kind
    x.fillStyle = SHEET[kind] ?? `rgba(0,0,0,${DIM[kind]! * (kind === 'why' ? ease(sec(card.at) / 0.15) : 1)})`; x.fillRect(0, 0, W, H)
    if (card.card.kind === 'steps') drawSteps(x, card.card.steps, f / FPS, card.marks!)
    else drawCard(x, card.card, sec(card.at), sec(card.first), sec(card.second))
  }
  const stop = time.stop ?? time.end
  if (time.ask != null) {
    if (f >= stop) {
      const p = sec(stop)
      x.fillStyle = `rgba(14,18,44,${0.93 * ease(p / 0.22)})`; x.fillRect(0, 0, W, H)
      const go = clip((p - 0.15) / 0.5, 0, 1), w = 520 * (1 + 0.04 * p)
      if (go > 0) { x.save(); x.globalAlpha = Math.min(1, go * 1.6); x.fillStyle = `rgb(255,255,${Math.round(255 * go)})`; mark(540 - w / 2, MID - w * 101.03 / 640, w); x.restore() }
    } else if (f >= time.ask) at(x, 540, MID, back(sec(time.ask) / 0.34), 6 * Math.sin(Math.floor(sec(time.ask) * 12) / 2), 1, () => big(x, '?', 300, YELLOW, 10))
  }
  const g = x.createLinearGradient(0, 0, 0, H)
  for (const [y, k] of [[0, 0.08], [380, 0.08], [560, 0], [1030, 0], [1120, 0.2], [1330, 0.2], [1460, 0], [H, 0]]) g.addColorStop(y / H, `rgba(0,0,0,${k})`)
  x.fillStyle = g; x.fillRect(0, 0, W, H)

  const logo = look.logo ?? {}
  if (!logo.off) {
    const w = MARK2.w * (logo.k || 1), lx = logo.x ?? MARK2.x, ly = logo.y ?? MARK2.y
    x.fillStyle = WHITE; mark(lx, ly, w); items.push({ id: 'logo', name: '로고', x: lx, y: ly, w, h: w * 101.03 / 320 })
  }
  const top = topOf(plan, b), bar = plan.bar === 'light' ? LIGHT : DARK, pop = b.top ? 0.85 + 0.15 * back(sec(time.start) / 0.25) : 1
  for (const [s, ink, paper, y] of [[top[0], ...bar[0], TITLE_Y - 63 * pop], [top[1], ...bar[1], TITLE_Y + 63 * pop]] as const) if (s.trim()) at(x, 540, y, pop, 0, 1, () => plate(x, s, han(fitted(x, s, 98, 940, han)), ink, paper, 20, 12, 10))
  if (time.note && time.note.at <= f && f < time.note.end) {
    const spot: Spot = b.put?.note ?? look.note ?? {}, about = b.about ?? '', k = spot.k || 1
    let s = 1
    const size = () => [Math.round(60 * s * k), Math.round(40 * s * k)]
    while (s > 0.5 && wide(x, b.label, han(size()[0])) + 44 + (about ? wide(x, about, bold(size()[1])) + 50 : 0) > 1000) s -= 0.04
    const [p, q] = size(), one = plateSize(x, b.label, han(p), 22, 14), two = about ? plateSize(x, about, bold(q), 20, 18) : { w: 0, h: 0 }, full = one.w + (about ? two.w + 10 : 0), left = (spot.x ?? NAME.x) - full / 2, y = spot.y ?? NAME.y
    at(x, left + one.w / 2, y, back(sec(time.note.at) / 0.3), 0, 1, () => plate(x, b.label, han(p), BLACK, YELLOW, 22, 14))
    if (about) at(x, left + full - two.w / 2, y, back((sec(time.note.at) - 0.18) / 0.3), 0, 1, () => plate(x, about, bold(q), WHITE, BLACK, 20, 18))
    items.push({ id: 'note', name: '이름표', x: left, y: y - one.h / 2, w: full, h: one.h })
  }
  moreTexts(x, plan, t, n, f, items)
  const said = time.says.find(s => s.at <= f && f < s.end)
  if (said) {
    const spot: Spot = b.put?.sub ?? look.sub ?? {}, rows = said.s.split('\n'), cx = spot.x ?? SUB2.x, cy = spot.y ?? SUB2.y
    const size = Math.min(...rows.map(r => fitted(x, r, Math.round(58 * (spot.k || 1)), 960, head, 34))), line = Math.round(size * 1.24), w = Math.max(...rows.map(r => wide(x, r, head(size))))
    x.save(); soft(x); x.fillStyle = WHITE; x.font = head(size)
    rows.forEach((r, i) => middle(x, r, cx, cy - line * (rows.length - 1 - i)))
    const source = b.source || (card?.card.kind === 'steps' ? NOTE : '')
    if (source) { x.font = `400 30px ${PLAIN}`; x.fillStyle = '#e1e1e1'; middle(x, source, cx, cy + size * 0.5 + 26) }
    x.restore()
    items.push({ id: 'sub', name: '자막', x: cx - w / 2, y: cy - line * (rows.length - 1) - size * 0.65, w, h: line * (rows.length - 1) + size * 1.3 })
  }
  return items
}
export function soft(x: Ctx) { x.shadowColor = 'rgba(0,0,0,.8)'; x.shadowBlur = 14 * x.getTransform().a }
