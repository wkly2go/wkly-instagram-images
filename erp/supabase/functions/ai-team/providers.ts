// 회사마다 다른 부르는 법을 하나로 (2027-01-01) — 다른 서버 함수도 이 파일을 가져다 쓸 수 있다
//  · 저장을 끄고(store false) 도구 없이 글만 주고받는다. 열쇠는 머리글로만 보내고 기록 · 오류 글에 넣지 않는다
//  · ChatGPT · 그록 · 메타는 같은 Responses 모양, 구글만 따로, Claude 는 index.ts 가 SDK 로 부른다
import type { Provider } from './rules.ts'

export interface Ask { model: string; system: string; prompt: string; max: number }
export interface Reply { text: string; input: number; output: number; cut: boolean }
/** 화면에 그대로 보여도 되는 까닭. rejected = 돈이 나가지 않은 거절, unknown = 나갔는지 모름 */
export class TeamError extends Error {
  state: 'rejected' | 'unknown'
  /** 열쇠 · 충전 · 지역처럼 연결 자체의 문제 (한 물음만의 문제가 아님) */
  account: boolean
  constructor(message: string, state: 'rejected' | 'unknown' = 'rejected', account = false) { super(message); this.state = state; this.account = account }
}
type Keyed = Exclude<Provider, 'claude'>
const BASE: Record<Exclude<Keyed, 'google'>, string> = { openai: 'https://api.openai.com/v1', xai: 'https://api.x.ai/v1', meta: 'https://api.meta.ai/v1' }
const GOOGLE = 'https://generativelanguage.googleapis.com/v1beta'
const head = (p: Keyed, key: string): Record<string, string> => (p === 'google' ? { 'x-goog-api-key': key } : { Authorization: `Bearer ${key}` })

export const FREE_DONE = '오늘 무료 몫을 다 썼습니다. 내일 오전 9시에 다시 됩니다.'
const ACCOUNT = /location is not supported|unsupported_country|API_KEY_INVALID|invalid_api_key|incorrect api key|insufficient_quota|credit|billing|spend_limit/i
/** 거절한 까닭을 우리말로. 회사가 준 글은 옮기지 않는다 (열쇠 일부가 섞여 올 수 있음) */
export function why(status: number, body: string): string {
  if (/daily free allocation|neurons/i.test(body)) return FREE_DONE
  if (/location is not supported|unsupported_country|region/i.test(body)) return '이 회사가 지금 서버의 지역을 받지 않습니다. 잠시 뒤 다시 해 주세요.'
  if (status === 401 || /API_KEY_INVALID|invalid_api_key|incorrect api key/i.test(body)) return '열쇠가 맞지 않습니다. 새 열쇠로 바꿔 주세요.'
  if (status === 402 || /insufficient_quota|credit|billing|spend_limit/i.test(body)) return '이 회사에 충전한 돈이 없거나 그쪽 한도에 닿았습니다.'
  if (status === 403) return '이 열쇠로는 쓸 수 없습니다. 열쇠의 권한을 확인해 주세요.'
  if (status === 404) return '이 열쇠로 쓸 수 없는 모델입니다.'
  if (status === 429) return '지금 너무 많이 불러 잠시 쉽니다. 1분 뒤 다시 해 주세요.'
  return status >= 500 ? '이 회사의 서버가 답하지 않습니다. 잠시 뒤 다시 해 주세요.' : '이 회사가 물음을 받지 않았습니다.'
}

async function call(url: string, init: RequestInit, ms: number, go: typeof fetch) {
  let r: Response
  try { r = await go(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(ms) }) } catch { throw new TeamError('제때 답이 오지 않았습니다.', 'unknown') }
  const text = await r.text().catch(() => '')
  if (!r.ok) throw new TeamError(why(r.status, text), r.status >= 500 ? 'unknown' : 'rejected', r.status < 500 && ([401, 402, 403, 404].includes(r.status) || ACCOUNT.test(text)))
  // deno-lint-ignore no-explicit-any
  try { return JSON.parse(text) as any } catch { throw new TeamError('답을 읽지 못했습니다.', 'unknown') }
}

/** 열쇠 확인: 모델 목록만 읽는다 (글을 만들지 않아 돈이 나가지 않음) */
export async function checkKey(p: Keyed, key: string, go: typeof fetch = fetch) {
  await call(p === 'google' ? `${GOOGLE}/models?pageSize=1` : `${BASE[p]}/models`, { headers: head(p, key) }, 15_000, go)
}

const count = (n: unknown) => (Number.isFinite(n) && (n as number) > 0 ? Math.round(n as number) : 0)
/** 한 번 묻는다 */
export async function ask(p: Keyed, key: string, q: Ask, ms: number, go: typeof fetch = fetch): Promise<Reply> {
  const headers = { ...head(p, key), 'Content-Type': 'application/json' }
  if (p === 'google') {
    const r = await call(`${GOOGLE}/models/${q.model}:generateContent`, { method: 'POST', headers, body: JSON.stringify({
      systemInstruction: { parts: [{ text: q.system }] }, contents: [{ role: 'user', parts: [{ text: q.prompt }] }],
      generationConfig: { maxOutputTokens: q.max, thinkingConfig: { thinkingLevel: 'low' } },
    }) }, ms, go)
    const c = r.candidates?.[0], u = r.usageMetadata ?? {}
    const text = ((c?.content?.parts ?? []) as { text?: string; thought?: boolean }[]).filter(x => !x.thought).map(x => x.text ?? '').join('').trim()
    return { text, input: count(u.promptTokenCount), output: count(u.candidatesTokenCount) + count(u.thoughtsTokenCount), cut: c?.finishReason === 'MAX_TOKENS' }
  }
  const r = await call(`${BASE[p]}/responses`, { method: 'POST', headers, body: JSON.stringify({ model: q.model, instructions: q.system, input: q.prompt, store: false, max_output_tokens: q.max, reasoning: { effort: 'low' } }) }, ms, go)
  const text = ((r.output ?? []) as { type?: string; content?: { type?: string; text?: string }[] }[]).filter(o => o.type === 'message').flatMap(o => o.content ?? []).filter(c => c.type === 'output_text').map(c => c.text ?? '').join('').trim()
  return { text, input: count(r.usage?.input_tokens), output: count(r.usage?.output_tokens), cut: r.status === 'incomplete' }
}

/** 메타 Llama — 열쇠 없이 Cloudflare 무료 몫으로 (표는 DB 가 한 장씩) */
export async function askLlama(ticket: string, q: Omit<Ask, 'model'>, ms: number, go: typeof fetch = fetch): Promise<Reply & { neurons: number | null }> {
  const r = await call('https://wkly-erp.pages.dev/ai-spare', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-spare-ticket': ticket },
    body: JSON.stringify({ messages: [{ role: 'system', content: q.system }, { role: 'user', content: q.prompt }], max_tokens: q.max, temperature: 0.3 }) }, ms, go)
  const c = r.choices?.[0]
  return { text: String(c?.message?.content ?? r.response ?? '').trim(), input: count(r.usage?.prompt_tokens), output: count(r.usage?.completion_tokens), cut: c?.finish_reason === 'length', neurons: count(r.usage?.neurons) || null }
}
