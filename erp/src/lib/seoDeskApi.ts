// 검색 개선 (DB 20261231200000_seo_desk · 서버 함수 seo-desk)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import type { SeoBoard, SeoDone, SeoFix, Words } from './seoDesk'

export interface SeoDeskApi {
  seoBoard(): Promise<SeoBoard>
  seoScan(): Promise<{ scanned: number; open: number }>
  /** 홈페이지 검색 문구에 바로 반영한다 */
  applySeoFix(id: string, words: Words): Promise<void>
  keepSeoFix(id: string): Promise<void>
  undoSeoFix(id: string): Promise<void>
}
export function createSupabaseSeoDeskApi(sb: SupabaseClient): SeoDeskApi {
  const ask = async <T>(body: object): Promise<T> => {
    const { data, error } = await sb.functions.invoke('seo-desk', { body })
    if (!error) return data as T
    const said = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null | undefined
    throw new ApiError(said?.error ?? '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.')
  }
  const rpc = async <T>(fn: string, args?: object): Promise<T> => { const r = await sb.rpc(fn, args); if (r.error) throw new ApiError(r.error.message); return r.data as T }
  return {
    seoBoard: () => rpc('seo_fix_board'),
    seoScan: () => ask({ action: 'scan' }),
    applySeoFix: async (id, words) => { await ask({ action: 'apply', id, words }) },
    keepSeoFix: id => rpc('seo_fix_keep', { p_id: id }),
    undoSeoFix: async id => { await ask({ action: 'undo', id }) },
  }
}

/** 체험 모드 — 홈페이지를 바꾸지 않는다 */
export function createDemoSeoDeskApi(): SeoDeskApi {
  const at = (h: number) => new Date(Date.now() - h * 3600_000).toISOString(), W = 'https://www.thewklyn.com'
  const base = { content_id: 1, status: '제안' as const, decided_at: null, created_at: at(4) }, none: Words = { title: '', description: '', geo_summary: '', faq: [], keywords: [] }
  const intro = '문구 브랜드 구름상점이 2027년 1월 2일부터 10일까지 성수 하늘창고에서 새해 다이어리 팝업 ‘첫 장’을 연다.'
  let open: SeoFix[] = [
    { ...base, id: 'f1', url: `${W}/schedule/?bmode=view&idx=11`, kind: 'popup', title: '구름상점 팝업 - 첫 장 @성수 하늘창고', changed: ['title', 'faq', 'geo_summary'], need: [],
      issues: [{ area: 'SEO', say: '검색 제목에 기간이 없고 글 제목을 그대로 쓰고 있습니다.' }, { area: 'AEO', say: '질문과 답이 없어 AI 답변과 검색의 질문 칸에 나올 글이 없습니다.' }, { area: 'GEO', say: 'AI 요약이 검색 설명과 같아 주소와 운영 시간이 빠져 있습니다.' }],
      before: { title: '구름상점 팝업 - 첫 장 @성수 하늘창고', description: intro, geo_summary: intro, faq: [], keywords: [] },
      after: { title: '구름상점 팝업 첫 장 성수 하늘창고 (1.2~1.10)', description: intro, keywords: [], geo_summary: `${intro} 장소는 서울 성동구 하늘길 12, 하늘창고 2층이다. 운영 시간은 11:00~20:00이다.`,
        faq: [{ q: '구름상점 팝업은 어디에서 열리나요?', a: '서울 성동구 하늘길 12, 하늘창고 2층에서 열립니다.' }, { q: '구름상점 팝업은 언제까지 하나요?', a: '2027년 1월 2일부터 10일까지 열립니다. 운영 시간은 11:00~20:00입니다.' }] } },
    { ...base, id: 'f2', url: `${W}/trend/?bmode=view&idx=12`, kind: 'trend', title: '펼쳐 보고 사는 공간: 문구점이 다시 붐비는 까닭', changed: ['title', 'description', 'geo_summary'], need: [], before: null,
      issues: [{ area: 'SEO', say: '검색 제목이 없습니다.' }, { area: 'SEO', say: '검색 설명이 없습니다.' }, { area: 'GEO', say: 'AI가 인용할 요약이 없습니다.' }],
      after: { ...none, title: '펼쳐 보고 사는 공간: 문구점이 다시 붐비는 까닭', description: '온라인으로 사던 다이어리를 매장에서 펼쳐 보고 고르는 사람이 늘었다. 성수와 광화문의 문구 공간 세 곳이 자리를 어떻게 나눴는지 살폈다.', geo_summary: '온라인으로 사던 다이어리를 매장에서 펼쳐 보고 고르는 사람이 늘었다. 성수와 광화문의 문구 공간 세 곳이 자리를 어떻게 나눴는지 살폈다.' } },
    { ...base, id: 'f3', url: `${W}/space/?bmode=view&idx=13`, kind: 'space', title: '연희동 복층 스튜디오', changed: ['title'], need: ['description', 'geo_summary'], before: null,
      issues: [{ area: 'SEO', say: '검색 제목이 없습니다.' }, { area: 'SEO', say: '검색 설명이 없습니다.' }, { area: 'GEO', say: 'AI가 인용할 요약이 없습니다.' }], after: { ...none, title: '연희동 복층 스튜디오' } },
  ]
  let done: SeoDone[] = [{ ...base, id: 'd1', url: `${W}/schedule/?bmode=view&idx=9`, kind: 'popup', title: '별빛 카페 팝업 - 겨울 정원 @잠실', status: '적용', decided_at: at(24 * 9), changed: ['title'], need: [], issues: [{ area: 'SEO', say: '검색 제목에 기간이 없습니다.' }],
    before: { ...none, title: '별빛 카페 팝업 - 겨울 정원 @잠실' }, after: { ...none, title: '별빛 카페 팝업 겨울 정원 잠실 (12.20~1.31)' }, who: '이보아', google_state: 'indexed', google_crawled_at: at(24 * 7), naver_sent_at: at(24 * 9 - 1), bing_sent_at: at(24 * 9 - 1), was: { days: 6, impressions: 42, clicks: 1.2 }, now: { days: 5, impressions: 68, clicks: 3.4 } }]
  let ran = at(4)
  const take = (id: string) => { const f = open.find(x => x.id === id); if (!f) throw new ApiError('이미 처리한 글입니다.'); open = open.filter(x => x !== f); return f }
  return {
    async seoBoard() { return structuredClone({ may: true, info: { ran_at: ran, scanned: 415, open: open.length }, open, done }) },
    async seoScan() { ran = at(0); return { scanned: 415, open: open.length } },
    async applySeoFix(id, words) { done = [{ ...take(id), after: words, status: '적용', decided_at: at(0), who: '체험', google_state: null, google_crawled_at: null, naver_sent_at: null, bing_sent_at: null, was: null, now: null }, ...done] },
    async keepSeoFix(id) { take(id) },
    async undoSeoFix(id) { done = done.map(d => (d.id === id ? { ...d, status: '되돌림' } : d)) },
  }
}
