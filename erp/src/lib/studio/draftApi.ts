// 저절로 쓴 원고 (DB 20261226233000_auto_drafts · 서버 함수 auto-writer · 화면 DraftDesk)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import type { PostDoc, Topic } from '../../../supabase/functions/auto-writer/rules.ts'
import type { SeriesDoc } from './homePost'
import type { AutoStatus } from './autoWeekApi'
import type { Line } from './weekPlan'

export type DraftStatus = '대기' | '쓰는 중' | '고칠 것' | '확인 대기' | '확인함' | '게시함' | '내림'
export interface Draft {
  id: string; kind: 'trend' | 'post'; day: string; line: Line; form: string; status: DraftStatus; stage: '조사' | '확인' | '쓰기' | '카드' | '끝'
  title: string; topic: Topic | null; /** post 만 */ doc: PostDoc | null; checks: string[]; note: string; error: string
  /** 트렌드 원고로 넣은 뒤의 번호 */ article_id: string | null; url: string | null; revision: number; updated_at: string
  /** 사람이 AI 에게 맡긴 때. 비어 있으면 저절로 쓴 것 */ asked_at?: string | null
  /** 이 글과 짝인 SNS 편 (post 만) */ slot_id?: string | null
  slot?: { status: AutoStatus; day: string; hm: string; review_id: string | null; studio_id: string | null; job_id: string | null } | null
  /** 확인하고 배포한 검수 건과 그때의 글 */ home_review_id?: string | null; home_doc?: SeriesDoc | null
}
export const ASK_WEEK = 3
export interface DraftApi {
  listDrafts(): Promise<Draft[]>
  draft(id: string): Promise<Draft | null>
  /** 검수 건으로 이어 둔 시리즈 글 */
  draftOfReview(review: string): Promise<Draft | null>
  /** 본 판(revision) 그대로일 때만 검수 건과 잇는다 */
  linkDraftHome(id: string, review: string, revision: number, doc: SeriesDoc): Promise<void>
  /** 새 revision 을 돌려준다 */
  saveDraft(id: string, revision: number, doc: PostDoc, checks: string[]): Promise<number>
  /** 그날 트렌드 원고를 AI 에게 맡긴다. 15분 안에 쓰기 시작 */
  askTrend(day: string): Promise<void>
  setDraft(id: string, to: '다시 쓰기' | '확인함' | '게시함' | '내림', x?: { note?: string; url?: string }): Promise<void>
}

const COLS = 'id,kind,day,line,form,status,stage,title,topic,doc,checks,note,error,article_id,url,revision,updated_at,asked_at,slot_id,home_review_id,slot:auto_slots(status,day,hm,review_id,studio_id,job_id)'

/** 사람이 볼 것부터. 같은 상태면 공개일이 가까운 것부터 */
export const sortDrafts = (list: Draft[]) => {
  const rank: Record<DraftStatus, number> = { '고칠 것': 0, '확인 대기': 1, 확인함: 2, '쓰는 중': 3, 대기: 4, 게시함: 5, 내림: 6 }
  return [...list].sort((a, b) => rank[a.status] - rank[b.status] || (a.status === '게시함' ? b.day.localeCompare(a.day) : a.day.localeCompare(b.day)))
}

export function createSupabaseDraftApi(sb: SupabaseClient): DraftApi {
  const fail = (e: { message: string } | null) => { if (e) throw new ApiError(e.message) }
  return {
    async listDrafts() {
      const r = await sb.from('auto_drafts').select(COLS).neq('status', '내림').order('day', { ascending: false }).limit(150)
      fail(r.error); return (r.data ?? []) as unknown as Draft[]
    },
    async draft(id) { const r = await sb.from('auto_drafts').select(`${COLS},home_doc`).eq('id', id).maybeSingle(); fail(r.error); return r.data as unknown as Draft | null },
    async draftOfReview(review) { const r = await sb.from('auto_drafts').select(`${COLS},home_doc`).eq('home_review_id', review).limit(1).maybeSingle(); fail(r.error); return r.data as unknown as Draft | null },
    async linkDraftHome(id, review, revision, doc) { fail((await sb.rpc('auto_draft_sent', { p_id: id, p_review: review, p_revision: revision, p_doc: doc })).error) },
    async saveDraft(id, revision, doc, checks) { const r = await sb.rpc('auto_draft_save', { p_id: id, p_revision: revision, p_doc: doc, p_checks: checks }); fail(r.error); return r.data as number },
    async askTrend(day) { fail((await sb.rpc('auto_draft_ask', { p_day: day })).error) },
    async setDraft(id, to, x = {}) { fail((await sb.rpc('auto_draft_set', { p_id: id, p_to: to, p_note: x.note ?? '', p_url: x.url ?? null })).error) },
  }
}
