// 댓글 자동 답글 통신 (DB 20261225150000_comment_reply · 20261225200000_comment_manage · 서버 함수 comment-reply)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'

export type CommentStatus = '새 댓글' | '답글 준비' | '사람 확인' | '숨김 권함' | '보내는 중' | '답함' | '숨김' | '넘어감' | '실패' | '확인 필요'
export interface PostComment {
  id: string; platform: 'instagram' | 'youtube'; post_url: string; post_text: string; author: string; body: string; commented_at: string
  status: CommentStatus; reason: string; reply: string; error: string | null; /** 없으면 자동 */ sent_by: string | null; sent_at: string | null; hidden_by: string | null; hidden_at: string | null
  /** 답글을 단 뒤에도 사람이 챙길 까닭. 확인하면 cared_at 이 찬다 */ care: string; cared_at: string | null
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
  /** 답글 뒤에 챙길 것을 확인했다고 적는다 */
  caredComment(id: string): Promise<void>
  /** 매체에서 가리거나 다시 보이게 한다. 지우지 않는다 */
  hideComment(id: string, hide: boolean): Promise<void>
  /** 관리자만 · 구글 로그인 창에서 받은 1회용 코드 */
  connectYoutubeComments(code: string): Promise<void>
}

/** 이보다 오래된 댓글에는 저절로 답하지 않는다 (서버 rules.ts FRESH_MS 와 같게) */
export const COMMENT_FRESH_MS = 14 * 86_400_000
export type CommentTab = 'todo' | 'done' | 'hidden' | 'skip'
/** 답했어도 사람이 챙길 것이 남았는지 */
export const needsCare = (c: PostComment) => c.status === '답함' && !!c.care && !c.cared_at
export const commentTab = (c: PostComment): CommentTab => (needsCare(c) ? 'todo' : c.status === '답함' ? 'done' : c.status === '숨김' ? 'hidden' : c.status === '넘어감' ? 'skip' : 'todo')
/** 사람이 볼 것이 먼저, 그 안에서는 새것부터 */
export const sortComments = (list: PostComment[]) => {
  const rank = (c: PostComment) => (['사람 확인', '숨김 권함', '실패', '확인 필요'].includes(c.status) || needsCare(c) ? 0 : 1)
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
      const r = await sb.from('comment_replies').select('id,platform,post_url,post_text,author,body,commented_at,status,reason,reply,error,sent_by,sent_at,hidden_by,hidden_at,care,cared_at').order('commented_at', { ascending: false }).limit(300)
      fail(r.error)
      return (r.data ?? []) as PostComment[]
    },
    async switchCommentReply(on) { fail((await sb.rpc('comment_reply_switch', { p_on: on })).error) },
    async checkComments() { await call({ action: 'check' }) },
    async sendComment(id, text) { await call({ action: 'send', id, text }) },
    async skipComment(id) { fail((await sb.rpc('comment_reply_skip', { p_id: id })).error) },
    async caredComment(id) { fail((await sb.rpc('comment_reply_cared', { p_id: id })).error) },
    async hideComment(id, hide) { await call({ action: 'hide', id, hide }) },
    async connectYoutubeComments(code) { await call({ action: 'connect', code }) },
  }
}

/** 체험 모드 — 아무 데도 답글을 달지 않는다 */
export function createDemoCommentApi(): CommentApi {
  const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()
  const state: CommentDeskState = { on: true, instagram: true, youtube: true, info: { ran_at: ago(0.1), instagram: { ok: true }, youtube: { ok: true }, ai: null } }
  const row = (id: string, x: Partial<PostComment>): PostComment => ({ id, platform: 'instagram', post_url: 'https://www.instagram.com/theweekly_magazine/', post_text: '[예시] 성수 팝업 소개', author: 'example_user', body: '', commented_at: ago(2), status: '답글 준비', reason: '', reply: '', error: null, sent_by: null, sent_at: null, hidden_by: null, hidden_at: null, care: '', cared_at: null, ...x })
  const rows: PostComment[] = [
    row('c1', { body: '여기 대관 비용이 얼마예요?', author: 'example_brand', status: '답함', reply: '관심 고마워요. 대관 비용은 더위클리 홈페이지의 문의에 남겨 주시면 담당자가 확인해요.', care: '대관 비용 문의입니다.', sent_at: ago(0.8), commented_at: ago(1) }),
    row('c2', { body: '크리스마스 당일에도 열어요?', author: 'example_mina', status: '답함', reply: '크리스마스 당일 운영은 아직 확인된 안내를 찾지 못했어요. 브랜드 공식 계정을 한번 봐 주세요.', care: '크리스마스 당일에 여는지 찾지 못했습니다.', reason: '정해 둔 글로 답함: 자료에 없는 물음', sent_at: ago(4), commented_at: ago(5) }),
    row('c8', { body: '사진이랑 너무 달라서 실망했어요', author: 'example_sad', status: '답함', reply: '기대와 달라 아쉬우셨겠어요. 적어 주신 내용은 담당자에게 전달했어요.', care: '사진과 다르다는 불만입니다.', sent_at: ago(6), commented_at: ago(7) }),
    row('c3', { body: '와 트리 진짜 예쁘다 이번 주말에 가야지 🎄', author: 'example_day', reply: '주말 나들이로 딱이에요. 트리 앞에서 사진도 꼭 남겨 보세요 🎄', reason: '방문하고 싶다는 말' }),
    row('c4', { body: '언제까지 해요?', author: 'example_jun', post_text: '[예시] 연남 겨울 팝업, 12월 31일까지', reply: '12월 31일까지 열려요.', reason: '우리 자료로 답함: 기간', commented_at: ago(3) }),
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
    async caredComment(id) { find(id).cared_at = new Date().toISOString() },
    async hideComment(id, hide) { Object.assign(find(id), hide ? { status: '숨김', hidden_at: new Date().toISOString() } : { status: '사람 확인', reason: '숨겼다가 다시 보이게 했습니다.', hidden_at: null }) },
    async connectYoutubeComments() { state.youtube = true; if (state.info) state.info.youtube = { ok: true } },
  }
}
