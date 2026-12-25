// 홈페이지 글 색인: 화면에 보일 말과 '눌러야 할 것' 고르기
export type AskEngine = 'google' | 'naver'
export type GoogleState = 'indexed' | 'waiting' | 'skipped' | 'problem'
export type IndexKind = 'page' | 'popup' | 'space' | 'portfolio' | 'item' | 'interview' | 'trend'
export interface IndexPage {
  url: string; kind: IndexKind; lang: string; title: string | null; published_at: string | null
  google_state: GoogleState | null; google_note: string | null; google_crawled_at: string | null; google_checked_at: string | null; google_link: string | null; google_asked_at: string | null
  bing_sent_at: string | null; bing_crawled_at: string | null; bing_checked_at: string | null; naver_asked_at: string | null; naver_sent_at: string | null
}
type Part = { ok: boolean; error?: string }
export interface IndexInfo {
  ran_at: string
  home?: Part & { sitemap_at?: string; sitemap_urls?: number; added?: number }
  google?: Part & { checked?: number; maps?: { path: string; read_at: string | null; pending: boolean; errors: number; urls: number }[] }
  bing?: Part & { checked?: number; sent?: number; left?: number }
  naver?: Part & { sent?: number; status?: number }
}
export const KIND: Record<IndexKind, string> = { page: '게시판', trend: '트렌드', interview: '인터뷰', popup: '팝업 일정', portfolio: '프로젝트', space: '공간', item: '팝업 아이템' }
export const LANG: Record<string, string> = { ko: '한국어', en: '영어', ja: '일본어', 'zh-tw': '중국어 번체', 'zh-cn': '중국어 간체' }
const BOARD: Record<string, string> = { '/': '홈', '/schedule': '팝업 일정', '/space': '공간', '/popup-portfolio': '프로젝트', '/POPUP-ITEMS': '팝업 아이템', '/interview': '인터뷰', '/trend': '트렌드', '/inquiry': '문의', '/ai-popup-search': 'AI 팝업 찾기', '/seongsu-popup-rental': '성수 팝업 대관', '/report': '리포트' }
// 홈페이지 일정 화면의 분류 · 모음 이름. 새로 생기면 여기에 한 줄
const AREA: Record<string, string> = { Emc7dtd6NT: '성수', '61nMJD1286': '여의도', '6021264317': '잠실', '0n5a7L6O21': '홍대', '3QaP77Ff0k': '용산', uLGV161559: '강남', '71Hp84056w': '도심', '7J8u4p382O': '페스티벌' }
const TOPIC: Record<string, string> = { kpop: 'K-pop', character: '캐릭터', seongsu: '성수', hongdae: '홍대' }
export function pageTitle(p: Pick<IndexPage, 'url' | 'title'>): string {
  if (p.title) return p.title
  const u = new URL(p.url), name = BOARD[u.pathname] ?? u.pathname, topic = u.searchParams.get('topic'), area = u.searchParams.get('category')
  return topic ? `${TOPIC[topic] ?? topic} 팝업 모음` : area ? `${name} ${AREA[area] ?? area}` : `${name} 첫 화면`
}

const DAY = 86400_000
const RANK: IndexKind[] = ['page', 'interview', 'trend', 'portfolio', 'space', 'popup', 'item']
const byWorth = (a: IndexPage, b: IndexPage) => RANK.indexOf(a.kind) - RANK.indexOf(b.kind) || Object.keys(LANG).indexOf(a.lang) - Object.keys(LANG).indexOf(b.lang) || (b.published_at ?? '9').localeCompare(a.published_at ?? '9')
/** 사람이 눌러야 하는 글. 구글은 아직 읽지 않은 글만(읽고 넣지 않은 글은 다시 요청해도 달라지지 않음), 한 번 요청했으면 2주 동안 다시 권하지 않는다 */
export function toAsk(pages: IndexPage[], engine: AskEngine, now = Date.now()): IndexPage[] {
  const old = (t: string | null, days: number) => !t || now - new Date(t).getTime() > days * DAY
  return pages.filter(p => engine === 'google'
    ? p.google_state === 'waiting' && old(p.google_asked_at, 14)
    // 네이버에는 서버가 알린다. 알리지 못한 새 한국어 글만
    : p.lang === 'ko' && p.kind !== 'item' && !!p.published_at && !old(p.published_at, 7) && !p.naver_asked_at && !p.naver_sent_at).sort(byWorth)
}
/** 구글은 하루에 받아 주는 요청이 많지 않아 다섯 건씩만 권한다. 오늘 요청한 만큼 줄어든다 */
export const DAILY = 5
export function askToday(pages: IndexPage[], today: string, dayOf: (t: string) => string, now = Date.now()) {
  const done = pages.filter(p => p.google_asked_at && dayOf(p.google_asked_at) === today).length
  return { done, list: toAsk(pages, 'google', now).slice(0, Math.max(0, DAILY - done)) }
}
/** 이름이 같은 글(언어만 다른 글 · 사진마다 나뉜 팝업 아이템)을 한 줄로. 순서는 처음 나온 자리 */
export function groupPages(pages: IndexPage[]): IndexPage[][] {
  const m = new Map<string, IndexPage[]>()
  for (const p of pages) { const k = `${p.kind} ${pageTitle(p)}`, g = m.get(k); if (g) g.push(p); else m.set(k, [p]) }
  return [...m.values()]
}
export function indexCounts(pages: IndexPage[]) {
  const n = (f: (p: IndexPage) => unknown) => pages.filter(f).length
  return { all: pages.length, checked: n(p => p.google_checked_at), indexed: n(p => p.google_state === 'indexed'), waiting: n(p => p.google_state === 'waiting'), skipped: n(p => p.google_state === 'skipped'), problem: n(p => p.google_state === 'problem'), bingRead: n(p => p.bing_crawled_at), bingSent: n(p => p.bing_sent_at && !p.bing_crawled_at), naverSent: n(p => p.naver_sent_at) }
}
export const googleSay = (p: IndexPage) => p.google_state ? p.google_note ?? '' : '확인 전'
export const bingSay = (p: IndexPage) => p.bing_crawled_at ? '읽어 감' : p.bing_sent_at ? '보냄' : p.bing_checked_at ? '보낼 차례' : '확인 전'
export const naverAt = (p: IndexPage) => p.naver_sent_at ?? p.naver_asked_at
export const naverSay = (p: IndexPage) => p.naver_sent_at ? '알림' : p.naver_asked_at ? '요청함' : '–'
export type IndexFilter = 'all' | GoogleState
export function pick(pages: IndexPage[], f: { state: IndexFilter; kind: IndexKind | ''; lang: string; text: string }): IndexPage[] {
  const t = f.text.trim().toLowerCase()
  return pages.filter(p => (f.state === 'all' || p.google_state === f.state) && (!f.kind || p.kind === f.kind) && (!f.lang || p.lang === f.lang) && (!t || `${pageTitle(p)} ${p.url}`.toLowerCase().includes(t)))
}
