// 사업계획서 (2026-12-25 대표 '회사자료실에 사업계획서 탭을만들어 … 인트라넷에서 바로 ai를 활용해서 수정가능하도록')
//  - 본문은 운영 DB 에만(저장소는 공개). 고치기 · 맡기기 · 반영은 모두 DB 함수로(권한 · 덮어쓰기 확인 · 이전 글 보관이 거기 있음)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import type { BusinessPlan, PlanRequest, PlanVersion } from './plans'

export interface PlansApi {
  listPlans(): Promise<BusinessPlan[]>
  listPlanRequests(): Promise<PlanRequest[]>
  listPlanVersions(key: string): Promise<PlanVersion[]>
  /** seen = 화면에서 본 고친 시각. 그 사이 바뀌었으면 저장하지 않음 */
  savePlan(key: string, body: string, seen: string, restore?: boolean): Promise<void>
  askPlanAgent(key: string, instruction: string): Promise<void>
  /** picked = 반영할 수정안 번호. 비면 거절 */
  decidePlanRequest(id: string, picked: number[]): Promise<void>
}

export function createSupabasePlansApi(sb: SupabaseClient): PlansApi {
  const ok = <T,>(r: { data: T; error: { message: string } | null }) => { if (r.error) throw new ApiError(r.error.message); return r.data }
  return {
    async listPlans() { return (ok(await sb.from('business_plans').select('*').order('sort')) as BusinessPlan[] | null) ?? [] },
    async listPlanRequests() { return (ok(await sb.from('business_plan_requests').select('id, plan_key, instruction, status, summary, edits, picked, requested_by, created_at, done_at, decided_at').order('created_at', { ascending: false }).limit(100)) as PlanRequest[] | null) ?? [] },
    async listPlanVersions(key) { return (ok(await sb.from('business_plan_versions').select('*').eq('plan_key', key).order('id', { ascending: false }).limit(20)) as PlanVersion[] | null) ?? [] },
    async savePlan(key, body, seen, restore = false) { ok(await sb.rpc('business_plan_save', { p_key: key, p_body: body, p_seen: seen, p_restore: restore })) },
    async askPlanAgent(key, instruction) { ok(await sb.rpc('business_plan_ask', { p_key: key, p_instruction: instruction })) },
    async decidePlanRequest(id, picked) { ok(await sb.rpc('business_plan_decide', { p_id: id, p_picked: picked })) },
  }
}

/** 체험 모드: 자료 없음. 화면 확인은 개발 서버 VITE_COMPANY_HARNESS=1 (지어낸 [시험] 자료 · 배포 묶음에는 없음) */
export function createDemoPlansApi(): PlansApi {
  const none = async (): Promise<never> => { throw new ApiError('사업계획서는 운영 계정에서만 고칠 수 있습니다.') }
  const empty: PlansApi = { listPlans: async () => [], listPlanRequests: async () => [], listPlanVersions: async () => [], savePlan: none, askPlanAgent: none, decidePlanRequest: none }
  if (!(import.meta.env?.DEV && import.meta.env?.VITE_COMPANY_HARNESS === '1')) return empty
  const at = '2026-12-25T05:00:00Z'
  const goal = '## 목표\n\n| 지표 | 지금 | 6월 말 | 12월 말 |\n| --- | --- | --- | --- |\n| 게시물당 조회 | [실적] 800회 | [제안] 3,000회 | [목표] 10,000회 |\n| 월 문의 | [실적] 6건 | [제안] 20건 | [목표] 30건 |\n\n- 어떤 기사든 결론은 공간 소개로 끝낸다.'
  const body = `[시험] 매거진이 공간을 소개하는 글로 문의를 만드는 해로 잡는다.\n\n${goal}\n\n## 1분기 할 일\n\n1. 1월 둘째 주까지 게시물 형식 세 가지를 정한다.\n2. 매주 월요일 지난주 조회와 저장을 보고 형식을 하나 바꾼다.\n\n## 위험과 대응\n\n- 소재가 모자라면 대관공간 기사로 채운다.`
  const plan = (key: string, title: string, team: string, agent_name: string, sort: number, admin_only = false): BusinessPlan => ({ key, title, team, company: '더위클리', summary: '[시험] 한 줄 요약이 들어갑니다. 이 계획에서 가장 먼저 할 일을 적습니다.', body, admin_only, agent_code: 'X', agent_name, model: 'claude-opus-5-6', sort, updated_by: null, updated_via: '직접', updated_at: at })
  const plans = [plan('hq', '경영총괄 사업계획', '경영총괄', '경영 브리핑 AI', 1, true), plan('invest', '투자유치 사업계획', '경영총괄', '투자유치 전문 AI', 2, true), plan('ads', '광고 유치와 팝업 · 행사 수주 마케팅 사업계획', '마케팅', '광고 자동화 AI', 3), plan('magazine', '매거진 활성화 사업계획', '매거진', '트렌드 리서치 AI', 4), plan('design', '디자인 · 설계 능력 향상 사업계획', '디자인', '인테리어 리서치 AI', 5)]
  let requests: PlanRequest[] = [{ id: 'r1', plan_key: 'magazine', instruction: '최신 숫자로 점검', status: '제안', summary: '[시험] 문의 수를 12월 25일 값으로 맞추고 2분기 확인일을 더했습니다.', picked: [], requested_by: null, created_at: at, done_at: at, decided_at: null, edits: [
    { op: 'replace', heading: '목표', before: goal, after: goal.replace('[실적] 6건', '[실적] 8건(12/25)'), reason: '인트라넷 문의함의 12월 값이 바뀌었습니다.' },
    { op: 'add', heading: '2분기 확인', before: '', after: '## 2분기 확인\n\n- 4월 첫째 주에 형식별 조회를 견주어 남길 것을 정한다.', reason: '1분기 뒤에 확인할 날이 없었습니다.' }] }]
  return {
    listPlans: async () => plans.map(p => ({ ...p })), listPlanRequests: async () => requests,
    listPlanVersions: async key => [{ id: 1, plan_key: key, body: body.replace('30건', '25건'), updated_by: null, updated_via: '직접', updated_at: '2026-12-24T05:00:00Z' }],
    async savePlan(key, b) { const p = plans.find(x => x.key === key)!; p.body = b; p.updated_at = new Date().toISOString() },
    async askPlanAgent(key, instruction) { requests = [{ id: String(Date.now()), plan_key: key, instruction, status: '작성 중', summary: '', edits: [], picked: [], requested_by: null, created_at: new Date().toISOString(), done_at: null, decided_at: null }, ...requests] },
    async decidePlanRequest(id, picked) { requests = requests.map(r => r.id === id ? { ...r, status: picked.length ? '반영' : '거절', picked, decided_at: at } : r) },
  }
}
