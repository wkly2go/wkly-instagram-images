import { PUBLIC_SUPABASE_ANON_KEY, PUBLIC_SUPABASE_URL } from '../src/lib/healthCheck.ts'

// POST /ai-spare — 예비 AI (2026-12-30 대표 '인트라넷 api 토큰 부족에 대한 대안을 만들어서 적용해').
// Claude 한 달 한도에 닿았을 때만 서버 함수(supabase/functions/_spare)가 부른다. Cloudflare Workers AI 의 하루 무료 몫 안에서만 답한다.
// 아무나 부르지 못하게: DB 가 준 일회용 표(x-spare-ticket · 2분 · 한 번)가 맞을 때만. 모델도 DB 가 정한 것만. 내용은 저장하지도 기록하지도 않는다.
interface Env { AI?: { run(model: string, input: Record<string, unknown>): Promise<unknown> } }
const MAX_BYTES = 6_000_000
const KEYS = ['messages', 'tools', 'tool_choice', 'max_tokens', 'max_completion_tokens', 'temperature', 'chat_template_kwargs', 'response_format'] as const
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff' } })

export async function onRequest({ request, env }: { request: Request; env: Env }) {
  if (request.method !== 'POST') return reply({ error: 'POST only' }, 405)
  const ticket = request.headers.get('x-spare-ticket') ?? ''
  if (!/^[0-9a-f]{48}$/.test(ticket)) return reply({ error: 'ticket' }, 401)
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES) return reply({ error: 'too large' }, 413)
  if (!env.AI) return reply({ error: 'no binding' }, 503)
  const seen = await fetch(`${PUBLIC_SUPABASE_URL}/rest/v1/rpc/ai_spare_use`, {
    method: 'POST', body: JSON.stringify({ p_ticket: ticket }), signal: AbortSignal.timeout(8000),
    headers: { apikey: PUBLIC_SUPABASE_ANON_KEY, Authorization: `Bearer ${PUBLIC_SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
  }).then(r => (r.ok ? r.json() : null)).catch(() => null)
  const model = typeof seen === 'string' ? seen : ''
  if (!model.startsWith('@cf/')) return reply({ error: 'ticket' }, 401)
  try {
    const text = await request.text()
    if (text.length > MAX_BYTES) return reply({ error: 'too large' }, 413)
    const body = JSON.parse(text) as Record<string, unknown>
    if (!Array.isArray(body.messages) || !body.messages.length) return reply({ error: 'messages' }, 400)
    return reply(await env.AI.run(model, Object.fromEntries(KEYS.filter(k => body[k] !== undefined).map(k => [k, body[k]]))))
  } catch (e) {
    return reply({ error: (e instanceof Error ? e.message : String(e)).slice(0, 300) }, 502)
  }
}
