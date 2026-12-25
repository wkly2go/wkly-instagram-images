// 댓글 자동 답글 통신 (DB 20261225150000_comment_reply · 20261225200000_comment_manage · 서버 함수 comment-reply)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'

export type CommentStatus = '새 댓글' | '답글 준비' | '사람 확인' | '숨김 권함' | '보내는 중' | '답함' | '숨김' | '넘어감' | '실패' | '확인 필요'
export interface PostComment {
  id: string; platform: 'instagram' | 'youtube'; post_url: string; post_text: string; author: string; body: string; commented_at: string
  status: CommentStatus; reason: string; reply: string; error: string | null; /** 없으면 자동 */ sent_by: string | null; sent_at: string | null; hidden_by: string | null; hidden_at: string | null
}
interface ChannelInfo { ok: boolean; error?: string }
export interface CommentDeskState { on: boolean; instagram: boolean; youtube: boolean; info: { ran_at: string; instagram?: ChannelInfo; youtube?: ChannelInfo; ai?: string | null } | null }
export interface CommentApi {
  commentDesk(): Promise<CommentDeskState | null>
  listComments(): Promise<PostComment[]>
  /** 관리자만 */
  switchCommentReply(on: boolean): Promise<void>
  /** 지금 읽기. 자동 답글이 꺼져 있으면 답글을 준비만 한다 */
  checkComments(): Promise<void>
  sendComment(id: string, text: string): Promise<void>
  skipComment(id: string): Promise<void>
  /** 매체에서 가리거나 다시 보이게 한다. 지우지 않는다 */
  hideComment(id: string, hide: boolean): Promise<void>
  /** 관리자만 · 구글 로그인 창에서 받은 1회용 코드 */
  connectYoutubeComments(code: string): Promise<void>
}

/** 이보다 오래된 댓글에는 저절로 답하지 않는다 (서버 rules.ts FRESH_MS 와 같게) */
export const COMMENT_FRESH_MS = 3 * 86_400_000
export type CommentTab = 'todo' | 'done' | 'hidden' | 'skip'
export const commentTab = (s: CommentStatus): CommentTab => (s === '답함' ? 'done' : s === '숨김' ? 'hidden' : s === '넘어감' ? 'skip' : 'todo')
/** 사람이 볼 것이 먼저, 그 안에서는 새것부터 */
export const sortComments = (list: PostComment[]) => {
  const rank = (c: PostComment) => (['사람 확인', '숨김 권함', '실패', '확인 필요'].includes(c.status) ? 0 : 1)
  return [...list].sort((a, b) => rank(a) - rank(b) || b.commented_at.localeCompare(a.commented_at))
}

export function createSupabaseCommentApi(sb: SupabaseClient): CommentApi {
  const fail = (e: { message: string } | null) => { if (e) throw new ApiError(e.message) }
  const call = async (body: Record<string, unknown>) => {
    const { error } = await sb.functions.invoke('comment-reply', { body })
    if (!error) return
    const said = await (error as { context?: Response }).context?.json?.().catch(() => null) as { error?: string } | null | undefined
    throw new ApiError(said?.error ?? '연결하지 못했습니다. 잠시 뒤 다시 해 주세요.')
  }
  return {
    async commentDesk() { const r = await sb.rpc('comment_desk'); fail(r.error); return r.data as CommentDeskState | null },
    async listComments() {
      const r = await sb.from('comment_replies').select('id,platform,post_url,post_text,author,body,commented_at,status,reason,reply,error,sent_by,sent_at,hidden_by,hidden_at').order('commented_at', { ascending: false }).limit(300)
      fail(r.error)
      return (r.data ?? []) as PostComment[]
    },
    async switchCommentReply(on) { fail((await sb.rpc('comment_reply_switch', { p_on: on })).error) },
    async checkComments() { await call({ action: 'check' }) },
    async sendComment(id, text) { await call({ action: 'send', id, text }) },
    async skipComment(id) { fail((await sb.rpc('comment_reply_skip', { p_id: id })).error) },
    async hideComment(id, hide) { await call({ action: 'hide', id, hide }) },
    async connectYoutubeComments(code) { await call({ action: 'connect', code }) },
  }
}

/** 체험 모드 — 아무 데도 답글을 달지 않는다 */
export function createDemoCommentApi(): CommentApi {
  const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()
  const state: CommentDeskState = { on: false, instagram: true, youtube: false, info: { ran_at: ago(0.1), instagram: { ok: true }, youtube: { ok: false, error: '아직 연결하지 않았습니다.' }, ai: null } }
  const row = (id: string, x: Partial<PostComment>): PostComment => ({ id, platform: 'instagram', post_url: 'https://www.instagram.com/theweekly_magazine/', post_text: '[예시] 성수 팝업 소개', author: 'example_user', body: '', commented_at: ago(2), status: '답글 준비', reason: '', reply: '', error: null, sent_by: null, sent_at: null, hidden_by: null, hidden_at: null, ...x })
  const rows: PostComment[] = [
    row('c1', { body: '여기 대관 비용이 얼마예요?', author: 'example_brand', status: '사람 확인', reason: '가격, 대관, 제휴 같은 문의입니다.', commented_at: ago(1) }),
    row('c2', { body: '크리스마스 당일에도 열어요?', author: 'example_mina', status: '사람 확인', reason: '게시물에 크리스마스 당일 운영 여부가 없습니다.', commented_at: ago(5) }),
    row('c3', { body: '와 트리 진짜 예쁘다 이번 주말에 가야지 🎄', author: 'example_day', reply: '주말 나들이로 딱이에요. 트리 앞에서 사진도 꼭 남겨 보세요 🎄', reason: '방문하고 싶다는 말' }),
    row('c4', { body: '언제까지 해요?', author: 'example_jun', post_text: '[예시] 연남 겨울 팝업, 12월 31일까지', reply: '12월 31일까지 열려요.', reason: '게시물에 답이 있는 질문', commented_at: ago(3) }),
    row('c5', { body: '어제 다녀왔는데 2층이 제일 좋았어요', author: 'example_walk', status: '답함', reply: '2층까지 꼼꼼히 보셨네요. 다녀온 이야기 남겨 주셔서 반가워요!', sent_at: ago(20), commented_at: ago(21) }),
    row('c7', { body: '[예시] 욕설이 섞인 글', author: 'example_bad', platform: 'youtube', post_url: 'https://www.youtube.com/@theweekly_magazine', status: '숨김 권함', reason: '욕설이 들어 있습니다.', commented_at: ago(4) }),
    row('c6', { body: '맞팔해요~', author: 'example_follow', status: '넘어감', reason: '맞팔 요청입니다.', commented_at: ago(26) }),
  ]
  const find = (id: string) => { const r = rows.find(x => x.id === id); if (!r) throw new ApiError('이미 처리한 댓글입니다.'); return r }
  return {
    async commentDesk() { return structuredClone(state) },
    async listComments() { return structuredClone(rows) },
    async switchCommentReply(on) { state.on = on },
    async checkComments() { if (state.info) state.info.ran_at = new Date().toISOString() },
    async sendComment(id, text) { Object.assign(find(id), { status: '답함', reply: text.trim(), sent_at: new Date().toISOString() }) },
    async skipComment(id) { Object.assign(find(id), { status: '넘어감', reason: '사람이 넘김' }) },
    async hideComment(id, hide) { Object.assign(find(id), hide ? { status: '숨김', hidden_at: new Date().toISOString() } : { status: '사람 확인', reason: '숨겼다가 다시 보이게 했습니다.', hidden_at: null }) },
    async connectYoutubeComments() { state.youtube = true; if (state.info) state.info.youtube = { ok: true } },
  }
}
