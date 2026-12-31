// 검색 개선 — 화면에 보일 말 (점검 규칙은 supabase/functions/seo-desk/rules.ts 하나)
import type { Area, Field, Issue, Words } from '../../supabase/functions/seo-desk/rules'
import type { IndexKind } from './searchIndex'
export type { Area, Field, Faq, Issue, Words } from '../../supabase/functions/seo-desk/rules'
export interface SeoFix {
  id: string; url: string; content_id: number; kind: IndexKind; title: string; issues: Issue[]; before: Words | null; after: Words; changed: Field[]; need: Field[]
  status: '제안' | '적용' | '그대로 둠' | '되돌림'; decided_at: string | null; created_at: string
}
export interface Daily { days: number; impressions: number; clicks: number }
export interface SeoDone extends SeoFix { who: string | null; google_state: string | null; google_crawled_at: string | null; naver_sent_at: string | null; bing_sent_at: string | null; was: Daily | null; now: Daily | null }
export interface SeoBoard { may: boolean; info: { ran_at: string; scanned: number; open: number } | null; open: SeoFix[]; done: SeoDone[] }

export const AREA_SAY: Record<Area, string> = { SEO: '검색 결과', AEO: '질문과 답', GEO: 'AI 답변' }
export const FIELD_SAY: Record<Field, [string, string]> = {
  title: ['검색 제목', '검색 결과에 파란 글씨로 보이는 제목'],
  description: ['검색 설명', '검색 결과 제목 아래의 두 줄'],
  faq: ['질문과 답', '글 아래와 검색의 질문 칸'],
  geo_summary: ['AI 요약', 'ChatGPT 같은 AI가 인용하는 문장'],
  keywords: ['검색어', '글에 붙는 검색어'],
}
export const FIELDS: Field[] = ['title', 'description', 'faq', 'geo_summary', 'keywords']
export const areasOf = (f: Pick<SeoFix, 'issues'>) => (['SEO', 'AEO', 'GEO'] as Area[]).filter(a => f.issues.some(i => i.area === a))
/** 손댈 것이 없어 한 번에 적용할 수 있는 것 */
export const readyOnes = (rows: SeoFix[]) => rows.filter(f => !f.need.length)
export const shownFields = (f: Pick<SeoFix, 'changed' | 'need'>) => FIELDS.filter(k => f.changed.includes(k) || f.need.includes(k))
const n = (x: number) => (Math.round(x * 10) / 10).toLocaleString('ko-KR')
/** 적용 앞뒤. 구글 숫자는 사흘쯤 늦고 하루 상위 50쪽만 와서, 없으면 0 이 아니라 '확인 안 됨' */
export function effect(d: Pick<SeoDone, 'was' | 'now'>, key: 'impressions' | 'clicks') {
  return `${d.was ? n(d.was[key]) : '확인 안 됨'} → ${d.now ? n(d.now[key]) : '확인 안 됨'}`
}
/** 적용한 뒤 검색 사이트가 어디까지 왔나 */
export function reach(d: Pick<SeoDone, 'decided_at' | 'google_crawled_at' | 'naver_sent_at' | 'bing_sent_at'>) {
  const after = (t: string | null) => !!t && !!d.decided_at && t > d.decided_at
  return { google: after(d.google_crawled_at) ? '새로 읽음' : '읽기 전', naver: after(d.naver_sent_at) ? '알림' : '알릴 차례', bing: after(d.bing_sent_at) ? '알림' : '알릴 차례' }
}
