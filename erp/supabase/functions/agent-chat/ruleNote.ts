// 규칙이 답한 글의 표시와 'AI에게 묻기' (2026-12-30) — 비서 함수와 채팅 화면이 같이 쓴다. 아무것도 끌어오지 않음

/** 규칙이 답한 글의 마지막 줄. 화면은 이 줄을 보고 'AI에게 묻기' 단추를 붙인다 */
export const RULE_NOTE = '(AI 없이 바로 찾은 답)'
/** 이 말로 시작하면 규칙을 건너뛴다 (단추가 붙임 · 사람이 직접 적어도 됨) */
export const ASK_AI = 'AI에게: '

export const isRuleAnswer = (t: string): boolean => t.trimEnd().endsWith(RULE_NOTE)
export const withoutNote = (t: string): string => (isRuleAnswer(t) ? t.trimEnd().slice(0, -RULE_NOTE.length).trimEnd() : t)
export const skipsRules = (words: string): boolean => words.trimStart().startsWith(ASK_AI.trim())
/** 같은 물음을 AI 에게 다시 보낼 글 (화면 정보가 붙어 있으면 물음 앞에 넣음) */
export function toAi(content: string): string {
  if (content.startsWith('[PC 결과]')) return `${ASK_AI}방금 온 PC 결과를 보고 이어서 해 줘`
  const at = content.match(/^\[(?:화면|업무 상담)\][\s\S]*\n\s*질문:\s*/)
  const head = at ? at[0] : ''
  const q = content.slice(head.length)
  return skipsRules(q) ? content : `${head}${ASK_AI}${q}`
}
