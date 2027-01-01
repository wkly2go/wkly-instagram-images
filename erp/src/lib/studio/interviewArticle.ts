// 인터뷰 기사 규칙 (2026-12-22 대표 '인터뷰 기사 작성 및 편집 후 홈페이지와 인스타그램 배포' · 화면은 components/studio/Interview*.tsx)
//  - 답변 원문(sales_interviews.answers)에서 시작하고, 원문과 달라진 문장은 화면에 보여 준다. 답이 없는 질문은 싣지 않는다.
//  - Q3(예산) · Q10(향후 계획 · 파트너)은 내부 참고용 답이라 어디에도 싣지 않는다.
//  - 홈페이지와 인스타그램 모두 지금 올라가 있는 글의 순서를 따른다. AI 호출 없음.
import { INTERVIEW_QUESTIONS } from '../interviews.ts'
import type { SalesInterview } from '../types.ts'

export interface ArticleQa { no: string; q: string; a: string }
export interface ArticlePart { title: string; qa: ArticleQa[] }
export interface ArticleDoc {
  title: string; seo: string; category: string
  /** 담당자가 실제로 한 말 한 줄 */
  quote: string; who: string
  /** 아래 넷은 한 줄에 하나 */
  target: string; format: string; forecast: string; main: string
  parts: ArticlePart[]
  name: string; date: string; location: string; photo: string
  tags: string; caption: string
}
export type Place = 'home' | 'feed'
export type Source = Pick<SalesInterview, 'brand' | 'event_name' | 'venue' | 'answers'>

/** 홈페이지 인터뷰 게시판의 분류 */
export const ARTICLE_CATEGORIES = ['뷰티', 'IP & 엔터', '패션', 'F&B', '라이프스타일']
export const CAPTION_MAX = 2200
export const HOME_MAX = 20000

const PUBLIC = INTERVIEW_QUESTIONS.filter(q => q.use === '콘텐츠')
const PRIVATE = INTERVIEW_QUESTIONS.filter(q => q.use === '영업')
const PARTS: { title: string; of: string[] }[] = [
  { title: '📚 Part 1. 브랜드 철학과 팝업 기획 의도', of: ['Q1', 'Q2'] },
  { title: '🏪 Part 2. 공간 구성과 체험 연출', of: ['Q4', 'Q5'] },
  { title: '🎁 Part 3. 마케팅과 고객 접점', of: ['Q6', 'Q7'] },
  { title: '💡 Part 4. 인사이트', of: ['Q8', 'Q9'] },
]
const ASK: Record<string, string> = {
  Q1: '이 공간을 고른 이유와 전하고 싶었던 브랜드 이미지는 무엇인가요?', Q2: '이번 팝업의 핵심 목표는 무엇인가요?',
  Q4: '공간을 구성하며 가장 중점을 둔 요소는 무엇인가요?', Q5: '사진과 공유로 이어지도록 어떤 장치를 두었나요?',
  Q6: '방문객이 머무는 동안 구매와 브랜드 경험을 어떻게 이었나요?', Q7: '체험 요소와 현장 이벤트는 어떻게 구성했나요?',
  Q8: '이번 팝업에서 기대하는 전환점은 무엇인가요?', Q9: '준비하며 어려웠던 점과 실무자에게 전하고 싶은 조언은 무엇인가요?',
}
/** 싣는 질문만 (3번과 10번은 없음) · autoMake.ts 가 같이 씀 */
export const PUBLIC_ASK = ASK
export const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)
const paras = (s: string) => s.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(x => x.trim()).filter(Boolean)
const answer = (r: Source, no: string) => (r.answers?.[no] ?? '').trim()
export const questionLabel = (no: string) => INTERVIEW_QUESTIONS.find(q => q.no === no)?.label ?? ''
const qaOf = (r: Source, no: string): ArticleQa => ({ no, q: ASK[no], a: answer(r, no) })

/** 답변을 그대로 옮긴 첫 원고. 사실로 확인되지 않은 칸은 비워 둔다 */
export function emptyArticle(r: Source): ArticleDoc {
  const event = r.event_name?.trim() || r.brand
  const place = r.venue?.trim() ?? ''
  const tag = (s: string) => s.replace(/[^0-9A-Za-z가-힣]/g, '')
  const tags = [...new Set(['더위클리', tag(r.brand), tag(event), '브랜드인터뷰'].filter(Boolean))].map(t => `#${t}`).join(' ')
  const doc: ArticleDoc = {
    title: '', seo: '', category: '', quote: '', who: `${r.brand}의 서면 인터뷰입니다.`, target: '', format: '', forecast: '', main: '',
    parts: PARTS.map(p => ({ title: p.title, qa: p.of.filter(no => answer(r, no)).map(no => qaOf(r, no)) })).filter(p => p.qa.length),
    name: event, date: '', location: place, photo: `${r.brand} 제공`, tags, caption: '',
  }
  return { ...doc, caption: draftCaption(doc, r.brand) }
}

/** 편 창에서 바로 보는 첫 원고: 비어 있던 제목 · 한 마디 · 기간을 받은 자료의 글자로만 채운다. 새 말은 짓지 않고, 분류는 사람이 고른다 */
export function seedArticle(r: Source): ArticleDoc {
  const d = emptyArticle(r), at = d.location.split(' · '), when = at.length > 1 && /^\d[\d./() 월일년화수목금토~-]*$/.test(at[at.length - 1]) ? at.pop()! : ''
  const location = at.join(' · '), spot = location.replace(/\(.*?\)/g, ' ').replace(/\s(?:지하\s?\d*층?|B?\d+층|B\d+)(?=\s|$).*$/, '').replace(/\s+/g, ' ').trim()
  // 행사 이름에 이미 있는 낱말은 브랜드 이름에서 뺀다
  const name = [...r.brand.split(/\s+/).filter(w => !bare(d.name).includes(bare(w)) || !bare(w)), d.name].join(' ').trim()
  const said = PUBLIC.flatMap(q => sentences(answer(r, q.no))).filter(s => s.length <= 90 && !/안녕하|감사/.test(s))
  const doc = { ...d, location, date: when, quote: said.find(x => x.length >= 20) ?? [...said].sort((a, b) => b.length - a.length)[0] ?? '', title: `${spot ? `[${spot}] ` : ''}${name} 인터뷰`.slice(0, 80), seo: `${name} 기획 인터뷰${spot ? `, ${spot}` : ''}` }
  return { ...doc, caption: draftCaption(doc, r.brand) }
}

/** 지금 인스타그램에 올라가는 글의 뼈대. 소개 문단은 사람이 채운다 */
export function draftCaption(d: ArticleDoc, brand: string): string {
  return ['THE WEEKLY POP-UP NEWS | BRAND INTERVIEW', `이번 주 더위클리가 주목한 팝업은 바로 ${brand}의 <${d.name || brand}>!`, `더위클리가 ${brand} 담당자에게 직접 물어봤습니다. 🎤`,
    [d.location && `📍 ${d.location}`, d.date && `📅 ${d.date}`, `🏷️ ${d.name || brand}`].filter(Boolean).join('\n'),
    '👉 자세한 이야기는 카드뉴스를 넘겨 확인해 보세요!', d.photo && `사진 제공: ${brand}`, d.tags].filter(Boolean).join('\n\n')
}

/** 실리는 파트와 질문만 (빈 답은 뺌) · 질문 번호는 처음부터 다시 */
export function filled(d: ArticleDoc): { title: string; qa: { n: number; q: string; a: string }[] }[] {
  let n = 0
  return d.parts.map(p => ({ title: p.title.trim(), qa: p.qa.filter(x => x.q.trim() && x.a.trim()).map(x => ({ n: ++n, q: x.q.trim(), a: x.a.trim() })) })).filter(p => p.qa.length)
}
/** 답이 없어 비는 질문 */
export const unanswered = (r: Source) => PUBLIC.filter(q => !answer(r, q.no))
/** 답은 있는데 기사에 안 넣은 질문 */
export const unused = (d: ArticleDoc, r: Source) => PUBLIC.filter(q => answer(r, q.no) && !d.parts.some(p => p.qa.some(x => x.no === q.no)))
/** 뺀 답을 제 파트에 다시 넣기 */
export function putBack(d: ArticleDoc, r: Source, no: string): ArticleDoc {
  const spot = PARTS.find(p => p.of.includes(no)) ?? PARTS[0]
  const parts = structuredClone(d.parts)
  let part = parts.find(p => p.title === spot.title) ?? parts.find(p => p.qa.some(x => spot.of.includes(x.no)))
  if (!part) { part = { title: spot.title, qa: [] }; parts.push(part) }
  part.qa.push(qaOf(r, no))
  return { ...d, parts }
}

// ── 원문과 견주기
const bare = (s: string) => s.normalize('NFC').toLowerCase().replace(/[^0-9a-z가-힣]/g, '')
const sentences = (s: string) => s.replace(/\*\*/g, '').split(/(?<=[.!?…~])\s+|\n+/).map(x => x.trim()).filter(x => bare(x).length > 1)
const sourceText = (r: Source) => PUBLIC.map(q => bare(answer(r, q.no))).join('|')
/** 원문에 없는 문장. 띄어쓰기 · 문장 부호 · 굵은 글씨만 바꾼 것은 넘어간다 */
export function changed(text: string, r: Source): string[] {
  const src = sourceText(r)
  return sentences(text).filter(s => !src.includes(bare(s)))
}

const CONTACT = /[\w.%+-]+@[\w-]+\.[\w.-]*[a-z]{2,}|01[016789][-. ]?\d{3,4}[-. ]?\d{4}/i
export interface Issue { text: string; block: boolean }
/** 보내기 전에 볼 것. block 은 고쳐야 보낼 수 있음 */
export function issues(d: ArticleDoc, r: Source, place: Place): Issue[] {
  const out: Issue[] = []
  const stop = (text: string) => out.push({ text, block: true })
  const warn = (text: string) => out.push({ text, block: false })
  const all = place === 'home' ? articleText(d) : d.caption
  if (place === 'home') {
    const need: [string, string][] = [[d.title, '제목'], [d.seo, '검색용 제목'], [d.category, '분류'], [d.quote, '담당자의 한 마디'], [d.location, '장소']]
    // 아래 넷은 답변에 없을 수 있는 칸이라 지어내지 않고, 비면 그 줄 없이 올린다
    const extra: [string, string][] = [[d.target, 'CORE TARGET'], [d.format, 'EXPERIENCE FORMAT'], [d.main, '주요 콘텐츠'], [d.date, '기간']]
    const blank = (list: [string, string][]) => list.filter(([v]) => !v.trim()).map(([, k]) => k).join(', ')
    if (blank(need)) stop(`비어 있는 칸: ${blank(need)}`)
    if (blank(extra)) warn(`비어 있어 글에서 빠지는 칸: ${blank(extra)}`)
    if (!filled(d).length) stop('실을 답변이 없습니다.')
    if (d.quote.trim() && changed(d.quote, r).length) stop('담당자의 한 마디가 답변에 없는 문장입니다. 답변에 있는 말로 적어 주세요.')
    if (all.length > HOME_MAX) stop(`기사가 ${HOME_MAX.toLocaleString('ko-KR')}자를 넘습니다.`)
    const n = d.parts.flatMap(p => p.qa).reduce((s, x) => s + changed(x.a, r).length, 0)
    if (n) warn(`답변 원문과 다른 문장이 ${n}개 있습니다. 뜻이 바뀌지 않았는지 확인해 주세요.`)
  } else {
    if (!d.caption.trim()) stop('인스타그램 글이 비어 있습니다.')
    if (d.caption.length > CAPTION_MAX) stop(`인스타그램 글은 ${CAPTION_MAX.toLocaleString('ko-KR')}자까지입니다.`)
    if ((d.caption.match(/#[^\s#]+/g) ?? []).length > 30) stop('해시태그는 30개까지입니다.')
  }
  const text = bare(all)
  const leaked = PRIVATE.filter(q => sentences(answer(r, q.no)).some(s => bare(s).length >= 8 && text.includes(bare(s)) && !sourceText(r).includes(bare(s))))
  if (leaked.length) stop(`내부 참고용 답이 들어 있습니다: ${leaked.map(q => q.label).join(', ')}`)
  if (CONTACT.test(all)) stop('메일 주소나 휴대폰 번호가 들어 있습니다.')
  if (all.includes('팝플리')) stop("'팝플리'는 쓰지 않는 말입니다.")
  return out
}

// ── 내보내기
const forecastTitle = (d: ArticleDoc) => `🤖 WKLY Editor : 인터뷰를 기반으로 ${d.name.trim() || '이 팝업'}의 5년 후를 예측해줘!`
const forecastNote = '※ 인터뷰 답변을 바탕으로 한 편집부의 전망이며 브랜드의 공식 계획이 아닙니다.'
const space = (d: ArticleDoc): [string, string][] => ([['Title', d.name], ['Date', d.date], ['Location', d.location], ['Interview', d.who.replace(/의 서면 인터뷰입니다\.?$/, '')], ['Photo', d.photo]] as [string, string][]).map(([k, v]): [string, string] => [k, v.trim()]).filter(([, v]) => v)
const quoted = (d: ArticleDoc) => `“${d.quote.trim().replace(/^[“"']+|[”"']+$/g, '')}”`

/** 검수자가 읽는 기사 전문 */
export function articleText(d: ArticleDoc): string {
  const out = [`제목: ${d.title.trim()}`, `검색용 제목: ${d.seo.trim()}`, `분류: ${d.category}`, '', 'SUMMARY VIEW', '', '📢 브랜드 담당자의 한 마디', quoted(d), `*${d.who.trim()}🔍`, '',
    ...[['✔️ CORE TARGET', d.target], ['✔️ EXPERIENCE FORMAT', d.format]].flatMap(([k, v]) => (lines(v).length ? [k, ...lines(v).map(x => `· ${x}`), ''] : []))]
  for (const p of filled(d)) { out.push(p.title, ''); for (const x of p.qa) out.push(`Q${x.n}. ${x.q}`, '', '• Answer', x.a.replace(/\*\*/g, ''), '') }
  if (lines(d.forecast).length) out.push(forecastTitle(d), 'AI ANSWER', ...lines(d.forecast).map((x, i) => `${i + 1}. ${x}`), forecastNote, '')
  if (lines(d.main).length) out.push('💡MAIN CONTENTS', '▪︎ 주요 콘텐츠', ...lines(d.main).map(x => `✔️ ${x}`), '')
  out.push('💡SPACE INFO', ...space(d).map(([k, v]) => `${k}: ${v}`), '', d.tags.trim())
  return out.join('\n').trim()
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const rich = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>')
/** 홈페이지 글쓰기 칸에 붙여 넣는 본문 (제목 · 사진 제외) */
export function articleHtml(d: ArticleDoc): string {
  const row = (k: string, v: string) => `<tr><td><strong>${k}</strong></td><td>${v}</td></tr>`
  const list = (s: string) => lines(s).map(rich).join('<br>')
  const body = filled(d).map(p => `<h2>${rich(p.title)}</h2>${p.qa.map(x => `<h3>Q${x.n}. ${rich(x.q)}</h3><p>• Answer</p>${paras(x.a).map(t => `<p>${rich(t)}</p>`).join('')}`).join('')}`).join('')
  const later = lines(d.forecast)
  return `<h2>SUMMARY VIEW</h2><table><tbody>${row('📢 브랜드 담당자의 한 마디', `${rich(quoted(d))}<br>*${rich(d.who.trim())}🔍`)}${d.target.trim() && row('✔️ CORE TARGET', list(d.target))}${d.format.trim() && row('✔️ EXPERIENCE FORMAT', list(d.format))}</tbody></table>${body}`
    + (later.length ? `<h2>${rich(forecastTitle(d))}</h2><p>AI ANSWER</p>${later.map((x, i) => `<p>${i + 1}. ${rich(x)}</p>`).join('')}<p>${forecastNote}</p>` : '')
    + (lines(d.main).length ? `<h2>💡MAIN CONTENTS</h2><p>▪︎ 주요 콘텐츠</p><p>${lines(d.main).map(x => `✔️ ${rich(x)}`).join('<br>')}</p>` : '')
    + `<h2>💡SPACE INFO</h2><p>${space(d).map(([k, v]) => `<strong>${k}</strong> ${rich(v)}`).join('<br>')}</p><p>${rich(d.tags.trim())}</p>`
}
