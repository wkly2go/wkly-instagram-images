// 아티스트 일정 화면의 계산 (2027-01-02 대표 · 모으는 규칙 supabase/functions/artist-schedule/rules.ts · 화면 StarDesk)
//  고르고 시각을 제안하는 데까지만 한다. 취재 일정에 넣는 것은 사람이 누를 때만
import { addDays, mondayOf, timeLabel, toDateKey, weekday } from '../date.ts'
import { CATS, KINDS, nameKey, type Cat, type Kind, type Owner } from '../../../supabase/functions/artist-schedule/rules.ts'
import { saveableSchedule, scheduleLimits, type NewsEvent } from './newsSchedule.ts'

export { CATS, KINDS, type Cat, type Kind, type Owner }
export interface StarSource { id: string; name: string; url: string; link: string; about: string; parser: string; owner: Owner; kind: Kind; who: string; agency: string; sport: string; enabled: boolean; checked_at: string | null; ok_at: string | null; count: number | null; note: string }
export interface StarPerson { id: string; name: string; alt: string; kind: Kind; agency: string; sport: string; active: boolean; by_hand: boolean }
export interface StarRow { id: string; source_id: string; who: string; kind: Kind; agency: string; sport: string; cat: Cat; title: string; starts_on: string; ends_on: string; time: string; place: string; home: boolean | null; detail: string; url: string; hidden: boolean; changed_at: string | null; gone_at: string | null }
export interface PopupLite { id: string; title: string; starts: string | null; ends: string | null; venue: string; region: string }
/** 화면의 한 줄. 여러 곳에 올라온 같은 일정은 하나로 */
export interface Star extends Omit<StarRow, 'source_id' | 'hidden'> { ids: string[]; names: string[]; teams: string[]; owner: Owner | '더위클리'; from: { name: string; url: string }[] }

/** 저절로 모으지 못하는 곳. 2027-01-02 에 하나씩 확인한 결과 */
export const CLOSED: { name: string; why: string; url: string }[] = [
  { name: 'SM, JYP 공식 홈페이지', why: '자동으로 모으는 것을 막아 두었습니다.', url: 'https://www.jype.com' },
  { name: '위버스 (하이브 팬 커뮤니티)', why: '약관이 개인의 비영리 이용만 허락합니다.', url: 'https://weverse.io' },
  { name: '스타쉽 공지', why: '행사 날짜가 공지 글 안에만 있어 직접 보셔야 합니다.', url: 'https://www.starship-ent.com' },
  { name: '큐브 공식 홈페이지', why: '일정 메뉴가 없습니다.', url: 'https://www.cubeent.co.kr' },
  { name: 'KBL (프로농구)', why: '내려받을 수 있는 일정이 없습니다.', url: 'https://www.kbl.or.kr' },
  { name: '공연예술통합전산망 (KOPIS)', why: '회사 이름으로 무료 이용 신청을 하면 뒤에 이을 수 있습니다.', url: 'https://www.kopis.or.kr' },
]

/** 이름이 글 안에 있는지. 영문은 낱말 경계로, 한글 두 글자 이름은 앞뒤가 다른 한글이면 아님 */
export function mentions(text: string, name: string): boolean {
  const n = name.trim()
  if (n.length < 2) return false
  const body = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return /[가-힣]/.test(n) ? new RegExp(`(?<![가-힣])${body}(?=$|[^가-힣]|[은는이가을를의과와도]([^가-힣]|$)|에게|에서|한테|님|씨)`).test(text) : new RegExp(`(?<![A-Za-z0-9])${body}(?![A-Za-z0-9])`, 'i').test(text)
}
const has = (text: string, p: StarPerson) => [p.name, ...p.alt.split(',')].some(n => mentions(text, n))
export const teamsOf = (title: string) => { const m = /^(?:\[[^\]]*\]\s*)?(.+?)\s+vs\.?\s+(.+)$/i.exec(title); return m ? [m[1].trim(), m[2].trim()] : [] }
const sameTeam = (team: string, agency: string) => !!agency && nameKey(team).includes(nameKey(agency))
const overlap = (a: { starts_on: string; ends_on: string }, b: { starts_on: string; ends_on: string }) => a.starts_on <= b.ends_on && b.starts_on <= a.ends_on

export function starsOf(rows: readonly StarRow[], sources: readonly StarSource[], people: readonly StarPerson[], popups: readonly PopupLite[], today: string): Star[] {
  const src = new Map(sources.filter(s => s.enabled).map(s => [s.id, s])), byName = new Map(people.filter(p => !p.sport).flatMap(p => [p.name, p.alt].filter(Boolean).map(n => [nameKey(n), p] as const)))
  const out: Star[] = []
  const add = (s: Star) => {
    // 서로 다른 곳에 올라온 같은 인물 · 같은 분류 · 겹치는 날짜는 한 줄로. 공식에 적힌 날과 시각이 먼저
    const key = nameKey(s.who), twin = key && !s.sport ? out.find(o => nameKey(o.who) === key && o.cat === s.cat && overlap(o, s) && !o.from.some(f => s.from.some(g => g.name === f.name))) : undefined
    if (!twin) { out.push(s); return }
    const main = s.owner === '공식' && twin.owner !== '공식' ? s : twin, rest = main === s ? twin : s
    Object.assign(twin, { ...rest, ...main, time: main.time || rest.time, place: main.place || rest.place, home: main.home ?? rest.home, detail: main.detail || rest.detail, title: twin.title, ids: [...twin.ids, ...s.ids], from: [...twin.from, ...s.from] })
  }
  for (const r of rows) {
    const s = src.get(r.source_id)
    if (!s || r.hidden || r.gone_at || r.ends_on < today) continue
    const teams = r.sport ? teamsOf(r.title) : []
    const found = r.sport ? people.filter(p => p.sport === r.sport && teams.some(t => sameTeam(t, p.agency))) : r.who ? [byName.get(nameKey(r.who))].flatMap(p => (p ? [p] : [])) : people.filter(p => !p.sport && p.kind === r.kind && has(`${r.title} ${r.detail}`, p))
    if (found.length && found.every(p => !p.active)) continue // 보지 않기로 한 인물
    const on = found.filter(p => p.active), p = on[0]
    add({ ...r, who: r.sport ? '' : p?.name ?? r.who, kind: r.sport ? '스포츠 스타' : p?.kind ?? r.kind, agency: r.sport ? '' : p?.agency || r.agency, ids: [r.id], names: on.map(x => x.name), teams, owner: s.owner, from: [{ name: s.name, url: r.url || s.link || s.url }] })
  }
  for (const p of popups) {
    if (!p.starts || (p.ends ?? p.starts) < today) continue
    const on = people.filter(x => x.active && has(p.title, x))
    if (!on.length) continue
    out.push({ id: p.id, ids: [p.id], who: on[0].name, names: on.map(x => x.name), kind: on[0].kind, agency: on[0].agency, sport: on[0].sport, teams: [], cat: '팝업·전시', title: p.title, starts_on: p.starts, ends_on: p.ends ?? p.starts, time: '', place: [p.venue, p.region].filter(Boolean).join(', '), home: true, detail: '', url: `/review?m=popup&popup=${p.id}`, changed_at: null, gone_at: null, owner: '더위클리', from: [{ name: '우리 팝업 스케줄', url: `/review?m=popup&popup=${p.id}` }] })
  }
  return out.sort((a, b) => from(a, today).localeCompare(from(b, today)) || a.time.localeCompare(b.time) || a.title.localeCompare(b.title, 'ko'))
}
/** 이미 시작한 긴 일정은 오늘 자리에 */
const from = (s: Star, today: string) => (s.starts_on < today ? today : s.starts_on)

/** 국내에서 열려 직접 가서 취재할 수 있는 것 */
export const canVisit = (s: Star) => s.home === true && ['팝업·전시', '팬미팅', '공연', '시상식·행사', '경기'].includes(s.cat)
export type Way = 'visit' | 'write' | 'all'
export interface Filter { way: Way; kind: Kind | ''; group: string; cat: Cat | ''; owner: Owner | '더위클리' | ''; weeks: number; find: string }
export const START: Filter = { way: 'visit', kind: '', group: '', cat: '', owner: '', weeks: 4, find: '' }
/** 소속사. 스포츠는 구단 */
export const groupsOf = (s: Star) => (s.teams.length ? s.teams : s.agency ? [s.agency] : [])
export function pick(list: readonly Star[], f: Filter, today: string): Star[] {
  const until = f.weeks ? addDays(today, f.weeks * 7) : '9999-12-31', q = nameKey(f.find)
  return list.filter(s => (f.way === 'all' || canVisit(s) === (f.way === 'visit')) && (!f.kind || s.kind === f.kind) && (!f.group || groupsOf(s).includes(f.group)) && (!f.cat || s.cat === f.cat) && (!f.owner || s.owner === f.owner) && s.starts_on <= until
    && (!q || nameKey(`${s.title} ${s.who} ${s.names.join(' ')} ${s.agency} ${s.place} ${s.sport}`).includes(q)))
}
export function weeksOf(list: readonly Star[], today: string): { monday: string; rows: Star[] }[] {
  const m = new Map<string, Star[]>()
  for (const s of list) { const k = mondayOf(from(s, today)); m.set(k, [...(m.get(k) ?? []), s]) }
  return [...m].map(([monday, rows]) => ({ monday, rows }))
}

const LEAD: Partial<Record<Cat, number>> = { '공연': 3, '팬미팅': 3, '시상식·행사': 3, '경기': 2 }
const SEAT: Partial<Record<Cat, string>> = { '공연': '15:00', '팬미팅': '14:00', '시상식·행사': '16:00', '경기': '16:00', '팝업·전시': '14:00' }
export interface Plan { day: string; time: string }
/** 취재할 날과 시각 제안. 여러 날이면 가장 가까운 금요일(현장 취재하는 날), 시작 시각을 알면 공연 3시간 · 경기 2시간 전, 모르면 낮 시각 */
export function suggest(s: Star, today: string): Plan {
  const first = s.starts_on > today ? s.starts_on : s.ends_on > today ? addDays(today, 1) : today
  let day = first
  if (canVisit(s) && s.cat !== '경기' && addDays(s.starts_on, 2) < s.ends_on) for (let d = first; d <= s.ends_on && d < addDays(first, 7); d = addDays(d, 1)) if (weekday(d) === '금') { day = d; break }
  if (!canVisit(s)) return { day, time: '10:00' }
  const lead = LEAD[s.cat], h = s.time && lead && day === s.starts_on ? Number(s.time.slice(0, 2)) - lead : NaN
  return { day, time: h >= 8 ? `${String(h).padStart(2, '0')}${s.time.slice(2)}` : SEAT[s.cat] ?? '14:00' }
}
const WHAT: Partial<Record<Cat, string>> = {
  '팝업·전시': '공간 입구와 동선, 포토존, 굿즈와 체험, 대기 방법, 관람 정보', '팬미팅': '입장 줄과 굿즈 판매대, 행사장 밖 팬 이벤트와 래핑', '공연': '공연장 밖 포토존과 굿즈 판매대, 팬 이벤트 부스, 래핑과 응원 공간',
  '시상식·행사': '레드카펫과 포토월 취재 신청, 행사장 밖 체험 부스', '경기': '경기장 팬 이벤트와 굿즈숍, 선수 사인회, 먹거리와 좌석 공간', '개봉·첫 방송': '개봉 기념 팝업과 전시가 있는지, 배급사 보도자료', '발매': '발매 기념 팝업과 청음회가 있는지, 소속사 보도자료', '예매': '예매 시각과 방법, 좌석과 가격', '방송': '방송 편성 확인',
}
/** 그 주 수요일까지 확정 */
export function decideBy(day: string, today: string): string {
  const wed = addDays(mondayOf(day), 2), by = wed < day ? wed : addDays(wed, -7)
  return by >= today ? by : ''
}
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 (${weekday(d)})`
export const spanOf = (s: Pick<Star, 'starts_on' | 'ends_on' | 'time'>) => md(s.starts_on) + (s.ends_on !== s.starts_on ? ` ~ ${md(s.ends_on)}` : '') + (s.time ? ` ${s.time}` : '')

/** 취재 일정 한 줄. 모은 일정과 같은 번호를 써서 다시 골라도 한 번만 들어간다. 취소했던 것은 되살림 */
export function toEvent(s: Star, p: Plan, assignee: string, today: string, had?: NewsEvent): NewsEvent {
  const visit = canVisit(s), by = decideBy(p.day, today), start = `${p.day}T${p.time}`
  const end = new Date(Date.parse(`${start}:00+09:00`) + 2 * 3600_000).toISOString(), cut = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + '…' : t)
  const details = [
    `원래 일정: ${s.title}, ${spanOf(s)}${s.time ? '' : ' (시각은 공지 확인)'}`,
    s.names.length || s.who ? `인물: ${(s.names.length ? s.names : [s.who]).join(', ')} (${[s.kind, ...groupsOf(s)].join(', ')})` : groupsOf(s).length ? `구단: ${groupsOf(s).join(', ')}` : '',
    `볼 것: ${WHAT[s.cat] ?? '공식 공지 확인'}`,
    visit ? (by ? `${md(by)}까지 취재와 촬영이 되는지 확정` : '날짜가 가까우니 취재와 촬영이 되는지 바로 확인') : '현장 방문 없이 기사로 다룰 일정',
    s.owner === '팬' ? '팬이나 개인이 올린 일정입니다. 공식 공지로 날짜를 다시 확인해 주세요.' : s.owner === '모음' ? '여러 발표를 모은 자료입니다. 아래 출처에서 날짜를 다시 확인해 주세요.' : '',
    ...s.from.map(f => `출처: ${f.name} ${f.url.startsWith('/') ? '' : f.url}`.trim()),
  ].filter(Boolean).join('\n')
  return saveableSchedule({ id: had?.id ?? s.id, title: cut(`[${visit ? '취재' : '기사'}] ${s.sport ? s.sport + ' ' : ''}${s.title}`, scheduleLimits.title), location: cut(visit ? s.place : '', scheduleLimits.location), details: cut(details, scheduleLimits.details), assignee, status: 'tentative', article_id: had?.article_id ?? null, starts_at: start, ends_at: end, ...(had?.updated_at ? { updated_at: had.updated_at } : {}) }, start, `${toDateKey(end)}T${timeLabel(end)}`)
}
export const planned = (s: Star, events: readonly NewsEvent[]) => events.find(e => s.ids.includes(e.id))
/** 두 시간 안에 겹치는 다른 취재 */
export function clash(p: Plan, id: string, events: readonly Pick<NewsEvent, 'id' | 'title' | 'starts_at' | 'status'>[]): string {
  const at = Date.parse(`${p.day}T${p.time}:00+09:00`)
  return events.find(e => e.id !== id && e.status !== 'cancelled' && Math.abs(Date.parse(e.starts_at) - at) < 2 * 3600_000)?.title ?? ''
}

/** 먼저 볼 만한 것. 취재 허락을 받을 사흘은 남은 것부터. 공간이 있는 일정이 앞이고 한 인물에 하나씩 */
export function recommend(list: readonly Star[], events: readonly NewsEvent[], today: string, n = 5): Star[] {
  const score = (s: Star) => ({ '팝업·전시': 6, '팬미팅': 4, '공연': 4, '시상식·행사': 3 } as Partial<Record<Cat, number>>)[s.cat]! + (s.owner === '팬' ? 0 : 1) + (/서울|성수|홍대|잠실|고척|KSPO|올림픽공원/.test(s.place) ? 1 : 0) + (s.names.length ? 1 : 0)
  const seen = new Set<string>(), soon = addDays(today, 3), until = addDays(today, 28)
  // 같은 인물의 같은 분류 · 겹치는 날을 이미 넣었으면 다시 권하지 않는다
  const done = list.filter(s => planned(s, events)), again = (s: Star) => !!s.who && done.some(d => d.cat === s.cat && nameKey(d.who) === nameKey(s.who) && overlap(d, s))
  return list.filter(s => canVisit(s) && s.cat !== '경기' && !again(s) && s.ends_on >= soon && s.starts_on <= until && !planned(s, events)).map(s => ({ s, p: score(s) })).sort((a, b) => b.p - a.p || a.s.starts_on.localeCompare(b.s.starts_on))
    .flatMap(({ s }) => { const k = nameKey(s.who || s.title); if (seen.has(k)) return []; seen.add(k); return [s] }).slice(0, n)
}

/** 취재 일정에 넣은 뒤에 원래 일정이 바뀌거나 빠진 것. 취재 일정을 다시 저장하면 사라진다 */
export function moved(rows: readonly StarRow[], events: readonly NewsEvent[], now = Date.now()): { event: NewsEvent; say: string }[] {
  return rows.flatMap(r => {
    const e = events.find(x => x.id === r.id)
    if (!e?.updated_at || e.status === 'cancelled' || e.status === 'done' || Date.parse(e.ends_at) < now) return []
    const after = (t: string | null) => !!t && Date.parse(t) > Date.parse(e.updated_at!)
    return after(r.gone_at) ? [{ event: e, say: '원래 일정이 목록에서 빠졌습니다. 취소됐는지 확인해 주세요.' }] : after(r.changed_at) ? [{ event: e, say: `원래 일정이 ${spanOf(r)}로 바뀌었습니다.` }] : []
  })
}
/** 사흘 넘게 새로 읽지 못한 곳은 옛 자료라고 알린다 */
export const stale = (s: StarSource, now = Date.now()) => s.enabled && (!!s.note || (!!s.checked_at && (!s.ok_at || now - Date.parse(s.ok_at) > 3 * 86400_000)))
