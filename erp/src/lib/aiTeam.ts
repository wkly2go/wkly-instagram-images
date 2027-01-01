// 함께 묻기의 모양과 진행 글 (화면 · 시험이 같이 씀 · 2027-01-01)
import { KINDS, NAMES, privateIn, PROVIDERS, QUESTION_MAX, type Kind, type Merged, type Provider, type Turn } from '../../supabase/functions/ai-team/rules.ts'

export { KINDS, NAMES, privateIn, PROVIDERS, QUESTION_MAX }
export type { Kind, Merged, Provider, Turn }
/** 열쇠가 있는지만 안다 (값은 금고에만) */
export interface AiMember { provider: Provider; model: string; key: boolean; shared: boolean; /** 메타: 열쇠 없이 무료 몫으로 */ free: boolean; ready: boolean; use: boolean; /** Claude 는 AI 한도를 따로 따라 null */ limit: number | null; spent: number; error: string | null; set_at: string | null }
export interface AiAsk { id: string; created_at: string; kind: Kind; question: string; providers: Provider[]; status: '답하는 중' | '서로 검토 중' | '정리 중' | '완료' | '실패'; answers: Turn[]; merged: Merged | null; error: string | null; usd: number; done_at: string | null }

/** 연결이 안 된 것이 아니라 무료로 쓸 수 있는지 확인되지 않아 서버가 쉬게 한 AI (2027-01-02). 까닭은 error 에 있다 */
export const resting = (m: AiMember) => !m.ready && !!m.error

/** 가장 오래 걸려도 끝났을 때. 지나도 끝나지 않았으면 멈춘 것 */
const STUCK = 5 * 60_000
/** 멈춘 물음이 '하는 중'으로 남지 않게 */
export const settle = (a: AiAsk, now = Date.now()): AiAsk => (!a.done_at && now - Date.parse(a.created_at) > STUCK ? { ...a, status: '실패', error: a.error ?? '중간에 멈췄습니다. 다시 물어 주세요.', done_at: a.created_at } : a)
/** 지금 어디까지 왔는지 한 줄 */
export function progress(a: AiAsk): string {
  const n = a.providers.length
  if (a.status === '답하는 중') return `각자 답하는 중입니다. ${a.answers.filter(t => t.first || t.error).length}/${n}`
  if (a.status === '서로 검토 중') return `서로의 답을 검토하는 중입니다. ${a.answers.filter(t => t.second).length}/${a.answers.filter(t => t.first).length}`
  return a.status === '정리 중' ? '한 답으로 정리하는 중입니다.' : a.status
}
