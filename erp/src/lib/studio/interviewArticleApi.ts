// 인터뷰 기사 통신 (DB 20261223100000_interview_articles)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import type { ArticleDoc, Place } from './interviewArticle'

export interface ArticleRow { interview_id: string; doc: ArticleDoc; revision: number; home_review_id: string | null; home_doc: ArticleDoc | null; feed_review_id: string | null; updated_at: string }
export type ArticleLinks = Pick<ArticleRow, 'interview_id' | 'home_review_id' | 'feed_review_id' | 'updated_at'>
export interface InterviewArticleApi {
  listArticles(): Promise<ArticleLinks[]>
  article(interview: string): Promise<ArticleRow | null>
  /** 이 검수 항목을 만든 인터뷰 기사 */
  articleOfReview(review: string): Promise<ArticleRow | null>
  /** 새 저장 번호를 돌려줌. 처음은 revision 0. 그사이 남이 고쳤으면 오류 */
  saveArticle(interview: string, revision: number, doc: ArticleDoc): Promise<number>
  /** 검수함에 올린 뒤 이어 두기. doc 은 보낸 그때의 글 */
  linkArticle(interview: string, place: Place, review: string, doc: ArticleDoc): Promise<void>
}
const COLS = 'interview_id,doc,revision,home_review_id,home_doc,feed_review_id,updated_at'

export function createSupabaseInterviewArticleApi(sb: SupabaseClient): InterviewArticleApi {
  const ok = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new ApiError(r.error.message); return r.data }
  return {
    async listArticles() { return (ok(await sb.from('interview_articles').select('interview_id,home_review_id,feed_review_id,updated_at').order('updated_at', { ascending: false }).limit(1000)) ?? []) as ArticleLinks[] },
    async article(id) { return ok(await sb.from('interview_articles').select(COLS).eq('interview_id', id).maybeSingle()) as unknown as ArticleRow | null },
    async articleOfReview(id) { return ok(await sb.from('interview_articles').select(COLS).or(`home_review_id.eq.${id},feed_review_id.eq.${id}`).maybeSingle()) as unknown as ArticleRow | null },
    async saveArticle(id, revision, doc) { return ok(await sb.rpc('interview_article_save', { p_interview: id, p_revision: revision, p_doc: doc })) as number },
    async linkArticle(id, place, review, doc) { ok(await sb.rpc('interview_article_sent', { p_interview: id, p_place: place, p_review: review, p_doc: doc })) },
  }
}

/** 체험 모드 — 메모리에서만. started = 처음 저장할 때 인터뷰 단계를 '제작'으로 */
export function createDemoInterviewArticleApi(started: (interview: string) => void): InterviewArticleApi {
  const rows: ArticleRow[] = []
  const find = (id: string) => rows.find(x => x.interview_id === id)
  return {
    async listArticles() { return structuredClone(rows) },
    async article(id) { return structuredClone(find(id) ?? null) },
    async articleOfReview(id) { return structuredClone(rows.find(x => x.home_review_id === id || x.feed_review_id === id) ?? null) },
    async saveArticle(id, revision, doc) {
      const r = find(id), updated_at = new Date().toISOString()
      if ((r?.revision ?? 0) !== revision) throw new ApiError('그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.')
      if (r) Object.assign(r, { doc: structuredClone(doc), revision: revision + 1, updated_at })
      else { rows.push({ interview_id: id, doc: structuredClone(doc), revision: 1, home_review_id: null, home_doc: null, feed_review_id: null, updated_at }); started(id) }
      return revision + 1
    },
    async linkArticle(id, place, review, doc) { Object.assign(find(id)!, place === 'home' ? { home_review_id: review, home_doc: structuredClone(doc) } : { feed_review_id: review }) },
  }
}
