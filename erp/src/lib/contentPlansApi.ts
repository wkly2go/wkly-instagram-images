// 만들 목록 저장 (DB 20261225230000_content_plans)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import { cleanPlan, planProblem, type ContentPlan, type PlanDraft, type StudioDraft } from './contentPlans'
import { addDays, todayKey } from './date'

export interface ContentPlansApi {
  contentPlans(): Promise<ContentPlan[]>
  /** id 가 없으면 새로 적음 */
  saveContentPlan(id: string | null, p: PlanDraft): Promise<void>
  studioDrafts(): Promise<StudioDraft[]>
}
const checked = (p: PlanDraft) => { const why = planProblem(p); if (why) throw new ApiError(why); return cleanPlan(p) }

export function createSupabaseContentPlansApi(sb: SupabaseClient): ContentPlansApi {
  const ok = <T,>(r: { data: unknown; error: { message: string } | null }) => { if (r.error) throw new ApiError(r.error.message); return (r.data ?? []) as T }
  return {
    async contentPlans() { return ok<ContentPlan[]>(await sb.from('content_plans').select('id,title,kind,state,due_on,due_time,due_sure,note,link').neq('state', '완료').order('created_at').limit(300)) },
    async saveContentPlan(id, p) {
      const row = checked(p)
      const saved = ok<{ id: string }[]>(id ? await sb.from('content_plans').update(row).eq('id', id).select('id') : await sb.from('content_plans').insert(row).select('id'))
      if (!saved.length) throw new ApiError('저장하지 못했습니다. 새로고침한 뒤 다시 해 주세요.')
    },
    async studioDrafts() { return ok<StudioDraft[]>(await sb.from('studio_items').select('id,title,updated_at').is('review_id', null).is('removed_at', null).eq('doc->>classic', 'true').order('updated_at', { ascending: false }).limit(30)) },
  }
}

export function createDemoContentPlansApi(): ContentPlansApi {
  const at = (n: number) => addDays(todayKey(), n)
  const base = { due_on: null, due_time: null, due_sure: false, note: '', link: '' }
  let list: ContentPlan[] = [
    { ...base, id: 'demo-cp1', title: '[예시] 트렌드 글과 캐러셀', kind: '캐러셀', state: '기획', due_on: at(1), due_time: '09:00', due_sure: true, note: '홈페이지 글과 함께' },
    { ...base, id: 'demo-cp2', title: '[예시] 성수 팝업 소개', kind: '릴스', state: '확인 대기', due_on: at(2), due_time: '12:00', due_sure: true, note: '인스타그램, 유튜브, 틱톡' },
    { ...base, id: 'demo-cp3', title: '[예시] 주간 뉴스레터 첫 호', kind: '뉴스레터', state: '확인 대기', due_on: at(13), note: '견본 완성', link: 'https://www.thewklyn.com' },
    { ...base, id: 'demo-cp4', title: '[예시] 매체에 보낼 기사', kind: '백링크 기사', state: '기획', note: '국내외 8곳' },
    { ...base, id: 'demo-cp5', title: '[예시] 작가 인터뷰 릴스', kind: '인터뷰', state: '보류', note: '답변을 기다리는 중' },
  ]
  return {
    async contentPlans() { return structuredClone(list.filter(p => p.state !== '완료')) },
    async saveContentPlan(id, p) {
      const row = checked(p)
      list = id ? list.map(x => (x.id === id ? { ...x, ...row } : x)) : [...list, { ...row, id: crypto.randomUUID() }]
    },
    async studioDrafts() { return [{ id: 'demo-interview', title: '[예시] 인터뷰 캐러셀', updated_at: new Date().toISOString() }] },
  }
}
