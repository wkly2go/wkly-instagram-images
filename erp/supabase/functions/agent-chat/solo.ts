// 둘만 보는 1:1 대화를 누가 맡는지 정함 (2026-12-25 대표 '여기에 투자유치 ai도 넣어서 채팅할 수 있게 만들어')
//  - 개인 비서(ai_agents.private): 주인과의 1:1 에서만
//  - 관리자 전용 AI(ai_agents.admin_only · 투자유치 전문 AI): 관리자와의 1:1 에서만. 여러 사람이 보는 방 · 다른 팀원에게는 없는 계정처럼
export interface SoloPerson { id: string; role: string; is_agent: boolean; active: boolean }

const isAdminPerson = (p: SoloPerson) => p.role === 'admin' && p.active && !p.is_agent

/** 이 방에서 1:1 로 답할 AI. silent = 관리자 전용 AI 의 방인데 관리자가 아님(아무도 답하지 않음) */
export function soloAgent<P extends SoloPerson>(members: string[] | null, requester: P, everyone: P[], secretaries: Map<string, string | null>, adminOnly: Set<string>): { agent?: P; kind?: 'secretary' | 'expert'; silent?: boolean } {
  if (members?.length !== 2 || !members.includes(requester.id)) return {}
  const agent = everyone.find(p => p.is_agent && p.active && p.id !== requester.id && members.includes(p.id))
  if (!agent) return {}
  if (secretaries.has(agent.id)) return secretaries.get(agent.id) === requester.id ? { agent, kind: 'secretary' } : {}
  if (adminOnly.has(agent.id)) return isAdminPerson(requester) ? { agent, kind: 'expert' } : { silent: true }
  return {}
}

/** 답하는 AI 가 볼 사람 · AI 목록: 남의 비서는 늘 빼고, 관리자 전용 AI 는 관리자가 물을 때만 */
export function visiblePeople<P extends SoloPerson>(everyone: P[], requester: P, secretaries: Map<string, string | null>, adminOnly: Set<string>, selfId?: string): P[] {
  return everyone.filter(p => p.id === selfId || (!secretaries.has(p.id) && (!adminOnly.has(p.id) || isAdminPerson(requester))))
}
