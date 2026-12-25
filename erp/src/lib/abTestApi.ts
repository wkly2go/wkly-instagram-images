// A/B 테스트 저장 (DB 20261225150000_ab_tests)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './api'
import { addDays, todayKey } from './date'
import type { AbDraft, AbTest, AbWinner } from './abTest'

export interface AbTestApi {
  abTests(): Promise<AbTest[]>
  abTestStart(t: AbDraft): Promise<void>
  /** 결과를 정함. rule 이면 배운 것을 대시보드 '개선할 것'에 제안으로 올림(적용은 거기서 사람이) */
  abTestDecide(id: string, winner: AbWinner, learned: string, rule: boolean): Promise<void>
  abTestDrop(id: string): Promise<void>
}

export function createSupabaseAbTestApi(sb: SupabaseClient): AbTestApi {
  const ok = <T,>(r: { data: unknown; error: { message: string } | null }) => { if (r.error) throw new ApiError(r.error.message); return (r.data ?? []) as T }
  return {
    async abTests() { return ok<AbTest[]>(await sb.from('ab_tests').select('id,title,what,kind,metric,a,b,start_on,end_on,status,winner,learned,decided_at,decider:profiles!decided_by(name)').neq('status', '그만둠').order('created_at', { ascending: false }).limit(100)) },
    async abTestStart(t) { ok(await sb.rpc('ab_test_start', { p: t })) },
    async abTestDecide(id, winner, learned, rule) { ok(await sb.rpc('ab_test_decide', { p_id: id, p_winner: winner, p_learned: learned, p_rule: rule })) },
    async abTestDrop(id) { ok(await sb.rpc('ab_test_drop', { p_id: id })) },
  }
}

export function createDemoAbTestApi(): AbTestApi {
  const base = { start_on: addDays(todayKey(), -10), end_on: addDays(todayKey(), 4), status: '진행' as const, winner: null, learned: '', decided_at: null, decider: null }
  const ig = (n: string) => `instagram:${n}`
  let list: AbTest[] = [
    { ...base, start_on: addDays(todayKey(), -14), id: 'demo-ab1', title: '[예시] 검색 광고 문구', what: '인테리어를 앞세운 문구와 팝업을 앞세운 문구', kind: '광고', metric: '클릭률', a: { label: '인테리어', refs: ['Google|인테리어'] }, b: { label: '팝업', refs: ['Google|팝업'] } },
    { ...base, id: 'demo-ab2', title: '[예시] 인터뷰 제목', what: '브랜드 이름으로 시작하는 제목과 질문으로 시작하는 제목', kind: '게시물', metric: '조회', a: { label: '브랜드 이름', refs: [ig('DEMO0011'), ig('DEMO0012')] }, b: { label: '질문', refs: [ig('DEMO0013'), ig('DEMO0014')] } },
    { ...base, id: 'demo-ab0', title: '[예시] 첫 화면 글', what: '장소 이름과 숫자', kind: '게시물', metric: '저장률', a: { label: '장소 이름', refs: [ig('DEMO0015')] }, b: { label: '숫자', refs: [ig('DEMO0020')] }, status: '끝', winner: 'A', learned: '[예시] 첫 화면에는 장소 이름을 먼저 씁니다.', decided_at: new Date().toISOString(), decider: { name: '대표' } },
  ]
  return {
    async abTests() { return structuredClone(list) },
    async abTestStart(t) { list = [{ ...structuredClone(t), id: crypto.randomUUID(), status: '진행', winner: null, learned: '', decided_at: null, decider: null }, ...list] },
    async abTestDecide(id, winner, learned) { list = list.map(t => (t.id === id ? { ...t, status: '끝', winner, learned, decided_at: new Date().toISOString(), decider: { name: '대표' } } : t)) },
    async abTestDrop(id) { list = list.filter(t => t.id !== id) },
  }
}
