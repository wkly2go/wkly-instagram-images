// 더위클리 레터 규칙 (2026-12-25 대표 '인트라넷에 뉴스레터 제작도 넣고' · 화면은 components/studio/Letter*.tsx)
//  - 그 주에 새로 올라온 것만 담는다(대표 '주간 뉴스레터니깐 주간 새소식만 담아'). 새 글이 없는 묶음은 통째로 빠진다.
//  - 매호 입구 · 동선 · 집기 · 철수 네 주제와 인터뷰가 들어간다. 글은 홈페이지에 올린 글에서 고르고 사람이 다듬는다.
//  - 메일은 표와 안쪽 모양(style)만으로 만든다. 메일 앱은 바깥 CSS · 겹치기 · 격자를 지우는 곳이 많다.
//  - 발송 · 예약 · AI 호출 없음.

export type PostKind = 'trend' | 'interview' | 'item' | 'space' | 'portfolio'
export interface WeekPost { idx: string; kind: PostKind; title: string; category: string | null; url: string; photo: string | null; summary: string | null; start: string | null; end: string | null; at: string }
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
/** 발행일 전날까지 이레. 발행일 당일 글은 아직 안 올라왔을 수 있어 뺀다 */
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

const ENT: Record<string, string> = { '&middot;': '·', '&ldquo;': '“', '&rdquo;': '”', '&lsquo;': '‘', '&rsquo;': '’', '&ndash;': '–', '&mdash;': '—', '&bull;': '•', '&nbsp;': ' ', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>', '&hellip;': '…', '&amp;': '&' }
export const plain = (s: string | null) => (s ?? '').replace(/&(?:[a-z]+|#39);/g, m => ENT[m] ?? ' ').replace(/\s+/g, ' ').trim()
const sentences = (s: string) => s.match(/[^.!?]*(?:\d\.\d[^.!?]*)*[^.!?]*[.!?]+/g)?.map(x => x.trim()).filter(x => /[다요]\.$/.test(x)) ?? []
const between = (s: string, a: RegExp, b: RegExp) => { const i = s.search(a); if (i < 0) return ''; const t = s.slice(i).replace(a, ''), j = t.search(b); return (j < 0 ? t : t.slice(0, j)).trim() }

/** 요약에서 메일에 쓸 만한 문장만. 게시판마다 글 틀이 정해져 있다 */
export function gist(p: Pick<WeekPost, 'kind' | 'summary'>): string {
  const s = plain(p.summary)
  if (p.kind === 'trend') return sentences(between(s, /✔️?\s*What\?/, /#|📮/)).join(' ')
  if (p.kind === 'item') {
    // 사진 제목과 설명이 붙어 있어 첫 문장은 빼고, 한 문장뿐이면 그대로 두어 사람이 고친다
    const all = sentences(s.split(/사진: 더위클리/)[0].replace(/^[\x20-\x7E’'‘]+(?=[가-힣])/, ''))
    return (all.length > 1 ? all.slice(1) : all).join(' ')
  }
  if (p.kind === 'portfolio') return between(s, /ONE\.\s*/, /TWO\.|이 크루/)
  if (p.kind === 'space') return between(s, /공간 특이 사항:\s*/, /\[/)
  return ''
}
/** 담당자가 실제로 한 말 */
export const quoteOf = (p: Pick<WeekPost, 'summary'>) => between(plain(p.summary), /한 마디\s*["“]/, /["”]/)
export const siteUrl = (u: string) => /^https:\/\/(www\.)?thewklyn\.com\//.test(u) ? u : ''
const brandOf = (p: WeekPost) => p.kind === 'item' ? p.title.replace(/\s*\([^)]*\)/g, '').replace(/\s*(국내 첫 공식 )?팝업(스토어)?(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim() : p.title.split(': ')[0]

const HINT: Record<CornerKey, { cats: string[]; words: RegExp }> = {
  입구: { cats: ['외부파사드', '인포데스크', '사인물'], words: /입구|입장|예약|대기|외관|간판/g },
  동선: { cats: ['이벤트존', '포토스팟'], words: /동선|순서|단계|지나|나눈|구역|미션/g },
  집기: { cats: ['VMD', '굿즈&기프트'], words: /집기|진열|매대|선반|회전대|행거/g },
  철수: { cats: ['팝업실행 크루'], words: /철수|복구|반입|설치|재사용|시간/g },
}
/** 이 주제에 쓸 만한 새 글을 어울리는 순서로 */
export function fits(key: CornerKey, posts: WeekPost[]): WeekPost[] {
  const h = HINT[key]
  const score = (p: WeekPost) => (h.cats.includes(p.category ?? '') ? 3 : 0) + Math.min(4, (`${p.title} ${plain(p.summary)}`.match(h.words) ?? []).length) + (p.kind === 'trend' || p.kind === 'interview' ? 0.5 : 0)
  return posts.filter(p => p.kind !== 'space').map(p => ({ p, n: score(p) })).filter(x => x.n >= 1).sort((a, b) => b.n - a.n || b.p.at.localeCompare(a.p.at)).map(x => x.p)
}
export const cornerFrom = (key: CornerKey, p: WeekPost): LetterCorner => ({
  key, idx: p.idx, date: p.at, title: '', body: gist(p) || (p.kind === 'interview' && quoteOf(p) ? `담당자는 “${quoteOf(p)}”라고 답했다.` : ''), tips: '',
  photo: p.photo ?? '', cap: `${brandOf(p)}, 더위클리`, url: siteUrl(p.url),
})
export const talkFrom = (p: WeekPost): LetterTalk => ({ idx: p.idx, date: p.at, brand: p.title, quote: quoteOf(p), photo: p.photo ?? '', cap: '', qa: [{ q: '', a: '' }, { q: '', a: '' }], url: siteUrl(p.url) })
const lineFrom = (p: WeekPost, on: boolean): LetterLine => ({ idx: p.idx, on, date: p.at, title: brandOf(p), line: gist(p).slice(0, 140), url: siteUrl(p.url), photo: p.photo ?? '' })

const place = (s: string) => between(s, /위치(?=서울|경기|인천|부산|대구|대전|광주|울산|세종|강원|충|전|경|제주)/, /네이버 지도|혜택|정보|프로그램|\(/).slice(0, 80)
export function popupFrom(p: WeekPopup, to: string): LetterPopup {
  const tag = p.start && p.start >= to ? '시작' as const : '종료' as const, s = plain(p.summary)
  return { idx: p.idx, on: false, tag, title: p.title, when: tag === '시작' ? `${mdKo(p.start!)}부터${p.end ? ` ${mdKo(p.end)}까지` : ''}` : p.end ? `${mdKo(p.end)}까지` : '', place: place(s), url: siteUrl(p.url) }
}

/** 새 글로 채우기. 이미 있는 줄과 사람이 고친 글은 그대로 두고 없는 것만 더한다 */
export function fill(doc: LetterDoc, week: LetterWeek): LetterDoc {
  const next = structuredClone(doc), first = !Object.values(doc.lists).some(l => l.length) && !doc.popups.length
  const { posts } = week, used = new Set(next.corners.map(c => c.idx).filter(Boolean))
  next.corners = next.corners.map(c => {
    if (c.idx || c.title || c.body) return c
    const p = fits(c.key, posts).find(x => !used.has(x.idx))
    if (p) used.add(p.idx)
    return p ? cornerFrom(c.key, p) : c
  })
  const talks = posts.filter(p => p.kind === 'interview')
  if (!next.talk.idx && !next.talk.brand && talks.length) next.talk = talkFrom(talks.find(p => (p.end ?? '') >= doc.to) ?? talks[0])
  const add = (key: ListKey, list: WeekPost[], show: number) => {
    const had = new Set(next.lists[key].map(l => l.idx))
    const more = list.filter(p => !had.has(p.idx))
    next.lists[key].push(...more.map((p, i) => lineFrom(p, first && i < show)))
  }
  add('interview', talks.filter(p => p.idx !== next.talk.idx), 3)
  // 한 팝업에서 사진이 여러 장 올라온다 → 팝업마다 한 장
  const items = posts.filter((p, i, all) => p.kind === 'item' && p.photo && all.findIndex(q => q.kind === 'item' && q.title === p.title) === i && !next.lists.item.some(l => l.title === brandOf(p)))
  add('item', items, 4)
  add('trend', posts.filter(p => p.kind === 'trend'), 7)
  add('space', posts.filter(p => p.kind === 'space'), 2)
  add('crew', posts.filter(p => p.kind === 'portfolio' && p.category === '팝업실행 크루'), 2)
  const had = new Set(next.popups.map(p => p.idx)), pops = week.popups.filter(p => !had.has(p.idx)).map(p => popupFrom(p, doc.to))
  if (first) for (const t of ['시작', '종료'] as const) pops.filter(p => p.tag === t && p.place.startsWith('서울')).slice(0, 3).forEach(p => { p.on = true })
  next.popups.push(...pops)
  if (!next.hero) { const h = posts.find(p => p.kind === 'item' && p.category === '외부파사드' && p.photo) ?? posts.find(p => p.photo); if (h) { next.hero = h.photo!; next.heroCap = `${brandOf(h)}${h.kind === 'item' ? ', 더위클리 촬영' : ''}` } }
  return next
}

export const listed = (doc: LetterDoc, key: ListKey) => doc.lists[key].filter(l => l.on && l.title.trim())
export interface LetterIssue { text: string; block?: boolean }
const MONEY = /\d[\d,.]*\s*[만천억]\s*원|\d{1,3}(,\d{3})+\s*원|\d{3,}\s*원(?![형작본])/
/** 검수에 보내기 전에 볼 것 */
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
const SENDER = '더위클리컴퍼니 주식회사 · 서울 마포구 양화로 50, 4층 402호 · 070-4270-2450 · info@thewklyn.com'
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
<tr><td bgcolor="#FFEE08" class="pad" style="padding:26px 28px;border-top:${LINE};">${`<img src="${esc(base)}/letter/logo-wkly.png" alt="WKLY" width="104" style="display:block;width:104px;height:auto;border:0;margin-bottom:14px;">`}<p style="margin:0 0 8px;font-size:13px;line-height:1.7;">${esc(SENDER)}</p><p style="margin:0;font-size:13px;line-height:1.7;">더위클리 레터 받기에 동의한 분께 보냅니다. 받지 않으려면 <a href="${UNSUB}" style="color:#000000;">수신 거부</a>를 누르세요. To stop receiving this email, click <a href="${UNSUB}" style="color:#000000;">Unsubscribe</a>.</p></td></tr>
</table></td></tr></table></body></html>`
}
