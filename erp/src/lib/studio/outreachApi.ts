// 섭외 통신 (DB 20261227040000_popup_outreach · 서버 함수 outreach · 화면 OutreachDesk)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import type { Answer, Ask, Stage } from '../../../supabase/functions/outreach/rules.ts'

export interface Outreach {
  popup_id: string; stage: Stage; email: string; /** 주소가 적힌 공식 쪽 */ email_url: string; asks: Ask[]; visit_on: string | null
  subject: string; body: string; image: Answer; interview: Answer; visit: Answer
  /** 그렇게 읽은 답의 문장 */ quotes: Partial<Record<Ask, string>>; credit: string; reply_from: '' | '메일' | 'DM'
  /** 사람이 볼 까닭 */ needs: string; note: string; stopped: boolean; hold_until: string | null; sent_at: string | null; replied_at: string | null
  title: string; venue: string; starts: string; ends: string; permit: string; instagram: string | null
}
export interface OutreachDesk {
  read: boolean; send: boolean; admin: boolean; /** 오늘 보낸 수 */ today: number
  last: { at?: string; error?: string; home?: number; found?: { added: number; dropped: string[] } } | null
}
export type OutreachDo = 'email' | 'dm' | 'hold' | 'again' | 'sent' | 'answer' | 'ok'
export interface OutreachApi {
  outreachDesk(): Promise<OutreachDesk | null>
  listOutreach(): Promise<Outreach[]>
  /** 관리자만 */
  switchOutreach(read: boolean, send: boolean): Promise<void>
  setOutreach(popup: string, to: OutreachDo, value?: string, ask?: Ask): Promise<void>
}

export type OutreachTab = 'todo' | 'ready' | 'wait' | 'done'
/** 사람이 볼 것 · 보낼 것 · 답 기다림 · 끝난 것 */
export const outreachTab = (o: Pick<Outreach, 'stage' | 'needs'>): OutreachTab =>
  o.needs || ['확인 필요', '주소 없음'].includes(o.stage) ? 'todo' : ['주소 찾기', '보낼 준비', '보내는 중'].includes(o.stage) ? 'ready' : o.stage === '답 기다림' ? 'wait' : 'done'
/** 먼저 끝나는 팝업부터. 끝난 것은 최근에 답한 것부터 */
export const sortOutreach = (list: Outreach[]) => [...list].sort((a, b) => (outreachTab(a) === 'done' && outreachTab(b) === 'done' ? (b.replied_at ?? '').localeCompare(a.replied_at ?? '') : 0) || a.ends.localeCompare(b.ends) || a.title.localeCompare(b.title))

const COLS = 'popup_id,stage,email,email_url,asks,visit_on,subject,body,image,interview,visit,quotes,credit,reply_from,needs,note,stopped,hold_until,sent_at,replied_at,popups!inner(starts,ends,permit,title:doc->>title,venue:doc->>venue,instagram:doc->>instagram)'
export function createSupabaseOutreachApi(sb: SupabaseClient): OutreachApi {
  const fail = (e: { message: string } | null) => { if (e) throw new ApiError(e.message) }
  return {
    async outreachDesk() { const r = await sb.rpc('outreach_desk'); fail(r.error); return r.data as OutreachDesk | null },
    async listOutreach() {
      const r = await sb.from('popup_outreach').select(COLS).is('popups.removed_at', null).order('created_at', { ascending: false }).limit(300)
      fail(r.error)
      return ((r.data ?? []) as unknown as (Outreach & { popups: Pick<Outreach, 'title' | 'venue' | 'starts' | 'ends' | 'permit' | 'instagram'> })[]).map(({ popups, ...o }) => ({ ...o, ...popups }))
    },
    async switchOutreach(read, send) { fail((await sb.rpc('outreach_switch', { p_read: read, p_send: send })).error) },
    async setOutreach(popup, to, value = '', ask) { fail((await sb.rpc('outreach_set', { p_popup: popup, p_do: to, p_value: value, p_ask: ask ?? '' })).error) },
  }
}
