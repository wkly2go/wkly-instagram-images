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
    media: [{ name: '더위클리 · 메타', amount: 800000, note: '대관 공간 사진 소재' }, { name: '더위클리 · 네이버 검색', amount: 500000, note: '지금 켜져 있는 광고 포함' }, { name: '아트리어 · 구글 검색(인테리어)', amount: 500000, note: '매장, 상가, 쇼룸 인테리어' }, { name: '예비', amount: 200000, note: '성과가 나온 광고에 먼저' }],
    goal: '[예시] 팝업 문의', success: '[예시] 문의가 6건 이상이면 계속합니다.\n3~5건이면 잘된 매체만 남깁니다.\n0~2건이면 멈춥니다.', creative_rules: '[예시] 직접 촬영한 사진과 확인된 실적만 씁니다. 방문객 얼굴은 가립니다.', stop_rules: '[예시] 쓴 돈이 총액에 닿기 전에 모두 끕니다.\n하루 130,000에 닿으면 그날은 끕니다.', tests: [{ name: '[예시] 첫 문구', what: '질문으로 시작하는 문구와 장소 이름으로 시작하는 문구', judge: '누른 비율이 높은 쪽', days: 7 }, { name: '[예시] 도착 화면', what: '공간 소개 화면과 문의 화면', judge: '문의 화면까지 간 비율', days: 14 }], body: '[예시] 모든 금액은 카드로 나가는 부가세 포함 금액입니다.', samples: [],
    status: '승인 대기', created_at: new Date().toISOString(), decided_at: null, decide_note: '', stopped_at: null, decider: null, stopper: null,
  }
  return {
    async adPlans() { return [structuredClone(plan)] },
    async adPlanDecide(_p, approve, note) { plan = { ...plan, status: approve ? '승인' : '반려', decided_at: new Date().toISOString(), decide_note: note, decider: { name: '대표' } } },
    async adPlanStop() { plan = { ...plan, status: '멈춤', stopped_at: new Date().toISOString(), stopper: { name: '대표' } } },
  }
}
