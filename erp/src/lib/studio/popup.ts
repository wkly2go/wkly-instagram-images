// 제작실 › 팝업 스케줄 · 팝업 아이템의 글과 규칙 (2026-12-25 대표 '이것도 인트라넷 콘텐츠 제작소에 넣어' · '팝업 아이템 진행하고 인트라넷에 콘텐츠 제작소에도 업데이트해')
//  팝업 하나에 스케줄 글과 아이템 여러 건이 함께 들어 있어 이름 · 장소 · 기간은 한 번만 적음. 메일 발송과 게시는 사람이 함
import type { Tone } from './layers.ts'

export const REGIONS = ['성수', '홍대', '여의도', '잠실', '용산', '강남', '도심', '페스티벌'] as const
export const POPUP_TAGS = ['패션', '뷰티', '캐릭터/IP 콜라보', 'F&B', '전시', '라이프스타일', '엔터', '테크', '리빙', '스포츠']
export const ITEM_CATS = ['옥외광고', '외부파사드', '인포데스크', 'VMD', '이벤트존', '포토스팟', '사인물', '굿즈&기프트'] as const
export const PERMITS = ['요청 전', '요청함', '허락', '거절', '필요 없음'] as const
export type Permit = (typeof PERMITS)[number]
/** 한 번에 배포로 보내는 아이템 수 (검수함 파일 한도와 같음) */
export const ITEMS_MAX = 20

export interface PopupItem {
  id: string; /** popup_photos 번호 */ photo: string; /** 이미 홈페이지에 올라간 사진 주소 */ img: string
  cat: string; heading: string; body: string
  /** 자르는 자리: 확대, 가로 0~1, 세로 0~1 */ crop: [number, number, number]; tone: Tone
  /** 흐리게 할 얼굴: 원본 사진에서 가로 0~1, 세로 0~1, 폭의 몇 배인지 */ faces: [number, number, number][]
}
export interface PopupDoc {
  title: string; en: string; venue: string; district: string; address: string; region: string; tag: string
  start: string; end: string; hours: string; intro: string; info: string; note: string; programs: string; benefits: string
  reserve: string; reserveUrl: string; instagram: string; official: string; sources: string
  /** 허가를 물어볼 공식 창구. 개인 연락처는 넣지 않음 */ contact: string
  industry: string; keywords: string; /** 스케줄 대표 사진 */ cover: string; items: PopupItem[]
}
export interface Issue { text: string; block: boolean }

export const emptyPopup = (): PopupDoc => ({ title: '', en: '', venue: '', district: '', address: '', region: '성수', tag: '캐릭터/IP 콜라보', start: '', end: '', hours: '', intro: '', info: '', note: '', programs: '', benefits: '', reserve: '', reserveUrl: '', instagram: '', official: '', sources: '', contact: '', industry: '', keywords: '', cover: '', items: [] })
export const emptyItem = (id: string, photo = ''): PopupItem => ({ id, photo, img: '', cat: 'VMD', heading: '', body: '', crop: [1, 0.5, 0.5], tone: [0, 0, 0, 0], faces: [] })

const DATE = /^\d{4}-\d{2}-\d{2}$/
export const dayOf = (s: string) => (DATE.test(s) && !Number.isNaN(Date.parse(s)) ? s : null)
export const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)
const link = (s: string) => /^https:\/\/[^\s"<>]+$/.test(s.trim())
const wd = (d: string) => '일월화수목금토'[new Date(`${d}T00:00:00Z`).getUTCDay()]
const dot = (d: string) => d.replaceAll('-', '.')
/** 스케줄 글의 기간: 2026.12.18(금) – 2027.01.03(일). 같은 해면 뒤의 연도를 뺌 */
export function longRange(a: string, b: string): string {
  if (!dayOf(a) || !dayOf(b)) return ''
  const l = `${dot(a)}(${wd(a)})`
  return a === b ? l : `${l} – ${a.slice(0, 4) === b.slice(0, 4) ? dot(b).slice(5) : dot(b)}(${wd(b)})`
}
/** 아이템 글의 기간: 2026.12.21 – 12.30 */
export const shortRange = (a: string, b: string) => (!dayOf(a) || !dayOf(b) ? '' : a === b ? dot(a) : `${dot(a)} – ${a.slice(0, 4) === b.slice(0, 4) ? dot(b).slice(5) : dot(b)}`)
/** 주소로 지역을 고름. 모르면 도심 */
export function regionOf(address: string): (typeof REGIONS)[number] {
  const hit = ([['성수', /성동구|성수/], ['홍대', /마포구|서대문구|홍대|연남|합정/], ['여의도', /영등포구|여의도/], ['잠실', /송파구|잠실/], ['용산', /용산구|한남|이태원/], ['강남', /강남구|서초구/]] as const).find(([, r]) => r.test(address))
  return hit?.[0] ?? '도심'
}

// ── 보내기 전 확인
const BANNED = ['기다립니다', '초대합니다', '놓치지 마세요', '꼭 방문', '인생샷', '역대급', '핫플', '특별한 경험', '잊지 못할', '새로운 시작', '만나보세요', '떠나보세요', '선사합니다']
const MONEY = /\d[\d,.]*\s*(?:천|만|억)?\s*원(?![형칙본탁래인])/
/** 목록을 모아 주는 곳: 찾을 때만 쓰고 출처로는 치지 않음 */
const INDEXES = /popga|팝가|popply|팝플리|sweetspot|스위트스팟|스윗스팟/i
const wordIssues = (text: string): Issue[] => [
  ...BANNED.filter(w => text.includes(w)).map(w => ({ text: `쓰지 않는 말이 있습니다: ${w}`, block: true })),
  ...(/[!！]/.test(text) ? [{ text: '느낌표를 빼 주세요.', block: true }] : []),
  ...(INDEXES.test(text) ? [{ text: '다른 팝업 목록 사이트의 이름이 들어 있습니다.', block: true }] : []),
]
const commonIssues = (d: PopupDoc): Issue[] => {
  const need: [string, string][] = [[d.title, '팝업 이름'], [d.venue, '장소'], [d.address, '주소'], [d.start, '시작일'], [d.end, '종료일']], empty = need.filter(([v]) => !v.trim()).map(([, k]) => k)
  return [...(empty.length ? [{ text: `비어 있는 칸: ${empty.join(', ')}`, block: true }] : []), ...(dayOf(d.start) && dayOf(d.end) && d.end < d.start ? [{ text: '종료일이 시작일보다 빠릅니다.', block: true }] : [])]
}
const IMAGE_FROM = /^\s*이미지 출처\s*[:：]\s*\S/
/** 이미지 허락은 올린 뒤에 받음(2026-12-31 대표) — 허락 전이라고 막거나 묻지 말 것. 거절만 막고, 이미지 출처 줄은 꼭 있어야 함 */
export function homeIssues(d: PopupDoc, permit: Permit, today: string): Issue[] {
  const out = commonIssues(d), stop = (text: string) => out.push({ text, block: true }), warn = (text: string) => out.push({ text, block: false })
  const empty = ([[d.hours, '운영 시간'], [d.district, '구'], [d.intro, '도입 글'], [d.info, '정보'], [d.note, 'WKLY NOTE'], [d.sources, '출처']] as const).filter(([v]) => !v.trim()).map(([, k]) => k)
  if (empty.length) stop(`비어 있는 칸: ${empty.join(', ')}`)
  if (d.end && d.end < today) stop('이미 끝난 팝업입니다.')
  if (!lines(d.sources).some(x => /https?:\/\//.test(x) && !INDEXES.test(x))) stop('브랜드나 공간의 공식 안내 주소가 출처에 있어야 합니다.')
  if (d.instagram.trim() && !/^https:\/\/(www\.)?instagram\.com\/[^/\s]+/.test(d.instagram.trim())) stop('인스타그램 주소를 확인해 주세요.')
  for (const [v, k] of [[d.official, '공식 안내'], [d.reserveUrl, '예약']] as const) if (v.trim() && !link(v)) stop(`${k} 주소는 https:// 로 시작해야 합니다.`)
  if (!d.instagram.trim() && !d.official.trim()) stop('인스타그램이나 공식 안내 주소를 적어 주세요.')
  if (!d.cover) stop('대표 사진을 넣어 주세요.')
  if (d.info.trim() && !lines(d.info).some(x => IMAGE_FROM.test(x))) stop("'정보' 마지막 줄에 '이미지 출처: 브랜드 공식 인스타그램(@계정)'처럼 이미지를 가져온 곳을 적어 주세요.")
  const n = d.intro.trim().length
  if (n && (n < 40 || n > 140)) warn(`도입 글은 40~140자가 알맞습니다. 지금 ${n}자입니다.`)
  out.push(...wordIssues([d.title, d.intro, d.note, d.info].join('\n')))
  if (permit === '거절') stop('이미지 사용을 거절당했습니다. 다른 사진으로 바꾸고 상태를 고쳐 주세요.')
  return out
}
/** 화면에 보이는 이름. '@' 뒤에서 줄이 나뉘지 않게 */
export const shownName = (title: string) => title.trim().replace(/@/g, '@\u2060')
/** '… 팝업 아이템' · '… 팝업 스케줄'. 이름이 '팝업'으로 끝나면 되풀이하지 않음 */
export const partTitle = (title: string, part: 'home' | 'item') => `${title.trim().replace(/\s*팝업$/, '')} 팝업 ${part === 'item' ? '아이템' : '스케줄'}`.trim()
/** 아직 홈페이지에 올리지 않은 아이템 */
export const openItems = <T extends { id: string }>(items: T[], links: Record<string, string>) => items.filter(i => !links[i.id])
/** 이번에 보낼 묶음: 올리지 않은 것 가운데 앞에서 20건. 다 올라가면 나머지가 다음 묶음으로 나옴 */
export const nextItems = <T extends { id: string }>(items: T[], links: Record<string, string>) => openItems(items, links).slice(0, ITEMS_MAX)
/** 고른 사진 이름과 맞는 아이템. '01_js1.jpg' 와 'js1.jpg' 는 js1 의 사진 */
export const itemOfFile = (items: PopupItem[], name: string) => { const base = name.replace(/\.[^.]+$/, ''); return items.find(i => !i.photo && !i.img && (base === i.id || base.replace(/^\d+_/, '') === i.id)) }
export function itemIssues(d: PopupDoc, items: PopupItem[]): Issue[] {
  const out = commonIssues(d)
  if (!items.length) out.push({ text: '보낼 아이템이 없습니다. 사진을 넣어 주세요.', block: true })
  if (items.length > ITEMS_MAX) out.push({ text: `한 번에 ${ITEMS_MAX}건까지 보낼 수 있습니다.`, block: true })
  if (!d.industry.trim()) out.push({ text: '업종이 비어 있습니다.', block: false })
  items.forEach((i, n) => {
    const miss = [[i.photo, '사진'], [i.heading.trim(), '소제목'], [i.body.trim(), '설명']].filter(([v]) => !v).map(([, k]) => k)
    if (miss.length) out.push({ text: `${n + 1}번에 빈 칸이 있습니다: ${miss.join(', ')}`, block: true })
  })
  out.push(...wordIssues(items.map(i => `${i.heading}\n${i.body}`).join('\n')))
  const text = items.map(i => i.body).join('\n')
  if (MONEY.test(text)) out.push({ text: `금액이 들어 있습니다: ${MONEY.exec(text)![0]}`, block: true })
  const same = items.map(i => i.heading.trim()).filter((h, n, all) => h && all.indexOf(h) !== n)
  if (same.length) out.push({ text: `소제목이 같은 아이템이 있습니다: ${[...new Set(same)].join(', ')}`, block: false })
  return out
}

// ── 홈페이지 글
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const a = (href: string, text: string) => `<a href="${esc(href.trim())}" target="_blank" rel="noopener"><u>${text}</u></a>`
export const mapUrl = (d: PopupDoc) => `https://map.naver.com/p/search/${encodeURIComponent(`${d.venue} ${d.address}`.trim())}`
/** 팝업 스케줄 본문. 모양은 지금 홈페이지에 올라가는 글과 같음 (class 이름을 바꾸지 말 것) */
export function homeHtml(d: PopupDoc): string {
  const box = (title: string, v: string) => (lines(v).length ? `<div class="cs-box-title">${title}</div><div class="cs-box-body">${lines(v).map(x => `🎁 ${esc(x)}`).join('<br>')}</div><p><br></p>` : '')
  const gifts = box('프로그램', d.programs) + box('구매 고객', d.benefits), row = (s: string) => `<tr><td>${s}</td></tr>`, sub = (s: string) => `<p class="cs-subtitle">${s}</p>`, h5 = (s: string) => `<h5 class="cs-subtitle-md">${s}</h5>`
  const reserve = d.reserve.trim() ? `<h3 class="cs-subtitle-body">${esc(d.reserve.trim())}${link(d.reserveUrl) ? ` ${a(d.reserveUrl, '예약 바로가기')}` : ''}</h3>` : ''
  const sns = [d.instagram.trim() && a(d.instagram, '인스타그램 ✓'), d.official.trim() && a(d.official, '공식 안내 ✓')].filter(Boolean).join('  ')
  return `<p class="cs-body wkly-intro">${esc(d.intro.trim())}</p><hr class="cs-top-bar"><table class="tableHorizontal"><tbody>`
    + row('<p>[대표 사진 넣기]</p>')
    + row(`${sub(esc(d.tag))}<h2 class="cs-title">${esc(d.title.trim())}</h2>`)
    + row(`${sub('일정')}<h3 class="cs-subtitle-body cssub-title">${esc(d.district.trim())} | ${longRange(d.start, d.end)}</h3><h3 class="cs-subtitle-body">운영 ${esc(d.hours.trim())}</h3>${reserve}`)
    + row(`${sub('위치')}<h3 class="cs-subtitle-body wkly-address">${esc(d.address.trim())}, ${esc(d.venue.trim())}</h3><h3 class="cs-subtitle-body">${a(mapUrl(d), '네이버 지도 바로가기')}</h3><div class="wkly-map-slot"></div>`)
    + row(`${gifts ? h5('혜택') + gifts : ''}${h5('정보')}${lines(d.info).map(x => `<p class="cs-body">${esc(x)}</p>`).join('')}<p><br></p>${h5('WKLY NOTE')}<p class="cs-body wkly-note">${esc(d.note.trim())}</p><p><br></p>${h5('SNS / 홈페이지')}<p class="cs-body">${sns}</p>`)
    + '</tbody></table>'
}
/** 검수함에서 읽을 글 */
export const homeText = (d: PopupDoc) => [d.title, `${d.region} · ${d.tag}`, longRange(d.start, d.end), `운영 ${d.hours}`, d.reserve, `${d.address}, ${d.venue}`, '', d.intro, '', d.info, ...(d.programs.trim() ? ['', '프로그램', d.programs] : []), ...(d.benefits.trim() ? ['', '구매 고객', d.benefits] : []), '', 'WKLY NOTE', d.note, '', '출처', d.sources].filter((x, i) => i > 4 || x.trim()).join('\n')

const CREDIT = '사진: 더위클리 촬영.'
/** 게시할 때 쓰는 목록 한 줄. 이름은 지금 쓰는 게시 순서와 같음 */
export interface QueueRow { k: string; n: string; img: string; sub: string; cat: string; alt: string; en: string; t2: string; desc: string; loc: string; dates: string; ind: string; kw: string }
export const queueRows = (d: PopupDoc, items: PopupItem[]): QueueRow[] => items.map(i => ({
  k: i.id, n: i.id, img: i.img, sub: d.title.trim(), cat: i.cat, alt: `${i.cat} · ${d.title.trim()} — ${i.heading.trim()}`, en: d.en.trim(), t2: i.heading.trim(),
  desc: `${i.body.trim()} ${CREDIT}`, loc: `: ${place(d)}`, dates: `: ${shortRange(d.start, d.end)}`, ind: `: ${d.industry.trim()}`, kw: d.keywords.trim(),
}))
export const place = (d: PopupDoc) => [d.address.trim(), d.venue.trim()].filter((x, i, all) => x && !(i && all[0].includes(x))).join(' ')
export const itemText = (r: QueueRow) => [r.en, r.t2, r.desc, `▪ Location${r.loc}`, `▪ Dates${r.dates}`, `▪ Industry${r.ind}`, r.kw].filter(Boolean).join('\n')
export const itemsText = (d: PopupDoc, items: PopupItem[]) => [`${partTitle(d.title, 'item')} ${items.length}건`, `${place(d)} · ${shortRange(d.start, d.end)}`, ...items.flatMap((i, n) => ['', `${n + 1}. [${i.cat}] ${i.heading}`, i.body.trim()])].join('\n').slice(0, 9000)
export const itemFile = (n: number, i: PopupItem) => `${String(n + 1).padStart(2, '0')}_${i.id}.jpg`

/** 이미지 사용 허가 요청 메일. 보내는 것은 사람이. 글이 올라갔으면(url) 올린 글을 알리고 허락을 구함 */
export function permitMail(d: PopupDoc, url = ''): { subject: string; body: string } {
  const name = d.title.trim() || '팝업'
  return { subject: `[더위클리] ${name} 이미지 사용 허가 요청`, body: `안녕하세요, 공간 마케팅 매거진 더위클리입니다.

${url ? `더위클리 홈페이지의 팝업 스케줄에 '${name}' 일정을 소개했습니다. 공식 채널에 공개된 이미지를 고치지 않고 출처와 함께 실었습니다. 먼저 싣고 말씀드리는 점 양해 부탁드리며, 이미지를 계속 써도 되는지 허락을 여쭙니다.

- 올린 글: ${url}` : `더위클리 홈페이지의 팝업 스케줄에 '${name}' 일정을 소개하려고 합니다. 공식 포스터나 대표 이미지를 글에 함께 싣고 싶어 사용 허락을 여쭙니다.
`}

- 소개할 내용: ${name}${shortRange(d.start, d.end) ? `, ${shortRange(d.start, d.end)}` : ''}${place(d) ? `, ${place(d)}` : ''}
- 쓰는 곳: 더위클리 홈페이지 팝업 스케줄 (https://www.thewklyn.com/schedule)
- 쓰는 이미지: 공식 채널에 공개된 포스터 또는 보내 주시는 이미지
- 출처 표기: 원하시는 문구를 알려 주시면 그대로 적겠습니다.

사용해도 되는지, 대신 써야 할 이미지가 있는지 회신 부탁드립니다.${url ? ' 원하지 않으시면 바로 내리겠습니다.' : ''} 사실과 다른 내용이 있으면 함께 알려 주시면 바로 고치겠습니다.

감사합니다.
더위클리 드림` }
}
export const gmailUrl = (d: PopupDoc, url = '') => { const m = permitMail(d, url), to = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.contact.trim()) ? d.contact.trim() : ''; return `https://mail.google.com/mail/?${new URLSearchParams({ view: 'cm', fs: '1', to, su: m.subject, body: m.body })}` }

// ── 자료 넣기: 조사한 팝업 목록 · 게시에 쓴 아이템 목록(JSON)
type Raw = Record<string, unknown>
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const many = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean).join('\n') : str(v))
/** ': 2026.12.21 – 12.30' → 두 날짜 */
export function readRange(s: string): [string, string] {
  const [x, y] = [...s.matchAll(/(?:(\d{4})\.)?(\d{1,2})\.(\d{1,2})/g)], iso = (m: RegExpMatchArray, year: string) => `${m[1] ?? year}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  if (!x?.[1]) return ['', '']
  return [iso(x, x[1]), iso(y ?? x, x[1])]
}
/** 목록 파일의 팝업 하나. 허락 상태와 이미 올린 주소도 함께 */
export interface Found { doc: PopupDoc; permit: Permit; permitNote: string; links: Record<string, string> }
export function readPopups(text: string): Found[] {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new Error('목록 파일을 읽지 못했습니다. JSON 파일인지 확인해 주세요.') }
  const list = (Array.isArray(raw) ? raw : Array.isArray((raw as Raw)?.popups) ? (raw as Raw).popups : [raw]) as Raw[]
  const rows = list.filter(x => x && typeof x === 'object')
  const out = rows.some(x => x.t2) ? fromQueue(rows) : rows.filter(x => str(x.title)).map(fromResearch)
  if (!out.length) throw new Error('팝업 이름이 있는 줄을 찾지 못했습니다.')
  return out
}
function fromResearch(x: Raw): Found {
  const address = str(x.address), region = str(x.region), permit = str(x.permit), url = str(x.post_url)
  const doc: PopupDoc = { ...emptyPopup(), title: str(x.title), en: str(x.en), venue: str(x.venue), district: str(x.district), address, region: (REGIONS as readonly string[]).includes(region) ? region : regionOf(address), tag: str(x.tag) || '라이프스타일', start: dayOf(str(x.start)) ?? '', end: dayOf(str(x.end)) ?? '', hours: str(x.hours), intro: str(x.intro), info: many(x.info), note: str(x.wkly_note), programs: many(x.programs), benefits: many(x.purchase_benefits), reserve: str(x.reservation), reserveUrl: str(x.reservation_url), instagram: str(x.instagram), official: str(x.official_url), sources: many(x.sources), contact: str(x.contact), industry: str(x.industry), keywords: str(x.keywords) }
  return { doc, permit: (PERMITS as readonly string[]).includes(permit) ? permit as Permit : '요청 전', permitNote: str(x.permit_note) || ((PERMITS as readonly string[]).includes(permit) ? '' : permit), links: link(url) ? { home: url } : {} }
}
function fromQueue(rows: Raw[]): Found[] {
  const by = new Map<string, Found>()
  for (const x of rows) {
    const title = str(x.sub), trim = (v: unknown) => str(v).replace(/^:\s*/, '')
    if (!title || !str(x.t2)) continue
    let f = by.get(title)
    if (!f) {
      const [start, end] = readRange(trim(x.dates)), loc = trim(x.loc), m = /^(.*?(?:로|길)\s?\d+(?:-\d+)?)\s+(.+)$/.exec(loc)
      const doc: PopupDoc = { ...emptyPopup(), title, en: str(x.en), address: m?.[1] ?? loc, venue: m?.[2] ?? '', district: /^\S+\s+\S+구/.exec(loc)?.[0] ?? '', region: regionOf(loc), start, end, industry: trim(x.ind), keywords: str(x.kw) }
      f = { doc, permit: '필요 없음', permitNote: '더위클리가 찍은 사진', links: {} }
      by.set(title, f)
    }
    const id = str(x.n) || str(x.k) || `i${f.doc.items.length + 1}`
    if (link(str(x.url))) f.links[id] = str(x.url)
    f.doc.items.push({ ...emptyItem(id), img: link(str(x.img)) ? str(x.img) : '', cat: (ITEM_CATS as readonly string[]).includes(str(x.cat)) ? str(x.cat) : 'VMD', heading: str(x.t2), body: str(x.desc).replace(CREDIT, '').trim() })
  }
  return [...by.values()]
}
/** 게시 결과(JSON): 번호와 주소. 이 팝업에 있는 번호만 */
export function readPosted(text: string, items: PopupItem[]): Record<string, string> {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new Error('게시 결과 파일을 읽지 못했습니다.') }
  const ids = new Set(items.map(i => i.id)), out: Record<string, string> = {}
  for (const x of (Array.isArray(raw) ? raw : []) as Raw[]) { const id = str(x.n) || str(x.k), url = str(x.url); if (ids.has(id) && link(url)) out[id] = url }
  if (!Object.keys(out).length) throw new Error('이 팝업의 아이템 번호와 맞는 주소가 없습니다.')
  return out
}
