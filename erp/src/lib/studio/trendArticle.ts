// 트렌드 나우: 원고 한 편에서 홈페이지 글과 인스타그램 캐러셀이 함께 나옴 (2026-12-25 대표 '모든 컨텐츠는 인트라넷에서 제작하는 거야' · 화면 components/studio/Trend*.tsx)
//  - 홈페이지 글의 순서와 모양(표 · 클래스 이름)은 지금 올라가 있는 글 그대로. 래퍼 이름 wkly-minumsa-20261001 을 바꾸면 홈페이지 디자인이 안 먹음
//  - 어떤 트렌드 기사든 결론은 공간 소개(2026-12-24 대표) → 공간 칸이 비면 검수로 보낼 수 없음
//  - 캐러셀은 지금 인스타그램 디자인(classicModel.ts trend) 9장: 검색창 표지 · 사례 모양 여섯 · 인사이트 · 마지막. 자동 게시 · 예약 없음
import { cardIssues, PAGE_NAMES, type CardPage, type TrendCards } from '../../../supabase/functions/trend-cards/rules.ts'
import type { Pic } from './autoMake.ts'
import { classicDoc } from './classicModel.ts'
import type { StudioDoc } from './model.ts'

export { PAGE_NAMES, type TrendCards }
export interface TrendPart { title: string; did: string; detail: string; result: string; why: string }
/** 사진 한 장의 설명과 출처. 사진 파일은 캐러셀에 있음. pic 은 자동 생성이 캐러셀에 넣을 사진(드라이브나 우리 홈페이지) */
export interface TrendPhoto { alt: string; credit: string; url: string; pic?: Pic }
export interface TrendDoc {
  title: string; h2: string; h1: string; what: string; lead: string; nut: string
  /** 아래는 한 줄에 하나 */
  readers: string; tags: string; now: string; flow: string
  theme: string; parts: TrendPart[]
  limits: string
  space: { name: string; when: string; why: string }
  insight: string; points: string; summary: string; slogan: string
  checked: string; sources: string
  /** 캐러셀 1~8장의 사진 순서. 홈페이지에는 1 · 3 · 4장(표지 · 사례 1 · 사례 2)이 들어감 */
  photos: TrendPhoto[]
  cards: TrendCards
}
export const HOME_PHOTOS = [0, 2, 3] as const
export const HOME_MAX = 20000
const part = (): TrendPart => ({ title: '', did: '', detail: '', result: '', why: '' })
const emptyCards = (): TrendCards => ({ cover: { title: '', sub: '', lines: '' }, pages: PAGE_NAMES.map((): CardPage => ({ title: '', lines: '', big: '', label: '' })), insight: { sub: '', lines: '' }, caption: '' })
export const emptyTrend = (today: string): TrendDoc => ({
  title: '', h2: '', h1: '', what: '', lead: '', nut: '', readers: '', tags: '', now: '', flow: '', theme: '', parts: [part(), part(), part()], limits: '', space: { name: '', when: '', why: '' },
  insight: '', points: '', summary: '', slogan: '', checked: today, sources: '', photos: Array.from({ length: 8 }, () => ({ alt: '', credit: '', url: '' })), cards: emptyCards(),
})
export const hasCards = (c: TrendCards) => [c.cover.title, c.cover.lines, ...c.pages.map(p => p.lines), c.insight.lines].some(x => x.trim())
export const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)

// ── 써 둔 원고(.md)를 칸으로 나누기
const strip = (s: string) => s.replace(/\*\*/g, '').trim()
const bullet = (s: string) => strip(s).replace(/^[-*•]\s+/, '').replace(/^\d+\.\s+/, '')
/** 파일 하나에 여러 편이면 편마다 나눔 */
export function splitManuscripts(md: string): { title: string; body: string }[] {
  const text = md.replace(/\r\n?/g, '\n'), at = [...text.matchAll(/^\*\*게시물 제목\*\*[ \t]*(.*)$/gm)]
  return at.map((m, i) => ({ title: strip(m[1]), body: text.slice(m.index, at[i + 1]?.index ?? text.length) }))
}
export function parseManuscript(body: string, today: string): TrendDoc {
  const d = emptyTrend(today), src = body.replace(/\r\n?/g, '\n').split(/\n---+\s*(?:\n|$)/)[0]
  // '### 제목' 과 줄 맨 앞의 '**제목**' 이 칸을 나눔. '**01. …**' 과 '**(분홍 줄) …**' 은 칸이 아니라 그 안의 줄
  const got = new Map<string, string[]>(), head = new Map<string, string>()
  let key = ''
  const open = (k: string, rest = '') => { key = k; if (!got.has(k)) got.set(k, []); if (rest.trim()) got.get(k)!.push(rest.trim()) }
  const NAMES: [RegExp, string][] = [[/^게시물 제목/, 'title'], [/^h2/i, 'h2'], [/^h1/i, 'h1'], [/What\?/, 'what'], [/^리드/, 'lead'], [/^넛 그래프/, 'nut'], [/꼭 읽어야/, 'readers'], [/해시태그/, 'tags'], [/Trend Now/, 'now'], [/날짜로 보는 흐름/, 'flow'], [/흐름으로 읽는/, 'parts'], [/한계/, 'limits'], [/공간/, 'space'], [/Insight/, 'insight'], [/포인트/, 'points'], [/Summary/, 'summary'], [/출처/, 'sources'], [/사진 계획/, 'photos'], [/캡션/, 'caption']]
  const name = (s: string) => NAMES.find(([re]) => re.test(s))?.[1] ?? 'skip'
  for (const line of src.split('\n')) {
    const h = /^#{2,4}\s+(.+)$/.exec(line), b = /^\*\*([^*]+)\*\*\s*(.*)$/.exec(line)
    if (h) { const k = name(h[1]); open(k); head.set(k, h[1].split(' · ').slice(1).join(' · ').trim()) }
    else if (b && !/^\d+\.|^\(/.test(b[1]) && !['now', 'flow', 'insight', 'points', 'sources', 'caption'].includes(key) && name(b[1]) !== 'skip') open(name(b[1]), b[2])
    else if (key && line.trim()) got.get(key)!.push(line.trim())
  }
  const all = (k: string) => got.get(k) ?? [], text = (k: string) => all(k).map(strip).join('\n'), list = (k: string) => all(k).map(bullet).filter(Boolean).join('\n')
  Object.assign(d, { title: text('title'), h2: text('h2'), h1: text('h1').replace(/^[“"]|[”"]$/g, ''), what: text('what'), lead: text('lead'), nut: text('nut'), readers: list('readers'), tags: text('tags').replace(/\n/g, ' '), now: list('now'), flow: list('flow'), limits: list('limits'), insight: list('insight'), points: list('points'), theme: head.get('parts') ?? '' })
  let at = -1, row: keyof TrendPart = 'did'
  for (const raw of all('parts')) {
    const h = /^\*\*0?(\d)\.\s*(.+?)\*\*$/.exec(raw)
    if (h) { at = Number(h[1]) - 1; if (d.parts[at]) d.parts[at].title = h[2].replace(/\s+—\s+/, ', '); row = 'did'; continue }
    const p = d.parts[at]
    if (!p || /^\(사진/.test(raw)) continue
    const m = /^•\s*(사례|디테일|결과|WHY\?)\s*\|\s*(.*)$/.exec(strip(raw))
    if (m) row = ({ 사례: 'did', 디테일: 'detail', 결과: 'result', 'WHY?': 'why' } as const)[m[1] as '사례']
    const v = m ? m[2].replace(/^(무엇을 했나|눈여겨볼 장치|공개된 수치|더위클리의 해석)\s*:?\s*/, '') : strip(raw)
    if (v) p[row] = [p[row], v].filter(Boolean).join('\n')
  }
  for (const s of all('space').map(bullet)) { const m = /^(이름|장소|기간|위치|이유)\s*[:|]\s*(.+)$/.exec(s); if (m) { const k = m[1] === '이름' ? 'name' : m[1] === '이유' ? 'why' : 'when'; d.space[k] = [d.space[k], m[2]].filter(Boolean).join(' · ') } }
  const pink = all('summary').find(x => x.includes('(분홍 줄)'))
  d.slogan = strip(pink ?? '').replace('(분홍 줄)', '').trim()
  d.summary = all('summary').filter(x => x !== pink).map(bullet).join('\n')
  d.sources = all('sources').map(bullet).filter(x => /https?:\/\//.test(x)).join('\n')
  for (const r of all('photos').filter(x => x.startsWith('|'))) {
    const c = r.split('|').slice(1, -1).map(x => x.trim()), to = /^커버/.test(c[0]) ? 0 : /01 끝/.test(c[0]) ? 2 : /02 끝/.test(c[0]) ? 3 : -1
    if (to >= 0) d.photos[to] = { alt: (c[1] ?? '').split('(')[0].trim(), credit: c[2] ?? '', url: c.find(x => /^https?:/.test(x)) ?? '' }
  }
  const cap = all('caption').filter(x => !/^\(/.test(x)), end = cap.findIndex(x => x.startsWith('대체 텍스트')), body2 = end < 0 ? cap : cap.slice(0, end)
  const from = body2.findIndex(x => x.startsWith('출처'))
  d.cards.caption = (from < 0 ? [body2.join('\n')] : [body2.slice(0, from).join('\n'), body2.slice(from).join('\n')]).filter(Boolean).join('\n\n')
  return d
}

// ── 보내기 전에 볼 것
export interface Issue { text: string; block: boolean }
const MONEY = /\d[\d,]*\s*(?:억|만|천)?\s*원(?![형칙본탁래인])|₩\s*\d/
const link = (s: string) => /^https?:\/\/[^\s"<>]+$/.test(s.trim())
export function homeIssues(d: TrendDoc): Issue[] {
  const out: Issue[] = [], stop = (text: string) => out.push({ text, block: true }), warn = (text: string) => out.push({ text, block: false })
  const need: [string, string][] = [[d.title, '게시물 제목'], [d.h2, '작은 제목'], [d.h1, '큰 제목'], [d.what, 'What?'], [d.lead, '현장에서'], [d.now, '지금 주목하는 이유'], [d.flow, '날짜로 보는 흐름'], [d.space.name, '가 볼 공간'], [d.space.why, '그 공간을 봐야 하는 이유'], [d.insight, 'WKLY Insight'], [d.points, '읽어둘 포인트'], [d.summary, 'Summary'], [d.slogan, '마무리 한 줄'], [d.sources, '출처']]
  const empty = need.filter(([v]) => !v.trim()).map(([, k]) => k)
  if (empty.length) stop(`비어 있는 칸: ${empty.join(', ')}`)
  d.parts.forEach((p, i) => { const miss = ([['title', '제목'], ['did', '사례'], ['why', '해석']] as const).filter(([k]) => !p[k].trim()).map(([, k]) => k); if (miss.length) stop(`사례 ${i + 1}에 빈 칸이 있습니다: ${miss.join(', ')}`) })
  const src = lines(d.sources)
  if (src.length && src.filter(x => /https?:\/\//.test(x)).length < 2) stop('출처는 주소가 있는 것으로 두 곳 이상이어야 합니다.')
  const all = articleText(d)
  if (all.length > HOME_MAX) stop(`기사가 ${HOME_MAX.toLocaleString('ko-KR')}자를 넘습니다.`)
  if (/\[추정\]/.test(all)) stop('[추정] 표시가 남아 있습니다.')
  const word = ['스위트스팟', '팝플리'].find(w => all.includes(w))
  if (word) stop(`쓰지 않는 말이 있습니다: ${word}`)
  if (MONEY.test(all)) stop(`금액이 들어 있습니다: ${MONEY.exec(all)![0]}`)
  for (const i of HOME_PHOTOS) if (!d.photos[i].credit.trim() || !link(d.photos[i].url)) stop(`캐러셀 ${i + 1}장 사진의 출처와 주소를 적어 주세요. 홈페이지에도 들어가는 사진입니다.`)
  if (!d.title.includes(':')) warn("제목은 '부제: 현상 이름' 모양을 씁니다.")
  if (lines(d.points).length !== 3) warn('읽어둘 포인트는 세 개를 씁니다.')
  return out
}
export const cardProblems = (d: TrendDoc): string[] => [...cardIssues(d.cards, manuscript(d)), ...(MONEY.test(JSON.stringify(d.cards)) ? ['카드 글에 금액이 들어 있습니다.'] : [])]

// ── 글로 내보내기
const label = (s: string): [string, string] => { const m = /^([^:：]{1,14})[:：]\s*(.+)$/.exec(s); return m ? [m[1].trim(), m[2]] : ['', s] }
const dated = (s: string): [string, string] => { const m = /^(\d{4}(?:[.\-~]\d{1,4})*(?:\([^)]*\))?)\s+(.+)$/.exec(s); return m ? [m[1], m[2]] : ['', s] }
const point = (s: string): [string, string] => { const m = /^(.+?)\s+(?:—|–|-|:)\s+(.+)$/.exec(s); return m ? [m[1], m[2]] : [s, ''] }
const source = (s: string): { text: string; url: string } => { const m = /https?:\/\/[^\s"<>)]+/.exec(s); return m ? { text: s.slice(0, m.index).trim(), url: m[0] } : { text: s, url: '' } }
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }
const HEADS = [['did', '• 사례 | 무엇을 했나'], ['detail', '• 디테일 | 눈여겨볼 장치'], ['result', '• 결과 | 공개된 수치'], ['why', '• WHY? | 더위클리의 해석']] as const
const flowHead = (d: TrendDoc) => `🛋️ 흐름으로 읽는 트렌드 3${d.theme.trim() ? ` · ${d.theme.trim()}` : ''}`

/** 검수자가 읽는 기사 전문 */
export function articleText(d: TrendDoc): string {
  const dots = (s: string) => lines(s).map(x => `· ${x}`), out: string[] = [`제목: ${d.title.trim()}`, '', d.h2.trim(), d.h1.trim(), '', '✔ What?', d.what.trim(), '', d.tags.trim(), '', '📮 현장에서', d.lead.trim(), d.nut.trim(), '', '이 기사를 꼭 읽어야 하는 분', ...dots(d.readers), '', '💡 Trend Now', ...dots(d.now), '', '🗓️ 날짜로 보는 흐름', ...dots(d.flow), '', flowHead(d)]
  d.parts.forEach((p, i) => { out.push('', `0${i + 1}. ${p.title.trim()}`); for (const [k, h] of HEADS) if (p[k].trim()) out.push(h, p[k].trim()) })
  if (d.limits.trim()) out.push('', '⚖️ 한계와 반대편', ...dots(d.limits))
  out.push('', '📍 지금 가 볼 공간', d.space.name.trim(), d.space.when.trim(), d.space.why.trim(), '', '📌 WKLY Insight', ...dots(d.insight), '', '✔ 읽어둘 포인트 3', ...lines(d.points).map((x, i) => `${i + 1}. ${x}`), '', '✔ Summary', ...lines(d.summary).map((x, i) => `${i + 1}. ${x}`), d.slogan.trim(), '', '출처와 관련 콘텐츠', `자료 확인일 ${d.checked}`, ...lines(d.sources))
  const pics = HOME_PHOTOS.map(i => d.photos[i]).filter(p => p.credit.trim())
  if (pics.length) out.push('', '사진 출처', ...pics.map(p => `${p.credit.trim()} · ${p.alt.trim()} ${p.url.trim()}`))
  return out.filter((x, i) => x || out[i - 1]).join('\n').trim()
}
/** 카드 글을 쓰고 견줄 때 보는 원고 (홈페이지 글과 같은 내용) */
export const manuscript = articleText

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const P = 'cs-table-body'
/** 홈페이지 글쓰기 칸에 넣는 본문. 사진 자리에는 '[사진 넣기 …]' 가 남아 있고, 그 자리에 사진을 넣고 글은 지움 */
export function articleHtml(d: TrendDoc): string {
  const p = (s: string) => lines(s).map(x => `<p class="${P}">${esc(x)}</p>`).join('')
  const strong = ([a, b]: [string, string], mid = ' &middot; ') => `<p class="${P}">${a ? `<strong>${esc(a)}</strong>${mid}` : ''}${esc(b)}</p>`
  const ul = (s: string, of: (x: string) => string) => `<ul>${lines(s).map(x => `<li>${of(x)}</li>`).join('')}</ul>`
  const h3 = (s: string) => `<h3 class="cs-table-part">${esc(s)}</h3>`, h4 = (s: string) => `<h4 class="cs-table-title">${s}</h4>`, tr = (s: string, c = '') => `<tr><td${c}>${s}</td></tr>`
  const a = (u: string, t: string) => (link(u) ? `<a href="${esc(u.trim())}" target="_blank" rel="noreferrer noopener">${esc(t)}</a>` : '')
  const cap = (i: number) => { const x = d.photos[i]; return `<p class="wkly-caption">${[esc(x.credit.trim()), esc(x.alt.trim()), a(x.url, '이미지 출처 ↗')].filter(Boolean).join(' &middot; ')}</p>` }
  const spot = (n: string) => `<p>[사진 넣기: ${n}]</p>`
  const photo = (i: number, n: string) => `<div class="wkly-photo-landscape" style="width:100%;margin:28px 0;">${spot(n)}${cap(i)}</div>`
  const parts = d.parts.map((x, i) => tr(`${i ? '' : h3(flowHead(d))}${h4(`<span class="wkly-mark">0${i + 1}. ${esc(x.title.trim())}</span>`)}${HEADS.filter(([k]) => x[k].trim()).map(([k, h]) => `<h5>${esc(h)}</h5>${p(x[k])}`).join('')}${i === 0 ? photo(2, '본문 1') : i === 1 ? photo(3, '본문 2') : ''}`)).join('')
  return `<div class="wkly-minumsa-20261001"><div class="cs-header"><div class="cs-header-img"><div class="wkly-cover">${spot('대표')}</div>${cap(0)}</div><table><tbody>`
    + tr('<p class="cs-header-cate">TREND REPORT 2026</p>'.replace('2026', esc(d.checked.slice(0, 4) || '2026')))
    + tr(`<h2 class="cs-header-title1">${esc(d.h2.trim())}</h2><h2 class="cs-header-title2">${esc(d.h1.trim())}</h2>`)
    + tr(`<h3 class="cs-header-subtitle">✔ What?</h3><p class="cs-header-body">${esc(lines(d.what).join(' '))}</p>`) + tr(`<p class="cssub-title">${esc(d.tags.trim())}</p>`)
    + `</tbody></table></div><table class="cs-table"><tbody>`
    + tr(`${h3('📮 현장에서')}${p(d.lead)}${p(d.nut)}${d.readers.trim() ? `<p class="${P}"><strong>이 기사를 꼭 읽어야 하는 분</strong><br>${lines(d.readers).map(esc).join('<br>')}</p>` : ''}`)
    + tr(`${h3('💡 Trend Now')}${h4('지금 주목하는 이유')}${lines(d.now).map(x => strong(label(x))).join('')}`)
    + tr(`${h3('🗓️ 날짜로 보는 흐름')}${ul(d.flow, x => strong(dated(x), ' '))}`)
    + parts
    + (d.limits.trim() ? tr(`${h3('⚖️ 한계와 반대편')}${ul(d.limits, x => strong(label(x)))}`) : '')
    + tr(`${h3('📍 지금 가 볼 공간')}${h4(esc(d.space.name.trim()))}${p(d.space.when)}${p(d.space.why)}`)
    + tr(`${h3('📌 WKLY Insight')}${h4('기획 단계 체크리스트')}${ul(d.insight, x => `<p class="${P}">${esc(x)}</p>`)}`)
    + tr(`${h3('✔ 읽어둘 포인트 3')}${lines(d.points).map((x, i) => { const [t, b] = point(x); return `<h4>${i + 1}. ${esc(t)}</h4>${b ? `<p class="${P}">${esc(b)}</p>` : ''}` }).join('')}`)
    + tr(`${h3('✔ Summary')}<ol class="wkly-summary">${lines(d.summary).map(x => `<li><p class="${P}">${esc(x)}</p></li>`).join('')}</ol><h4 class="cs-table-title wkly-slogan"><span class="wkly-summary-pink">${esc(d.slogan.trim())}</span></h4>`)
    + tr(`<h3>출처와 관련 콘텐츠</h3><p>자료 확인일 ${esc(d.checked)}</p>${lines(d.sources).map(x => { const s = source(x); return `<p>${esc(s.text)} ${s.url ? a(s.url, host(s.url)) : ''}</p>` }).join('')}`, ' class="wkly-sources"')
    + '</tbody></table></div>'
}

// ── 캐러셀
const credit = (p: TrendPhoto) => [p.alt.trim(), p.credit.trim() && `사진: ${p.credit.trim()}`].filter(Boolean).join(' | ')
/** 카드 아래에 적는 자료: 게시 글의 '출처:' 줄에 있는 외부 매체 이름만(없으면 원고의 출처 목록). 우리 이름과 팝업 목록 사이트는 적지 않는다
 *  (2027-01-01 대표 '우리자료 인용은 삭제해' · '이번달부터해'). 확인된 곳이 없으면 비워 두어 사람이 채우게 한다 */
export function cardSource(d: TrendDoc): string {
  const said = lines(d.cards.caption).find(x => /^출처\s*:/.test(x))?.replace(/^출처\s*:/, '').split(' · ')
  const names = (said ?? lines(d.sources).map(x => source(x).text.split(',')[0].replace(/\s*20\d{2}[.-].*$/, ''))).map(x => x.replace(/\(.*?\)/g, '').trim())
  const list = [...new Set(names)].filter(x => x && !/더위클리|the\s?weekly|wkly|팝플리|팝가|popga|스위트스팟/i.test(x)).slice(0, 5)
  return list.length ? `기사 출처 · ${list.join(', ')}` : ''
}
/** 원고의 카드 글로 채운 캐러셀. old 가 같은 장 구성이면 사진 · 직접 옮긴 모양은 그대로 두고 글만 바꿈.
 *  예전 디자인으로 만든 것은 확정 디자인(2026-12-26)으로 바꾸되, 직접 편집한 장이 있으면 그 모양을 잃지 않게 예전 디자인 그대로 둠 */
export function trendCarousel(d: TrendDoc, day: string, old?: StudioDoc | null): StudioDoc {
  const OLD = ['search', ...PAGE_NAMES.map(() => 'tall'), 'insight', 'end'], KINDS = OLD.map(k => `${k}2`)
  const like = (kinds: string[]) => !!old?.classic && old.pages.length === kinds.length && old.pages.every((p, i) => p[0] === kinds[i])
  const fresh = classicDoc('trend', day, KINDS), c = d.cards, data = cardSource(d), was = like(OLD)
  const doc = like(KINDS) || (was && old!.free?.some(Boolean)) ? structuredClone(old!) : was ? { ...structuredClone(old!), pages: fresh.pages.map((p, i) => [p[0], old!.pages[i][1], ...p.slice(2)]), info: fresh.info } : fresh
  // 뒤에 더한 칸(막대 · 마지막 장 글)은 적어 둔 대로 남김
  const put = (n: number, ...v: string[]) => { doc.pages[n] = [doc.pages[n][0], doc.pages[n][1], ...v, ...doc.pages[n].slice(2 + v.length)] }
  put(0, c.cover.title, c.cover.sub, c.cover.lines, '공간', credit(d.photos[0]))
  c.pages.forEach((p, i) => put(i + 1, p.title, p.lines, i === 5 && d.space.name.trim() ? d.space.name.trim() : data, credit(d.photos[i + 1]), p.big, p.label))
  put(7, 'WKLY Insight', c.insight.sub, c.insight.lines, data, credit(d.photos[7]))
  doc.info = fresh.info
  doc.caption = c.caption
  return doc
}
/** 원고에 적어 둔 사진을 캐러셀의 어느 자리에 넣을지. 사진이 이미 있는 자리는 뺌 */
export const trendPics = (d: TrendDoc, doc: StudioDoc): Record<string, Pic> => Object.fromEntries(d.photos.flatMap((p, i) => { const slot = doc.pages[i]?.[1]?.split(',')[0]; return p.pic && slot && !doc.photos[slot] ? [[slot, p.pic] as const] : [] }))
/** 캐러셀에 넣은 사진 가운데 홈페이지에 쓸 세 장의 사진 번호 */
export const homePhotoIds = (doc: StudioDoc | null | undefined): (string | undefined)[] => HOME_PHOTOS.map(n => { const slot = doc?.pages[n]?.[1]?.split(',')[0]; return slot ? doc!.photos[slot] : undefined })
