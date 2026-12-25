// 광고 집행안 승인 · 멈추기 (DB 20261225060000_ad_plans · 2026-12-25 대표 '승인과 보고는 인트라넷으로 할 수 있도록 만들어')
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import { addDays, todayKey } from './date'

export type AdPlanStatus = '승인 대기' | '승인' | '반려' | '멈춤' | '바뀜'
export interface AdPlan {
  id: string; title: string; total: number; vat: string; start_on: string; end_on: string
  media: { name: string; amount: number; note?: string }[]
  goal: string; success: string; creative_rules: string; stop_rules: string; tests: { name: string; what: string; judge: string; days: number }[]; body: string
  samples: { url: string; label: string }[]
  status: AdPlanStatus; created_at: string; decided_at: string | null; decide_note: string; stopped_at: string | null
  decider: { name: string } | null; stopper: { name: string } | null
}
export interface AdPlanApi {
  adPlans(): Promise<AdPlan[]>
  /** 화면에서 본 총액과 기간을 함께 보내 서버가 대조 */
  adPlanDecide(p: AdPlan, approve: boolean, note: string): Promise<void>
  adPlanStop(id: string): Promise<void>
}

export function createSupabaseAdPlanApi(sb: SupabaseClient): AdPlanApi {
  const ok = <T,>(r: { data: unknown; error: { message: string } | null }) => { if (r.error) throw new ApiError(r.error.message); return (r.data ?? []) as T }
  return {
    async adPlans() { return ok<AdPlan[]>(await sb.from('ad_plans').select('id,title,total,vat,start_on,end_on,media,goal,success,creative_rules,stop_rules,tests,body,samples,status,created_at,decided_at,decide_note,stopped_at,decider:profiles!decided_by(name),stopper:profiles!stopped_by(name)').neq('status', '바뀜').order('created_at', { ascending: false }).limit(12)) },
    async adPlanDecide(p, approve, note) { ok(await sb.rpc('ad_plan_decide', { p_id: p.id, p_approve: approve, p_total: p.total, p_start: p.start_on, p_end: p.end_on, p_note: note })) },
    async adPlanStop(id) { ok(await sb.rpc('ad_plan_stop', { p_id: id })) },
  }
}

export function createDemoAdPlanApi(): AdPlanApi {
  const start = addDays(todayKey(), 3)
  let plan: AdPlan = {
    id: 'demo-plan', title: '[예시] 한 달 자동 광고 시험', total: 2000000, vat: '부가세 포함', start_on: start, end_on: addDays(start, 29),
    media: [{ name: '메타', amount: 1000000, note: '인스타그램 릴스와 피드' }, { name: '네이버 검색', amount: 600000, note: '지금 켜져 있는 광고 포함' }, { name: '구글 검색', amount: 400000 }],
    goal: '[예시] 팝업 문의', success: '[예시] 문의 한 건에 드는 광고비가 지난달보다 낮으면 계속합니다.', creative_rules: '[예시] 직접 촬영한 사진과 확인된 실적만 씁니다. 방문객 얼굴은 가립니다.', stop_rules: '[예시] 문의 없이 100,000을 쓴 소재는 멈춥니다.', tests: [{ name: '[예시] 첫 문구', what: '질문으로 시작하는 문구와 장소 이름으로 시작하는 문구', judge: '누른 비율이 높은 쪽', days: 7 }], body: '', samples: [],
    status: '승인 대기', created_at: new Date().toISOString(), decided_at: null, decide_note: '', stopped_at: null, decider: null, stopper: null,
  }
  return {
    async adPlans() { return [structuredClone(plan)] },
    async adPlanDecide(_p, approve, note) { plan = { ...plan, status: approve ? '승인' : '반려', decided_at: new Date().toISOString(), decide_note: note, decider: { name: '대표' } } },
    async adPlanStop() { plan = { ...plan, status: '멈춤', stopped_at: new Date().toISOString(), stopper: { name: '대표' } } },
  }
}
