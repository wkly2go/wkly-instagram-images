// 더위클리 레터 규칙 (2026-12-25 대표 '인트라넷에 뉴스레터 제작도 넣고' · 화면은 components/studio/Letter*.tsx)
//  - 그 주에 새로 올라온 것만 담는다(대표 '주간 뉴스레터니깐 주간 새소식만 담아'). 새 글이 없는 묶음은 통째로 빠진다.
//  - 발송은 매주 월요일 오전 10시, 담는 기간은 전주 월~일 (2026-12-31 대표 '구독 레터 발송일은 항상 월요일 10시로'). 그날 이미 끝난 팝업은 저절로 빠진다.
//  - 매호 입구 · 동선 · 집기 · 철수 네 주제와 인터뷰가 들어간다. 글은 홈페이지에 올린 글에서 고르고 사람이 다듬는다.
//  - 메일은 표와 안쪽 모양(style)만으로 만든다. 메일 앱은 바깥 CSS · 겹치기 · 격자를 지우는 곳이 많다.
//  - 발송 · 예약 · AI 호출 없음.

export type PostKind = 'trend' | 'interview' | 'item' | 'space' | 'portfolio'
export interface WeekPost { idx: string; kind: PostKind; title: string; category: string | null; url: string; photo: string | null; summary: string | null; start: string | null; end: string | null; at: string; /** 글 쪽의 전문(트렌드 · 인터뷰 · 크루만 · 못 읽으면 없음) */ text?: string | null }
export interface WeekPopup { idx: string; title: string; url: string; summary: string | null; start: string | null; end: string | null }
export interface LetterWeek { posts: WeekPost[]; popups: WeekPopup[]; /** 광고 메일까지 동의한 구독자 수 */ readers: number; sources: LetterSource[] }
/** 신청한 자리별 구독자 수: n 모두 · ok 광고 메일까지 동의 · week 최근 이레 */
export interface LetterSource { source: string; n: number; ok: number; week: number }

export type CornerKey = '입구' | '동선' | '집기' | '철수'
export const CORNERS: CornerKey[] = ['입구', '동선', '집기', '철수']
export interface LetterCorner { key: CornerKey; idx: string; date: string; title: string; body: string; /** 한 줄에 하나 */ tips: string; photo: string; cap: string; url: string }
export interface LetterTalk { idx: string; date: string; brand: string; quote: string; photo: string; cap: string; qa: { q: string; a: string }[]; url: string }
export interface LetterLine { idx: string; on: boolean; date: string; title: string; line: string; url: string; photo: string }
export interface LetterPopup { idx: string; on: boolean; tag: '시작' | '종료'; title: string; when: string; place: string; url: string }
export type ListKey = 'interview' | 'item' | 'trend' | 'space' | 'crew' | 'data'
export const LISTS: { key: ListKey; name: string; more?: { label: string; url: string }; kind?: PostKind }[] = [
  { key: 'item', name: '새로 올린 팝업 아이템', kind: 'item', more: { label: '팝업 아이템 더 보기', url: 'https://www.thewklyn.com/POPUP-ITEMS' } },
  { key: 'trend', name: '이번 주 트렌드', kind: 'trend', more: { label: '트렌드 더 보기', url: 'https://www.thewklyn.com/trend' } },
  { key: 'space', name: '이번 주 새 공간', kind: 'space', more: { label: '대관 공간 더 보기', url: 'https://www.thewklyn.com/space' } },
  { key: 'crew', name: '새로 소개한 크루', kind: 'portfolio', more: { label: '크루와 작업 사례 더 보기', url: 'https://www.thewklyn.com/popup-portfolio' } },
  { key: 'data', name: '새로 나온 자료' },
]
export interface LetterDoc {
  /** 담는 기간 */ from: string; to: string
  subject: string; preview: string; lead: string; hero: string; heroCap: string
  corners: LetterCorner[]; talk: LetterTalk
  lists: Record<ListKey, LetterLine[]>
  popups: LetterPopup[]
}

const DAY = 86_400_000
const plus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
export const SEND_AT = '월요일 오전 10시'
/** 그날이거나 그 뒤 첫 월요일. 레터는 월요일에만 나간다 */
export const mondayFrom = (d: string) => plus(d, (8 - new Date(`${d}T00:00:00Z`).getUTCDay()) % 7)
/** 발행일 전날까지 이레 (월요일에 보내니 전주 월~일). 발행일 당일 글은 아직 안 올라왔을 수 있어 뺀다 */
export const rangeOf = (issue: string) => ({ from: plus(issue, -7), to: plus(issue, -1) })
export const md = (d: string) => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`
const mdKo = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일(${'일월화수목금토'[new Date(`${d}T00:00:00Z`).getUTCDay()]})`

export function emptyLetter(issue: string): LetterDoc {
  const { from, to } = rangeOf(issue)
  return {
    from, to, subject: `이번 주 팝업 새 소식, ${Number(from.slice(5, 7))}월 ${Number(from.slice(8, 10))}일~${from.slice(5, 7) === to.slice(5, 7) ? '' : `${Number(to.slice(5, 7))}월 `}${Number(to.slice(8, 10))}일`,
    preview: '', lead: '', hero: '', heroCap: '',
    corners: CORNERS.map(key => ({ key, idx: '', date: '', title: '', body: '', tips: '', photo: '', cap: '', url: '' })),
    talk: { idx: '', date: '', brand: '', quote: '', photo: '', cap: '', qa: [], url: '' },
    lists: { interview: [], item: [], trend: [], space: [], crew: [], data: [] }, popups: [],
  }
}

const ENT: Record<string, string> = { '&middot;': '·', '&ldquo;': '“', '&rdquo;': '”', '&lsquo;': '‘', '&rsquo;': '’', '&ndash;': '–', '&mdash;': '—', '&bull;': '•', '&nbsp;': ' ', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>', '&hellip;': '…', '&times;': '×', '&amp;': '&' }
export const plain = (s: string | null) => (s ?? '').replace(/&(?:[a-z]+|#39);/g, m => ENT[m] ?? ' ').replace(/\s+/g, ' ').trim()
const sentences = (s: string) => s.match(/[^.!?]*(?:\d\.\d[^.!?]*)*[^.!?]*[.!?]+/g)?.map(x => x.trim()).filter(x => /[다요]\.$/.test(x)) ?? []
const between = (s: string, a: RegExp, b: RegExp) => { const i = s.search(a); if (i < 0) return ''; const t = s.slice(i).replace(a, ''), j = t.search(b); return (j < 0 ? t : t.slice(0, j)).trim() }

/** 앞에서부터 온전한 문장까지만. 첫 문장이 길어도 중간에서 자르지 않는다 */
export function upto(s: string, max: number): string {
  let end = 0
  for (const m of s.matchAll(/[.!?][”"’']?(?!\d)/g)) { const at = m.index + m[0].length; if (at > max && end) break; end = at; if (at >= max) break }
  return end ? s.slice(0, end).trim() : s.length <= max ? s : ''
}
/** 팝업 아이템은 '사진 제목 + 설명'이 띄어쓰기 없이 붙어 있다 → 끝에 오는 물건 이름으로 제목을 뗀다. 못 떼면 빈 제목 */
const THINGS = '입구|출구|현수막|가벽|배너|용지|포토존|포토월|트리|통로|룰렛|상자|부스|진열장|진열대|진열창|진열(?![대장창])|매대|선반|테이블|행거|탑(?!토|승)|수레|조형물|회전목마|표지판|안내판|간판|사인(?!물)|우체통|소품|벽(?![돌면지화])|키링|피규어|인형|벤치|의자|조명|장식|쇼케이스|스크린|화면|카운터|데스크|게이트|아치|무대|라운지|시계탑(?!광장)|거울|액자|커튼|기둥|계단|창문|외관|파사드|로고|세트|파우치|쇼핑백|박스|코너|스테이지|시향대|지하실|쇼윈도|포스터|그래픽|타워|타이틀|동선|인화기'
const JOSA = '(?:[은는이가을를과와의에도로]|에서|에는|으로|부터|까지|처럼|마다|보다)[ ,]'
const CUT = new RegExp(`(?:${THINGS})(?=[가-힣A-Z\\d])(?!${JOSA}|[형식용])`, 'g')
export function itemText(summary: string | null): { title: string; body: string } {
  const s = plain(summary).split(/사진: |▪/)[0].replace(/^[\x20-\x7E’'‘]+(?=[가-힣])/, '').trim()
  for (const m of s.matchAll(CUT)) {
    const at = m.index + m[0].length
    if (at >= 5 && at <= 36 && !/[.!?]/.test(s.slice(0, at)) && s.length - at > 12) return { title: s.slice(0, at), body: sentences(s.slice(at)).join(' ') }
  }
  // 첫 문장은 제목이 붙어 있어 뺀다. 한 문장뿐이면 그대로 두어 사람이 고친다
  const all = sentences(s)
  return { title: '', body: (all.length > 1 ? all.slice(1) : all).join(' ') }
}

/** 요약에서 메일에 쓸 만한 문장만. 게시판마다 글 틀이 정해져 있다 */
export function gist(p: Pick<WeekPost, 'kind' | 'summary' | 'text'> & { title?: string }): string {
  const s = plain(p.text || p.summary)
  if (p.kind === 'trend') return sentences(between(s, /✔️?\s*What\?/, /#|📮/)).join(' ')
  if (p.kind === 'item') return itemText(p.summary).body
  if (p.kind === 'portfolio') return between(s, /ONE\.\s*/, /TWO\.|이 크루/)
  if (p.kind === 'space') {
    const size = between(s, /공간 평수[·:\s]*/, /▪|\[/).split(/ · (?=[^\d]*:)|· (?=\S+[^·]*:)/)[0].replace(/\s*:\s*/, ' ').trim()
    const more = between(s, /공간 특이 사항:\s*/, /\[/).split(/\s*·\s*/).filter(Boolean)
    if (!more.length) return p.title && s.includes(p.title) ? sentences(s.slice(s.lastIndexOf(p.title) + p.title.length)).slice(0, 2).join(' ') : ''
    let out = size && size.length < 60 ? size : ''
    for (const x of more) { if (out && out.length + x.length > 120) break; out += `${out ? ', ' : ''}${x}` }
    return out
  }
  return ''
}

/** 인터뷰 기사의 문답. 답은 글자 그대로이고, 레터에 싣지 않기로 한 예산 · 향후 계획 · 연락처는 뺀다 */
export function talksOf(text: string | null | undefined): { q: string; a: string }[] {
  const out: { q: string; a: string }[] = []
  for (const m of plain(text ?? null).matchAll(/Q\d{1,2}\.\s*([^•]{4,160}?)\s*•\s*Answer\s*(.+?)(?=Q\d{1,2}\.\s|Part\s*\d|MAIN CONTENTS|[💡📚🌳🎬📍📌✔🔍📢🗓🏷]|▪|$)/gu)) {
    const q = m[1].trim(), a = m[2].replace(/([다요]\.)(?=[가-힣A-Z‘“])/g, '$1 ').replace(/\s*\p{Extended_Pictographic}\uFE0F?\s*$/u, '').trim()
    if (/예산|비용|금액|향후|앞으로|다음 계획|연락/.test(q) || MONEY.test(a) || /@|0\d{1,2}-\d{3,4}/.test(a)) continue
    out.push({ q, a })
  }
  return out
}
/** 트렌드 기사 속 사례 한 곳씩 */
function casesOf(text: string | null | undefined): { title: string; body: string }[] {
  return [...plain(text ?? null).matchAll(/0\d\.\s*([^•]{4,90}?)\s*•\s*사례\s*\|\s*무엇을 했나\s*(.+?)•\s*디테일\s*\|\s*눈여겨볼 장치\s*(.+?)(?=•|0\d\.\s|⚖|📌|$)/gu)]
    .map(m => ({ title: m[1].trim(), body: [upto(m[2].trim(), 200), upto(m[3].trim(), 200)].filter(Boolean).join('\n') }))
}
/** 트렌드 기사 끝의 체크리스트 한 줄씩. 다른 곳의 사례를 가리키는 괄호는 뗀다 */
const checksOf = (text: string | null | undefined) => sentences(between(plain(text ?? null), /WKLY Insight.{0,40}?(?:체크리스트|가져갈 것)\s*/, /실행 판단|✔|출처/).replace(/\s*\(사례:[^)]*\)/g, '')).filter(x => x.length <= 90)
/** 답변에서 이 주제를 말하는 대목부터 이어지는 말. 글자는 그대로 */
function partOf(key: CornerKey, a: string, max: number): string {
  let at = 0, from = 0
  while (at < a.length) {
    const one = upto(a.slice(at), 1)
    if (!one) break
    // 앞말을 받는 문장으로는 시작하지 않는다
    if (!/^(또한|특히|이를|이러한|이런|그래서|그리고|하지만|결국|이는|여기)/.test(one)) from = at
    if (hits(key, one)) return upto(a.slice(from), Math.max(max, at - from + one.length))
    at = a.indexOf(one, at) + one.length
    while (a[at] === ' ') at++
  }
  return upto(a, max)
}
/** 담당자가 실제로 한 말 */
export const quoteOf = (p: Pick<WeekPost, 'summary'>) => between(plain(p.summary), /한 마디\s*["“]/, /["”]/)
export const siteUrl = (u: string) => /^https:\/\/(www\.)?thewklyn\.com\//.test(u) ? u : ''
/** 제목의 앞부분. 따옴표 안의 쉼표 · 쌍점에서는 자르지 않는다 */
const headOf = (t: string, stop: string) => (new RegExp(`^(?:‘[^’]*’|“[^”]*”|"[^"]*"|(?!${stop}).)+`).exec(t)?.[0] ?? t).trim()
const brandOf = (p: WeekPost) => p.kind === 'item' ? p.title.replace(/\s*\([^)]*\)/g, '').replace(/\s*(국내 첫 공식 )?팝업(스토어)?(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim() : headOf(p.title, ': ')

const HINT: Record<CornerKey, { cats: string[]; words: RegExp }> = {
  입구: { cats: ['외부파사드', '인포데스크', '사인물'], words: /입구|입장|예약|대기|외관|간판/g },
  동선: { cats: ['이벤트존', '포토스팟'], words: /동선|순서|단계|지나|나눈|구역|미션/g },
  집기: { cats: ['VMD', '굿즈&기프트'], words: /집기|진열|매대|선반|회전대|행거/g },
  철수: { cats: ['팝업실행 크루'], words: /철수|철거|해체|복구|반입|반출|재사용|보관(?!소|함)|설치(?! ?(?:작품|미술|전시))/g },
}
/** 사진 제목을 못 뗀 팝업 아이템은 분류로 부른다 */
const SPOT: Record<string, string> = { 외부파사드: '외관', 인포데스크: '안내 데스크', 사인물: '안내 사인', 이벤트존: '체험 구역', 포토스팟: '포토존', VMD: '진열', '굿즈&기프트': '상품 진열' }
const hits = (key: CornerKey, s: string) => (s.match(HINT[key].words) ?? []).length
/** 글 하나에서 이 주제에 가장 맞는 대목. 전문이 있으면 사례 · 문답 하나를, 없으면 요약을 쓴다 */
function pieceOf(key: CornerKey, p: WeekPost): { title: string; body: string; n: number } {
  const talks = p.kind === 'interview' ? talksOf(p.text).filter(x => partOf(key, x.a, 260)).map(x => {
    // 첫 문장이 짧으면 그 말을 제목으로, 길면 질문을 제목으로
    const a = partOf(key, x.a, 260), one = upto(a, 1), rest = a.slice(one.length).trim(), lead = one.length <= 44 && !!rest
    return { title: lead ? `“${one}”` : hits(key, x.q) ? x.q : `${nameOf(p)} 인터뷰에서 답한 ${a.match(HINT[key].words)?.[0] ?? key}`, body: `${nameOf(p)} 인터뷰의 답변이다.\n“${lead ? rest : a}”`, raw: `${x.q} ${x.a}` }
  }) : []
  const parts = [...(p.kind === 'trend' ? casesOf(p.text).map(x => ({ ...x, raw: `${x.title} ${x.body}` })) : []), ...talks]
  const best = parts.map(x => ({ title: x.title, body: x.body, n: hits(key, x.raw) })).sort((a, b) => b.n - a.n)[0]
  if (best?.n) return best
  const quote = p.kind === 'interview' ? quoteOf(p) : '', item = p.kind === 'item' ? itemText(p.summary) : null
  return {
    title: item ? item.title || `${brandOf(p)} ${SPOT[p.category ?? ''] ?? '현장'}` : p.title.slice(0, 80), n: hits(key, `${p.title} ${plain(p.summary)}`),
    body: quote ? `${nameOf(p)} 인터뷰의 답변이다.\n“${quote}”` : upto(gist(p), 320),
  }
}
/** 이 주제에 쓸 만한 새 글을 어울리는 순서로 */
export function fits(key: CornerKey, posts: WeekPost[]): WeekPost[] {
  const score = (p: WeekPost) => (HINT[key].cats.includes(p.category ?? '') ? 3 : 0) + Math.min(4, pieceOf(key, p).n) + (p.kind === 'trend' || p.kind === 'interview' ? 0.5 : 0)
  return posts.filter(p => p.kind !== 'space').map(p => ({ p, n: score(p) })).filter(x => x.n >= 1).sort((a, b) => b.n - a.n || b.p.at.localeCompare(a.p.at)).map(x => x.p)
}
const dot = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`
const datesOf = (p: WeekPost) => {
  const m = /(\d{4})\.(\d{2})\.(\d{2})\s*–\s*(?:(\d{4})\.)?(\d{2})\.(\d{2})/.exec(between(plain(p.summary), /Dates:\s*/, /▪/))
  return m && { start: `${m[1]}-${m[2]}-${m[3]}`, end: `${m[4] ?? m[1]}-${m[5]}-${m[6]}` }
}
/** 보내는 날 이미 끝난 팝업인지. 기간을 모르면 끝났다고 보지 않는다 */
const over = (p: WeekPost, issue: string) => { const end = p.end ?? (p.kind === 'item' ? datesOf(p)?.end : null); return !!end && end < issue }
/** 팝업 아이템의 장소와 기간. 글에 적힌 것만 쓴다 */
function whereOf(p: WeekPost): string {
  const at = between(plain(p.summary), /Location:\s*/, /▪/), d = datesOf(p)
  if (!at || !d) return ''
  return `장소는 ${at}, 기간은 ${dot(d.start)}부터 ${dot(d.end)}까지다.`
}
/** posts 를 함께 주면 같은 팝업의 다른 장면과 이번 주 트렌드 체크리스트까지 이어 쓴다 */
export function cornerFrom(key: CornerKey, p: WeekPost, posts: WeekPost[] = []): LetterCorner {
  const { title, body } = pieceOf(key, p), more: string[] = []
  if (p.kind === 'item') {
    const same = posts.filter(q => q.kind === 'item' && q.title === p.title && q.idx !== p.idx && HINT[key].cats.includes(q.category ?? '')).sort((a, b) => hits(key, plain(b.summary)) - hits(key, plain(a.summary)))
    for (const q of same) { const t = itemText(q.summary); if (more.length < 2 && t.title && t.body) more.push(t.body) }
    const at = whereOf(p); if (at) more.push(at)
  }
  // 자기 글의 체크리스트가 먼저, 없으면 이번 주 다른 트렌드에서 이 주제에 맞는 것만
  const all = [p, ...posts.filter(q => q.kind === 'trend' && q.idx !== p.idx)].flatMap(q => checksOf(q.text))
    .filter(x => hits(key, x) && CORNERS.every(k => k === key || hits(k, x) < hits(key, x) || (hits(k, x) === hits(key, x) && CORNERS.indexOf(k) < CORNERS.indexOf(key))))
  return {
    key, idx: p.idx, date: p.at, title, body: [body, ...more].filter(Boolean).join('\n'), tips: [...new Set(all)].slice(0, 3).join('\n'),
    photo: p.photo ?? '', cap: `${brandOf(p)}, 더위클리`, url: siteUrl(p.url),
  }
}
/** 인터뷰 이름. 기사 제목의 첫 쉼표 앞 */
const nameOf = (p: Pick<WeekPost, 'title'>) => headOf(p.title, '[,:]').replace(/\s*인터뷰$/, '').trim()
/** 문답은 현장 이야기(입구 · 동선 · 집기 · 철수)가 많은 것 둘을 기사 순서대로 */
export function talkFrom(p: WeekPost, skip = ''): LetterTalk {
  const all = talksOf(p.text).map((x, i) => ({ q: x.q, a: upto(x.a, 280), i, n: CORNERS.reduce((n, k) => n + hits(k, `${x.q} ${x.a}`), 0) - (i ? 0 : 1) })).filter(x => x.a && x.q !== skip && !skip.includes(upto(x.a, 1)))
  const qa = all.sort((a, b) => b.n - a.n || a.i - b.i).slice(0, 2).sort((a, b) => a.i - b.i).map(({ q, a }) => ({ q, a }))
  while (qa.length < 2) qa.push({ q: '', a: '' })
  return { idx: p.idx, date: p.at, brand: p.title, quote: quoteOf(p), photo: p.photo ?? '', cap: '', qa, url: siteUrl(p.url) }
}
const lineFrom = (p: WeekPost, on: boolean): LetterLine => {
  const quote = p.kind === 'interview' ? quoteOf(p) : ''
  return { idx: p.idx, on, date: p.at, title: brandOf(p), line: p.kind === 'space' ? gist(p) : quote ? (quote.length <= 140 ? `“${quote}”` : '') : upto(gist(p), 140), url: siteUrl(p.url), photo: p.photo ?? '' }
}

/** 여는 글 · 미리보기 · 제목은 고른 글에서 만든다. 사람이 고치면 그때부터 건드리지 않는다 */
export function leadOf(doc: LetterDoc): string {
  const n = (k: ListKey) => doc.lists[k].filter(l => l.on).length, talks = n('interview') + (doc.talk.idx ? 1 : 0)
  const all = [talks && `인터뷰 ${talks}편`, n('trend') && `트렌드 ${n('trend')}편`, n('item') && `팝업 현장 ${n('item')}곳`, n('space') && `대관 공간 ${n('space')}곳`, n('crew') && `크루 ${n('crew')}팀`].filter(Boolean)
  if (!all.length) return ''
  const picks = doc.corners.filter(c => c.title.trim()).map(c => `${c.key}: ${c.title.trim()}`)
  return [`${dot(doc.from)}부터 ${dot(doc.to)}까지 홈페이지에 올린 ${all.join(', ')}을 담았다.`, ...picks].join('\n')
}
export const previewOf = (doc: LetterDoc) => { let out = ''; for (const c of doc.corners) { const t = c.title.trim(); if (t && out.length + t.length < 88) out += `${out ? ' / ' : ''}${t}` } return out }
export function subjectFrom(doc: LetterDoc): string {
  const c = doc.corners[0] ?? { idx: '', cap: '' }, brand = c.cap.replace(/, 더위클리$/, ''), name = doc.talk.brand ? nameOf({ title: doc.talk.brand }) : ''
  const all = [c.idx && c.cap.endsWith(', 더위클리') && `${brand} 입구`, name && `${name} 인터뷰`].filter(x => x && x.length <= 34) as string[]
  if (!all.length) return emptyLetter(plus(doc.to, 1)).subject
  return all.join(', ').length <= 46 ? all.join(', ') : all[all.length - 1]
}
/** 고른 글이 바뀌면, 사람이 손대지 않은 여는 글 · 미리보기 · 제목만 따라 바꾼다 */
export function retell(was: LetterDoc, next: LetterDoc): LetterDoc {
  const out = { ...next }
  if (next.lead === was.lead && (!was.lead || was.lead === leadOf(was))) out.lead = leadOf(next)
  if (next.preview === was.preview && (!was.preview || was.preview === previewOf(was))) out.preview = previewOf(next)
  if (next.subject === was.subject && [subjectFrom(was), emptyLetter(plus(was.to, 1)).subject].includes(was.subject)) out.subject = subjectFrom(next)
  return out
}

const place = (s: string) => between(s, /위치(?=서울|경기|인천|부산|대구|대전|광주|울산|세종|강원|충|전|경|제주)/, /네이버 지도|혜택|정보|프로그램|\(/).slice(0, 80)
export function popupFrom(p: WeekPopup, issue: string): LetterPopup {
  const tag = p.start && p.start >= issue ? '시작' as const : '종료' as const, s = plain(p.summary)
  return { idx: p.idx, on: false, tag, title: p.title, when: tag === '시작' ? `${mdKo(p.start!)}부터${p.end ? ` ${mdKo(p.end)}까지` : ''}` : p.end ? `${mdKo(p.end)}까지` : '', place: place(s), url: siteUrl(p.url) }
}

/** 여러 팝업을 모은 글('… 팝업 10곳', '이번 주 … 일정')은 팝업 한 곳이 아니다 */
const roundup = (p: WeekPopup) => !place(plain(p.summary)) && /\d+\s*곳|\d+선|모음|총정리|이번 ?주|일정$/.test(p.title)

/** 새 글로 채우기. 이미 있는 줄과 사람이 고친 글은 그대로 두고 없는 것만 더한다 */
export function fill(doc: LetterDoc, week: LetterWeek): LetterDoc {
  const next = structuredClone(doc), first = !Object.values(doc.lists).some(l => l.length) && !doc.popups.length
  const { posts } = week, issue = plus(doc.to, 1), live = posts.filter(p => !over(p, issue)), used = new Set(next.corners.map(c => c.idx).filter(Boolean)), seen = new Set(posts.filter(p => used.has(p.idx)).map(p => p.title))
  // 맞는 글이 드문 주제부터 고르고, 네 주제가 한 팝업으로 몰리지 않게 아직 안 나온 곳을 먼저 쓴다
  for (const key of ['철수', '동선', '입구', '집기'] as const) {
    const i = next.corners.findIndex(c => c.key === key), c = next.corners[i]
    if (!c || c.idx || c.title || c.body) continue
    const free = (list: WeekPost[]) => fits(key, list).filter(x => !used.has(x.idx))
    // 끝난 팝업의 사진 글은 쓰지 않는다. 인터뷰는 끝난 뒤에도 읽을 내용이라 맨 나중에 쓴다
    const good = [...free(live), ...free(posts.filter(x => x.kind === 'interview' && over(x, issue)))], p = good.find(x => !seen.has(x.title)) ?? good[0]
    if (p) { used.add(p.idx); seen.add(p.title); next.corners[i] = cornerFrom(key, p, live) }
  }
  const talks = posts.filter(p => p.kind === 'interview')
  if (!next.talk.idx && !next.talk.brand && talks.length) {
    const t = talks.find(p => !used.has(p.idx) && (p.end ?? '') >= issue) ?? talks.find(p => !used.has(p.idx)) ?? talks[0]
    next.talk = talkFrom(t, next.corners.find(c => c.idx === t.idx)?.title)
  }
  const add = (key: ListKey, list: WeekPost[], show: number) => {
    const had = new Set(next.lists[key].map(l => l.idx))
    const more = list.filter(p => !had.has(p.idx))
    next.lists[key].push(...more.map((p, i) => lineFrom(p, first && i < show)))
  }
  add('interview', talks.filter(p => p.idx !== next.talk.idx), 3)
  // 한 팝업에서 사진이 여러 장 올라온다 → 팝업마다 한 장
  const items = live.filter((p, i, all) => p.kind === 'item' && p.photo && all.findIndex(q => q.kind === 'item' && q.title === p.title) === i && !next.lists.item.some(l => l.title === brandOf(p)))
  add('item', items, 4)
  add('trend', posts.filter(p => p.kind === 'trend'), 7)
  add('space', posts.filter(p => p.kind === 'space'), 2)
  add('crew', posts.filter(p => p.kind === 'portfolio' && p.category === '팝업실행 크루'), 2)
  const had = new Set(next.popups.map(p => p.idx)), pops = week.popups.filter(p => !had.has(p.idx) && !(p.end && p.end < issue) && !roundup(p)), rows = pops.map(p => popupFrom(p, issue))
  // 보내는 날 끝나는 곳은 목록에만 두고 저절로 고르지 않는다
  if (first) for (const t of ['시작', '종료'] as const) rows.filter((p, i) => p.tag === t && p.place.startsWith('서울') && pops[i].end !== issue).slice(0, 3).forEach(p => { p.on = true })
  next.popups.push(...rows)
  if (!next.hero) { const h = live.find(p => p.kind === 'item' && p.category === '외부파사드' && p.photo) ?? live.find(p => p.photo) ?? posts.find(p => p.photo); if (h) { next.hero = h.photo!; next.heroCap = `${brandOf(h)}${h.kind === 'item' ? ', 더위클리 촬영' : ''}` } }
  // 네 주제에서 이미 소개한 글은 아래 목록에서 제목만
  if (first) for (const k of ['item', 'trend', 'interview'] as const) for (const l of next.lists[k]) if (used.has(l.idx)) l.line = ''
  return retell(doc, next)
}

export const listed = (doc: LetterDoc, key: ListKey) => doc.lists[key].filter(l => l.on && l.title.trim())
export interface LetterIssue { text: string; block?: boolean }
const MONEY = /\d[\d,.]*\s*[만천억]\s*원|\d{1,3}(,\d{3})+\s*원|\d{3,}\s*원(?![형작본])/
/** 배포로 보내기 전에 볼 것 */
export function letterIssues(doc: LetterDoc): LetterIssue[] {
  const out: LetterIssue[] = []
  if (!doc.subject.trim()) out.push({ text: '제목을 적어 주세요.', block: true })
  if (!doc.lead.trim()) out.push({ text: '여는 글을 적어 주세요.', block: true })
  for (const c of doc.corners) if (!c.title.trim() || !c.body.trim()) out.push({ text: `'${c.key}' 제목과 글을 채워 주세요.`, block: true })
  if (!doc.talk.quote.trim() || !doc.talk.url) out.push({ text: '이번 주 인터뷰를 골라 주세요.', block: true })
  // 사진은 고르기로만 들어와 https 이거나 체험 모드의 예시 그림. 링크는 사람이 적는 칸이 있어 https 만
  const rows = LISTS.flatMap(l => listed(doc, l.key))
  const links = [doc.talk.url, ...doc.corners.map(c => c.url), ...rows.map(l => l.url), ...doc.popups.filter(p => p.on).map(p => p.url)]
  const photos = [doc.hero, doc.talk.photo, ...doc.corners.map(c => c.photo), ...rows.map(l => l.photo)]
  if (links.some(u => u && !/^https:\/\//.test(u)) || photos.some(u => u && !/^(https:\/\/|data:image\/svg)/.test(u))) out.push({ text: '주소는 https:// 로 시작해야 합니다.', block: true })
  const old = [...doc.corners, doc.talk].filter(c => c.date && (c.date < doc.from || c.date > doc.to))
  if (old.length) out.push({ text: '담는 기간 밖의 글이 들어 있습니다. 그 주에 새로 올라온 글만 담습니다.', block: true })
  for (const c of doc.corners) if (c.title.trim() && c.body.trim()) {
    if (c.body.trim().length < 50) out.push({ text: `'${c.key}' 글이 짧습니다. 현장에서 볼 수 있는 것을 한 문장 더 적어 주세요.` })
    else if (lines(c.body).some(x => !/[.!?][”"’']?$/.test(x))) out.push({ text: `'${c.key}' 글이 문장 중간에서 끝납니다.` })
  }
  const shots = doc.corners.map(c => c.photo).filter(Boolean)
  if (new Set(shots).size < shots.length) out.push({ text: '네 주제에 같은 사진이 두 번 들어 있습니다.' })
  if (doc.talk.qa.every(x => !x.a.trim())) out.push({ text: '인터뷰 문답이 비어 있습니다. 홈페이지 기사에서 옮겨 주세요.' })
  if (!doc.preview.trim()) out.push({ text: '미리보기 글이 비어 있습니다. 받은 편지함에서 제목 옆에 보이는 글입니다.' })
  if (!doc.popups.some(p => p.on)) out.push({ text: '고른 팝업 일정이 없습니다.' })
  if (MONEY.test(letterText(doc))) out.push({ text: '금액이 들어 있습니다. 레터에는 금액을 적지 않습니다.', block: true })
  return out
}

/** 어느 레터에서 들어왔는지 세기 */
export function tagged(url: string, issue: string): string {
  if (!siteUrl(url)) return url
  const u = new URL(url)
  u.searchParams.set('utm_source', 'letter'); u.searchParams.set('utm_medium', 'email'); u.searchParams.set('utm_campaign', `letter-${issue.slice(2).replaceAll('-', '')}`)
  return u.toString()
}
/** 구독자를 받는 자리. 주소의 utm_source 가 그대로 신청 기록에 남아 어느 채널에서 왔는지 셀 수 있다 */
const JOIN = 'https://www.thewklyn.com/?letter=1&utm_source='
export const CHANNELS: { key: string; name: string; url: string; where: string; text: string }[] = [
  { key: 'instagram', name: '인스타그램', url: `${JOIN}instagram`, where: '프로필 편집 › 링크, 스토리의 링크 스티커', text: '더위클리 레터 구독\n이번 주에 새로 올라온 팝업 현장과 인터뷰를 메일 한 통으로 보냅니다. 프로필 링크에서 신청할 수 있습니다.' },
  { key: 'youtube', name: '유튜브', url: `${JOIN}youtube`, where: '유튜브 스튜디오 › 맞춤설정 › 프로필 › 링크. 쇼츠 설명과 댓글의 주소는 눌리지 않아 채널 링크로 안내합니다', text: '팝업의 입구, 동선, 집기, 철수를 매주 메일로 정리합니다. 채널 프로필의 ‘더위클리 레터 구독’ 링크에서 신청할 수 있습니다.' },
  { key: 'tiktok', name: '틱톡', url: `${JOIN}tiktok`, where: '프로필 편집 › 링크. 팔로워 1,000명 이상이거나 인증된 비즈니스 계정만 넣을 수 있습니다', text: '이번 주 새 팝업 현장을 메일로 받아 보려면 프로필 링크에서 더위클리 레터를 신청하세요.' },
]
const BOARDS: Record<string, string> = { trend: '트렌드', interview: '인터뷰', schedule: '팝업 스케줄', space: '대관 공간' }
export function sourceName(s: string): string {
  if (s.startsWith('link-')) return `${CHANNELS.find(c => c.key === s.slice(5))?.name ?? s.slice(5)} 링크`
  if (s.startsWith('post-')) return `글 끝 (${BOARDS[s.slice(5).toLowerCase()] ?? s.slice(5)})`
  return ({ main: '홈페이지 구독 창', report: '리포트 신청', inquiry: '문의' } as Record<string, string>)[s] ?? s
}
/** 발송 도구가 받는 사람마다 바꿔 넣는 자리 */
export const UNSUB = '{{unsubscribe_url}}'
export const SENDER = '더위클리컴퍼니 주식회사 · 서울 마포구 양화로 50, 4층 402호 · 070-4270-2450 · info@thewklyn.com'
export const subjectOf = (doc: LetterDoc) => `(광고) ${doc.subject.trim()}`

/** 검수자가 읽는 글 · 그림을 못 보는 메일 앱용 글 */
export function letterText(doc: LetterDoc): string {
  const rows = (l: LetterLine) => `- ${l.title.trim()}${l.line.trim() ? `\n  ${l.line.trim()}` : ''}`
  const part = (name: string, body: string[]) => body.length ? `[${name}]\n${body.join('\n')}` : ''
  return [
    `제목: ${subjectOf(doc)}`, doc.preview.trim() && `미리보기: ${doc.preview.trim()}`, doc.lead.trim(),
    ...doc.corners.map(c => part(c.key, [c.title.trim(), c.body.trim(), ...lines(c.tips).map(t => `- ${t}`)].filter(Boolean))),
    part('이번 주 인터뷰', [doc.talk.quote.trim() && `“${doc.talk.quote.trim()}”`, doc.talk.brand.trim(), ...doc.talk.qa.filter(x => x.a.trim()).map(x => `${x.q.trim()}\n${x.a.trim()}`), ...listed(doc, 'interview').map(rows)].filter(Boolean)),
    part('곧 열고 닫는 팝업', doc.popups.filter(p => p.on).map(p => `- ${p.tag} ${p.title.trim()}\n  ${p.when} ${p.place}`)),
    ...LISTS.map(l => part(l.name, listed(doc, l.key).map(rows))),
  ].filter(Boolean).join('\n\n')
}
const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const FONT = "font-family:Pretendard,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;"
const LINE = '1px solid #000000'
/** 메일 한 통. base = 로고가 있는 인트라넷 주소 */
export function letterHtml(doc: LetterDoc, issue: string, base: string): string {
  const href = (u: string) => esc(tagged(u, issue))
  const table = (inner: string, style = '') => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;${style}">${inner}</table>`
  const p = (t: string, style = '') => lines(t).map(x => `<p style="margin:0 0 12px;font-size:16px;line-height:1.7;${style}">${esc(x)}</p>`).join('')
  const img = (src: string, alt: string, w: number, style = '') => src ? `<img src="${esc(src)}" alt="${esc(alt)}" width="${w}" style="display:block;width:100%;max-width:${w}px;height:auto;border:0;${style}">` : ''
  const cap = (t: string) => t.trim() ? `<p style="margin:8px 0 16px;font-size:13px;line-height:1.5;color:#5c5c5c;">${esc(t)}</p>` : ''
  const link = (u: string, t: string) => u ? `<p style="margin:14px 0 0;font-size:15px;line-height:1.5;"><a href="${href(u)}" style="color:#000000;font-weight:700;text-decoration:underline;">${esc(t)}</a></p>` : ''
  const btn = (u: string, t: string) => u ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;"><tr><td bgcolor="#000000" style="padding:12px 20px;"><a href="${href(u)}" style="color:#FFEE08;font-size:15px;font-weight:700;line-height:1.4;text-decoration:none;">${esc(t)}</a></td></tr></table>` : ''
  const label = (t: string, size: number, bg: string) => `<span style="display:inline-block;background:${bg};border:2px solid #000000;border-radius:5px;box-shadow:5px 5px 0 #000000;padding:4px 14px;font-size:${size}px;font-weight:900;line-height:1.3;">${esc(t)}</span>`
  const box = (inner: string, bg = '#FFFFFF') => `<tr><td bgcolor="${bg}" class="pad" style="padding:36px 28px;border-top:${LINE};">${inner}</td></tr>`
  const head = (t: string) => `<h2 style="margin:0 0 18px;padding-bottom:10px;border-bottom:${LINE};font-size:25px;font-weight:900;line-height:1.3;">${esc(t)}</h2>`
  const tips = (t: string) => lines(t).length ? table(`<tr><td colspan="2" style="padding:12px 0 6px;border-top:2px solid #000000;font-size:15px;font-weight:700;">준비할 때</td></tr>${lines(t).map(x => `<tr><td width="24" valign="top" style="padding:8px 0 0;"><span style="display:block;width:11px;height:11px;border:${LINE};background:#FFFFFF;font-size:0;line-height:0;">&nbsp;</span></td><td style="padding:3px 0;font-size:15px;line-height:1.6;">${esc(x)}</td></tr>`).join('')}`, 'margin-top:20px;') : ''
  const rows = (list: LetterLine[]) => table(list.map((l, i) => `<tr><td width="58" valign="top" style="padding:13px 0;${i ? 'border-top:1px solid #cccccc;' : ''}font-size:14px;font-weight:700;line-height:1.6;white-space:nowrap;">${l.date ? md(l.date) : ''}</td><td valign="top" style="padding:13px 0;${i ? 'border-top:1px solid #cccccc;' : ''}font-size:15px;line-height:1.6;">${l.url ? `<a href="${href(l.url)}" style="color:#000000;font-size:16px;font-weight:700;">${esc(l.title)}</a>` : `<b>${esc(l.title)}</b>`}${l.line.trim() ? `<br>${esc(l.line)}` : ''}</td></tr>`).join(''))
  const pair = (list: LetterLine[]) => { let out = ''; for (let i = 0; i < list.length; i += 2) out += `<tr>${[0, 1].map(n => { const l = list[i + n]; return `<td width="50%" valign="top" style="padding:0 ${n ? '0 20px 8px' : '8px 20px 0'};">${l ? `<a href="${href(l.url)}" style="color:#000000;text-decoration:none;">${img(l.photo, l.title, 282, `border:${LINE};box-sizing:border-box;`)}<b style="display:block;margin-top:10px;font-size:16px;line-height:1.4;">${esc(l.title)}</b></a>${l.line.trim() ? `<span style="font-size:14px;line-height:1.5;color:#444444;">${esc(l.line)}</span>` : ''}` : ''}</td>` }).join('')}</tr>`; return table(out) }

  const corner = (c: LetterCorner) => box(`${table(`<tr><td>${label(c.key, 25, c.key === '철수' ? '#FFFFFF' : '#FFEE08')}</td><td align="right" valign="middle" style="font-size:14px;font-weight:700;white-space:nowrap;">${c.date ? md(c.date) : ''}</td></tr>`, 'margin-bottom:20px;')}<h3 style="margin:0 0 12px;font-size:23px;font-weight:800;line-height:1.35;">${esc(c.title)}</h3>${c.photo ? img(c.photo, c.title, 584, `border:${LINE};box-sizing:border-box;`) + cap(c.cap) : ''}${p(c.body)}${tips(c.tips)}${link(c.url, '기사와 사진 더 보기')}`, c.key === '철수' ? '#FFEE08' : '#FFFFFF')
  const t = doc.talk, more = listed(doc, 'interview'), pops = doc.popups.filter(x => x.on)
  const talk = t.quote.trim() ? box(`${head('이번 주 인터뷰')}${t.photo ? img(t.photo, t.brand, 584, `border:${LINE};box-sizing:border-box;`) + cap(t.cap) : ''}<p style="margin:18px 0 8px;font-size:24px;font-weight:900;line-height:1.4;">“${esc(t.quote.trim())}”</p><p style="margin:0;font-size:14px;line-height:1.6;color:#5c5c5c;">${esc(t.brand)}</p>${t.qa.filter(x => x.a.trim()).map(x => `<h4 style="margin:20px 0 6px;padding-top:16px;border-top:${LINE};font-size:17px;font-weight:800;line-height:1.45;">${esc(x.q)}</h4>${p(x.a, 'margin-bottom:0;')}`).join('')}${btn(t.url, '인터뷰 전문 읽기')}${more.length ? `<div style="margin-top:28px;border-top:${LINE};">${rows(more)}</div>` : ''}`) : ''
  const popup = pops.length ? box(`${head('곧 열고 닫는 팝업')}${table(pops.map((x, i) => `<tr><td width="66" valign="top" style="padding:14px 0;${i ? 'border-top:1px solid #cccccc;' : ''}"><span style="display:block;width:50px;border:${LINE};background:${x.tag === '시작' ? '#FFEE08' : '#FFFFFF'};font-size:13px;font-weight:700;line-height:24px;text-align:center;">${x.tag}</span></td><td valign="top" style="padding:14px 0;${i ? 'border-top:1px solid #cccccc;' : ''}font-size:14px;line-height:1.6;color:#444444;"><a href="${href(x.url)}" style="color:#000000;font-size:17px;font-weight:700;">${esc(x.title)}</a><br>${esc(x.when)}${x.place.trim() ? `<br>${esc(x.place)}` : ''}</td></tr>`).join(''))}${btn('https://www.thewklyn.com/schedule', '팝업 스케줄 전체 보기')}`) : ''
  const list = LISTS.map(l => { const got = listed(doc, l.key); return got.length ? box(`${head(l.name)}${l.key === 'item' ? pair(got) : l.key === 'space' && got[0].photo ? img(got[0].photo, got[0].title, 584, `border:${LINE};box-sizing:border-box;`) + rows(got) : rows(got)}${l.more ? btn(l.more.url, l.more.label) : ''}`) : '' }).join('')
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(subjectOf(doc))}</title><style>body,td,p,h1,h2,h3,h4{word-break:keep-all;overflow-wrap:break-word}@media(max-width:480px){.pad{padding:30px 18px!important}.big span{font-size:23px!important}}</style></head>
<body style="margin:0;padding:0;background:#ffffff;color:#000000;${FONT}"><div style="display:none;max-height:0;overflow:hidden;">${esc(doc.preview.trim() || doc.lead.trim().slice(0, 90))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" style="padding:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px;border-collapse:collapse;border:${LINE};text-align:left;${FONT}">
<tr><td bgcolor="#FFEE08" class="pad" style="padding:24px 28px 14px;">${img(`${base}/letter/logo-theweekly.png`, 'THE WEEKLY', 584)}${table(`<tr><td style="font-size:16px;font-weight:700;white-space:nowrap;">더위클리 레터</td><td align="right" style="font-size:16px;font-weight:700;white-space:nowrap;">${md(doc.from)} ~ ${md(doc.to)}</td></tr>`, 'margin-top:14px;')}</td></tr>
${doc.hero ? `<tr><td style="border-top:${LINE};">${img(doc.hero, doc.heroCap, 640)}</td></tr>` : ''}
${box(`<h1 class="big" style="margin:0 0 24px;font-size:30px;line-height:1.5;">${label('이번 주 새 소식', 30, '#FFFFFF')}<br>${label('입구, 동선, 집기, 철수', 30, '#FFFFFF')}</h1>${p(doc.lead, 'font-size:17px;font-weight:500;')}${doc.hero ? cap(doc.heroCap ? `위 사진: ${doc.heroCap}` : '') : ''}`)}
${doc.corners.filter(c => c.title.trim() && c.body.trim()).map(corner).join('')}${talk}${popup}${list}
<tr><td bgcolor="#FFEE08" class="pad" style="padding:26px 28px;border-top:${LINE};">${`<img src="${esc(base)}/letter/logo-wkly.png" alt="WKLY" width="104" style="display:block;width:104px;height:auto;border:0;margin-bottom:14px;">`}<p style="margin:0 0 8px;font-size:13px;line-height:1.7;">${esc(SENDER)}</p><!--consent--><p style="margin:0;font-size:13px;line-height:1.7;">더위클리 레터 받기에 동의한 분께 보냅니다. 받지 않으려면 <a href="${UNSUB}" style="color:#000000;">수신 거부</a>를 누르세요. To stop receiving this email, click <a href="${UNSUB}" style="color:#000000;">Unsubscribe</a>.</p></td></tr>
</table></td></tr></table></body></html>`
}
