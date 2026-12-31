// 글마다 검색 문구를 점검하고 고칠 안을 만드는 규칙 (2026-12-31 대표 '색인과 seo,geo,aeo, 개선 작업하는 개발을 인트라넷 제작실에 넣고')
//  서버(seo-desk) · 화면 · 시험이 이 파일 하나를 같이 쓴다. AI 를 부르지 않고, 글에 적힌 사실을 옮기기만 한다 — 글에 없는 것은 지어내지 말고 need 로 남길 것
export type Area = 'SEO' | 'AEO' | 'GEO'
export type Field = 'title' | 'description' | 'geo_summary' | 'faq' | 'keywords'
export interface Faq { q: string; a: string }
export interface Words { title: string; description: string; geo_summary: string; faq: Faq[]; keywords: string[] }
export interface Post {
  id: number; idx: number; kind: string; title: string; summary: string | null; area: string | null; addr: string | null
  start: string | null; end: string | null; published: string | null; seo: (Partial<Words> & { at: string }) | null
}
export interface Issue { area: Area; say: string }
export interface Fix { issues: Issue[]; before: Words | null; after: Words; changed: Field[]; need: Field[] }
export interface Seen { impressions: number; clicks: number; position: number }

export const TITLE_MAX = 45, DESC_MIN = 40, DESC_MAX = 160, GEO_MAX = 320, Q_MAX = 80, A_MAX = 220
const ENTITY: Record<string, string> = { middot: '·', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…', amp: '&', nbsp: ' ', lt: '<', gt: '>', quot: '"' }
export const plain = (s: string | null | undefined) => (s ?? '').replace(/&(#?\w+);/g, (m, k: string) => ENTITY[k] ?? (/^#\d+$/.test(k) ? String.fromCodePoint(Number(k.slice(1))) : m)).replace(/\s+/g, ' ').trim()
const cut = (s: string, n: number) => {
  if (s.length <= n) return s
  const t = s.slice(0, n), end = t.lastIndexOf('다.')
  return end > 30 ? t.slice(0, end + 2) : ''
}
const day = (d: string) => { const [y, m, n] = d.split('-').map(Number); return { y, m, n } }
/** 글 제목 끝에 붙이는 기간 '1.2~1.6' */
export const range = (a: string, b: string) => { const x = day(a), y = day(b); return a === b ? `${x.m}.${x.n}` : `${x.m}.${x.n}~${y.m}.${y.n}` }
/** '2026년 12월 30일부터 2027년 1월 10일까지' */
export const period = (a: string, b: string) => {
  const x = day(a), y = day(b), full = `${x.y}년 ${x.m}월 ${x.n}일`
  return a === b ? full : `${full}부터 ${x.y === y.y ? '' : `${y.y}년 `}${x.y === y.y && x.m === y.m ? '' : `${y.m}월 `}${y.n}일까지`
}

/** 팝업 일정 글의 정해진 칸(운영 · 위치 · 프로그램)에서 그대로 옮긴 사실. 모양이 어긋나면 비운다 */
export function facts(p: Pick<Post, 'summary' | 'addr'>) {
  const s = plain(p.summary)
  const where = s.match(/위치\s*(서울[^🎁]{4,90}?|[가-힣]{2}[^🎁]{4,90}?)\s*네이버 지도 바로가기/)?.[1].trim() ?? (p.addr ?? '').trim()
  // 하루 시간이 하나로 끝날 때만. 요일마다 다르거나 회차가 있으면 틀리기 쉬워 적지 않는다
  let hours = ''
  const block = s.match(/\)\s*운영\s*(.{0,160}?)위치/)?.[1] ?? '', h = block.match(/^(매일\s*)?(\d{1,2}:\d{2})\s*[–~-]\s*(\d{1,2}:\d{2})(\s*\([^)]*\))?/)
  if (h) {
    const rest = block.slice(h[0].length)
    if (!/^\s*[/·,]|\d{1,2}:\d{2}\s*[–~-]|휴무|휴관/.test(rest)) hours = `${h[2]}~${h[3]}${h[4] ? ' ' + h[4].replace(/\s+/g, ' ').trim() : ''}`
  }
  const list = s.match(/프로그램\s*🎁(.+?)(?=정보|WKLY NOTE|$)/)?.[1].split('🎁').map(x => x.trim()) ?? []
  // 마지막 칸은 뒤 제목이 붙어 있거나 글이 잘렸을 수 있어 뺀다. '구매 고객' 같은 다음 묶음의 이름이 붙은 칸에서 멈춘다
  const stop = list.findIndex(x => /(고객|혜택|이벤트|참여|방문|선착순)$/.test(x)), items = (stop < 0 ? (/정보|WKLY NOTE/.test(s) ? list : list.slice(0, -1)) : list.slice(0, stop)).filter(x => x.length > 2 && x.length <= 60).slice(0, 3).map(x => x.replace(/ : /g, ': '))
  return { where, hours, items }
}
/** 글 제목 '브랜드 팝업 - 부제 @장소' → 검색용 제목 '브랜드 팝업 부제 장소 (1.2~1.6)'. 이 꼴이 아니면 null */
export function popupTitle(p: Pick<Post, 'title' | 'start' | 'end' | 'area' | 'summary'>): string | null {
  const t = plain(p.title), m = t.match(/^(.+?)(?:\s+-\s+(.+?))?(?:\s+@\s*(.+))?$/)
  if (!m || !p.start || !p.end || (!m[2] && !m[3])) return null
  const [, base, sub = '', at = ''] = m, area = p.area && !t.includes(p.area) && plain(p.summary).slice(0, 160).includes(`${p.area} `) ? p.area : '', when = `(${range(p.start, p.end)})`
  for (const parts of [[base, sub, at, area], [base, sub, at], [base, at, area], [base, sub], [base, at], [base]]) {
    const x = [...parts.filter(Boolean), when].join(' ')
    if (x.length <= TITLE_MAX) return x
  }
  return null
}
const lead = (p: Post) => {
  const s = plain(p.summary)
  // 트렌드 글은 '✔ What?' 뒤가 첫 문단, 나머지는 글 맨 앞 문장
  return s.match(/✔\s*What\?\s*(.+?)(?=#|📮|$)/)?.[1].trim() ?? (p.kind === 'popup' ? s.match(/^(.+?다\.)(?=\s|이미지 출처|[^\s])/)?.[1] ?? '' : '')
}
/** 예전 트렌드 리포트처럼 첫 문단이 없는 글: 제목과 차례에 있는 이름만으로 한 문장 */
function listed(p: Post): string {
  const s = plain(p.summary), t = plain(p.title), [head, tail] = [t.split(':')[0].trim(), t.split(':').slice(1).join(':').trim()]
  if (p.kind !== 'trend' || !tail || !p.published) return ''
  const names = [...s.matchAll(/\d\.\s*([^.\-–]{2,24}?)\s*팝업\s*[-–]/g)].map(m => m[1].trim()).filter((x, i, all) => all.indexOf(x) === i), tags = [...s.matchAll(/#([^\s#]+?)(?=\s|#|\d\.|$)/g)].map(m => m[1]), { y, m } = day(p.published.slice(0, 10))
  const more = names.length > 1 ? `${names.join(', ')} 팝업의 사례가 들어 있습니다.` : tags.length > 1 ? `주제는 ${tags.slice(0, 5).join(', ')}입니다.` : ''
  return more ? `더위클리가 ${y}년 ${m}월에 펴낸 ‘${head}’입니다. 이번 글은 ${tail} 이야기를 다룹니다. ${more}` : ''
}
const badWord = (k: string) => k.length > 25 || /[:：\n]|Fee|Photo/i.test(k) || /^(을|를|은|는|이|가|의)\s/.test(k)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const words = (s: Post['seo']): Words | null => s && { title: plain(s.title), description: plain(s.description), geo_summary: plain(s.geo_summary), faq: Array.isArray(s.faq) ? s.faq : [], keywords: s.keywords ?? [] }

/** 글 하나를 점검하고 고칠 안을 만든다. 고칠 것이 없으면 null */
export function audit(p: Post, today: string, seen?: Seen): Fix | null {
  const live = p.kind === 'popup', many = /\d+곳|순서|모음/.test(p.title) || /팝업 큐레이션/.test(p.summary ?? '') // 여러 곳을 모은 글은 장소와 기간이 하나가 아니다
  if (live && (!p.end || p.end <= today)) return null // 오늘 끝나는 팝업은 고쳐도 검색에 닿기 전에 끝난다
  const now = words(p.seo), after: Words = now ? structuredClone(now) : { title: '', description: '', geo_summary: '', faq: [], keywords: [] }, issues: Issue[] = [], f = facts(p), first = lead(p)
  const say = (area: Area, text: string) => { issues.push({ area, say: text }) }

  const better = live ? popupTitle(p) : null
  if (!after.title) { say('SEO', '검색 제목이 없습니다.'); after.title = better ?? (plain(p.title).length <= 60 ? plain(p.title) : '') }
  else if (better && !/\d{1,2}\.\d{1,2}/.test(after.title) && after.title === plain(p.title)) { say('SEO', '검색 제목에 기간이 없고 글 제목을 그대로 쓰고 있습니다.'); after.title = better }
  else if (after.title.length > 60) { say('SEO', `검색 제목이 ${after.title.length}자라 검색 화면에서 잘립니다.`); after.title = better ?? '' }

  if (after.description.length < DESC_MIN) { say('SEO', after.description ? `검색 설명이 ${after.description.length}자로 짧습니다.` : '검색 설명이 없습니다.'); after.description = cut(first, DESC_MAX) || cut(listed(p), DESC_MAX) || after.description }
  else if (after.description.length > DESC_MAX) { const c = cut(after.description, DESC_MAX); say('SEO', `검색 설명이 ${after.description.length}자라 뒤가 잘립니다.`); after.description = c || cut(first, DESC_MAX) }
  // 설명에 적힌 기간이 글의 기간과 다르면(연장한 팝업) 사람이 고친다. 어느 쪽이 맞는지 규칙은 모른다
  const ask: Field[] = []
  if (live && !many && p.end && /~\s*(\d{1,2}월 \d{1,2}일|\d{1,2}\.\d{1,2})/.test(after.description)) {
    const { m, n } = day(p.end)
    if (!new RegExp(`${m}월 ${n}일|0?${m}\\.0?${n}(?!\\d)|~\\s?${n}일`).test(after.description)) { say('SEO', `검색 설명의 기간이 글에 적힌 끝나는 날(${m}월 ${n}일)과 다릅니다. 맞는 날로 고쳐 주세요.`); ask.push('description') }
  }
  if (after.keywords.some(badWord)) { say('SEO', '검색어 칸에 검색어가 아닌 글이 섞여 있습니다.'); after.keywords = after.keywords.filter(k => !badWord(k)) }

  if (live && !many && !after.faq.length && p.start && p.end) {
    const name = plain(p.title).split(/\s+-\s+|\s+@/)[0]
    after.faq = [
      ...(f.where ? [{ q: `${name}은 어디에서 열리나요?`, a: `${f.where}에서 열립니다.` }] : []),
      { q: `${name}은 언제까지 하나요?`, a: `${period(p.start, p.end)} 열립니다.${f.hours ? ` 운영 시간은 ${f.hours}입니다.` : ''}` },
      ...(f.items.length ? [{ q: `${name}에서 무엇을 하나요?`, a: `프로그램은 ${f.items.join(', ')}입니다.` }] : []),
    ].filter(x => x.q.length <= Q_MAX && x.a.length <= A_MAX).map(x => ({ q: x.q.replace(/^(.*)은 (어디|언제)/, (_, n: string, w: string) => `${n}${josa(n)} ${w}`), a: x.a }))
    if (after.faq.length) say('AEO', '질문과 답이 없어 AI 답변과 검색의 질문 칸에 나올 글이 없습니다.')
  }
  const thin = !after.geo_summary || (live && !many && after.geo_summary === now?.description)
  if (thin) {
    const base = live ? (first || after.geo_summary) : after.geo_summary || cut(first, GEO_MAX) || after.description, sum = [base, live && f.where && !base.includes(f.where) ? `장소는 ${f.where}이다.` : '', live && f.hours ? `운영 시간은 ${f.hours}이다.` : '', live && f.items.length ? `주요 프로그램은 ${f.items.join(', ')}이다.` : ''].filter(Boolean).join(' ')
    if (!after.geo_summary) say('GEO', 'AI가 인용할 요약이 없습니다.')
    else if (sum !== after.geo_summary && sum.length <= GEO_MAX) say('GEO', 'AI 요약이 검색 설명과 같아 주소와 운영 시간이 빠져 있습니다.')
    if (sum.length <= GEO_MAX) after.geo_summary = sum
  }
  // 많이 보이는데 거의 눌리지 않는 글 — 고칠 문구는 사람이 정한다
  const weak = !!seen && seen.impressions >= 100 && seen.position <= 10 && seen.clicks / seen.impressions < 0.01
  if (weak) say('SEO', `한 주에 ${seen!.impressions.toLocaleString('ko-KR')}번 보였는데 ${seen!.clicks}번만 눌렸습니다. 제목이 찾는 말과 맞는지 봐 주세요.`)

  if (!issues.length) return null
  const changed = (['title', 'description', 'geo_summary', 'faq', 'keywords'] as Field[]).filter(k => !same(after[k], now?.[k] ?? (k === 'faq' || k === 'keywords' ? [] : '')))
  const need = (['title', 'description', 'geo_summary'] as Field[]).filter(k => !after[k] || (k === 'description' && after.description.length < DESC_MIN))
  for (const k of [...ask, ...(weak && !changed.length ? ['title' as Field] : [])]) if (!need.includes(k)) need.push(k)
  return changed.length || need.length ? { issues, before: now, after, changed, need } : null
}
/** 받침에 맞춘 은/는. 한글로 끝나지 않으면 '은(는)' */
export const josa = (s: string) => { const c = s.trim().charCodeAt(s.trim().length - 1) - 0xac00; return c < 0 || c > 11171 ? '은(는)' : c % 28 ? '은' : '는' }

/** 적용하기 전 마지막 확인(서버도 같은 것을 본다). 문제가 없으면 '' */
export function wordsProblem(w: Words): string {
  if (!w.title.trim()) return '검색 제목을 적어 주세요.'
  if (w.title.length > 60) return '검색 제목은 60자까지입니다.'
  if (w.description.trim().length < DESC_MIN) return `검색 설명은 ${DESC_MIN}자 넘게 적어 주세요.`
  if (w.description.length > DESC_MAX) return `검색 설명은 ${DESC_MAX}자까지입니다.`
  if (!w.geo_summary.trim()) return 'AI가 인용할 요약을 적어 주세요.'
  if (w.geo_summary.length > GEO_MAX) return `AI 요약은 ${GEO_MAX}자까지입니다.`
  if (w.faq.length > 5 || w.faq.some(x => !x.q?.trim() || !x.a?.trim() || x.q.length > Q_MAX || x.a.length > A_MAX)) return `질문은 ${Q_MAX}자, 답은 ${A_MAX}자까지이고 비워 둘 수 없습니다.`
  if (w.keywords.length > 12 || w.keywords.some(badWord)) return '검색어 칸을 확인해 주세요.'
  return ''
}
/** 먼저 고칠 순서: 많이 보이는 글, 진행 중 팝업, 검색 문구가 아예 없는 글 */
export const weigh = (p: Post, fix: Fix, seen?: Seen) => Math.min(seen?.impressions ?? 0, 5000) + (p.kind === 'popup' ? 300 : 0) + (fix.before ? 0 : 200) + fix.issues.length * 10
/** 같은 안을 되풀이해 권하지 않도록 붙이는 표시. 날마다 달라지는 숫자는 뺀다 */
export const mark = (fix: Fix) => JSON.stringify([fix.issues.map(i => i.say.replace(/[\d,]+/g, '')), fix.changed.map(k => fix.after[k]), fix.need])
