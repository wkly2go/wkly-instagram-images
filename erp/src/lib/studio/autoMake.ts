// 자료를 카드로 바꾸는 규칙 (2026-12-26 '완전 자동화' · 서버 함수 auto-make 와 시험이 같이 씀 · 여기서는 계산만, 통신 없음)
//  - 자료에 있는 말만 옮긴다. 없는 칸은 지어내지 않고 비워 두며, 무엇이 모자라는지는 model.ts missing 과 wait 로 알린다
//  - 남의 사진(팝업 키비주얼)은 허락을 받은 것(permits)만 쓴다. 인터뷰의 3번 · 10번 답은 어디에도 넣지 않는다
import { classicDoc, HOURS, LEVELS } from './classicModel.ts'
import type { StudioDoc } from './model.ts'
import { PUBLIC_ASK, type Source } from './interviewArticle.ts'

/** 사진 자리에 넣을 것: 주소이거나 회사 드라이브 파일 */
export interface Pic { url?: string; drive?: string; name: string }
export interface Made { doc: StudioDoc; pics: Record<string, Pic>; title: string; /** 이 콘텐츠에 쓴 자료의 번호 (다음에 되풀이하지 않게) */ used: string[]; /** 사람이나 다른 자료를 기다리는 까닭 */ wait: string[] }
export interface Popup { slug: string; title: string; region: string; start: string; end: string; hours: string | null; address: string | null; venue: string | null; image: string | null; instagram: string | null; lat?: number | null; lng?: number | null }
export interface Space { idx: number; title: string; summary: string; images: string[]; points: string[]; apply: string[] }
export interface Item { idx: number; title: string; summary: string; cat: string; images: string[] }
export interface Congest { at: string; areas: { a: string; r?: string; f: { h: string; l: number }[] }[] }

const EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const date = (s: string) => new Date(`${s}T00:00:00Z`)
const md = (s: string) => `${date(s).getUTCMonth() + 1}월 ${date(s).getUTCDate()}일`
const two = (n: number) => String(n).padStart(2, '0')
/** '1월 1주차': 그 날짜가 든 달의 몇째 이레인지 */
export const weekName = (day: string) => `${date(day).getUTCMonth() + 1}월 ${Math.ceil(date(day).getUTCDate() / 7)}주차`
const span = (a: string, b: string) => `${a.slice(2).replaceAll('-', '.')} - ${(a.slice(0, 4) === b.slice(0, 4) ? b.slice(5) : b.slice(2)).replaceAll('-', '.')}`
const plain = (s: string) => s.replace(/&middot;/g, '·').replace(/&times;/g, '×').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()
/** 이름만: '브랜드 팝업 - 부제 @장소' 에서 부제와 장소를 뺌 */
export const popupName = (t: string) => plain(t).replace(/\s*@.*$/, '').replace(/\s+[-–|:]\s+.*$/, '').trim()
/** 넘치면 빈칸에서 끊음. 끊을 곳이 없으면 비움 */
export function fit(s: string, max: number): string {
  const t = plain(s)
  if (t.length <= max) return t
  const at = t.lastIndexOf(' ', max)
  return at > max * .5 ? t.slice(0, at).replace(/[,·]$/, '').trim() : ''
}
const handle = (u: string | null) => { const m = /instagram\.com\/([A-Za-z0-9._]+)/.exec(u ?? ''); return m ? `@${m[1]}` : '' }
const set = (d: StudioDoc, n: number, ...v: string[]) => { d.pages[n] = [d.pages[n][0], d.pages[n][1], ...v, ...d.pages[n].slice(2 + v.length)] }
const reps = (k: string, n: number) => Array<string>(n).fill(k)

// ── 팝업순례
/** 지도 원본 그림의 기준점과 1m 의 길이(px). 이름이 정해진 곳은 좌표 대신 그 자리 */
const MAPS: Record<string, { x: number; y: number; lat: number; lng: number; k: number; cut: number; known: [RegExp, number, number][] }> = {
  성수: { x: 486, y: 241, lat: 37.5446, lng: 127.056, k: .99, cut: 43, known: [] },
  여의도: { x: 507, y: 434, lat: 37.5259, lng: 126.9285, k: .97, cut: 86, known: [[/더\s?현대/, 480, 400], [/IFC/i, 258, 498], [/페어몬트|파크원/, 540, 600]] },
  홍대: { x: 743, y: 223, lat: 37.5577, lng: 126.9265, k: 1.75, cut: 43, known: [[/AK\s?(플라자|PLAZA|&)/i, 743, 250]] },
}
/** 지도 안 0~1. 지도 밖이거나 자리를 모르면 null */
export function pinAt(region: string, p: Popup): [number, number] | null {
  const m = MAPS[region]
  if (!m) return null
  const hit = m.known.find(([re]) => re.test(`${p.venue ?? ''} ${p.address ?? ''}`))
  const at = hit ? [hit[1], hit[2]] : p.lat && p.lng ? [m.x + (p.lng - m.lng) * 88300 * m.k, m.y - (p.lat - m.lat) * 111000 * m.k] : null
  if (!at) return null
  const u = (at[0] - m.cut) / 846, v = at[1] / 873
  return u > .03 && u < .97 && v > .03 && v < .86 ? [u, v] : null
}
/** 같은 건물의 핀이 겹치지 않게 옆으로 벌림 */
export function spread(list: ([number, number] | null)[]): ([number, number] | null)[] {
  const put: [number, number][] = []
  return list.map(p => {
    if (!p) return null
    let q = p
    for (let i = 1; i < 40 && put.some(o => Math.hypot((o[0] - q[0]) * 926, (o[1] - q[1]) * 956) < 44); i++) { const r = .05 * Math.ceil(i / 6), a = i * Math.PI / 3; q = [Math.min(.97, Math.max(.03, p[0] + r * Math.cos(a))), Math.min(.84, Math.max(.03, p[1] + r * Math.sin(a)))] }
    put.push(q)
    return q
  })
}
const AREA: Record<string, RegExp> = { 성수: /성수카페거리/, 여의도: /^여의도$/, 홍대: /홍대 관광특구/ }
/** 게시하는 날 아침(09시대)에 받은 앞으로 12시간 예보만 10~21시와 맞음 */
export function crowdRow(region: string, day: string, c: Congest | null): string[] | null {
  if (!c || c.at.slice(0, 10) !== day) return null
  const area = c.areas.find(a => AREA[region]?.test(a.a)), at = (h: number) => area?.f.find(x => Number(x.h) === h)?.l
  const levels = HOURS.map(h => LEVELS[(at(h) ?? 0) - 1] ?? '')
  if (!area || levels.some(l => !l)) return null
  const worst = Math.max(...HOURS.map(h => at(h)!)), busy = HOURS.filter(h => at(h) === worst), d = date(day)
  const calm = worst === 1 || busy.length === HOURS.length
  return [`${area.a} · 10~21시 예보`, `${two(d.getUTCFullYear() % 100)}. ${two(d.getUTCMonth() + 1)}. ${two(d.getUTCDate())}. ${EN[d.getUTCDay()]}`, c.at.slice(11, 16), ...levels,
    '날씨와 행사에 따라 달라질 수 있어요', calm ? `온종일 ${LEVELS[worst - 1]}` : `${busy[0]}시부터 ${LEVELS[worst - 1]}`, '자료: 서울 실시간 도시데이터']
}
export function makeTour(region: string, day: string, popups: Popup[], permits: string[], congest: Congest | null): Made {
  const live = popups.filter(p => p.region.startsWith(region) && p.start <= day && p.end >= day && p.image && p.address)
  const ok = live.filter(p => permits.includes(p.slug)).map(p => ({ p, at: pinAt(region, p) })).filter(x => x.at || !(x.p.lat && x.p.lng))
    .sort((a, b) => Number(!!b.at) - Number(!!a.at) || a.p.end.localeCompare(b.p.end)).slice(0, 7)
  const doc = classicDoc('tour', day, ['map2', 'crowd2', ...reps('popup2', Math.max(3, ok.length)), 'end2']), pics: Record<string, Pic> = {}, wait: string[] = []
  set(doc, 0, region, weekName(day))
  const crowd = crowdRow(region, day, congest)
  if (crowd) set(doc, 1, ...crowd)
  else wait.push('혼잡도는 올리는 날 아침 9시대에 채워집니다')
  const pins = spread(ok.map(x => x.at))
  ok.forEach(({ p }, i) => {
    const n = i + 2, slot = doc.pages[n][1], name = popupName(p.title)
    set(doc, n, name, span(p.start, p.end), plain(p.venue || p.address!), handle(p.instagram), fit(name.replace(/\s*팝업(스토어)?$/, ''), 12) || name)
    pics[slot] = { url: p.image!, name: `${p.slug}.jpg` }
    if (pins[i]) doc.adjust[`pin:${slot}`] = [1, ...pins[i]!]
  })
  if (ok.length < 3) wait.push(`이미지 사용 허락 ${ok.length}곳 (3곳부터 만듦, 후보 ${live.length}곳)`)
  if (ok.some((_, i) => !pins[i])) wait.push('지도 자리를 찾는 중')
  doc.lead = `${weekName(day)} ${region}에서 볼 수 있는 팝업 ${ok.length}곳입니다.`
  return { doc, pics, title: `팝업순례 ${region} ${weekName(day)}`, used: ok.map(x => x.p.slug), wait }
}

// ── WHAT'S ROUTE: 한 동네를 걷는 팝업순례 코스와 맛집 한 곳 (2026-12-26 대표 '성수와 홍대 팝업 순례를 하는 코스로 · 순례중간에 맛집 한곳에서 음식 먹고 소개')
//  - 맛집은 자료가 없다. 다녀온 사람이 가게 이름 · 먹은 음식 · 사진을 적을 때까지 비워 두고, AI 나 검색으로 채우지 않는다
/** 다 들르는 가장 짧은 차례 (다섯 곳까지) */
export function walk<T extends { at: [number, number] }>(list: T[]): T[] {
  const far = (a: T, b: T) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1])
  let best = list, low = Infinity
  const go = (done: T[], rest: T[], sum: number) => {
    if (sum >= low) return
    if (!rest.length) { best = done; low = sum; return }
    rest.forEach((x, i) => go([...done, x], rest.filter((_, k) => k !== i), sum + (done.length ? far(done[done.length - 1], x) : 0)))
  }
  go([], list, 0)
  return best
}
const COUNT = ['', '한', '두', '세', '네']
export function makeRoute(region: string, day: string, popups: Popup[], permits: string[]): Made {
  const live = popups.filter(p => p.region.startsWith(region) && p.start <= day && p.end > day && p.image && p.venue && p.hours && permits.includes(p.slug))
  const known = live.flatMap(p => { const at = pinAt(region, p); return at ? [{ p, at }] : [] }).sort((a, b) => a.p.end.localeCompare(b.p.end)).slice(0, 4)
  const list = walk(known).map(x => x.p), n = Math.max(3, list.length), half = Math.ceil(n / 2)
  const doc = classicDoc('route', day, ['cover', 'course', ...reps('place', half), 'meal', ...reps('place', n - half), 'end']), pics: Record<string, Pic> = {}
  const wait = ['맛집 한 곳의 이름과 먹은 음식, 사진을 넣어 주세요']
  if (list.length < 3) wait.unshift(`${region}에서 허락받고 자리를 아는 팝업 ${list.length}곳 (3곳부터 만듦)`)
  if (list.length) {
    const short = (p: Popup) => { const s = popupName(p.title).replace(/\s*팝업(스토어)?$/, ''); return fit(s, 11) || s }, stop = <T,>(rows: T[], meal: T) => [...rows.slice(0, half), meal, ...rows.slice(half)]
    set(doc, 0, `${region} 팝업순례 코스`, `팝업 ${COUNT[list.length]} 곳과 맛집 한 곳`, `${region} 한 바퀴`, `${short(list[0])}에서 시작해\n${short(list[list.length - 1])}에서 끝나요`, String(list.length))
    set(doc, 1, '이 순서로', '걸어요', stop(list.map(short), '맛집').join('\n'), stop(list.map(p => `${date(p.end).getUTCMonth() + 1}/${date(p.end).getUTCDate()}까지`), '밥 먹기').join('\n'))
    const pic = (page: number, p: Popup) => { pics[doc.pages[page][1]] = { url: p.image!, name: `${p.slug}.jpg` } }
    pic(0, list[0]); pic(1, list[list.length - 1])
    list.forEach((p, i) => { const page = i + 2 + Number(i >= half); set(doc, page, popupName(p.title), `${md(p.end)}까지`, [plain(p.venue!), `**${fit(p.hours!, 24) || plain(p.hours!).slice(0, 24)}**`, fit(p.address ?? '', 24)].filter(Boolean).join('\n')); pic(page, p) })
  }
  return { doc, pics, title: `WHAT’S ROUTE ${region} ${md(day)}`, used: list.map(p => p.slug), wait }
}

// ── WHAT'S VENUE: 새 공간 한 곳
/** 홈페이지 공간 글의 '▪ 이름: 내용' 줄 */
export function spaceFacts(summary: string): { where: string; floor: string; size: string; traits: string[] } {
  const s = plain(summary.replace(/\[[a-z0-9]+\].*$/i, '')), cut = (re: RegExp) => { const m = re.exec(s); return m ? s.slice(m.index + m[0].length).split('▪')[0].replace(/^[\s:·]+/, '').trim() : '' }
  const parts = (v: string) => v.split(/\s*·\s*/).map(x => x.trim()).filter(Boolean)
  const drop = (v: string) => v.replace(/^(대관\s*층|공간\s*평수)\s*:?\s*/, '')
  const traits = parts(cut(/공간\s*특이\s*사항\s*:?/)).map(x => x.split(/(?<=[가-힣])\.\s/)[0].trim())
  return { where: parts(cut(/위치\s*:/)).slice(0, 2).join(', '), floor: drop(parts(cut(/대관층\s*\/\s*총\s*층\s*:?/)).join(', ')), size: parts(cut(/공간\s*평수\s*:?/)).slice(0, 2).join(', '), traits: traits.filter(x => x.length <= 26).slice(0, 5) }
}
const ending = (s: string) => plain(s).replace(/\.$/, '')
export function makeVenue(day: string, spaces: Space[], used: string[]): Made {
  const got = spaces.filter(s => !used.includes(String(s.idx)) && s.images.length).map(s => ({ s, f: spaceFacts(s.summary) })).filter(({ f }) => f.where && f.size && f.traits.length > 1).sort((a, b) => Math.min(4, b.s.images.length) - Math.min(4, a.s.images.length) || b.s.idx - a.s.idx)[0]
  if (!got) return { doc: classicDoc('venue', day, ['cover2', ...reps('spec2', 3), 'end2']), pics: {}, title: `WHAT’S VENUE ${md(day)}`, used: [], wait: ['정보와 사진을 갖춘 새 공간 글을 기다립니다'] }
  const { s, f } = got, name = plain(s.title), pics: Record<string, Pic> = {}
  const pages: [string, string, [string, string][]][] = [['어디에 있고', '얼마나 넓은지', ([['위치', fit(f.where, 27)], ['층', fit(f.floor, 27)], ['넓이', fit(f.size, 27)]] as [string, string][]).filter(x => x[1])], ['직접 가서', '확인할 것', f.traits.map((x, i) => [String(i + 1), x])]]
  const tips = s.apply.map(x => fit(ending(x).split(/(?:을|를|이라면|다면|려면)\s/)[0], 26)).filter(x => x.length > 5)
  if (tips.length > 1) pages.push(['어떤 팝업에', '맞을까', tips.slice(0, 3).map((x, i) => [String(i + 1), x])])
  const doc = classicDoc('venue', day, ['cover2', ...pages.map(() => 'spec2'), 'end2']), area = /약\s*([\d.]+)평/.exec(f.size)
  set(doc, 0, area ? `약 ${area[1]}평` : '', '새로 소개하는 공간', name, `${fit(f.where, 26) || f.where.slice(0, 26)}\n**${f.traits[0]}**`)
  pages.forEach(([a, b, rows], i) => set(doc, i + 1, a, b, rows.map(r => r[0]).join('\n'), rows.map(r => r[1]).join('\n')))
  ;[0, ...pages.map((_, i) => i + 1)].forEach(n => { const u = s.images[n]; if (u) pics[doc.pages[n][1]] = { url: u, name: `space-${s.idx}-${n + 1}.jpg` } })
  const short = pages.length + 1 - s.images.length
  return { doc, pics, title: `WHAT’S VENUE ${name}`.slice(0, 80), used: [String(s.idx)], wait: short > 0 ? [`공간 사진 ${short}장이 더 필요합니다`] : [] }
}

// ── WHAT'S INTERVIEW: 답변 원문 그대로
/** 카드의 첫 줄은 질문의 주제만 적음. 답에 없는 말을 만들지 않음 */
const THEME: [string, string, string][] = [['Q1', '왜 이곳에', '열었을까'], ['Q4', '공간에서', '가장 신경 쓴 것'], ['Q7', '무엇을', '해 볼 수 있을까'], ['Q9', '준비하며', '어려웠던 점']]
const sentences = (s: string) => s.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean)
/** 낱말 사이에서 두 줄로 */
function halve(s: string): string { const w = s.split(' '); let a = '', i = 0; while (i < w.length - 1 && `${a} ${w[i]}`.trim().length <= s.length / 2 + 1) a = `${a} ${w[i++]}`.trim(); return a ? `${a}\n${w.slice(i).join(' ')}` : s }
/** 원문을 문장 끝에서만 줄임 */
export function trim(s: string, max: number): string { let out = ''; for (const p of s.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) { let row = ''; for (const x of sentences(p)) { if ((out + row + x).length + 3 > max) break; row = `${row} ${x}`.trim() } if (!row) break; out = [out, row].filter(Boolean).join('\n\n'); if (row.length < p.replace(/\s+/g, ' ').trim().length) break } return out }
export interface Talk extends Source { id: string; image_use: string | null; photos: Pic[] }
export function makeInterview(day: string, talks: Talk[], used: string[]): Made {
  const ask = Object.keys(PUBLIC_ASK), has = (t: Talk) => ask.filter(q => t.answers?.[q]?.trim())
  const t = talks.filter(x => !used.includes(x.id) && has(x).length >= 4).sort((a, b) => Number(/^가능/.test(b.image_use ?? '')) - Number(/^가능/.test(a.image_use ?? '')) || b.photos.length - a.photos.length)[0]
  if (!t) return { doc: classicDoc('interview', day), pics: {}, title: `WHAT’S INTERVIEW ${md(day)}`, used: [], wait: ['답변이 온 브랜드를 기다립니다'] }
  const qs = has(t), a = (q: string) => t.answers![q].trim(), themes = THEME.filter(([q]) => qs.includes(q)), pairs: string[][] = []
  for (let i = 0; i < qs.length; i += 2) pairs.push(qs.slice(i, i + 2))
  const doc = classicDoc('interview', day, ['cover2', ...reps('photo2', themes.length), ...reps('qa2', pairs.length), 'end2']), pics: Record<string, Pic> = {}, wait: string[] = []
  const line = qs.flatMap(q => sentences(a(q))).filter(x => x.length >= 18 && x.length <= 44).at(0) ?? ''
  set(doc, 0, '', '', t.brand, plain(t.event_name || t.brand), line ? `**${halve(`“${line.replace(/\.$/, '')}”`).replace('\n', '**\n**')}**` : '')
  themes.forEach(([q, x, y], i) => { const s = sentences(a(q)).find(v => v.length <= 78); set(doc, i + 1, x, y, s ?? '') })
  pairs.forEach((p, i) => set(doc, i + 1 + themes.length, ...[0, 1].flatMap(k => (p[k] ? [PUBLIC_ASK[p[k]], trim(a(p[k]), p.length > 1 ? 330 : 700)] : ['', '']))))
  doc.info = ['', '', t.brand, doc.info!.at(-1)!]
  const may = /^가능/.test(t.image_use ?? ''), need = themes.length + 1
  if (may) t.photos.slice(0, need).forEach((p, i) => { pics[doc.pages[i][1]] = p })
  if (!may) wait.push('브랜드의 이미지 사용 허락을 확인해 주세요')
  else if (t.photos.length < need) wait.push(`메일로 받은 사진 ${need - t.photos.length}장이 더 필요합니다`)
  return { doc, pics, title: `WHAT’S INTERVIEW ${t.brand}`.slice(0, 80), used: [t.id], wait }
}

// ── HOW TO: 우리가 찍은 팝업 아이템 네 곳. 글은 AI 가 사진과 아이템 글만 보고 씀
export const HOWTO: Record<string, { cats: string[]; ko: string; cover: string }> = {
  PLAY: { cats: ['이벤트존'], ko: '참여 코너', cover: '참여 코너,\n어떻게 만들까' },
  'PHOTO ZONE': { cats: ['포토스팟'], ko: '포토존', cover: '포토존,\n어떻게 만들까' },
  ENTRANCE: { cats: ['외부파사드', '사인물'], ko: '입구', cover: '입구와 간판,\n어떻게 만들까' },
  DISPLAY: { cats: ['VMD'], ko: '진열', cover: '진열,\n어떻게 할까' },
}
export const HOWTO_N = 4
export interface HowtoWords { foot: string; cover: { labels: string[]; spots: number[][] }; corners: { title: string; lines: string[]; spots: number[][] }[] }
export function pickItems(form: string, items: Item[], used: string[]): Item[] {
  const h = HOWTO[form], seen = new Set<string>()
  return items.filter(i => h?.cats.includes(i.cat) && i.images.length && !used.includes(String(i.idx))).sort((a, b) => b.idx - a.idx)
    .filter(i => { const k = popupName(i.title); if (seen.has(k)) return false; seen.add(k); return true }).slice(0, HOWTO_N)
}
const money = /\d[\d,]*\s*(?:억|만|천)?\s*원(?![형칙본탁래인])|₩\s*\d/
/** AI 가 쓴 글의 잘못. 비면 그대로 씀 */
export function howtoIssues(w: HowtoWords | null | undefined, n = HOWTO_N): string[] {
  const out: string[] = [], spot = (s: unknown, k: number) => Array.isArray(s) && s.length === k && s.every(p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && v >= .06 && v <= .94) && p[1] >= .3 && p[1] <= .7)
  if (!w?.cover || !Array.isArray(w.corners)) return ['형식이 다릅니다']
  if (w.corners.length !== n) out.push(`코너는 ${n}개여야 합니다`)
  if (w.cover.labels?.length !== 3 || w.cover.labels.some(l => !l?.trim() || l.length > 6)) out.push('표지 번호 이름은 여섯 자 이하 세 개')
  if (!spot(w.cover.spots, 3)) out.push('표지 번호 자리')
  if (!w.foot?.trim() || w.foot.length > 22) out.push('맨 아래 한 줄은 22자 이하')
  w.corners.forEach((c, i) => {
    const t = c.title?.split('\n') ?? []
    if (t.length !== 2 || t.some(x => !x.trim() || x.length > 12)) out.push(`${i + 1}번 제목은 12자 이하 두 줄`)
    if (c.lines?.length !== 3 || c.lines.some(x => !x?.trim() || x.replace(/\*\*/g, '').length > 22)) out.push(`${i + 1}번 설명은 22자 이하 세 줄`)
    if (!spot(c.spots, 3)) out.push(`${i + 1}번 번호 자리는 0~1, 세로는 0.3~0.7`)
  })
  if (money.test(JSON.stringify(w))) out.push('금액을 적지 않습니다')
  return out
}
export function makeHowto(form: string, day: string, items: Item[], w: HowtoWords | null): Made {
  const h = HOWTO[form], doc = classicDoc('howto', day, ['cover', ...reps('corner', Math.max(HOWTO_N, items.length)), 'end']), pics: Record<string, Pic> = {}, wait: string[] = []
  if (items.length < HOWTO_N) wait.push(`사진이 있는 ${h.ko} ${items.length}곳 (${HOWTO_N}곳부터 만듦)`)
  if (w && items.length >= HOWTO_N) {
    const pin = (slot: string, spots: number[][]) => spots.forEach((p, i) => { doc.adjust[`pin:${slot}:${i + 1}`] = [1, p[0], p[1]] })
    set(doc, 0, `${items.length}가지`, w.foot, h.cover, w.cover.labels.join('\n'))
    pics[doc.pages[0][1]] = { url: items[0].images[1] ?? items[0].images[0], name: `cover-${items[0].idx}.jpg` }; pin(doc.pages[0][1], w.cover.spots)
    items.forEach((x, i) => { const c = w.corners[i], s = doc.pages[i + 1][1]; set(doc, i + 1, c.title, c.lines.join('\n'), `${popupName(x.title)} · 사진 더위클리`); pics[s] = { url: x.images[0], name: `item-${x.idx}.jpg` }; pin(s, c.spots) })
  }
  return { doc, pics, title: `HOW TO ${form} ${md(day)}`, used: items.map(x => String(x.idx)), wait }
}

// ── 릴스: 아직 쓰지 않은 가장 새 촬영 폴더 하나
export interface Folder { path: string; files: number; newest: string }
export const folderName = (p: string) => p.replace(/\/영상\/?$/, '').split('/').pop()!.normalize('NFC').trim()
export function pickFolder(line: 'curation' | 'tips' | 'spot', day: string, folders: Folder[], used: string[]): Folder | null {
  const from = new Date(Date.parse(`${day}T00:00:00Z`) - 21 * 86400_000).toISOString(), need = line === 'curation' ? 10 : 5
  return folders.filter(f => /팝업 아이템\/.*\/영상\/?$/.test(f.path.normalize('NFC')) && !/인터뷰|작업조각|편집본/.test(f.path.normalize('NFC')) && f.files >= need && f.newest >= from && !used.includes(f.path)).sort((a, b) => b.newest.localeCompare(a.newest))[0] ?? null
}
export const reelJob = (line: 'curation' | 'tips' | 'spot', f: Folder) => ({
  title: `WHAT’S ${line.toUpperCase()} ${folderName(f.path)}`.slice(0, 120), source_folder: f.path, template: 'cuts', target_seconds: line === 'curation' ? 30 : 20, review_script: false, look: { series: line },
  instructions: { curation: '이 팝업을 고른 까닭과 꼭 볼 것을 골라 보여 줍니다. 화면에 보이는 것만 말합니다.', tips: '가서 바로 따라 할 세 단계를 한 장면에 하나씩 보여 줍니다. 화면에 보이는 것만 말합니다.', spot: '사진 찍기 좋은 자리 한 곳을 고르고 서는 곳을 보여 줍니다. 화면에 보이는 것만 말합니다.' }[line],
})
