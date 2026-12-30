// 저절로 쓴 원고 (DB 20261226233000_auto_drafts · 서버 함수 auto-writer · 화면 DraftDesk)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import type { PostDoc, Topic } from '../../../supabase/functions/auto-writer/rules.ts'
import type { Line } from './weekPlan'

export type DraftStatus = '대기' | '쓰는 중' | '고칠 것' | '확인 대기' | '확인함' | '게시함' | '내림'
export interface Draft {
  id: string; kind: 'trend' | 'post'; day: string; line: Line; form: string; status: DraftStatus; stage: '조사' | '확인' | '쓰기' | '카드' | '끝'
  title: string; topic: Topic | null; /** post 만 */ doc: PostDoc | null; checks: string[]; note: string; error: string
  /** 트렌드 원고로 넣은 뒤의 번호 */ article_id: string | null; url: string | null; revision: number; updated_at: string
  /** 사람이 AI 에게 맡긴 때. 비어 있으면 저절로 쓴 것 */ asked_at?: string | null
}
export const ASK_WEEK = 3
export interface DraftApi {
  listDrafts(): Promise<Draft[]>
  /** 새 revision 을 돌려준다 */
  saveDraft(id: string, revision: number, doc: PostDoc, checks: string[]): Promise<number>
  /** 그날 트렌드 원고를 AI 에게 맡긴다. 15분 안에 쓰기 시작 */
  askTrend(day: string): Promise<void>
  setDraft(id: string, to: '다시 쓰기' | '확인함' | '게시함' | '내림', x?: { note?: string; url?: string }): Promise<void>
}

/** 사람이 볼 것부터. 같은 상태면 공개일이 가까운 것부터 */
export const sortDrafts = (list: Draft[]) => {
  const rank: Record<DraftStatus, number> = { '고칠 것': 0, '확인 대기': 1, 확인함: 2, '쓰는 중': 3, 대기: 4, 게시함: 5, 내림: 6 }
  return [...list].sort((a, b) => rank[a.status] - rank[b.status] || (a.status === '게시함' ? b.day.localeCompare(a.day) : a.day.localeCompare(b.day)))
}

export function createSupabaseDraftApi(sb: SupabaseClient): DraftApi {
  const fail = (e: { message: string } | null) => { if (e) throw new ApiError(e.message) }
  return {
    async listDrafts() {
      const r = await sb.from('auto_drafts').select('id,kind,day,line,form,status,stage,title,topic,doc,checks,note,error,article_id,url,revision,updated_at,asked_at').neq('status', '내림').order('day', { ascending: false }).limit(150)
      fail(r.error); return (r.data ?? []) as Draft[]
    },
    async saveDraft(id, revision, doc, checks) { const r = await sb.rpc('auto_draft_save', { p_id: id, p_revision: revision, p_doc: doc, p_checks: checks }); fail(r.error); return r.data as number },
    async askTrend(day) { fail((await sb.rpc('auto_draft_ask', { p_day: day })).error) },
    async setDraft(id, to, x = {}) { fail((await sb.rpc('auto_draft_set', { p_id: id, p_to: to, p_note: x.note ?? '', p_url: x.url ?? null })).error) },
  }
}
