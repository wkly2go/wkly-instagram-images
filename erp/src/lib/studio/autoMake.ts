// 자료를 카드로 바꾸는 규칙 (2026-12-26 '완전 자동화' · 서버 함수 auto-make 와 시험이 같이 씀 · 여기서는 계산만, 통신 없음)
//  - 자료에 있는 말만 옮긴다. 없는 칸은 지어내지 않고 비워 두며, 무엇이 모자라는지는 model.ts missing 과 wait 로 알린다
//  - 남의 사진(팝업 키비주얼)은 허락을 받은 것(permits)만 쓴다. 인터뷰의 3번 · 10번 답은 어디에도 넣지 않는다
import { classicCaption, classicDoc, HOURS, LEVELS, QA_ROOM } from './classicModel.ts'
import { commentTags } from './tags.ts'
import { softly } from './howtoRule.ts'
import { PACE, ruleOf, type Pace } from './makeRules.ts'
import type { StudioDoc } from './model.ts'
import type { Source } from './interviewArticle.ts'

/** 사진 자리에 넣을 것: 주소이거나 회사 드라이브 파일 */
export interface Pic { url?: string; drive?: string; name: string }
export interface Made { doc: StudioDoc; pics: Record<string, Pic>; title: string; /** 이 콘텐츠에 쓴 자료의 번호 (다음에 되풀이하지 않게) */ used: string[]; /** 사람이나 다른 자료를 기다리는 까닭 */ wait: string[] }
export interface Popup { slug: string; title: string; region: string; start: string; end: string; hours: string | null; address: string | null; venue: string | null; image: string | null; instagram: string | null; lat?: number | null; lng?: number | null }
export interface Space { idx: number; title: string; summary: string; images: string[]; points: string[]; apply: string[]; /** 공간 쪽이 메일로 보낸 사진 */ photos?: Pic[] }
export interface Item { idx: number; title: string; summary: string; cat: string; images: string[] }
export interface Congest { at: string; areas: { a: string; r?: string; f: { h: string; l: number }[] }[] }

const EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const date = (s: string) => new Date(`${s}T00:00:00Z`)
const md = (s: string) => `${date(s).getUTCMonth() + 1}월 ${date(s).getUTCDate()}일`
const two = (n: number) => String(n).padStart(2, '0')
/** '12월 5주차': 그 주(월~일)의 목요일이 든 달과 몇째 목요일인지. 지금까지 올려 온 팝업순례와 같은 셈 */
export function weekName(day: string): string {
  const d = date(day)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + 3)
  return `${d.getUTCMonth() + 1}월 ${Math.ceil(d.getUTCDate() / 7)}주차`
}
const span = (a: string, b: string) => `${a.slice(2).replaceAll('-', '.')} - ${(a.slice(0, 4) === b.slice(0, 4) ? b.slice(5) : b.slice(2)).replaceAll('-', '.')}`
const MARKS: Record<string, string> = { middot: '·', times: '×', nbsp: ' ', mdash: '—', ndash: '–', deg: '°', amp: '&' }
/** 홈페이지 글에 남은 &middot; 같은 표시를 글자로 */
export const unescape = (s: string) => s.replace(/&(middot|times|nbsp|mdash|ndash|deg|amp);/g, (_, k: string) => MARKS[k])
const plain = (s: string) => unescape(s).replace(/\s+/g, ' ').trim()
/** 이름만: '브랜드 팝업 - 부제 @장소' 에서 부제와 장소를 뺌 */
export const popupName = (t: string) => plain(t).replace(/\s*@.*$/, '').replace(/\s+[-–|:]\s+.*$/, '').trim()
const OURS = '사진 더위클리'
/** 팝업 아이템 글에 적힌 사진 출처. 글에 없으면 빈칸(우리가 찍었다고 짐작하지 않음) */
export function creditOf(summary: string): string {
  const t = plain(summary)
  if (/사진\s*(?:제공\s*)?[:：|]\s*더위클리/.test(t)) return OURS
  const by = /사진\s*제공\s*[:：|]\s*([^.▪\n(@#]{1,40}?)\s*(?=[.▪\n(@#]|$)/.exec(t)?.[1]
  return by ? `사진 제공 ${by}` : ''
}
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
/** 이미 채운 그날의 혼잡도. 낮에 다시 만들 때는 새로 받은 예보로 10~21시를 다 채울 수 없으니 아침에 채운 것을 이어 쓴다 */
export function keptCrowd(old: StudioDoc | null | undefined, day: string): string[] | null {
  const p = old?.pages[1], d = date(day)
  return p?.[0] === 'crowd2' && p[3]?.startsWith(`${two(d.getUTCFullYear() % 100)}. ${two(d.getUTCMonth() + 1)}. ${two(d.getUTCDate())}.`) ? p.slice(2, 8 + HOURS.length) : null
}
/** 사람이 다른 곳(피그마 등)에서 완성한 팝업순례: 그림을 한 장씩 그대로 쓰고 글도 적은 그대로 (자료는 운영 DB app_settings auto_tours) */
export interface Drawn { day: string; form: string; title: string; caption: string; pics: Pic[]; /** 그림에 나온 팝업(popups id 나 일정표 slug). 올린 뒤 허락 메일을 준비할 곳 */ used?: string[] }
export function makeDrawn(day: string, t: Drawn): Made {
  const doc = classicDoc('tour', day, []), pics: Record<string, Pic> = {}
  doc.pages = t.pics.map((_, i) => ['page', `c${i + 1}`])
  doc.free = t.pics.map((p, i) => { pics[`c${i + 1}`] = p; return [{ id: `d${i + 1}`, t: 'photo', x: 0, y: 0, w: 1080, h: 1440, slot: `c${i + 1}` }] })
  doc.caption = t.caption
  return { doc, pics, title: t.title.slice(0, 80), used: t.used?.length ? t.used : [t.title], wait: [] }
}
/** 브랜드의 답. 순례는 답을 기다리지 않고 만들어 올리고, 허락 메일은 올린 뒤에 준비한다(2026-12-28 대표 '업로드 진행 후 허가 메일'). 거절한 곳은 뺀다 */
export interface Said { ok: string[]; no: string[] }
export function makeTour(region: string, day: string, popups: Popup[], said: Said, congest: Congest | null, old?: StudioDoc | null): Made {
  const live = popups.filter(p => p.region.startsWith(region) && p.start <= day && p.end >= day && p.image && p.address && !said.no.includes(p.slug))
  const ok = live.map(p => ({ p, at: pinAt(region, p) })).filter(x => x.at || !(x.p.lat && x.p.lng))
    .sort((a, b) => Number(said.ok.includes(b.p.slug)) - Number(said.ok.includes(a.p.slug)) || Number(!!b.at) - Number(!!a.at) || a.p.end.localeCompare(b.p.end)).slice(0, 7)
  const doc = classicDoc('tour', day, ['map2', 'crowd2', ...reps('popup2', Math.max(3, ok.length)), 'end2']), pics: Record<string, Pic> = {}, wait: string[] = []
  set(doc, 0, region, weekName(day))
  const crowd = crowdRow(region, day, congest) ?? keptCrowd(old, day)
  if (crowd) set(doc, 1, ...crowd)
  else wait.push('혼잡도는 올리는 날 아침 9시대에 채워집니다')
  const pins = spread(ok.map(x => x.at))
  ok.forEach(({ p }, i) => {
    const n = i + 2, slot = doc.pages[n][1], name = popupName(p.title)
    set(doc, n, name, span(p.start, p.end), plain(p.venue || p.address!), handle(p.instagram), fit(name.replace(/\s*팝업(스토어)?$/, ''), 12) || name)
    pics[slot] = { url: p.image!, name: `${p.slug}.jpg` }
    if (pins[i]) doc.adjust[`pin:${slot}`] = [1, ...pins[i]!]
  })
  if (ok.length < 3) wait.push(`이날 볼 수 있는 팝업 ${ok.length}곳 (3곳부터 만듦)`)
  if (ok.some((_, i) => !pins[i])) wait.push('지도 자리를 찾는 중')
  doc.lead = `${weekName(day)} ${region}에서 볼 수 있는 팝업 ${ok.length}곳입니다.`
  return { doc, pics, title: `팝업순례 ${region} ${weekName(day)}`, used: ok.map(x => x.p.slug), wait }
}

// ── 메일로 받은 사진
/** 사진이 아니거나(도면 · 로고 · 우리가 만든 시안 카드) 사람과 뒷공간이 찍힌 것은 파일 이름으로 거름 */
const NOT_PHOTO = /도면|평면|floor\s?-?_?plan|로고|logo|화장실|대기열|사무실|탕비|배너|목업|mock-?up|시안|명함|서명|signature|^image\d*\.|^\d\d_(cover|photo|q|a|end)/i
export const mailPhotos = (files: { name: string; drive: string }[]): Pic[] => files.filter(f => !NOT_PHOTO.test(f.name.normalize('NFC')))
  .sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true })).map(f => ({ drive: f.drive, name: `${f.drive}-${f.name}` }))
/** 동네 이름과 흔한 말. 이 말만으로 메일을 찾으면 관계없는 메일의 그림이 섞인다 */
const COMMON = /^(서울숲?|(성수|홍대|연남|합정|상수|망원|여의도|영등포|문래|잠실|송파|용산|한남|이태원|강남|역삼|논현|삼성|청담|압구정|도산|신사|가로수길|서초|을지로|종로|명동|익선|북촌|서촌|삼청|신촌|연희|뚝섬|코엑스)동?|팝업|대관|공간|스튜디오|갤러리)$/
/** 메일 제목에서 이 공간을 찾을 낱말. 흔한 말만 있으면 찾지 않음 */
export const spaceWords = (title: string): string[] => { const w = plain(title).split(/\s+/).filter(x => /[가-힣]/.test(x)); return w.some(x => x.length > 1 && !COMMON.test(x)) ? (w.length > 2 ? w.filter(x => !COMMON.test(x)) : w.filter(x => !COMMON.test(x) || x === '갤러리')) : [] }
export const aboutSpace = (subject: string, title: string): boolean => { const w = spaceWords(title), t = subject.normalize('NFC'); return w.length > 0 && w.every(x => t.includes(x)) }

// ── WHAT'S VENUE: 새 공간 한 곳
export type PickedSpace = Partial<Space> & { idx: number }
/** 홈페이지의 공간에 사람이 따로 적어 둔 것(사실 · 고른 사진)을 얹는다. 홈페이지에 없는 곳은 이름과 사실이 있어야 넣음 */
export const joinSpaces = (home: Space[], more: PickedSpace[]): Space[] => [
  ...home.map(h => ({ ...h, ...more.find(m => m.idx === h.idx) })),
  ...more.filter(m => m.title && m.summary && !home.some(h => h.idx === m.idx)).map(m => ({ title: '', summary: '', images: [], points: [], apply: [], ...m })),
]
/** 넘치면 뒤 토막을 통째로 뺌. 말 중간에서 끊지 않음 */
const whole = (v: string[], max: number): string => { let n = v.length; while (n > 1 && v.slice(0, n).join(', ').length > max) n--; return n > 1 ? v.slice(0, n).join(', ') : fit(v[0] ?? '', max) }
/** 홈페이지 공간 글의 '▪ 이름: 내용' 줄 */
export function spaceFacts(summary: string): { where: string; floor: string; size: string; /** 구역마다의 넓이 모두. size 는 카드에 드는 두 개까지 */ sizes: string[]; traits: string[] } {
  const s = plain(summary.replace(/\[[a-z0-9]+\].*$/i, '').replace(/OVERVIEW[\s\S]*$/, '')), cut = (re: RegExp) => { const m = re.exec(s); return m ? s.slice(m.index + m[0].length).split('▪')[0].replace(/^[\s:·]+/, '').trim() : '' }
  const parts = (v: string) => v.split(/\s+·\s*|·\s+/).map(x => x.trim()).filter(Boolean)
  const drop = (v: string) => v.replace(/^(대관\s*층|공간\s*평수)\s*:?\s*/, '')
  const sizes = parts(cut(/공간\s*평수\s*:?/))
  const traits = parts(cut(/공간\s*특이\s*사항\s*:?/)).map(x => x.split(/(?<=[가-힣])\.\s/)[0].trim())
  return { where: whole(parts(cut(/위치\s*:/).replace(/서울특별시/g, '서울').replace(/\s*\([^)]*\)/g, '')), 27), floor: drop(parts(cut(/대관층\s*\/\s*총\s*층\s*:?/)).join(', ')), size: sizes.slice(0, 2).join(', '), sizes, traits: traits.filter(x => x.length <= 26 || /^.{2,26}\([^()]{2,26}\)$/.test(x)).slice(0, 8) }
}
export function makeVenue(day: string, spaces: Space[], used: string[]): Made {
  const all = (s: Space): Pic[] => [...s.images.map((url, i) => ({ url, name: `space-${s.idx}-${i + 1}.jpg` })), ...(s.photos ?? [])]
  // 사진이 모자란 곳은 뒤로. 넓이를 모르면 지어내지 않고 그 칸을 뺀다
  const got = spaces.filter(s => !used.includes(String(s.idx))).map(s => ({ s, f: spaceFacts(s.summary), pics: all(s) })).filter(({ f, pics }) => pics.length && f.where && f.traits.length > 1).sort((a, b) => Math.min(4, b.pics.length) - Math.min(4, a.pics.length) || b.s.idx - a.s.idx)[0]
  if (!got) return { doc: classicDoc('venue', day, ['cover2', ...reps('spec2', 3), 'end2']), pics: {}, title: `WHAT’S VENUE ${md(day)}`, used: [], wait: ['정보와 사진을 갖춘 새 공간 글을 기다립니다'] }
  const { s, f } = got, name = plain(s.title).replace(/\s*(팝업\s*)?대관$/, ''), pics: Record<string, Pic> = {}
  // 넓이가 둘이고 사진이 넉넉하면 따로 한 장. 특징이 많으면 두 장으로. 괄호 안의 조건은 바로 아랫줄에
  const sizes = f.size.split(/,\s+/).map(x => fit(x, 27)).filter(Boolean).map((x): [string, string] => ['넓이', x]), place = ([['위치', f.where], ['층', fit(f.floor, 27)]] as [string, string][]).filter(x => x[1])
  const facts = f.traits.map((x, i): [string, string][] => { const m = x.length > 26 ? /^(.+)\((.+)\)$/.exec(x) : null; return m ? [[String(i + 1), m[1].trim()], ['조건', m[2].trim()]] : [[String(i + 1), x]] }), half = facts.flat().length > 5 ? Math.ceil(facts.length / 2) : facts.length
  const pages: [string, string, [string, string][]][] = [...(sizes.length > 1 && got.pics.length > (half < facts.length ? 4 : 3) ? [['어디에 있고', '몇 층인지', place], ['얼마나', '넓은지', sizes]] : [['어디에 있고', sizes.length ? '얼마나 넓은지' : '몇 층인지', [...place, ...sizes]]]) as [string, string, [string, string][]][], ['직접 가서', '확인할 것', facts.slice(0, half).flat()]]
  if (half < facts.length) pages.push(['계약 전에', '알아 둘 것', facts.slice(half).flat()])
  const doc = classicDoc('venue', day, ['cover2', ...pages.map(() => 'spec2'), 'end2']), sole = /([\d.]+)평\s*(?:독채|규모)/.exec(plain(s.summary)), area = sole ?? /약\s*([\d.]+)평/.exec(f.size), high = /(?:층고|천장고)\s*약?\s*([\d.]+m)/.exec(f.traits.join(' '))
  set(doc, 0, area ? `약 ${area[1]}평` : high ? `층고 ${high[1]}` : '', '새로 소개하는 공간', name, `${f.where}\n**${facts.flat().find(x => /층고|천장고/.test(x[1]))?.[1] ?? facts[0][0][1]}**`)
  pages.forEach(([a, b, rows], i) => set(doc, i + 1, a, b, rows.map(r => r[0]).join('\n'), rows.map(r => r[1]).join('\n')))
  ;[0, ...pages.map((_, i) => i + 1)].forEach(n => { const p = got.pics[n]; if (p) pics[doc.pages[n][1]] = p })
  const short = pages.length + 1 - got.pics.length
  return { doc, pics, title: `WHAT’S VENUE ${name}`.slice(0, 80), used: [String(s.idx)], wait: short > 0 ? [`공간 사진 ${short}장이 더 필요합니다`] : [] }
}

// ── WHAT'S INTERVIEW: 디자인은 12/26 확정본(2026-12-31 대표가 다시 고름), 구성은 12/30 대표 지시대로 질문 네 개를 짧게 · 답변은 받은 원문 그대로
/** 싣는 질문과 카드에 적을 짧은 질문. 번호의 뜻은 보낸 질문지(interviewForms.ts)를 따름. 3번(예산)과 10번(계획)은 싣지 않음 */
const CARD_ASK: [string, (brand: string) => string][] = [
  ['Q1', b => `${b}${josa(b)} 어떤 브랜드인가요?`], ['Q4', () => '공간에서 가장 중점을 둔 요소와 키 포인트는?'],
  ['Q6', () => '참여와 구매를 이끄는 장치의 설계 기준은?'], ['Q9', () => '팝업을 준비하는 실무자에게 전하고 싶은 조언은?'],
]
const josa = (s: string) => { const c = s.trim().charCodeAt(s.trim().length - 1); return c >= 0xac00 && c <= 0xd7a3 ? ((c - 0xac00) % 28 ? '은' : '는') : ',' }
/** 사진 장의 제목은 그 질문의 주제만 적음. 답에 없는 말을 만들지 않음 */
const THEME: [string, string, string][] = [['Q4', '공간에서 가장', '신경 쓴 것'], ['Q6', '참여와 구매를', '이끄는 장치'], ['Q1', '어떤 브랜드가', '열었을까'], ['Q9', '다음 팝업을', '준비한다면']]
const sentences = (s: string) => s.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).map(x => x.trim()).filter(Boolean)
/** 낱말 사이에서 두 줄로. '이름 - 부제'면 줄표 대신 그 자리에서 */
function halve(s: string): string { const at = s.split(/\s+[-–—|]\s+/); if (at.length === 2 && at.every(x => x.length > 1 && x.length <= 16)) return at.join('\n'); const w = s.split(' '); let a = '', i = 0; while (i < w.length - 1 && `${a} ${w[i]}`.trim().length <= s.length / 2 + 1) a = `${a} ${w[i++]}`.trim(); return a ? `${a}\n${w.slice(i).join(' ')}` : s }
const wideAt = (s: string) => [...s.replaceAll('**', '')].reduce((w, c) => w + (c === ' ' ? 0.22 : /[ㄱ-힣一-龥ぁ-ヶ]/.test(c) ? 0.9 : /[A-Z0-9]/.test(c) ? 0.64 : 0.5), 0) * 34
/** 답변 상자에서 차지하는 높이(글 34, 줄 54, 폭 843). 낱말째 넘어가는 만큼 넉넉히 셈 */
const tallOf = (ps: string[]) => ps.reduce((h, p) => h + p.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(wideAt(l) / 790)), 0) * 54, 19 * (ps.length - 1))
/** 답변을 문단 끝에서(한 문단이 한 장을 넘으면 문장 끝에서) 나눔. 글자는 하나도 버리지 않음 */
export function answerPages(s: string, room = QA_ROOM, most = 880): string[] {
  const fits = (ps: string[]) => tallOf(ps) <= room && ps.join('\n\n').length <= most
  const parts = s.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(x => x.trim()).filter(Boolean).flatMap(p => {
    if (fits([p])) return [p]
    const out: string[] = []; let row = ''
    for (const x of p.split(/(?<=[.!?])\s+/)) { if (row && !fits([`${row} ${x}`])) { out.push(row); row = x } else row = `${row} ${x}`.trim() }
    return [...out, row]
  })
  // 가장 적은 장수로, 그 안에서는 장마다 높이가 비슷하게
  const split = (k: number, from: number): string[][] | null => {
    if (k === 1) return fits(parts.slice(from)) ? [parts.slice(from)] : null
    let best: string[][] | null = null, low = Infinity
    for (let i = from + 1; i < parts.length && fits(parts.slice(from, i)); i++) { const rest = split(k - 1, i); if (!rest) continue; const top = Math.max(...[parts.slice(from, i), ...rest].map(tallOf)); if (top < low) { low = top; best = [parts.slice(from, i), ...rest] } }
    return best
  }
  for (let k = 1; k <= Math.min(4, parts.length); k++) { const x = split(k, 0); if (x) return x.map(p => p.join('\n\n')) }
  return parts
}
/** 문단을 나누지 않고 줄만 바꿔 보낸 답: 문장이 끝난 줄 뒤에 빈 줄을 두고, 문장 중간에서 바뀐 줄은 잇는다. 글자는 바꾸지 않음 */
export const paragraphs = (s: string): string => {
  const t = s.replace(/\r\n?/g, '\n').trim()
  if (/\n\s*\n/.test(t)) return t
  return t.split('\n').map(x => x.trim()).filter(Boolean).reduce((o, l) => (!o ? l : `${o}${/^[•·▪※\-*]|^\d+[.)]/.test(l) ? '\n' : /[.!?]['"”’)]*$/.test(o) ? '\n\n' : ' '}${l}`), '')
}
const leans = /(^|\s)(이|그|저|이런|그런|이러한|그래서|이를|이는|또한?|특히|따라서|하지만|그리고)\s/
/** 굵게 할 한 문장. 답의 핵심을 짚는 말이 든 문장을 고름. 사람이 바꿀 수 있음 */
export function stress(s: string): string {
  if (s.includes('**')) return s
  const all = s.split(/\n+/).flatMap(l => l.split(/(?<=[.!?])\s+/)).map(x => x.trim()).filter(x => x.length >= 18 && x.length <= 110)
  const score = (x: string) => Number(/가장|핵심|중요|기준|목표/.test(x)) * 2 + Number(/[‘“'"]/.test(x)) + (leans.test(x) ? -1 : 1)
  const top = all.sort((a, b) => score(b) - score(a))[0]
  return top && score(top) > 1 ? s.replace(top, () => `**${top}**`) : s
}
/** 인터뷰 표에 적힌 '장소(주소) · 11/2~11/15' 에서 장소와 기간. 카드의 기간은 '26. 11. 02. MON' 꼴 */
export function placeTerm(venue: string | null | undefined, day: string): { place: string; short: string; term: string; ko: string } {
  const v = (venue ?? '').trim(), m = /(?:(20\d\d)[./-]\s*)?(\d{1,2})[./]\s*(\d{1,2})[^~–-]{0,6}[~–-]\s*(?:(20\d\d)[./-]\s*)?(\d{1,2})[./]\s*(\d{1,2})/.exec(v)
  const place = (m ? v.slice(0, m.index) : v).replace(/[\s·|,/(]+$/, '').trim(), short = place.replace(/\(.*$/, '').trim()
  if (!m) return { place, short, term: '', ko: '' }
  // 해를 적지 않았으면 올리는 날에서 반년 안의 해로 봄
  const now = Date.parse(`${day}T00:00:00Z`), at = (y: string | undefined, mo: string, d: string, after = -Infinity) => {
    const base = Number(day.slice(0, 4)), mk = (yy: number) => Date.UTC(yy, Number(mo) - 1, Number(d))
    if (y) return mk(Number(y))
    const near = [base - 1, base, base + 1].map(mk).sort((p, q) => Math.abs(p - now) - Math.abs(q - now))
    return near.find(x => x >= after) ?? near[0]
  }
  const a = at(m[1], m[2], m[3]), b = at(m[4], m[5], m[6], a), two = (n: number) => String(n).padStart(2, '0')
  const eng = (t: number) => { const d = new Date(t); return `${two(d.getUTCFullYear() % 100)}. ${two(d.getUTCMonth() + 1)}. ${two(d.getUTCDate())}. ${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][d.getUTCDay()]}` }
  const kor = (t: number) => { const d = new Date(t); return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일` }
  return { place, short, term: `${eng(a)}\n- ${eng(b)}`, ko: `${kor(a)} ~ ${kor(b)}` }
}
/** 원문을 문장 끝에서만 줄임 */
export function trim(s: string, max: number): string { let out = ''; for (const p of s.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) { let row = ''; for (const x of sentences(p)) { if ((out + row + x).length + 3 > max) break; row = `${row} ${x}`.trim() } if (!row) break; out = [out, row].filter(Boolean).join('\n\n'); if (row.length < p.replace(/\s+/g, ' ').trim().length) break } return out }
/** 사람이 골라 둔 인터뷰(영상으로 물은 것처럼 질문이 정해진 목록과 다른 경우). cards 의 셋째 칸은 답변에 그대로 있는 말만 */
export interface Picked { day?: string; qa: [string, string][]; line?: string; who?: [string, string]; cards?: [string, string, string][] }
export interface Talk extends Source { id: string; image_use: string | null; photos: Pic[]; picked?: Picked }
/** 이미 인터뷰를 올린 브랜드인지: 올린 글의 제목에 브랜드나 행사 이름이 있음 */
export const toldAlready = (t: Pick<Talk, 'brand' | 'event_name'>, posted: string[]): boolean => {
  const key = (x: string) => bare(x.replace(/\(.*?\)/g, '')), names = [key(t.brand), key(popupName(t.event_name ?? ''))].filter(x => x.length > 1)
  return posted.some(p => /인터뷰|interview/i.test(p) && names.some(n => bare(p).includes(n)))
}
const same = (x: string) => x.replace(/[\s.,!?“”"'‘’]/g, '')
interface Card { q: string; a: string }
/** 표지의 뽑은 말: 두 줄, 노란 밑줄. 답변에 있는 문장 그대로 */
const quote = (s: string) => (s ? `**${halve(`“${s.replace(/\.$/, '')}”`).replace('\n', '**\n**')}**` : '')
/** 표지, 사진 장, 문답 장, 끝 장을 채움. 긴 답은 장을 나누고 질문 끝에 (1/2) */
function talkDoc(day: string, t: Talk, cards: [string, string, string][], line: string, who: [string, string], qa: Card[], photos: Pic[], by: string): { doc: StudioDoc; pics: Record<string, Pic>; blank: Record<number, number> } {
  const pages = qa.flatMap((x, n) => { const ps = x.a ? answerPages(x.a) : ['']; return ps.map((a, i) => ({ n, q: ps.length > 1 ? `${x.q} (${i + 1}/${ps.length})` : x.q, a })) })
  const doc = classicDoc('interview', day, ['cover2', ...reps('photo2', cards.length), ...reps('qa2', pages.length), 'end2']), pics: Record<string, Pic> = {}, at = placeTerm(t.venue, day), blank: Record<number, number> = {}
  set(doc, 0, ...who, t.brand.replace(/\s*\(.*$/, ''), plain(t.event_name || t.brand), quote(line))
  cards.forEach((c, i) => set(doc, i + 1, ...c))
  pages.forEach((p, i) => { const page = i + 1 + cards.length; set(doc, page, p.q, p.a, '', ''); if (!p.a) blank[p.n] = page + 1 })
  doc.info = [at.short, at.term, by, doc.info![3], at.place, at.ko]
  photos.slice(0, cards.length + 1).forEach((p, i) => { pics[doc.pages[i][1]] = p })
  doc.comment = commentTags({ brand: t.brand, event: plain(t.event_name || t.brand), place: at.place }, classicCaption('interview', doc))
  return { doc, pics, blank }
}
/** 같은 사진은 한 번만 */
const once = (ps: Pic[]) => ps.filter((p, i) => ps.findIndex(x => (x.drive && x.drive === p.drive) || (x.name && x.name === p.name) || x === p) === i)
/** 골라 둔 인터뷰: 답변은 적힌 그대로, 물은 순서대로 */
function makePicked(day: string, t: Talk, p: Picked, photos: Pic[]): Made {
  const qa = p.qa.filter(([q, a]) => q.trim() && a.trim() && !money.test(a)), told = same(qa.map(x => x[1]).join(' '))
  const cards = (p.cards ?? []).filter(c => told.includes(same(c[2]))).slice(0, Math.min(4, Math.max(0, photos.length - 1))), line = p.line && told.includes(same(p.line)) ? p.line : ''
  const m = talkDoc(day, t, cards, line, p.who ?? ['', ''], qa.map(([q, a]) => ({ q: q.trim(), a: paragraphs(a) })), photos, '더위클리') // 골라 둔 인터뷰의 사진은 우리가 찍은 것
  return { doc: m.doc, pics: m.pics, title: `WHAT’S INTERVIEW ${t.brand}`.slice(0, 80), used: [t.id], wait: photos.length ? [] : [/^가능/.test(t.image_use ?? '') ? '표지 사진을 넣어 주세요' : '이미지 사용 허락을 확인해 주세요'] }
}
export function makeInterview(day: string, talks: Talk[], used: string[]): Made {
  const raw = (t: Talk, q: string) => t.answers?.[q]?.trim() ?? '', a = (t: Talk, q: string) => (money.test(raw(t, q)) ? '' : raw(t, q)), has = (t: Talk) => CARD_ASK.filter(([q]) => a(t, q)).length
  // 쓸 수 있는 사진: 허락한 곳만. 'N장'이라고 적혀 있으면 그 수까지만
  const may = (t: Talk) => /^가능/.test(t.image_use ?? ''), free = (t: Talk): Pic[] => (may(t) ? once(t.photos).slice(0, Number(/(\d+)\s*장/.exec(t.image_use!)?.[1] ?? 99)) : [])
  const chosen = talks.find(x => x.picked?.qa.length && !used.includes(x.id) && (!x.picked.day || x.picked.day === day))
  if (chosen) return makePicked(day, chosen, chosen.picked!, free(chosen))
  // 네 질문에 모두 답한 곳부터. 답이 빠진 곳은 그다음이고, 빈 답을 다른 답으로 채우지 않고 사람에게 알림
  const rank = (t: Talk) => (has(t) === CARD_ASK.length ? 2 : 0) + (free(t).length ? 1 : 0)
  const t = talks.filter(x => !x.picked && !used.includes(x.id) && has(x) >= 3).sort((x, y) => rank(y) - rank(x) || free(y).length - free(x).length || Number(may(y)) - Number(may(x)))[0]
  if (!t) return { doc: classicDoc('interview', day), pics: {}, title: `WHAT’S INTERVIEW ${md(day)}`, used: [], wait: ['답변이 온 브랜드를 기다립니다'] }
  const photos = free(t), wait: string[] = [], alone = (q: string, min: number, max: number) => sentences(a(t, q)).filter(x => x.length >= min && x.length <= max && !leans.test(x))
  // 표지의 뽑은 말과 말풍선은 담당자가 답변에 적은 문장 그대로(새로 쓰지 않음). 같은 문장을 두 곳에 쓰지 않음. 따옴표로 짚은 말이 있으면 표지에 먼저
  const lines = ['Q4', 'Q6', 'Q1', 'Q9'].flatMap(q => alone(q, 18, 44)), any = CARD_ASK.flatMap(([q]) => sentences(a(t, q)))
  const line = lines.find(x => /['‘“"]/.test(x)) ?? lines[0] ?? any.find(x => x.length >= 10 && x.length <= 44) ?? ''
  const told = new Set([line]), cards = THEME.filter(([q]) => a(t, q)).slice(0, photos.length ? Math.min(4, photos.length - 1) : 4).map(([q, x, y]): [string, string, string] => { const s = alone(q, 10, 60).find(v => !told.has(v)) ?? ''; told.add(s); return [x, y, s] })
  const m = talkDoc(day, t, cards, line, ['', ''], CARD_ASK.map(([q, ask]) => ({ q: ask(t.brand.replace(/\s*\(.*$/, '')), a: stress(paragraphs(a(t, q))) })), photos, t.brand)
  if (!may(t)) wait.push('브랜드의 이미지 사용 허락을 확인해 주세요')
  else if (!photos.length) wait.push('메일로 받은 사진이 없습니다. 표지 사진을 넣어 주세요')
  for (const [n, page] of Object.entries(m.blank)) { const q = CARD_ASK[Number(n)][0]; wait.push(`${page}장 빈 글 칸: ${q.slice(1)}번 질문의 답변${raw(t, q) ? '에 금액이 있어 비워 두었습니다' : '이 없습니다'}`) }
  return { doc: m.doc, pics: m.pics, title: `WHAT’S INTERVIEW ${t.brand}`.slice(0, 80), used: [t.id], wait }
}

// ── HOW TO: 우리가 찍은 팝업 아이템 네 곳. 글은 아이템 글을 옮기고(howtoRule.ts), 'AI로 다시 쓰기'를 누르면 AI 가 사진까지 보고 씀
export const HOWTO: Record<string, { cats: string[]; ko: string; cover: string }> = {
  PLAY: { cats: ['이벤트존'], ko: '참여 코너', cover: '참여 코너,\n어떻게 만들까' },
  'PHOTO ZONE': { cats: ['포토스팟'], ko: '포토존', cover: '포토존,\n어떻게 만들까' },
  ENTRANCE: { cats: ['외부파사드', '사인물'], ko: '입구', cover: '입구와 간판,\n어떻게 만들까' },
  DISPLAY: { cats: ['VMD'], ko: '진열', cover: '진열,\n어떻게 할까' },
}
export const HOWTO_N = 4
export interface HowtoWords { foot: string; cover: { labels: string[]; spots: number[][] }; corners: { title: string; lines: string[]; spots: number[][] }[] }
/** 우리가 찍었다고 적힌 사진부터, 그다음 새 글부터. 한 팝업은 한 번만 */
export function pickItems(form: string, items: Item[], used: string[]): Item[] {
  const h = HOWTO[form], seen = new Set<string>()
  return items.filter(i => h?.cats.includes(i.cat) && i.images.length && !used.includes(String(i.idx))).sort((a, b) => Number(creditOf(b.summary) === OURS) - Number(creditOf(a.summary) === OURS) || b.idx - a.idx)
    .filter(i => { const k = popupName(i.title); if (seen.has(k)) return false; seen.add(k); return true }).slice(0, HOWTO_N)
}
const money = /\d[\d,]*\s*(?:억|만|천)?\s*원(?![형칙본탁래인])|₩\s*\d/
/** 줄바꿈을 글자 '\\n' 으로 적어 낸 것을 바로잡음 */
export function tidyHowto(w: HowtoWords | null | undefined): HowtoWords | null {
  if (!w?.cover || !Array.isArray(w.corners)) return null
  // 여섯 자를 넘는 번호 이름은 꾸미는 말을 떼고 물건 이름(마지막 낱말)만
  const short = (x: string) => { const t = String(x ?? '').trim(), last = t.split(/\s+/).at(-1)!; return t.length > 6 && last.length > 1 ? last : t }
  return { ...w, cover: { ...w.cover, labels: (w.cover.labels ?? []).map(short) }, corners: w.corners.map(c => ({ ...c, title: String(c?.title ?? '').replaceAll('\\n', '\n').split('\n').map(x => x.trim()).filter(Boolean).join('\n') })) }
}
/** 쓴 글의 잘못. 비면 그대로 씀. 번호 높이는 clearSpots 가 맞추므로 사진 안인지만 봄. 사진을 보지 않고 쓴 글(howtoRule.ts)은 pins = false 로 번호 자리를 묻지 않음 */
export function howtoIssues(w: HowtoWords | null | undefined, n = HOWTO_N, pins = true): string[] {
  const out: string[] = [], spot = (s: unknown, k: number) => Array.isArray(s) && s.length === k && s.every(p => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && v >= 0 && v <= 1))
  if (!w?.cover || !Array.isArray(w.corners)) return ['형식이 다릅니다']
  if (w.corners.length !== n) out.push(`코너는 ${n}개여야 합니다`)
  if (w.cover.labels?.length !== 3 || w.cover.labels.some(l => !l?.trim() || l.length > 6)) out.push(`표지 번호 이름은 빈칸까지 여섯 자 이하 세 개 (지금: ${(w.cover.labels ?? []).join(', ')})`)
  if (pins && !spot(w.cover.spots, 3)) out.push('표지 번호 자리')
  if (!w.foot?.trim() || w.foot.length > 22) out.push('맨 아래 한 줄은 22자 이하')
  w.corners.forEach((c, i) => {
    const t = c.title?.split('\n') ?? []
    if (t.length !== 2 || t.some(x => !x.trim() || x.length > 12)) out.push(`${i + 1}번 제목은 12자 이하 두 줄`)
    if (c.lines?.length !== 3 || c.lines.some(x => !x?.trim() || x.replace(/\*\*/g, '').length > 22)) out.push(`${i + 1}번 설명은 22자 이하 세 줄`)
    if (pins && !spot(c.spots, 3)) out.push(`${i + 1}번 번호 자리는 0~1`)
  })
  if (money.test(JSON.stringify(w))) out.push('금액을 적지 않습니다')
  return out
}
/** 번호가 제목 글자와 아래 상자를 가리지 않는 높이 (표지 · 코너). 겹친 번호는 옆으로 떼어 놓음 */
export function clearSpots(spots: number[][], cover: boolean): [number, number][] {
  const [top, low] = cover ? [.43, .72] : [.38, .67], out: [number, number][] = []
  for (const [px, py] of spots) {
    const y = Math.min(low, Math.max(top, py)), step = px > .7 ? -.09 : .09
    let x = Math.min(.94, Math.max(.06, px))
    for (let i = 0; i < 8 && out.some(([a, b]) => Math.abs(a - x) < .089 && Math.abs(b - y) < .07); i++) x += step
    out.push([Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000])
  }
  return out
}
/** 번호 자리를 아직 모를 때의 말. DB private.studio_request_open 이 이 글귀로 알아본다 */
export const PIN_WAIT = '사진에서 번호 1, 2, 3 자리를 눌러 주세요'
/** 앞서 AI 나 사람이 번호 자리까지 채워 둔 글. 사진만 다시 받을 때 정해진 글로 덮지 않게 그대로 이어 쓴다 */
export function keptHowto(doc: StudioDoc | null | undefined, n: number): HowtoWords | null {
  if (!doc) return null
  const spots = (slot: string) => [1, 2, 3].map(i => doc.adjust[`pin:${slot}:${i}`]).filter(Boolean).map(p => [p[1], p[2]]), [cover, ...rest] = doc.pages, corners = rest.filter(p => p[0] === 'corner')
  const w: HowtoWords = { foot: cover[3] ?? '', cover: { labels: (cover[5] ?? '').split('\n'), spots: spots(cover[1]) }, corners: corners.map(p => ({ title: p[2], lines: (p[3] ?? '').split('\n'), spots: spots(p[1]) })) }
  return howtoIssues(w, n).length ? null : w
}
export function makeHowto(form: string, day: string, items: Item[], w: HowtoWords | null): Made {
  const h = HOWTO[form], doc = classicDoc('howto', day, ['cover', ...reps('corner', Math.max(HOWTO_N, items.length)), 'end']), pics: Record<string, Pic> = {}, wait: string[] = []
  if (items.length < HOWTO_N) wait.push(`사진이 있는 ${h.ko} ${items.length}곳 (${HOWTO_N}곳부터 만듦)`)
  if (w && items.length >= HOWTO_N) {
    const pin = (slot: string, spots: number[][]) => clearSpots(spots, slot === doc.pages[0][1]).forEach((p, i) => { doc.adjust[`pin:${slot}:${i + 1}`] = [1, p[0], p[1]] })
    set(doc, 0, `${items.length}가지`, w.foot, h.cover, w.cover.labels.join('\n'))
    pics[doc.pages[0][1]] = { url: items[0].images[1] ?? items[0].images[0], name: `cover-${items[0].idx}.jpg` }; pin(doc.pages[0][1], w.cover.spots)
    items.forEach((x, i) => { const c = w.corners[i], s = doc.pages[i + 1][1]; set(doc, i + 1, c.title, c.lines.join('\n'), [popupName(x.title), creditOf(x.summary)].filter(Boolean).join(' · ')); pics[s] = { url: x.images[0], name: `item-${x.idx}.jpg` }; pin(s, c.spots) })
    if (!w.cover.spots.length) wait.push(PIN_WAIT)
  }
  return { doc, pics, title: `HOW TO ${form} ${md(day)}`, used: items.map(x => String(x.idx)), wait }
}

// ── HOW TO 위클리: 앞 주에 홈페이지에 올린 팝업 아이템을 주제별로 정리 (2026-12-31 대표 '하우투가 홈페이지 아이템을 사용해서 제작하는 위클리 개념 · 한주간에 아이템들을 정리하는 개념')
//  위의 makeHowto · howtoIssues · clearSpots 는 전에 만든 번호 짚는 판을 여는 데만 쓴다
/** 인트라넷 표 popup_items 한 줄 (서버 함수 popup-items 가 홈페이지에서 모음) */
export interface WeekItem { idx: number; popup: string; cat: string; heading: string | null; body: string; credit: string; photo: string | null; posted_on: string; views: number; place?: string; starts?: string | null; ends?: string | null }
export const WEEK_MAX = 6
// 표지 문구 (2026-12-31 17:49 대표 '카피문구는 너가 다시 만들어'). 네 편이 같은 말투
const WEEKLY: Record<string, string> = { PLAY: '해 보고 받아 가는 재미,\n무엇으로 만들었을까', 'PHOTO ZONE': '찍고 싶은 포토스팟,\n어떻게 꾸몄을까', ENTRANCE: '들어가고 싶은 입구,\n어떻게 만들었을까', DISPLAY: '눈길이 머무는 안쪽,\n어떻게 꾸몄을까' }
/** 홈페이지 팝업 아이템의 분류 여덟 가지, 홈페이지에 적힌 이름 그대로 (2026-12-31 18:58 대표 '팝업아이템의 구성 8가지에서 콘텐츠 소재를 가져오는 기획으로 변경해'). 이름을 다른 말로 바꾸지 않는다 */
export const KINDS8 = ['포토스팟', '외부파사드', 'VMD', '사인물', '이벤트존', '인포데스크', '굿즈&기프트', '옥외광고']
/** 네 편이 여덟 분류를 나눠 맡아 한 주에 모두 다룬다. HOWTO 의 cats 는 전에 만든 판이 쓰므로 따로 둔다 */
export const WEEKLY_CATS: Record<string, string[]> = { PLAY: ['이벤트존', '굿즈&기프트'], 'PHOTO ZONE': ['포토스팟'], DISPLAY: ['VMD', '인포데스크'], ENTRANCE: ['외부파사드', '사인물', '옥외광고'] }
const COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟']
const later = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
/** 그 날이 든 주의 월요일 */
export const mondayOf = (d: string) => later(d, -((date(d).getUTCDay() + 6) % 7))
const full = (i: WeekItem) => !!(i.photo && i.heading && i.body)
/** 더위클리가 찍은 것, 홈페이지에서 많이 본 것, 새것부터 */
const better = (a: WeekItem, b: WeekItem) => Number(b.credit === OURS) - Number(a.credit === OURS) || b.views - a.views || b.idx - a.idx
/** 앞 주(월~일)의 아이템. 네 곳이 안 되면 한 주씩, 네 주까지 앞으로 넓힌다. 원본 사진과 아이템 이름을 아는 것만. 맡은 분류에서 번갈아 하나씩, 다른 팝업부터 고르고 여섯이 안 차면 같은 팝업에서 하나 더. 분류끼리 모아 돌려줌 */
export function weekItems(form: string, day: string, items: WeekItem[], used: string[]): { items: WeekItem[]; from: string; to: string } {
  const end = later(mondayOf(day), -1), cats = WEEKLY_CATS[form] ?? []
  let from = later(end, -6), out: WeekItem[] = []
  for (let k = 0; k < 4; k++) {
    from = later(end, -6 - 7 * k)
    const all = items.filter(i => cats.includes(i.cat) && full(i) && i.posted_on >= from && i.posted_on <= end && !used.includes(String(i.idx)))
      .sort(better)
    const got: WeekItem[] = [], times = (i: WeekItem) => got.filter(x => x.popup === i.popup).length
    // 먼저 분류마다 같은 수까지, 모자란 분류가 있으면 남은 자리를 다른 분류로
    const even = Math.ceil(WEEK_MAX / Math.max(1, new Set(all.map(i => i.cat)).size))
    for (const top of [even, WEEK_MAX]) for (let same = 0; same < 2; same++) for (let more = true; more && got.length < WEEK_MAX;) {
      more = false
      for (const c of cats) { const x = got.length < WEEK_MAX && got.filter(i => i.cat === c).length < top ? all.find(i => i.cat === c && !got.includes(i) && times(i) <= same) : undefined; if (x) { got.push(x); more = true } }
    }
    out = cats.flatMap(c => got.filter(i => i.cat === c))
    if (out.length >= HOWTO_N) break
  }
  return { items: out, from, to: end }
}
/** 배포하는 월과 주: '12월 5째주' (대표가 적은 그대로) */
export const nthWeek = (day: string) => weekName(day).replace('주차', '째주')
/** 아이템 장의 작은 글 두 줄: 팝업과 사진 출처, 장소와 기간 */
export function fromLine(x: WeekItem): string {
  const inside = /\((?![\d~\-\s,B]+층?\))([^()]{2,20})\)/.exec(x.place ?? '')?.[1], road = (x.place ?? '').replace(/\([^()]*\)/g, '').trim().split(/\s+/).filter(Boolean)
  const where = [road.slice(0, inside ? 2 : 4).join(' '), inside].filter(Boolean).join(' '), when = x.starts && x.ends ? (x.starts === x.ends ? md(x.starts) : `${md(x.starts)} ~ ${md(x.ends)}`) : ''
  return [[x.popup, x.credit].filter(Boolean).join(' · '), [where, when].filter(Boolean).join(' · ')].filter(Boolean).join('\n')
}
/** 숫자로 결산하는 장: 그 기간에 올린 아이템 모두를 홈페이지 분류 여덟 가지로. 올린 것이 없는 분류는 0, 분류를 적지 않은 것은 '그 밖' */
function tally(list: WeekItem[]): { names: string; counts: string; popups: number } {
  const show = KINDS8.map((k): [string, number] => [k, list.filter(i => i.cat === k).length]), rest = list.length - show.reduce((a, x) => a + x[1], 0)
  if (rest) show.push(['그 밖', rest])
  return { names: show.map(x => x[0]).join('\n'), counts: show.map(x => x[1]).join('\n'), popups: new Set(list.map(i => i.popup)).size }
}
/** 이름을 빈칸에서 두 줄로. 두 줄의 길이가 가장 비슷한 자리 */
export function twoLines(s: string): string {
  const w = s.split(' ')
  if (w.length < 2 || s.length <= 10) return s
  const cuts = w.slice(1).map((_, i) => [w.slice(0, i + 1).join(' '), w.slice(i + 1).join(' ')])
  return cuts.sort((a, b) => Math.max(a[0].length, a[1].length) - Math.max(b[0].length, b[1].length))[0].join('\n')
}
/** 표지에 적는 짧은 이름: 아이템 이름의 끝 낱말. 길거나 앞에 나온 이름이면 분류로 */
function shortName(heading: string, cat: string, had: string[]): string {
  const w = heading.replace(/\([^)]*\)/g, '').trim().split(/\s+/), pair = w.slice(-2).join(' ')
  const ok = [w.length > 1 && w.at(-2)!.length > 1 && !/[의은는을를이가와과한인된로에서운란린든,]$/.test(w.at(-2)!) ? pair : '', w.at(-1)!, cat]
  return ok.find(x => x.length > 1 && x.length <= 7 && !had.includes(x)) ?? cat
}
/** 표지, 숫자로 결산, 한눈에 보기, 아이템 여섯, 마지막까지 열 장 (2026-12-31 17:49 대표 '한주의 아이템들을 결산하고 소개하는 형식 · 10장까지'). all 은 그 기간의 모든 분류 */
export function makeWeekly(form: string, day: string, all: WeekItem[], used: string[], today: string): Made {
  const cats = WEEKLY_CATS[form], name = `HOW TO ${form}`, none = (wait: string): Made => ({ doc: classicDoc('howto', day), pics: {}, title: `${name} ${md(day)}`, used: [], wait: [wait] })
  const open = mondayOf(day)
  if (today < open) return none(`${md(later(open, -7))}부터 한 주의 팝업 아이템을 모으는 중입니다. ${md(open)}에 저절로 만듭니다`)
  const { items, from, to } = weekItems(form, day, all, used), n = items.length, kinds = cats.filter(c => items.some(i => i.cat === c)).join('·')
  // 이 말의 모양은 DB private.studio_request_open 이 알아본다
  if (n < HOWTO_N) return none(`사진이 있는 ${cats.join('·')} ${n}곳 (${HOWTO_N}곳부터 만듦)`)
  const doc = classicDoc('howto', day, ['week', 'count', 'list', ...reps('item', n), 'end']), pics: Record<string, Pic> = {}, week = nthWeek(day), names: string[] = []
  const list = all.filter(i => i.posted_on >= from && i.posted_on <= to), sum = tally(list), span = from === later(to, -6) ? '한 주' : `${Math.round((Date.parse(to) - Date.parse(from)) / 604800_000)}주`
  const pic = (i: number, x: WeekItem) => { pics[doc.pages[i][1]] = { url: x.photo!, name: `item-${x.idx}.jpg` } }
  for (const x of items.slice(0, 3)) names.push(shortName(x.heading!, x.cat, names))
  set(doc, 0, `${week} 팝업하우투`, `${kinds} ${COUNT[n]} 가지`, WEEKLY[form], names.join('\n')); pic(0, items[0])
  set(doc, 1, `${span} 결산\n팝업 ${sum.popups}곳, 아이템 ${list.length}개`, sum.names, sum.counts, `${md(from)} ~ ${md(to)} 더위클리 홈페이지에 올린 아이템`); pic(1, items[2])
  set(doc, 2, `${kinds}\n${COUNT[n]} 가지`, items.map(x => x.heading).join('\n'), items.map(x => x.popup).join('\n')); pic(2, items[1])
  items.forEach((x, i) => { set(doc, i + 3, twoLines(x.heading!), softly(x.body), fromLine(x), x.cat); pic(i + 3, x) })
  set(doc, doc.pages.length - 1, '다음 주에도 한 주치를 모아 올게요', '홈페이지에서 모두 보기')
  return { doc, pics, title: `${name} ${week} ${kinds} ${COUNT[n]} 가지`, used: items.map(x => String(x.idx)), wait: [] }
}

/** 월말 결산이 세는 기간: 1일부터 올리기 이틀 전까지. 올리기 하루 전에 만들어 확인할 시간을 둔다 */
export const monthSpan = (day: string) => ({ from: `${day.slice(0, 8)}01`, to: later(day, -2), ready: later(day, -1) })
/** 월말 결산: 표지, 숫자, 홈페이지 분류마다 하나씩, 마지막까지 열 장. 여덟 분류가 다 있으면 열 장을 넘지 않게 숫자 장을 빼고 표지의 숫자만 둠 (2026-12-31 17:49 대표 '1월부터는 월말 결산자료도 만들어'). 주간 하우투에 쓴 아이템도 다시 고를 수 있음 */
export function makeMonthly(day: string, all: WeekItem[], today: string): Made {
  const { from, to, ready } = monthSpan(day), m = `${Number(day.slice(5, 7))}월`, none = (wait: string): Made => ({ doc: classicDoc('howto', day, ['month', 'count', ...reps('best', 7), 'end']), pics: {}, title: `${m} 팝업 결산`, used: [], wait: [wait] })
  if (today < ready) return none(`${m} 팝업 아이템을 모으는 중입니다. ${md(ready)}에 저절로 만듭니다`)
  const list = all.filter(i => i.posted_on >= from && i.posted_on <= to), good = list.filter(full).sort(better), sum = tally(list), best: WeekItem[] = []
  for (const c of KINDS8) { const own = good.filter(i => i.cat === c), x = own.find(i => !best.some(b => b.popup === i.popup)) ?? own[0]; if (x) best.push(x) }
  const n = best.length
  if (n < HOWTO_N) return none(`사진이 있는 이달의 분류 ${n}곳 (${HOWTO_N}곳부터 만듦)`)
  const count = n < KINDS8.length ? ['count'] : [], at = 1 + count.length, doc = classicDoc('howto', day, ['month', ...count, ...reps('best', n), 'end']), pics: Record<string, Pic> = {}, put = (slot: string, x: WeekItem) => { pics[slot] = { url: x.photo!, name: `item-${x.idx}.jpg` } }
  // 표지 아홉 장: 고른 것 다음에 다른 팝업의 사진. 모자라면 되풀이
  const seen = new Set(best.map(i => i.popup)), wall = [...best, ...good.filter(i => !seen.has(i.popup) && !!seen.add(i.popup)), ...good.filter(i => !best.includes(i))].filter((x, i, a) => a.indexOf(x) === i)
  doc.pages[0][1].split(',').forEach((slot, i) => put(slot, wall[i % wall.length]))
  set(doc, 0, `${m} 팝업 결산`, '분류마다 하나씩 골랐어요', `${m}의 팝업,\n${COUNT[n]} 장면으로 남겨요`, `팝업 ${sum.popups}곳, 아이템 ${list.length}개`)
  if (count.length) { set(doc, 1, `숫자로 보는\n${m} 팝업 아이템`, sum.names, sum.counts, `${md(from)} ~ ${md(to)} 더위클리 홈페이지에 올린 아이템`); put(doc.pages[1][1], best[1]) }
  best.forEach((x, i) => { set(doc, i + at, twoLines(x.heading!), softly(x.body), fromLine(x), `이달의 ${x.cat}`); put(doc.pages[i + at][1], x) })
  set(doc, doc.pages.length - 1, '다음 달에도 골라서 남길게요', '홈페이지에서 모두 보기')
  return { doc, pics, title: `${m} 팝업 결산 ${COUNT[n]} 장면`, used: best.map(x => String(x.idx)), wait: [] }
}

// ── 릴스: 아직 쓰지 않은 가장 새 촬영 폴더 하나
export interface Folder { path: string; files: number; newest: string }
export const folderName = (p: string) => p.replace(/\/영상\/?$/, '').split('/').pop()!.normalize('NFC').trim()
const MEAL = /맛집/
/** 게시하는 날 앞 세 주 안에 찍은 폴더를 새것부터 */
const shot = (day: string, folders: Folder[], need: number, used: string[]) => {
  const from = new Date(Date.parse(`${day}T00:00:00Z`) - 21 * 86400_000).toISOString()
  return folders.filter(f => /팝업 아이템\/.*\/영상\/?$/.test(f.path.normalize('NFC')) && !/인터뷰|작업조각|편집본/.test(f.path.normalize('NFC')) && f.files >= need && f.newest >= from && !used.includes(f.path)).sort((a, b) => b.newest.localeCompare(a.newest))
}
/** 그 자리에 쓸 팝업을 미리 정해 둔 것(app_settings auto_reels). 시각을 비우면 그날의 모든 자리 */
export interface Pin { day: string; hm?: string; line: string; place: string }
export const pinOf = (pins: Pin[], line: string, day: string, hm: string): Pin | null => pins.find(p => p.line === line && p.day === day && (!p.hm || p.hm === hm)) ?? null
/** 게시하는 날에도 열려 있는 팝업을 먼저, 그다음 새로 찍은 것. 정해 둔 자리(pin)는 그 팝업만 쓰고, 다른 자리는 정해 둔 팝업(held)을 쓰지 않는다 */
export const pickFolder = (line: 'curation' | 'tips' | 'spot', day: string, folders: Folder[], used: string[], popups: Popup[] = [], pin: Pin | null = null, held: Pin[] = []): Folder | null => {
  const open = (f: Folder) => { const p = samePopup(f.path, popups); return Number(!!p && p.start <= day && p.end >= day) }
  const mine = (f: Folder) => pin ? sameName(folderName(f.path), pin.place) : !held.some(p => p.line === line && sameName(folderName(f.path), p.place))
  return shot(day, folders, line === 'curation' ? 10 : 5, used).filter(f => !MEAL.test(f.path.normalize('NFC')) && mine(f)).sort((a, b) => open(b) - open(a))[0] ?? null
}
/** 같은 팝업이라도 고르는 까닭 · 따라 할 순서 · 사진 자리는 다른 이야기라, 같은 시리즈가 쓴 폴더만 뺀다. 시리즈가 없던 때의 릴스는 CURATION 으로 봄 */
export const usedFolders = (line: string, jobs: { source_folder: string; look: { series?: string } | null }[]): string[] => jobs.filter(j => (j.look?.series ?? 'curation') === line).map(j => j.source_folder)
export const reelJob = (line: 'curation' | 'tips' | 'spot', day: string, f: Folder, p: Popup | null = null) => ({
  title: `WHAT’S ${line.toUpperCase()} ${folderName(f.path)}`.slice(0, 120), source_folder: f.path, template: 'cuts', target_seconds: ruleOf(line).seconds, review_script: false, look: { series: line, ...PACE },
  instructions: `${{ curation: '이 팝업을 고른 까닭과 꼭 볼 것을 골라 보여 줍니다. 화면에 보이는 것만 말합니다.', tips: '가서 바로 따라 할 세 단계를 한 장면에 하나씩 보여 줍니다. 화면에 보이는 것만 말합니다.', spot: '사진 찍기 좋은 자리 한 곳을 고르고 서는 곳을 보여 줍니다. 화면에 보이는 것만 말합니다.' }[line]} ${p && p.start <= day && p.end >= day ? `${md(p.end)}까지 열립니다.${p.address ? ` 주소는 ${plain(p.address)}입니다.` : ''}` : '끝나는 날을 확인하지 못했으니 날짜와 지금 열려 있다는 말은 하지 않습니다.'}`,
})

// ── WHAT'S ROUTE: 지역마다, 한 동네에서 찍은 팝업 서너 곳과 맛집 한 곳을 걷는 순서로 잇는 릴스
//  (2026-12-26 대표 '성수와 홍대 팝업 순례를 하는 코스로 · 순례중간에 맛집 한곳에서 음식 먹고 소개' → '홍대와 성수 두군데 촬영을 하면 2개로' · 카드에서 릴스 두 편)
//  - 맛집의 이름 · 음식 · 맛은 다녀온 사람이 적은 것만 쓴다. AI 나 검색으로 채우지 않고, 금액은 적지 않는다
//  - 어느 지역인지는 촬영 폴더의 이름(20270108_잠실)이나 홈페이지 팝업 스케줄에서 같은 이름을 찾아 안다. 모르면 넣지 않는다
//  - 자리는 촬영분이 있는 지역에만 생긴다 (2026-12-31 대표 '성수 뿐만아니라 홍대 여의 잠실등을 취재분이 있으면 제작하고')
export interface Meal { name: string; dish: string; taste: string; /** 음식을 제공받았는지 */ ad: boolean }
export function mealIssue(m: Partial<Meal> | null | undefined): string {
  if (!m?.name?.trim() || !m.dish?.trim() || !m.taste?.trim()) return '다녀온 맛집의 이름, 먹은 음식, 맛을 적어 주세요'
  return money.test(`${m.name} ${m.dish} ${m.taste}`) ? '맛집 글에서 금액을 빼 주세요' : ''
}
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
const bare = (s: string) => s.normalize('NFC').toLowerCase().replace(/팝업(스토어)?|pop-?up|[^0-9a-z가-힣]/g, '')
const sameName = (a: string, b: string) => { const n = bare(a), t = bare(b); return n.length > 1 && t.length > 1 && (t.includes(n) || n.includes(t)) }
/** 촬영 폴더와 이름이 같은 홈페이지 팝업 */
export const samePopup = (path: string, popups: Popup[]): Popup | null => popups.find(p => sameName(folderName(path), popupName(p.title))) ?? null
export interface RouteJob { title: string; source_folder: string; template: 'cuts'; target_seconds: 45; review_script: false; look: { series: 'route'; folders: string[]; ad?: true } & Pace; instructions: string }
/** ROUTE 는 금요일 21시에 올리고(2026-12-31 대표 '루트 배포일정은 금요일 9시로 고정 저장해'), 지난 금요일 0시부터 올리기 전날까지 찍은 것으로 만든다: 금요일 촬영은 저녁에 끝나 그날 만들고 확인할 시간이 모자람 */
const midnight = (day: string, ago = 0) => new Date(Date.parse(`${day}T00:00:00+09:00`) - ago * 86400_000).toISOString()
const shotDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 7 * 86400_000).toISOString().slice(0, 10).replaceAll('-', '')
const inWeek = (day: string, f: Folder) => Date.parse(f.newest) >= Date.parse(midnight(day, 7)) && Date.parse(f.newest) < Date.parse(midnight(day))
/** 걸어서 도는 지역. 홈페이지 일정의 지역과 이름을 맞춤 */
const AREAS: [string, RegExp][] = [['성수', /성수|서울숲|뚝섬/], ['홍대', /홍대|연남|합정|상수|망원/], ['여의도', /여의|더현대/], ['영등포', /영등포|문래/], ['잠실', /잠실|롯데월드|석촌/], ['용산', /용산|한남|이태원/], ['강남', /강남|코엑스|삼성동|압구정|청담|신사|가로수길/]]
const near = (s: string) => AREAS.find(([, re]) => re.test(s))?.[0] ?? ''
/** 촬영 폴더에 사람이 적은 지역. 날짜 뒤에 붙인 이름(20270108_잠실)이 먼저이고, 목록에 없는 곳(_명동)도 적은 그대로 씀 */
function labelOf(path: string): string {
  const parts = path.normalize('NFC').split('/').slice(0, -2), tail = parts.map(x => /^\d{6,8}[\s_-]+(.+)$/.exec(x.trim())?.[1] ?? '').filter(Boolean).at(-1) ?? ''
  return near(tail) || (/^[가-힣]{2,6}$/.test(tail) && !/팝업|촬영|편집|작업|원본|영상|사진/.test(tail) ? tail : '') || near(parts.slice(parts.findIndex(x => x === '팝업 아이템') + 1).join('/'))
}
/** 그 팝업의 지역: 홈페이지 일정에 같은 이름이 있으면 일정이 먼저('도심 · 기타'는 걸어서 돌 수 있는 한 곳이 아니라 폴더 이름으로). 모르면 비움 */
const areaOf = (path: string, p: Popup | null) => { const a = p ? near(p.region) : ''; return (a === '여의도' && isYdp(p!.address) ? '영등포' : a) || labelOf(path) }
/** 홈페이지 일정은 여의도와 영등포역 둘레를 한 지역으로 적지만 걸어서 이어지지 않아 주소로 나눔 (2026-12-31 대표 '홍대와 영등포를 구분할 수 있어 두편으로': 두 동네를 한 편에 섞지 않음) */
const isYdp = (address?: string | null) => /영등포|문래|영중로|경인로/.test(address ?? '') && !/여의|더현대|국제금융로|의사당대로|은행로|63로/.test(address ?? '')
/** 지난 금요일부터 찍은 팝업 가운데 올리는 날에도 열려 있는 것 */
const walked = (day: string, folders: Folder[], popups: Popup[], used: string[]) => shot(day, folders, 5, used).filter(f => inWeek(day, f) && !MEAL.test(f.path.normalize('NFC')))
  .map(f => ({ f, p: samePopup(f.path, popups) })).filter(({ p }) => !p || (p.start <= day && p.end >= day)).map(x => ({ ...x, area: areaOf(x.f.path, x.p) }))
export const ROUTE_MIN = 2
/** ROUTE 를 만들 지역: 팝업 두 곳 이상 찍은 곳만, 많이 찍은 곳부터. 촬영분이 없는 지역은 자리도 만들지 않고, 이미 ROUTE 로 만든 폴더(used)는 세지 않는다 (2026-12-31 대표) */
export function routeAreas(friday: string, folders: Folder[], popups: Popup[], used: string[] = []): string[] {
  const n = new Map<string, number>()
  for (const x of walked(friday, folders, popups, used)) if (x.area) n.set(x.area, (n.get(x.area) ?? 0) + 1)
  return [...n].filter(([, k]) => k >= ROUTE_MIN).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).map(([a]) => a)
}
/** 지난 금요일부터 찍은 것이 있는지. 없으면 홈페이지 자료를 읽을 것도 없음 */
export const shotSince = (friday: string, folders: Folder[]) => shot(friday, folders, 5, []).some(f => inWeek(friday, f))
/** 걷는 차례를 정할 자리. 지도가 있는 동네는 지도 자리, 없는 동네는 좌표(m) */
const spotAt = (region: string, p: Popup | null): [number, number] | null => (!p ? null : MAPS[region] ? pinAt(region, p) : p.lat && p.lng ? [p.lng * 88300, p.lat * 111000] : null)
export function makeRoute(region: string, day: string, folders: Folder[], popups: Popup[], meal: Partial<Meal> | null, used: string[]): { job: RouteJob | null; title: string; wait: string[] } {
  const title = `WHAT’S ROUTE ${region} ${md(day)}`, seen = walked(day, folders, popups, used).filter(x => x.area === region).slice(0, 4)
  const food = shot(day, folders, 3, used).find(f => inWeek(day, f) && MEAL.test(folderName(f.path)) && labelOf(f.path) === region)
  const wait: string[] = []
  if (seen.length < ROUTE_MIN) wait.push(`지난 금요일부터 ${region}에서 찍은 팝업 ${seen.length}곳 (${ROUTE_MIN}곳부터 만듦). 촬영 폴더의 날짜 뒤에 '_${region}'을 붙여 주세요`)
  if (!food) wait.push(`맛집 촬영 폴더를 기다립니다 (예: ${shotDay(day)}_${region} / 맛집 가게이름 / 영상)`)
  const issue = mealIssue(meal)
  if (issue) wait.push(issue)
  if (wait.length) return { job: null, title, wait }
  const spots = seen.map(x => ({ ...x, at: spotAt(region, x.p) })), list = spots.every(x => x.at) ? walk(spots as (typeof spots[number] & { at: [number, number] })[]) : spots, half = Math.ceil(list.length / 2), m = meal as Meal
  const rows = list.map(({ f, p }) => [p ? popupName(p.title) : folderName(f.path), p?.address && `주소 ${plain(p.address)}`, p && `${md(p.end)}까지 (${date(p.end).getUTCMonth() + 1}.${date(p.end).getUTCDate()})`].filter(Boolean).join(' | '))
  rows.splice(half, 0, [`맛집 ${plain(m.name)}`, `먹은 음식 ${plain(m.dish)}`, `맛 ${plain(m.taste)}`].join(' | '))
  const paths = list.map(x => x.f.path); paths.splice(half, 0, food!.path)
  // 완성본은 맛집 폴더에 둔다: 팝업 폴더는 CURATION 이 따로 쓰므로 '이미 쓴 폴더'가 되면 안 된다
  return { title, wait, job: { title, source_folder: food!.path, template: 'cuts', target_seconds: 45, review_script: false, look: { series: 'route', folders: paths, ...PACE, ...(m.ad ? { ad: true as const } : {}) },
    instructions: `${region}에서 걷는 순서입니다. 번호는 클립 이름 앞의 번호와 같습니다.\n${rows.map((r, i) => `${i + 1}번 ${r}`).join('\n')}`.slice(0, 2000) } }
}
