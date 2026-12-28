// 이번 달 AI 몫 (2026-12-27 대표 지시 '클로드 콘솔의 사용을 월 한도에 맞출 수 있게') — 계산과 멈춤은 DB(20261227150000 ai_budget_now), 여기는 보이는 말만
interface BudgetGroup { key: string; share: number; spent: number; calls: number; ok: boolean }
export interface AiBudget { since: string; until: string; limit: number; cap: number; spent: number; pace: number; groups: BudgetGroup[] }
export interface AiBudgetApi {
  /** 이번 달 한도와 하는 일마다의 몫 · 쓴 돈 (관리자만) */
  aiBudget(): Promise<AiBudget | null>
  /** Console 에 정해 둔 한도를 여기에도 적는다 (관리자만) */
  setAiBudgetLimit(limit: number): Promise<AiBudget>
}
export const BUDGET_GROUPS: Record<string, { name: string; use: string }> = {
  chat: { name: '비서 채팅', use: '내 비서와 AI 팀원의 답' },
  reels: { name: '릴스', use: '기사 찾기, 대본, 장면 확인' },
  agents: { name: '정해진 시간에 도는 AI', use: '검색 노출, 트렌드, 경영 브리핑 등' },
  write: { name: '원고', use: '트렌드 원고, 카드 글, 홈페이지 글' },
  reply: { name: '댓글 · 섭외', use: '댓글 답글, 섭외 메일' },
  etc: { name: '그 밖', use: '사업계획서, 포트폴리오, 광고 소재' },
}
/** 한 줄의 상태. 몫을 넘었어도 전체가 덜 쓰고 있으면 계속 된다 */
export function budgetState(g: BudgetGroup, b: Pick<AiBudget, 'spent' | 'cap'>): '여유' | '몫 넘음' | '멈춤' {
  if (!g.ok || b.spent >= b.cap) return '멈춤'
  return g.spent >= g.share ? '몫 넘음' : '여유'
}
/** 맨 위 한 줄 — 지금 어떤 상태인지 */
export function budgetLine(b: AiBudget): string {
  const day = new Date(b.until).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' })
  if (b.spent >= b.cap) return `이번 달 한도에 닿아 모든 AI가 쉬고 있습니다. ${day} 오전 9시에 다시 시작합니다.`
  const rest = b.groups.filter(g => !g.ok).map(g => BUDGET_GROUPS[g.key]?.name ?? g.key)
  if (rest.length) return `${rest.join(', ')} 몫을 다 써 잠시 쉽니다. 전체 사용이 날짜에 맞게 내려오면 다시 됩니다.`
  return b.spent > b.pace ? '날짜보다 조금 빨리 쓰고 있습니다. 몫이 남은 일은 그대로 됩니다.' : '날짜에 맞게 쓰고 있습니다.'
}
/** 적은 한도 → 숫자. 10에서 1,000 사이가 아니면 null */
export function readLimit(v: string): number | null {
  const n = Number(v.replace(/[,$\s]/g, ''))
  return v.trim() && Number.isFinite(n) && n >= 10 && n <= 1000 ? n : null
}
