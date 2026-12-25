// 트렌드 나우 통신 (DB 20261225234500_trend_articles · 서버 함수 trend-cards)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import { demoTrash, putTrash } from './trashApi'
import type { TrendCards, TrendDoc } from './trendArticle'

export interface TrendRow {
  id: string; doc: TrendDoc; publish_on: string | null; revision: number
  /** 이 원고로 만든 캐러셀 */ studio_id: string | null
  home_review_id: string | null; /** 검수에 보낸 그때의 글 */ home_doc: TrendDoc | null; updated_at: string
}
export type TrendHead = Pick<TrendRow, 'id' | 'publish_on' | 'studio_id' | 'home_review_id' | 'updated_at'> & { title: string }
export interface TrendApi {
  listTrends(): Promise<TrendHead[]>
  trend(id: string): Promise<TrendRow | null>
  trendOfReview(review: string): Promise<TrendRow | null>
  /** 새 저장 번호를 돌려줌. 처음은 revision 0. 그사이 남이 고쳤으면 오류 */
  saveTrend(id: string, revision: number, publishOn: string | null, doc: TrendDoc): Promise<number>
  linkTrendStudio(id: string, studio: string): Promise<void>
  linkTrendHome(id: string, review: string, doc: TrendDoc): Promise<void>
  /** 원고 전문(articleText)으로 카드 글과 인스타그램 글을 씀. 저장하지 않고 돌려주기만 함 */
  writeTrendCards(source: string): Promise<TrendCards>
  removeTrend(id: string): Promise<void>
}
const COLS = 'id,doc,publish_on,revision,studio_id,home_review_id,home_doc,updated_at'

export function createSupabaseTrendApi(sb: SupabaseClient): TrendApi {
  const ok = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new ApiError(r.error.message); return r.data }
  return {
    async listTrends() { return (ok(await sb.from('trend_articles').select('id,publish_on,studio_id,home_review_id,updated_at,title:doc->>title').is('removed_at', null).order('updated_at', { ascending: false }).limit(100)) ?? []) as unknown as TrendHead[] },
    async trend(id) { return ok(await sb.from('trend_articles').select(COLS).eq('id', id).is('removed_at', null).maybeSingle()) as unknown as TrendRow | null },
    async trendOfReview(id) { return ok(await sb.from('trend_articles').select(COLS).eq('home_review_id', id).is('removed_at', null).maybeSingle()) as unknown as TrendRow | null },
    async saveTrend(id, revision, publishOn, doc) { return ok(await sb.rpc('trend_article_save', { p_id: id, p_revision: revision, p_publish_on: publishOn, p_doc: doc })) as number },
    async linkTrendStudio(id, studio) { ok(await sb.rpc('trend_article_studio', { p_id: id, p_studio: studio })) },
    async linkTrendHome(id, review, doc) { ok(await sb.rpc('trend_article_sent', { p_id: id, p_review: review, p_doc: doc })) },
    async writeTrendCards(source) {
      const { data, error } = await sb.functions.invoke('trend-cards', { body: { source } })
      const d = (error ? await (error as { context?: Response }).context?.json().catch(() => null) : data) as { cards?: TrendCards; error?: string } | null
      if (!d?.cards) throw new ApiError(d?.error ?? 'AI 서버에 닿지 못했습니다. 잠시 뒤 다시 눌러 주세요.')
      return d.cards
    },
    async removeTrend(id) { await putTrash(sb, 'trend', id) },
  }
}

/** 체험 모드. 메모리에서만, 글은 지어낸 예시 */
export function createDemoTrendApi(): TrendApi {
  const at = () => new Date().toISOString()
  // 예시 글은 첫 화면 묶음에 들지 않게 처음 볼 때 불러옴
  const sample = () => import('./trendDemo').then(m => m.trendDemo())
  let rows: TrendRow[] = [], first: Promise<void> | null = null
  const ready = () => first ??= sample().then(doc => { rows = [...rows, { id: 'demo-trend', doc, publish_on: '2026-12-30', revision: 1, studio_id: null, home_review_id: null, home_doc: null, updated_at: at() }] })
  const find = (id: string) => rows.find(x => x.id === id)
  return {
    async listTrends() { await ready(); return rows.map(({ id, publish_on, studio_id, home_review_id, updated_at, doc }) => ({ id, publish_on, studio_id, home_review_id, updated_at, title: doc.title })) },
    async trend(id) { await ready(); return structuredClone(find(id) ?? null) },
    async trendOfReview(id) { return structuredClone(rows.find(x => x.home_review_id === id) ?? null) },
    async saveTrend(id, revision, publish_on, doc) {
      const r = find(id)
      if ((r?.revision ?? 0) !== revision) throw new ApiError('그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.')
      if (r) Object.assign(r, { doc: structuredClone(doc), publish_on, revision: revision + 1, updated_at: at() })
      else rows.unshift({ id, doc: structuredClone(doc), publish_on, revision: 1, studio_id: null, home_review_id: null, home_doc: null, updated_at: at() })
      return revision + 1
    },
    async linkTrendStudio(id, studio) { find(id)!.studio_id = studio },
    async linkTrendHome(id, review, doc) { Object.assign(find(id)!, { home_review_id: review, home_doc: structuredClone(doc) }) },
    async writeTrendCards() { return (await sample()).cards },
    async removeTrend(id) { const r = find(id); if (!r) throw new ApiError('이미 지웠거나 없는 자료입니다.'); rows = rows.filter(x => x !== r); demoTrash('trend', id, r.doc.title || '제목 없음', () => { rows = [r, ...rows] }) },
  }
}
