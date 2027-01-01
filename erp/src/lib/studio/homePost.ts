// 홈페이지에 올릴 글 만들기 (DB 20261227120000_home_posts · 보내기 homeSend.ts · 올리기 pages/HomePost.tsx 와 public/home-ext)
//  승인한 그때의 글(home_doc · item_doc)과 검수에 올린 사진으로만 만든다. 사진 자리는 [[사진 1]] 로 두고, 올릴 때 홈페이지에 올라간 사진으로 바꿈
import { filesOf, type Review } from '../contentReview.ts'
import { articleHtml, type ArticleDoc } from './interviewArticle.ts'
import { homeHtml, itemText, lines, mapUrl, queueRows, type PopupDoc } from './popup.ts'
import { storyHtml, storyShots, type StoryDoc } from './story.ts'
import { articleHtml as trendHtml, type TrendDoc } from './trendArticle.ts'
import { lineName, type Line } from './weekPlan.ts'
import type { PostDoc } from '../../../supabase/functions/auto-writer/rules.ts'

export type HomeBoard = 'feature' | 'schedule' | 'POPUP-ITEMS' | 'trend' | 'interview'
export type HomeStatus = '승인' | '올리는 중' | '올림' | '확인 필요' | '실패' | '취소'
/** 홈페이지 일정표에 함께 넣을 칸 (팝업 스케줄만) */
export interface HomePop { slug: string; region: string; tag: string; start_date: string; end_date: string; hours: string; district: string; address: string; venue: string; naver_map_url: string; reservation_url: string; instagram: string; intro: string; sources: string[] }
export interface HomeRow { key: string; source: 'popup' | 'item' | 'trend' | 'interview' | 'story' | 'draft'; source_id: string; board: HomeBoard; category: string; title: string; html: string; /** content_review_files 번호 */ photos: string[]; pop: HomePop | null }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const slot = (n: number) => `<p>[[사진 ${n}]]</p>`
export const BOARD_NAME: Record<HomeBoard, string> = { feature: '기사', schedule: '팝업 스케줄', 'POPUP-ITEMS': '팝업 아이템', trend: '트렌드', interview: '인터뷰' }

export const popSlug = (d: PopupDoc) => `${d.start}-${d.title.toLowerCase().replace(/[^0-9a-z가-힣]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)}`
const popOf = (d: PopupDoc): HomePop => ({
  slug: popSlug(d), region: d.region, tag: d.tag, start_date: d.start, end_date: d.end, hours: d.hours.trim(), district: d.district.trim(), address: d.address.trim(), venue: d.venue.trim(),
  naver_map_url: mapUrl(d), reservation_url: d.reserveUrl.trim(), instagram: d.instagram.trim(), intro: d.intro.trim(), sources: lines(d.sources),
})
export const popupRow = (id: string, d: PopupDoc, photos: string[]): HomeRow => ({
  key: 'home', source: 'popup', source_id: id, board: 'schedule', category: d.region === '페스티벌' ? d.region : `${d.region}팝업`, title: d.title.trim(),
  html: homeHtml(d).replace('<p>[대표 사진 넣기]</p>', slot(1)), photos: photos.slice(0, 1), pop: popOf(d),
})
/** 사진 한 장에 글 하나 */
export const itemRows = (id: string, d: PopupDoc, photos: string[]): HomeRow[] => queueRows(d, d.items).map((r, i) => ({
  key: r.n, source: 'item', source_id: id, board: 'POPUP-ITEMS', category: r.cat, title: r.sub,
  html: slot(1) + itemText(r).split('\n').map((x, n) => (r.en && n === 1 || !r.en && n === 0 ? `<h2>${esc(x)}</h2>` : `<p>${esc(x)}</p>`)).join(''), photos: photos.slice(i, i + 1), pop: null,
}))
const SPOT = ['대표', '본문 1', '본문 2']
export const trendRow = (id: string, d: TrendDoc, photos: string[]): HomeRow => ({
  key: 'home', source: 'trend', source_id: id, board: 'trend', category: '트랜드 리포트', title: d.title.trim(),
  html: SPOT.reduce((h, s, i) => h.replace(`<p>[사진 넣기: ${s}]</p>`, slot(i + 1)), trendHtml(d)), photos: photos.slice(0, 3), pop: null,
})
/** 특집기사는 팝업스케줄 화면 안의 칸과 메뉴 아래 칸에 보이고(2026-12-28 21:48 대표 '특집기사는 팝업스케줄 안으로 옮기고'), 글은 /feature 게시판에 쌓임(이미 인용된 주소가 끊기지 않게). 이 게시판에는 분류가 없음 */
export const storyRow = (id: string, d: StoryDoc, photos: string[]): HomeRow => ({
  key: 'home', source: 'story', source_id: id, board: 'feature', category: '특집기사', title: d.title.trim(), html: storyHtml(d), photos: photos.slice(0, storyShots(d)), pop: null,
})
/** 시리즈 편(순례 · 루트 · 큐레이션 · 팁스 · 스팟 · 베뉴 · 하우투)의 홈페이지 글: 승인할 때의 사본 (auto_drafts.home_doc)
 *  series: 홈페이지가 묶는 이름. 팝업순례는 'WHAT’S ROUTE' 로 두어야 '팝업 순례' 칸에 모임 (supabase/homepage/wk-story.js tour) */
export interface SeriesDoc extends PostDoc { series: string; region: string; photoBy: string }
export const seriesDoc = (d: { line: Line; form: string }, doc: PostDoc, photos: PostDoc['photos'], photoBy: string): SeriesDoc => ({
  ...doc, photos, photoBy, series: d.line === 'tour' ? 'WHAT’S ROUTE' : lineName(d.line, d.line === 'howto' ? d.form : ''), region: d.line === 'tour' || d.line === 'route' ? d.form : '',
})
const inline = (s: string) => esc(s.trim()).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
/** '## ' 소제목 · '- ' 목록 · 나머지는 문단. 소제목마다 한 덩이 */
function parts(body: string): string {
  const out: string[] = []; let list: string[] = [], open = false
  const flush = () => { if (list.length) out.push(`<ul>${list.map(x => `<li>${inline(x)}</li>`).join('')}</ul>`); list = [] }
  for (const line of body.split('\n').map(x => x.trim()).filter(Boolean)) {
    const item = line.match(/^[-•]\s+(.+)$/), head = line.match(/^#{1,4}\s+(.+)$/)
    if (item) { if (!open) { out.push('<div class="wka-part">'); open = true } list.push(item[1]); continue }
    flush()
    if (head) { if (open) out.push('</div>'); out.push(`<div class="wka-part"><h2>${inline(head[1])}</h2>`); open = true; continue }
    if (!open) { out.push('<div class="wka-part">'); open = true }
    out.push(`<p>${inline(line)}</p>`)
  }
  flush()
  return out.join('') + (open ? '</div>' : '')
}
/** 특집기사와 같은 모양(wka). 첫 사진은 가로판 [[사진 1]] 과 원본 [[사진 2]] 두 장, 나머지는 넘기는 칸 하나에. h1 을 넣지 말 것 */
export function seriesHtml(d: SeriesDoc): string {
  // 방문 정보가 없는 글(HOW TO)은 그 자리에 소제목 차례를
  const heads = d.body.split('\n').flatMap(x => x.trim().match(/^#{1,4}\s+(.+)$/)?.[1] ?? []).map((h, i) => [String(i + 1), h.replaceAll('**', '')])
  const facts = d.info.filter(x => x[0].trim() && x[1].trim()), info = facts.length ? facts : heads, rest = d.photos.slice(1), chip = d.series === 'WHAT’S ROUTE' && d.region ? '팝업 순례' : d.series
  return '<div class="wka">'
    + `<div class="wka-cover wka-y50"><p class="wka-wide">[[사진 1]]</p><p class="wka-tall">[[사진 2]]</p><h2><span class="wka-t1">${esc(d.title.trim())}</span></h2></div>`
    + `<div class="wka-head"><div class="wka-lead"><p class="wka-chips"><span>${esc(chip)}</span>${d.region.trim() ? ` <span>${esc(d.region.trim())}</span>` : ''}</p><p>${inline(d.lead)}</p><p class="wka-by">글 더위클리</p></div>`
    + `${info.length ? `<div class="wka-side"><table class="wka-info"><tbody>${info.map(([k, v]) => `<tr><th>${esc(k.trim())}</th><td>${esc(v.trim())}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`
    + `<div class="wka-text">${parts(d.body)}</div>`
    + (rest.length ? `<div class="wka-slide">${rest.map((p, i) => `<div class="wka-fig"><p>[[사진 ${i + 3}]]</p><p class="wka-cap">사진 ${i + 1}${p.alt.trim() ? `. ${esc(p.alt.trim())}` : ''}</p></div>`).join('')}</div>` : '')
    + `<div class="wka-foot"><div class="wka-src"><p><b>글</b> 더위클리</p><p><b>사진</b> ${esc(d.photoBy.trim())}</p></div></div></div>`
}
export const draftRow = (id: string, d: SeriesDoc, photos: string[]): HomeRow => ({
  key: 'home', source: 'draft', source_id: id, board: 'feature', category: d.series, title: d.title.trim(), html: seriesHtml(d), photos: photos.slice(0, d.photos.length + 1), pop: null,
})
/** 첫 사진은 맨 위(대표), 나머지는 요약 표 아래 */
export const interviewRow = (id: string, d: ArticleDoc, photos: string[]): HomeRow => ({
  key: 'home', source: 'interview', source_id: id, board: 'interview', category: d.category, title: d.title.trim(),
  html: slot(1) + articleHtml(d).replace('</table>', `</table>${photos.slice(1).map((_, i) => slot(i + 2)).join('')}`), photos, pop: null,
})

/** 사진 자리와 사진 수가 맞는지. 어긋나면 올리지 않음 */
export function rowProblem(r: HomeRow): string | null {
  const slots = [...r.html.matchAll(/\[\[사진 (\d+)\]\]/g)].map(m => Number(m[1]))
  if (!r.title) return '제목이 비어 있습니다.'
  if (!r.category) return '홈페이지 분류가 비어 있습니다.'
  if (!r.photos.length || slots.length !== r.photos.length || slots.some((n, i) => n !== i + 1)) return '글의 사진 자리와 사진 수가 다릅니다. 사진을 확인해 주세요.'
  return null
}
export const photoIds = (r: Review) => filesOf(r, r.version).filter(f => f.mime.startsWith('image/')).map(f => f.id)
/** 화면에서 보는 모양: 사진 자리에 그 사진 */
export const preview = (html: string, urls: string[]) => html.replace(/\[\[사진 (\d+)\]\]/g, (_, n) => (urls[Number(n) - 1] ? `<img src="${esc(urls[Number(n) - 1])}" alt="">` : ''))
/** 트렌드는 공개하기로 한 날 오전 10시, 나머지는 바로(서버가 10~21시에만 올림) */
export const publishAt = (day: string | null | undefined, now = Date.now(), /** 시리즈 편은 SNS 와 같은 시각 */ hm = '10:00'): string | null => { const t = day ? Date.parse(`${day}T${hm}:00+09:00`) : NaN; return t > now ? new Date(t).toISOString() : null }
