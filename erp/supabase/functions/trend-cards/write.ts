// 카드 글 쓰기. 화면의 단추(trend-cards)와 원고 자동 작성(auto-writer)이 함께 쓴다. 저장 · 검수 · 게시를 하지 않는다
import type Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { cardIssues, cardRequest, MAX_TOKENS, MODEL, SYSTEM, toCards, TOOL, type TrendCards } from './rules.ts'

/** 쓰고 재서, 걸리는 것이 있으면 두 번까지 고침. 남은 것(issues)은 부른 쪽이 정함 */
export async function writeCards(client: Anthropic, source: string, record: (u: Anthropic.Usage) => PromiseLike<unknown>, closed: () => Promise<string>, times = 3): Promise<{ cards: TrendCards; issues: string[] } | null> {
  let best: { cards: TrendCards; issues: string[] } | null = null
  const until = Date.now() + 80_000 // 화면이 기다리는 동안 끝나게
  for (let i = 0; i < times && (!i || Date.now() < until); i++) {
    const res: Anthropic.Message | null = await Promise.resolve(client.messages.create({ model: MODEL, max_tokens: MAX_TOKENS, system: SYSTEM, output_config: { effort: 'medium' }, tools: [TOOL as never], tool_choice: { type: 'auto' }, messages: [{ role: 'user', content: `${cardRequest(source, best ?? undefined)}\n\n다 쓴 글은 ${TOOL.name} 도구로 낸다.` }] })).catch(e => { if (best) return null; throw e }) // 쓴 글이 있으면 한 번 막혀도 버리지 않는다
    if (!res) break
    await record(res.usage)
    const cards: TrendCards | null = res.stop_reason === 'tool_use' ? toCards(res.content.find(b => b.type === 'tool_use')?.input) : null
    if (cards) { const issues = cardIssues(cards, source); if (!best || issues.length <= best.issues.length) best = { cards, issues } }
    if (best && !best.issues.length || await closed()) break
  }
  return best
}
