// 아티스트 일정 모으기 규칙 (2027-01-02 대표 '각 엔터테인먼트 회사의 아티스트 스케줄과 펜클럽의 아트스트 스케줄을 취합해서 취제 일정 짜는 기능' · '아트스트 종류에 따라 구분해주고 스포츠 스타일정도 추가해서 구분해줘 소속사도 구분하고')
//  서버(index.ts) · 화면(src/lib/studio/stars.ts) · 시험(tests/stars.test.ts)이 같이 쓴다. AI 를 쓰지 않는다
//  공개된 일정만 모은다. 공항 · 출입국 · 숙소처럼 사생활을 쫓게 되는 일정은 PRIVATE 에서 버린다 — 풀지 말 것
//  날짜가 적혀 있지 않으면 짐작해서 넣지 않는다
export const KINDS = ['아이돌', '솔로 가수', '배우', '스포츠 스타', '내한 아티스트', '그 밖'] as const
export type Kind = typeof KINDS[number]
export const CATS = ['팝업·전시', '팬미팅', '공연', '시상식·행사', '경기', '개봉·첫 방송', '발매', '방송', '예매', '그 밖'] as const
export type Cat = typeof CATS[number]
/** 누가 올린 일정인지. 팬이 만든 것을 공식으로 적지 않는다 */
export const OWNERS = ['공식', '모음', '팬'] as const
export type Owner = typeof OWNERS[number]
export const PARSERS = ['kpopcal', 'yg', 'bighit', 'ics'] as const

export interface Source { id: string; name: string; url: string; parser: typeof PARSERS[number]; owner: Owner; kind: Kind; who: string; agency: string; sport: string }
export interface Found {
  uid: string; who: string; kind: Kind; agency: string; sport: string; cat: Cat; title: string
  starts_on: string; ends_on: string; /** 한국 시각. 모르면 빈칸 */ time: string
  place: string; /** 국내 true · 해외 false · 모르면 null */ home: boolean | null; detail: string; url: string
}
export interface Person { name: string; alt: string; kind: Kind; agency: string; sport: string }
export interface Batch { events: Found[]; people: Person[] }

const PRIVATE = /공항|출국|입국|귀국|숙소|자택|집\s?앞|사생|airport|departure|dorm\b/i
const DAY = /^\d{4}-\d{2}-\d{2}$/
const isDay = (s: unknown): s is string => typeof s === 'string' && DAY.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s
export const addDay = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400_000).toISOString().slice(0, 10)
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const web = (v: unknown, or: string) => { try { const u = new URL(String(v)); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href.slice(0, 1000) : or } catch { return or } }
/** 앞뒤 빈칸 · 대소문자 · 가운데 기호가 달라도 같은 이름으로 봄 */
export const nameKey = (s: string) => s.normalize('NFC').toLowerCase().replace(/[\s·.\-_'’()]/g, '')

const AGENCY: [RegExp, string][] = [
  [/^SM Ent/i, 'SM엔터테인먼트'], [/JYP/i, 'JYP엔터테인먼트'], [/^YG Ent/i, 'YG엔터테인먼트'], [/^Starship/i, '스타쉽엔터테인먼트'],
  [/BIGHIT/i, '빅히트 뮤직 (하이브)'], [/BELIFT/i, '빌리프랩 (하이브)'], [/PLEDIS/i, '플레디스 (하이브)'], [/^KOZ/i, 'KOZ엔터테인먼트 (하이브)'], [/Source Music/i, '쏘스뮤직 (하이브)'],
  [/^YX LABELS/i, 'YX 레이블즈 (하이브)'], [/HYBE x Geffen/i, '하이브 × 게펜 레코드'], [/^THE BLACK LABEL/i, '더블랙레이블'], [/^KQ Ent/i, 'KQ엔터테인먼트'], [/^WAKEONE/i, '웨이크원'],
  [/^Galaxy Corp/i, '갤럭시코퍼레이션'], [/^EDAM/i, '이담엔터테인먼트'], [/^FNC/i, 'FNC엔터테인먼트'], [/^Cube/i, '큐브엔터테인먼트'], [/^High Up/i, '하이업엔터테인먼트'], [/^S2 Ent/i, 'S2엔터테인먼트'], [/^LAPONE/i, '라포네엔터테인먼트'], [/^Independent/i, '소속사 확인 안 됨'],
]
export const agencyOf = (raw: string) => AGENCY.find(([re]) => re.test(raw))?.[1] ?? text(raw, 80)

/** 제목에 적힌 말이 먼저, 없으면 출처가 준 갈래 */
export function catOf(title: string, base: Cat): Cat {
  if (/예매|티켓\s?오픈|ticket(ing)? open/i.test(title)) return '예매'
  if (/팝업|전시|생일\s?카페|컵홀더|pop-?up|exhibition/i.test(title)) return '팝업·전시'
  if (/팬\s?미팅|팬\s?콘|팬\s?사인|팬\s?파티|fan\s?(meeting|con|sign|party)/i.test(title)) return '팬미팅'
  if (base !== '그 밖') return base
  if (/콘서트|투어|공연|concert|tour|live in/i.test(title)) return '공연'
  if (/시상식|어워즈|페스티벌|축제|행사|awards?|festival/i.test(title)) return '시상식·행사'
  if (/방송|출연|라디오|생방|on air/i.test(title)) return '방송'
  return '그 밖'
}
const KR = /korea(?!town)|서울|부산|인천|고양|수원|대구|대전|광주|울산|제주|일산|고척|잠실|올림픽공원|KSPO|\b(seoul|busan|incheon|goyang|suwon|daegu|daejeon|gwangju|ulsan|jeju)\b/i
const homeOf = (place: string) => (!place || /^tbd|미정$/i.test(place) ? null : KR.test(place))
const made = (f: Omit<Found, 'ends_on'> & { ends_on?: string }): Found | null => {
  const title = text(f.title, 200), ends_on = isDay(f.ends_on) && f.ends_on >= f.starts_on ? f.ends_on : f.starts_on
  if (!title || !isDay(f.starts_on) || PRIVATE.test(title)) return null
  return { ...f, title, ends_on, uid: f.uid.slice(0, 300), who: text(f.who, 80), place: text(f.place, 160), detail: text(f.detail, 500), time: /^([01]\d|2[0-3]):[0-5]\d$/.test(f.time) ? f.time : '' }
}
const keep = (list: (Found | null)[]) => [...new Map(list.flatMap(f => (f ? [[f.uid, f] as const] : []))).values()]

// ── kpopcal.com 공개 자료 (CC BY 4.0 · 화면에 출처를 적는 조건)
interface KArtist { name: string; name_ko?: string; slug: string; kind?: string; agency?: string }
interface KEvent { id: string; category: string; type: string; title: string; title_ko?: string; date: string; end_date?: string | null; time_kst?: string; location?: string; location_ko?: string; description?: string; description_ko?: string; source_url?: string; confirmed?: boolean; artist?: { slug: string; name: string; name_ko?: string } | null }
const KTYPE: Record<string, Cat> = { comeback: '발매', release: '발매', tour: '공연', ticketing: '예매', musicshow: '방송', awards: '시상식·행사', festival: '시상식·행사', premiere: '개봉·첫 방송' }
function kpopcal(raw: string, s: Source): Batch {
  const d = JSON.parse(raw) as { artists?: KArtist[]; events?: KEvent[] }
  if (!Array.isArray(d.events) || !d.events.length || !Array.isArray(d.artists)) throw new Error('shape')
  const people = d.artists.map(a => ({ slug: a.slug, name: text(a.name_ko || a.name, 80), alt: text(a.name, 80), kind: (a.kind === 'soloist' ? '솔로 가수' : '아이돌') as Kind, agency: agencyOf(a.agency ?? ''), sport: '' }))
  const events = d.events.map(e => {
    const screen = e.category === 'kdrama' || e.category === 'kmovie'
    // 음식 · 문화 축제는 아티스트 일정이 아니다
    if (!screen && e.category !== 'kpop' && !e.artist) return null
    const p = people.find(x => x.slug === e.artist?.slug), title = e.title_ko || e.title, cat = catOf(screen ? '' : title, KTYPE[e.type] ?? '그 밖')
    const where = e.location ?? '', out = ['공연', '팬미팅', '팝업·전시', '시상식·행사'].includes(cat) || e.category === 'kmovie'
    return made({
      uid: e.id, who: p?.name ?? (e.artist ? e.artist.name_ko || e.artist.name : ''), kind: p?.kind ?? (screen ? '배우' : '아이돌'), agency: p?.agency ?? '', sport: '', cat,
      title: e.confirmed === false ? `${title} (미확정)` : title, starts_on: e.date, ends_on: e.end_date ?? undefined, time: e.time_kst ?? '', place: e.location_ko || where,
      home: out ? homeOf(`${where} ${e.location_ko ?? ''}`.trim()) : null, detail: e.description_ko || e.description || '', url: web(e.source_url, s.url),
    })
  })
  return { events: keep(events), people: people.map(({ slug: _, ...p }) => p) }
}

// ── YG 공식 홈페이지 이달 일정
const plain = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&(amp|lt|gt|quot|nbsp|apos);/g, (_, k: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'" })[k] ?? ' ').replace(/\s+/g, ' ').trim()
function yg(raw: string, s: Source): Batch {
  const html = raw.replace(/<!--[\s\S]*?-->/g, ''), month = /id="current-month"[^>]*>\s*(\d{4})\.(\d{2})/.exec(html), list = /<ul class="schedule_list">([\s\S]*?)<\/ul>/.exec(html)?.[1]
  if (!month || list == null) throw new Error('shape')
  const events = [...list.matchAll(/<li>([\s\S]*?)<\/li>/g)].map(([, li]) => {
    const md = /class="date[^"]*">[\s\S]*?(\d{2})\.(\d{2})/.exec(li), title = plain(/<b>([\s\S]*?)<\/b>/.exec(li)?.[1] ?? ''), place = plain(/<em>([\s\S]*?)<\/em>/.exec(li)?.[1] ?? '')
    if (!md || md[1] !== month[2]) return null
    const day = `${month[1]}-${md[1]}-${md[2]}`, icon = /schedule_ic_(\w+)/.exec(li)?.[1] ?? '', city = /\bIN ([A-Z][A-Z .]+)$/.exec(title)?.[1] ?? '', cat = catOf(title, /concert|stage/.test(icon) ? '공연' : /tele|tv|radio/.test(icon) ? '방송' : '그 밖')
    return made({ uid: `${day}:${title}`, who: s.who, kind: s.kind, agency: s.agency, sport: '', cat, title, starts_on: day, time: /class="time[^"]*">\s*(\d{2}:\d{2})/.exec(li)?.[1] ?? '', place: [place, city].filter(Boolean).join(', '), home: cat === '방송' ? null : city ? KR.test(city) : KR.test(`${title} ${place}`) || null, detail: '', url: s.url })
  })
  return { events: keep(events), people: [] }
}

// ── 빅히트 뮤직 공식 홈페이지 투어 일정. 이어진 날은 한 줄로
const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER']
function bighit(raw: string, s: Source): Batch {
  if (!/TourList_|TourItem_/.test(raw)) throw new Error('shape')
  const rows = [...raw.matchAll(/TourItem_tour-item__date__[^>]*>([^<]*)<[\s\S]{0,200}?TourItem_tour-item__city__[^>]*>([^<]*)<[\s\S]{0,200}?TourItem_tour-item__venue__[^>]*>([^<]*)</g)].flatMap(m => {
    const d = /^([A-Z]+) (\d{1,2}), (\d{4})$/.exec(plain(m[1]).toUpperCase()), mon = d ? MONTHS.indexOf(d[1]) + 1 : 0
    return d && mon ? [{ day: `${d[3]}-${String(mon).padStart(2, '0')}-${d[2].padStart(2, '0')}`, city: plain(m[2]), venue: plain(m[3]) }] : []
  }).sort((a, b) => a.day.localeCompare(b.day))
  const runs: { day: string; end: string; city: string; venue: string }[] = []
  for (const r of rows) {
    const last = runs.at(-1)
    if (last && last.city === r.city && last.venue === r.venue && r.day <= addDay(last.end, 2)) last.end = r.day
    else runs.push({ ...r, end: r.day })
  }
  return { people: [], events: keep(runs.map(r => made({ uid: `${r.city}:${r.day}`, who: s.who, kind: s.kind, agency: s.agency, sport: '', cat: '공연', title: `${s.who} 투어, ${r.city}`, starts_on: r.day, ends_on: r.end, time: '', place: [/^tbd$/i.test(r.venue) ? '' : r.venue, r.city].filter(Boolean).join(', '), home: KR.test(r.city), detail: '', url: s.url }))) }
}

// ── 구독 캘린더(.ics). 팬이 만든 캘린더와 경기 일정
const unesc = (v: string) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1')
export function when(line: string): { day: string; time: string } | null {
  const m = /(?:^|:)(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{0,2}(Z?))?\s*$/.exec(line)
  if (!m) return null
  const day = `${m[1]}-${m[2]}-${m[3]}`
  if (!isDay(day)) return null
  if (!m[4]) return { day, time: '' }
  if (!m[6]) return { day, time: `${m[4]}:${m[5]}` } // 시간대가 적힌 캘린더는 모두 한국 시간대
  const at = new Date(Date.parse(`${day}T${m[4]}:${m[5]}:00Z`) + 9 * 3600_000).toISOString()
  return { day: at.slice(0, 10), time: at.slice(11, 16) }
}
function ics(raw: string, s: Source, today: string): Batch {
  if (!/BEGIN:VCALENDAR/.test(raw)) throw new Error('shape')
  const body = raw.replace(/\r?\n[ \t]/g, '').replace(/BEGIN:VALARM[\s\S]*?END:VALARM/g, '')
  const events = [...body.matchAll(/BEGIN:VEVENT([\s\S]*?)END:VEVENT/g)].map(([, v]) => {
    const line = (k: string) => new RegExp(`^${k}((?:;[^:\\r\\n]*)?:[^\\r\\n]*)`, 'm').exec(v)?.[1] ?? '', val = (k: string) => unesc(line(k).replace(/^[^:]*:/, '')).trim()
    const a = when(line('DTSTART')), b = when(line('DTEND'))
    if (!a || /CANCELLED/i.test(val('STATUS'))) return null
    let start = a.day, end = b ? (a.time ? a.day : addDay(b.day, -1)) : a.day
    // 해마다 돌아오는 날(생일 · 데뷔일)은 다음에 올 날로
    if (/FREQ=YEARLY/i.test(line('RRULE')) && start < today) { const md = start.slice(4), y = Number(today.slice(0, 4)); start = end = `${y}${md}` >= today ? `${y}${md}` : `${y + 1}${md}`; if (!isDay(start)) return null }
    const summary = val('SUMMARY').replace(/\p{Extended_Pictographic}|\uFE0F/gu, '').replace(/\s+/g, ' ').trim(), note = val('DESCRIPTION').replace(/^ENCODING.*$/, ''), visit = s.kind === '내한 아티스트'
    const cat = s.sport ? '경기' : catOf(summary, visit ? '공연' : '그 밖')
    return made({
      uid: val('UID') || `${start}:${summary}`, who: s.who || (visit ? summary.replace(/^[^·]*(예매|오픈)[^·]*·\s*/, '') : ''), kind: s.kind, agency: s.agency, sport: s.sport, cat, title: summary, starts_on: start, ends_on: end,
      time: a.time || (/시간:\s*(\d{1,2}:\d{2})/.exec(note)?.[1] ?? '').padStart(5, '0'), place: val('LOCATION').replace(/\s*\(.*\)$|,.*$/, '').replace(/^(추후 공개|미정|TBD|TBA)$/i, ''), home: s.sport || (visit && cat !== '예매') ? true : homeOf(val('LOCATION')) || null,
      detail: note.replace(/https?:\/\/\S+/g, '').replace(/시간:\s*[\d:]+/, '').replace(/^\s*예매\s*:?\s*$/, ''), url: web(val('URL') || /https:\/\/\S+/.exec(note)?.[0], s.url),
    })
  })
  return { events: keep(events), people: [] }
}

/** 하루치 읽기: 오늘부터 8개월, 경기는 석 달 앞까지. 모양이 달라졌으면 오류(앞서 모은 것을 지우지 않게) */
export function read(raw: string, s: Source, today: string): Batch {
  const got = s.parser === 'kpopcal' ? kpopcal(raw, s) : s.parser === 'yg' ? yg(raw, s) : s.parser === 'bighit' ? bighit(raw, s) : ics(raw, s, today)
  const until = addDay(today, s.sport ? 92 : 240)
  return { people: got.people.filter(p => p.name), events: got.events.filter(e => e.ends_on >= today && e.starts_on <= until).sort((a, b) => a.starts_on.localeCompare(b.starts_on)).slice(0, 2000) }
}
