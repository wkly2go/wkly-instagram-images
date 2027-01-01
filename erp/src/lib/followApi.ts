// 견적 · 문의 · 마감 · 준공 사진을 다음 일로 잇는 통신 (2026-12-31 · 20261231239000_quote_closeout.sql · 20261231240000_inquiry_reply.sql) — 그 화면이 처음 부를 때 불러옴
import type { SupabaseClient } from '@supabase/supabase-js'

/** 마지막으로 보낸 견적서 · 제안서와 답 */
export interface QuoteFollow { kind: '견적서' | '제안서'; sent_at: string; last_at: string; mail_id: string | null; who: string | null; answered: boolean }
export type DealResult = '수주' | '실주'
/** 마감 확인에 쓰는 사실 (드라이브 · 제출 자료 · 도면 핀 · 협업방) */
export interface CloseFacts { photos: number; site: number; contract: boolean; pins: number; rooms: { id: string; title: string }[] }
/** 준공 사진이 있는 끝난 현장 (포트폴리오 창) */
export interface DoneSite { id: string; name: string; category: string | null; scope: string | null; start: string | null; end: string | null; place: string | null; photos: number; folder: string | null }
/** 답장을 쓰는 데 필요한 문의 내용 */
export interface InquiryBrief {
  id: string; site: 'TW' | 'AR'; brand: string | null; email: string | null; person: string | null; category: string | null; detail: string | null
  /** 문의 양식 칸 가운데 답장에 쓰는 것만 (문의 유형 · 공간 유형 · 희망 시기 · 운영 기간 · 장소) */
  fields: Record<string, string>
  submitted_at: string | null; project_id: string | null; project_name: string | null
  state: '미응대' | '우리 답 필요' | '회신 대기' | null; last_out_at: string | null
  /** 같은 대화로 이어 답할 메일 (없으면 새 메일) */
  reply_mail: string | null
}

export interface FollowApi {
  projectQuoteFollow(projectId: string): Promise<QuoteFollow | null>
  /** 수주 · 실주와 이유 — 상태도 진행 · NIC 로 바뀜 */
  saveDeal(projectId: string, result: DealResult, reason: string | null, note: string | null): Promise<void>
  inquiryBrief(id: string): Promise<InquiryBrief>
  /** 문의를 프로젝트로 (이미 있으면 그 프로젝트) — 거래처와 담당자까지 이음 */
  inquiryProject(id: string): Promise<string>
  closeoutFacts(projectId: string): Promise<CloseFacts>
  doneSites(): Promise<DoneSite[]>
  skipDoneSite(projectId: string, on: boolean): Promise<void>
}

export function createSupabaseFollowApi(sb: SupabaseClient): FollowApi {
  const call = async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
    const { data, error } = await sb.rpc(fn, args)
    if (error) throw new Error(error.message)
    return data as T
  }
  return {
    projectQuoteFollow: id => call('project_quote_follow', { p_project: id }),
    saveDeal: (id, result, reason, note) => call('project_deal_save', { p_project: id, p_result: result, p_reason: reason, p_note: note }),
    inquiryBrief: id => call('inquiry_brief', { p_inquiry: id }),
    inquiryProject: id => call('inquiry_project', { p_inquiry: id }),
    closeoutFacts: id => call('project_closeout_facts', { p_project: id }),
    doneSites: () => call('portfolio_done_sites'),
    skipDoneSite: (id, on) => call('portfolio_site_skip', { p_project: id, p_on: on }),
  }
}
