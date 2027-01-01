// 섭외 통신 (DB 20261227060000_popup_outreach · 서버 함수 outreach · 화면 OutreachDesk)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import type { Answer, Ask, Pick as Talk, Stage } from '../../../supabase/functions/outreach/rules.ts'

export interface Outreach {
  popup_id: string; stage: Stage; email: string; /** 주소가 적힌 공식 쪽 */ email_url: string; asks: Ask[]; visit_on: string | null
  subject: string; body: string; image: Answer; interview: Answer; visit: Answer
  /** 그렇게 읽은 답의 문장 */ quotes: Partial<Record<Ask, string>>; credit: string; reply_from: '' | '메일' | 'DM'
  /** 사람이 볼 까닭 */ needs: string; note: string; stopped: boolean; hold_until: string | null; /** 이날 팝업순례가 올라간 뒤에 글을 씀 */ after_on: string | null; /** '배포하기'를 누른 뒤 나갈 때 */ send_at: string | null; sent_at: string | null; replied_at: string | null
  title: string; venue: string; starts: string; ends: string; permit: string; instagram: string | null; /** 인터뷰를 물을 곳인지와 검색량 차례 */ pick: Talk | null; /** 사람이 보류를 풀어 직접 고른 곳 */ by_hand: boolean; /** 이미 올린 팝업순례 주소 */ tour: string | null
}
export interface OutreachDesk {
  read: boolean; admin: boolean; /** 배포할 수 있는 검수자 */ can: boolean; /** 지금 누르면 나갈 때 */ next: string; /** 오늘 보낸 수 */ today: number
  last: { at?: string; error?: string; home?: number; found?: { added: number; dropped: string[] } } | null
}
export type PermitMail = Pick<Outreach, 'popup_id' | 'stage' | 'email' | 'stopped' | 'after_on' | 'send_at' | 'sent_at' | 'replied_at'>
export type OutreachDo = 'email' | 'dm' | 'back' | 'hold' | 'again' | 'sent' | 'answer' | 'ok'
export interface OutreachApi {
  outreachDesk(): Promise<OutreachDesk | null>
  listOutreach(): Promise<Outreach[]>
  /** 관리자만 */
  switchOutreach(read: boolean): Promise<void>
  /** 검수자만. 누를 때만 AI 로 웹에서 새 팝업을 찾는다(10분에 한 번) */
  findPopups(): Promise<void>
  /** 검수자만. 본 그대로일 때만 받는다 */
  approveOutreach(seen: Pick<Outreach, 'popup_id' | 'email' | 'subject' | 'body'>[]): Promise<{ n: number; at: string }>
  setOutreach(popup: string, to: OutreachDo, value?: string, ask?: Ask): Promise<void>
  /** 팝업 스케줄 '허락하기'의 지금 상태 */
  permitMails(): Promise<PermitMail[]>
  /** 검수자만. 본 글 그대로 평일 10시에 나감. 나갈 때를 돌려줌 */
  sendPermitMail(popup: string, email: string, subject: string, body: string): Promise<string>
}

export type OutreachTab = 'todo' | 'ready' | 'wait' | 'done'
/** 사람이 볼 것 · 보낼 것 · 답 기다림 · 끝난 것 */
export const outreachTab = (o: Pick<Outreach, 'stage' | 'needs'>): OutreachTab =>
  o.needs || ['확인 필요', '주소 없음'].includes(o.stage) ? 'todo' : ['주소 찾기', '보낼 준비', '보낼 차례', '보내는 중'].includes(o.stage) ? 'ready' : o.stage === '답 기다림' ? 'wait' : 'done'
/** 먼저 끝나는 팝업부터. 끝난 것은 최근에 답한 것부터 */
export const sortOutreach = (list: Outreach[]) => [...list].sort((a, b) => (outreachTab(a) === 'done' && outreachTab(b) === 'done' ? (b.replied_at ?? '').localeCompare(a.replied_at ?? '') : 0) || a.ends.localeCompare(b.ends) || a.title.localeCompare(b.title))

/** 배포할 수 있는 것: 글을 다 썼고 아직 확인하지 않은 메일 */
export const canSend = (o: Pick<Outreach, 'stage' | 'subject' | 'email' | 'stopped'>) => o.stage === '보낼 준비' && !!o.subject && !!o.email && !o.stopped

/** 순례에 올렸거나 곧 올릴 곳, 이미 요청한 곳, 사람이 고른 곳만 보인다. 나머지는 순례에 오를 때까지 요청하지 않는다 */
export const inTour = (o: Pick<Outreach, 'stage' | 'tour' | 'after_on' | 'by_hand' | 'sent_at' | 'permit'>) => !!(o.tour || o.after_on || o.by_hand || o.sent_at) || o.permit !== '요청 전' || !['주소 찾기', '보낼 준비', '주소 없음'].includes(o.stage)

const COLS = 'popup_id,stage,email,email_url,asks,visit_on,subject,body,image,interview,visit,quotes,credit,reply_from,needs,note,stopped,hold_until,after_on,pick,by_hand,send_at,sent_at,replied_at,popups!inner(starts,ends,permit,title:doc->>title,venue:doc->>venue,instagram:doc->>instagram,tour:links->>tour)'
export function createSupabaseOutreachApi(sb: SupabaseClient): OutreachApi {
  const fail = (e: { message: string } | null) => { if (e) throw new ApiError(e.message) }
  return {
    async outreachDesk() { const r = await sb.rpc('outreach_desk'); fail(r.error); return r.data as OutreachDesk | null },
    async listOutreach() {
      const r = await sb.from('popup_outreach').select(COLS).is('popups.removed_at', null).order('created_at', { ascending: false }).limit(300)
      fail(r.error)
      return ((r.data ?? []) as unknown as (Outreach & { popups: Pick<Outreach, 'title' | 'venue' | 'starts' | 'ends' | 'permit' | 'instagram' | 'tour'> })[]).map(({ popups, ...o }) => ({ ...o, ...popups })).filter(inTour)
    },
    async switchOutreach(read) { fail((await sb.rpc('outreach_switch', { p_read: read })).error) },
    async findPopups() { fail((await sb.rpc('outreach_find')).error) },
    async approveOutreach(seen) { const r = await sb.rpc('outreach_approve', { p_seen: seen.map(({ popup_id, email, subject, body }) => ({ popup_id, email, subject, body })) }); fail(r.error); return r.data as { n: number; at: string } },
    async setOutreach(popup, to, value = '', ask) { fail((await sb.rpc('outreach_set', { p_popup: popup, p_do: to, p_value: value, p_ask: ask ?? '' })).error) },
    async permitMails() { const r = await sb.from('popup_outreach').select('popup_id,stage,email,stopped,after_on,send_at,sent_at,replied_at').order('created_at', { ascending: false }).limit(1000); fail(r.error); return (r.data ?? []) as PermitMail[] },
    async sendPermitMail(popup, email, subject, body) { const r = await sb.rpc('popup_permit_mail', { p_popup: popup, p_email: email, p_subject: subject, p_body: body }); fail(r.error); return r.data as string },
  }
}
