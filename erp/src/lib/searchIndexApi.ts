// 홈페이지 글 색인 (DB 20261225123000_search_index · 서버 함수 search-index)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import type { AskEngine, IndexInfo, IndexPage } from './searchIndex'

export interface SearchIndexApi {
  listIndexPages(): Promise<IndexPage[]>
  /** 게시물 한 줄 옆에 보일 것만 */
  indexPage(url: string): Promise<IndexPage | null>
  indexInfo(): Promise<IndexInfo | null>
  /** 지금 다시 확인. send 면 빙과 네이버에 한 번 더 보낸다. 막힌 곳이 있으면 그 까닭들 */
  checkIndexPage(url: string, send?: boolean): Promise<string[]>
  /** 사람이 구글 · 네이버 화면에서 요청한 것을 적음 (done false 면 되돌림) */
  markIndexAsked(url: string, engine: AskEngine, done?: boolean): Promise<void>
}
const COLS = 'url,kind,lang,title,published_at,google_state,google_note,google_crawled_at,google_checked_at,google_link,google_asked_at,bing_sent_at,bing_crawled_at,bing_checked_at,naver_asked_at,naver_sent_at'

export function createSupabaseSearchIndexApi(sb: SupabaseClient): SearchIndexApi {
  const ok = <T>(r: { data: unknown; error: { message: string } | null }) => { if (r.error) throw new ApiError(r.error.message); return r.data as T }
  const table = () => sb.from('search_index_pages').select(COLS).eq('listed', true)
  return {
    async listIndexPages() {
      const out: IndexPage[] = []
      for (let from = 0; ; from += 1000) {
        const part = ok<IndexPage[]>(await table().order('published_at', { ascending: false, nullsFirst: true }).order('url').range(from, from + 999))
        out.push(...part)
        if (part.length < 1000) return out
      }
    },
    async indexPage(url) { return ok<IndexPage | null>(await table().eq('url', url).maybeSingle()) },
    async indexInfo() { return ok<IndexInfo | null>(await sb.rpc('search_index_status')) },
    async checkIndexPage(url, send = false) {
      const { data, error } = await sb.functions.invoke('search-index', { body: { action: 'check', url, send } })
      if (!error) return (data as { errors: string[] }).errors
      const said = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null | undefined
      throw new ApiError(said?.error ?? '확인하지 못했습니다. 잠시 뒤 다시 해 주세요.')
    },
    async markIndexAsked(url, engine, done = true) { ok(await sb.rpc('search_index_asked', { p_url: url, p_engine: engine, p_done: done })) },
  }
}

/** 체험 모드 — 아무 곳에도 묻거나 보내지 않는다 */
export function createDemoSearchIndexApi(): SearchIndexApi {
  const at = (h: number) => new Date(Date.now() - h * 3600_000).toISOString(), W = 'https://www.thewklyn.com'
  const base = { google_state: null, google_note: null, google_crawled_at: null, google_checked_at: null, google_link: null, google_asked_at: null, bing_sent_at: null, bing_crawled_at: null, bing_checked_at: null, naver_asked_at: null, naver_sent_at: null }
  const link = 'https://search.google.com/search-console'
  const rows: IndexPage[] = [
    { ...base, url: `${W}/trend/?bmode=view&idx=1`, kind: 'trend', lang: 'ko', title: '연말 포토부스 줄이 길어진 까닭', published_at: at(5), naver_sent_at: at(1), google_state: 'waiting', google_note: '구글이 아직 모르는 글', google_checked_at: at(1), google_link: link, bing_checked_at: at(1), bing_sent_at: at(1) },
    { ...base, url: `${W}/interview/?bmode=view&idx=2`, kind: 'interview', lang: 'ko', title: '용산 아이파크몰 코닥 팝업 필름 카메라와 블라인드 키링 카메라', published_at: at(28), naver_sent_at: at(27), google_state: 'waiting', google_note: '찾았지만 아직 읽지 않음', google_checked_at: at(2), google_link: link, bing_sent_at: at(26), bing_crawled_at: at(20), bing_checked_at: at(2) },
    { ...base, url: `${W}/schedule/?bmode=view&idx=3`, kind: 'popup', lang: 'ko', title: '성수 겨울 마켓 팝업', published_at: at(60), google_state: 'indexed', google_note: '검색에 나옴', google_crawled_at: at(40), google_checked_at: at(3), google_link: link, bing_sent_at: at(58), bing_crawled_at: at(50), bing_checked_at: at(3), naver_asked_at: at(55) },
    { ...base, url: `${W}/schedule?ln=en&post=3`, kind: 'popup', lang: 'en', title: '성수 겨울 마켓 팝업', published_at: at(60), google_state: 'skipped', google_note: '읽었지만 검색에 넣지 않음', google_crawled_at: at(30), google_checked_at: at(3), google_link: link, bing_sent_at: at(58), bing_checked_at: at(3) },
    { ...base, url: `${W}/POPUP-ITEMS/?bmode=view&idx=4`, kind: 'item', lang: 'ko', title: '구름 모양 테두리의 창 포토존', published_at: at(20) },
    { ...base, url: `${W}/schedule`, kind: 'page', lang: 'ko', title: null, published_at: null, google_state: 'indexed', google_note: '검색에 나옴', google_crawled_at: at(9), google_checked_at: at(4), google_link: link, bing_crawled_at: at(12), bing_checked_at: at(4) },
  ]
  // 모음 페이지(언어마다)와 사진마다 나뉜 팝업 아이템 — 이름이 같은 글은 화면에서 한 줄로 묶인다
  for (const lang of ['en', 'ja', 'zh-tw', 'zh-cn']) for (const t of ['kpop', 'character']) rows.push({ ...base, url: `${W}/schedule?ln=${lang}&topic=${t}`, kind: 'page', lang, title: null, published_at: null, google_state: 'waiting', google_note: '구글이 아직 모르는 글', google_checked_at: at(2), google_link: link, google_asked_at: lang === 'en' && t === 'kpop' ? at(0) : null, naver_sent_at: at(3) })
  for (let i = 5; i < 9; i++) rows.push({ ...base, url: `${W}/POPUP-ITEMS/?bmode=view&idx=${i}`, kind: 'item', lang: 'ko', title: '구름 모양 테두리의 창 포토존', published_at: at(20), naver_sent_at: at(3) })
  rows.push({ ...base, url: `${W}/space/?bmode=view&idx=9`, kind: 'space', lang: 'ko', title: '홍대 1층 대관 공간', published_at: at(200), google_state: 'problem', google_note: '색인을 막는 표시가 있음', google_checked_at: at(2) })
  const one = (url: string) => { const r = rows.find(x => x.url === url); if (!r) throw new ApiError('목록에 없는 글입니다.'); return r }
  return {
    async listIndexPages() { return structuredClone(rows) },
    async indexPage(url) { return structuredClone(rows.find(r => r.url === url) ?? null) },
    async indexInfo() { return { ran_at: at(1), home: { ok: true, sitemap_at: at(2), sitemap_urls: 14895, added: 2 }, google: { ok: true, checked: 60, maps: [{ path: 'sitemap', read_at: at(8), pending: false, errors: 0, urls: 14895 }] }, bing: { ok: true, checked: 40, sent: 3, left: 61 }, naver: { ok: true, sent: 1, status: 200 } } },
    async checkIndexPage(url, send) { const r = one(url); r.google_checked_at = r.bing_checked_at = at(0); if (send) r.bing_sent_at = r.naver_sent_at = at(0); return [] },
    async markIndexAsked(url, engine, done = true) { one(url)[engine === 'google' ? 'google_asked_at' : 'naver_asked_at'] = done ? at(0) : null },
  }
}
