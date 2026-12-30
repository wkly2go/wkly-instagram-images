// 예비 AI (2026-12-30 대표 '인트라넷 api 토큰 부족에 대한 대안을 만들어서 적용해') — Claude 한 달 한도에 닿으면 Cloudflare 무료 AI 로 잇는다.
//  · Anthropic SDK 와 같은 모양(messages.create · messages.stream().finalMessage())으로 불러, 함수 쪽은 client 만 바꿔 끼운다.
//  · 사람이 누른 일에만. 언제 써도 되는지는 DB(ai_budget_state 의 spare · ai_spare_open)가 정한다 — 여기서 풀지 말 것.
//  · 웹 검색은 없다(그 도구는 빼고 보냄). PDF 는 못 읽는다. usage 는 0 으로 돌려준다(Claude 돈으로 세지 않게) — 쓴 양은 ai_spare_done 이 따로 적는다.
import type Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'

export const SPARE_MODEL = '무료 AI'
export const SPARE_NOTE = '(이번 달 AI 한도에 닿아 무료 AI가 대신 답했습니다. 중요한 내용은 화면에서 한 번 더 확인해 주세요.)'
const URL = 'https://wkly-erp.pages.dev/ai-spare'
const TIMEOUT = 60_000
/** 화면에 그대로 보여도 되는 까닭 */
export class SpareError extends Error {}

// deno-lint-ignore no-explicit-any
type Any = any
export interface SpareDb { rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: Any; error: { message: string } | null }> }
export interface SpareParams { system?: string | { text: string }[]; messages: Anthropic.MessageParam[]; tools?: Any[]; max_tokens?: number; /** 답하기 전에 생각하게 (느리고 더 씀 · 도구를 고를 때) */ think?: boolean }

const NO_FILE = '(PDF 파일은 지금 열 수 없습니다)'
const picture = (b: Any) => ({ type: 'image_url', image_url: { url: b.source?.type === 'base64' ? `data:${b.source.media_type};base64,${b.source.data}` : String(b.source?.url ?? '') } })

const PIC_MAX = 1_500_000, PIC_ALL = 4_000_000
/** 무료 AI 는 사진 주소를 열지 못한다. 서버가 받아 넣는다 (우리 코드가 고른 https 주소만 · 큰 사진과 넘치는 사진은 뺌) */
export async function withPictures(p: SpareParams, go: typeof fetch = fetch): Promise<SpareParams> {
  let all = 0
  const load = async (b: Any): Promise<Any> => {
    if (b.type !== 'image' || b.source?.type !== 'url') return b
    try {
      if (!/^https:\/\//.test(b.source.url)) throw new Error('https')
      const r = await go(b.source.url, { signal: AbortSignal.timeout(15_000) }), kind = (r.headers.get('content-type') ?? '').split(';')[0]
      const bytes = r.ok && /^image\/(jpeg|png|webp)$/.test(kind) ? new Uint8Array(await r.arrayBuffer()) : null
      if (!bytes || bytes.length > PIC_MAX || (all += bytes.length) > PIC_ALL) throw new Error('size')
      let text = ''
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
      return { type: 'image', source: { type: 'base64', media_type: kind, data: btoa(text) } }
    } catch { return { type: 'text', text: '(이 사진은 열지 못했습니다)' } }
  }
  const messages = await Promise.all(p.messages.map(async m => (Array.isArray(m.content) ? { ...m, content: await Promise.all((m.content as Any[]).map(load)) } : m)))
  return { ...p, messages: messages as Anthropic.MessageParam[] }
}

/** Anthropic 요청 → OpenAI 꼴 요청 */
export function toChat(p: SpareParams): Record<string, unknown> {
  const messages: Any[] = []
  const system = typeof p.system === 'string' ? p.system : (p.system ?? []).map(b => b.text).join('\n\n')
  if (system) messages.push({ role: 'system', content: system })
  for (const m of p.messages) {
    if (typeof m.content === 'string') { messages.push({ role: m.role, content: m.content }); continue }
    const blocks = m.content as Any[]
    if (m.role === 'assistant') {
      const calls = blocks.filter(b => b.type === 'tool_use').map(b => ({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }))
      messages.push({ role: 'assistant', content: blocks.filter(b => b.type === 'text').map(b => b.text).join(''), ...(calls.length ? { tool_calls: calls } : {}) })
      continue
    }
    const parts: Any[] = []
    for (const b of blocks) {
      if (b.type === 'tool_result') {
        const inner: Any[] = typeof b.content === 'string' ? [{ type: 'text', text: b.content }] : (b.content ?? [])
        messages.push({ role: 'tool', tool_call_id: b.tool_use_id, content: inner.map(c => (c.type === 'text' ? c.text : c.type === 'image' ? '(사진은 아래에)' : NO_FILE)).join('\n') })
        parts.push(...inner.filter(c => c.type === 'image').map(picture))
      } else if (b.type === 'text') parts.push({ type: 'text', text: b.text })
      else if (b.type === 'image') parts.push(picture(b))
      else if (b.type === 'document') parts.push({ type: 'text', text: b.source?.type === 'text' ? b.source.data : NO_FILE })
    }
    if (parts.length) messages.push({ role: 'user', content: parts.every(x => x.type === 'text') ? parts.map(x => x.text).join('\n\n') : parts })
  }
  const tools = (p.tools ?? []).filter(t => t.input_schema).map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }))
  return {
    messages, max_completion_tokens: Math.min(p.max_tokens ?? 4000, 12_000), temperature: 0.3, chat_template_kwargs: { enable_thinking: p.think === true },
    // 도구가 하나면 그 도구로 답을 내라는 뜻(글쓰기 함수들), 여럿이면 모델이 고른다
    ...(tools.length ? { tools, tool_choice: tools.length === 1 ? 'required' : 'auto' } : {}),
  }
}

const parse = (s: unknown): Record<string, unknown> | null => {
  if (s && typeof s === 'object') return s as Record<string, unknown>
  try { const v = JSON.parse(String(s || '{}')); return v && typeof v === 'object' && !Array.isArray(v) ? v : null } catch { return null }
}

/** OpenAI 꼴 답 → Anthropic 답. 읽을 수 없으면 오류 */
export function fromChat(res: Any, only?: string): Anthropic.Message {
  const c = res?.choices?.[0], m = c?.message
  if (!m) throw new SpareError('무료 AI가 답을 주지 않았습니다. 잠시 뒤 다시 해 주세요.')
  const text = String(m.content ?? '').replace(/<\|?channel\|?>[\s\S]*?<\|?channel\|?>/g, '').trim()
  const content: Any[] = []
  for (const [i, t] of ((m.tool_calls ?? []) as Any[]).entries()) {
    const input = parse(t.function?.arguments)
    if (t.function?.name && input) content.push({ type: 'tool_use', id: t.id || `spare_${i}`, name: t.function.name, input })
  }
  // 도구 하나로 답해야 하는데 글로 JSON 을 적은 경우
  if (!content.length && only && text) {
    const input = parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
    if (input && Object.keys(input).length) return message([{ type: 'tool_use', id: 'spare_0', name: only, input }], 'tool_use')
  }
  if (text) content.unshift({ type: 'text', text })
  return message(content, content.some(b => b.type === 'tool_use') ? 'tool_use' : c.finish_reason === 'length' ? 'max_tokens' : 'end_turn')
}
const message = (content: Any[], stop_reason: string) => ({
  id: 'spare', type: 'message', role: 'assistant', model: SPARE_MODEL, content, stop_reason, stop_sequence: null,
  usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
}) as unknown as Anthropic.Message

/** 무료 AI 한 번. 표를 받고 → 묻고 → 쓴 양을 적는다 */
export async function askSpare(db: SpareDb, source: string, p: SpareParams, go: typeof fetch = fetch): Promise<Anthropic.Message> {
  const ready = await withPictures(p, go) // 표는 2분만 쓸 수 있어 사진을 먼저 받는다
  const { data, error } = await db.rpc('ai_spare_open', { p_source: source })
  if (error || !data?.ticket) throw new SpareError(data?.say || '지금은 무료 AI도 쓸 수 없습니다.')
  const body = toChat(ready)
  const done = async (ok: boolean, note: string, u?: { prompt_tokens?: number; completion_tokens?: number; neurons?: number }) => {
    try { await db.rpc('ai_spare_done', { p_ticket: data.ticket, p_ok: ok, p_input: u?.prompt_tokens ?? 0, p_output: u?.completion_tokens ?? 0, p_neurons: u?.neurons ?? null, p_note: note.slice(0, 200) }) } catch { /* 못 적어도 답은 한다 */ }
  }
  let res: Any, status = 0
  try {
    const r = await go(URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-spare-ticket': data.ticket }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT) })
    status = r.status
    res = await r.json()
    if (!r.ok) throw new Error(String(res?.error ?? r.status))
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e)
    await done(false, `${status} ${why}`)
    throw new SpareError(/allocation|neurons/i.test(why) ? '오늘 무료 AI 몫을 다 썼습니다. 내일 오전 9시에 다시 됩니다.' : '무료 AI가 답하지 못했습니다. 잠시 뒤 다시 해 주세요.')
  }
  await done(true, '', res?.usage)
  const tools = (p.tools ?? []).filter(t => t.input_schema)
  return fromChat(res, tools.length === 1 ? tools[0].name : undefined)
}

/** Console 이 한도 · 크레딧으로 거절한 오류인지 (agent-chat/saver.ts 와 같은 규칙) */
const isLimit = (e: unknown) => /credit balance|API usage limits/i.test(e instanceof Error ? e.message : String(e))

/** Claude client 를 감싼다: 한도 안이면 Claude 그대로, 한도에 닿았으면(또는 부르다 막히면) 무료 AI 로 잇는다.
 *  웹 검색이 필요한 호출에는 쓰지 않는다. 사람이 누르지 않은 일(asked = false)은 잇지 않는다. */
export function withSpare(db: SpareDb, source: string, real: Anthropic, asked: boolean, go: typeof fetch = fetch): Anthropic {
  const state = async () => (asked ? (await db.rpc('ai_budget_state', { p_source: source, p_asked: true })).data : null) as { ok?: boolean; spare?: boolean; say?: string } | null
  const run = async (p: SpareParams, claude: () => PromiseLike<Anthropic.Message>): Promise<Anthropic.Message> => {
    const s = await state()
    if (s?.spare) return askSpare(db, source, p, go)
    // 앞의 확인과 이 호출 사이에 무료 몫까지 끝났을 수 있다. 한도 밖에서는 Claude 를 부르지 않는다
    if (s?.ok === false) throw new SpareError(s.say || '이번 달 AI 한도에 닿았습니다.')
    try { return await claude() } catch (e) {
      if (!isLimit(e)) throw e
      await db.rpc('ai_console_blocked')
      if (!(await state())?.spare) throw e
      return askSpare(db, source, p, go)
    }
  }
  const m = real.messages as Any
  return { messages: { create: (p: Any) => run(p, () => m.create(p)), stream: (p: Any) => ({ finalMessage: () => run(p, () => m.stream(p).finalMessage()) }) } } as unknown as Anthropic
}
