// 트렌드 나우 원고로 카드 글과 게시글 쓰기 (2026-12-25 · DB 20261225234500_trend_articles · 규칙 rules.ts)
//  검수자가 단추를 누를 때만 돈다(예약 없음). 쓴 글을 돌려줄 뿐 저장 · 검수 · 게시를 하지 않는다. 사람이 읽고 고친다
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { cardIssues, cardRequest, MAX_TOKENS, MODEL, SYSTEM, toCards, TOOL, type TrendCards } from './rules.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })

async function closed(): Promise<string> {
  if (!Deno.env.get('ANTHROPIC_API_KEY')) return 'AI 열쇠가 서버에 없습니다.'
  const [credit, month] = await Promise.all([sb.from('app_settings').select('value').eq('key', 'anthropic_free_credit').maybeSingle(), sb.rpc('ai_month_state')])
  const c = credit.data?.value as { paid_allowed?: boolean; grants?: { left_usd?: number; expires_at?: string }[] } | null
  if (c && !c.paid_allowed && !(c.grants ?? []).some(g => Number(g.left_usd ?? 0) > 0 && Date.parse(g.expires_at ?? '') > Date.now())) return '남은 AI 크레딧이 없습니다.'
  return (month.data as { ok?: boolean } | null)?.ok === false ? '이번 달 AI 한도에 닿았습니다.' : ''
}

/** 쓰고 재서, 걸리는 것이 있으면 두 번까지 고침. 남은 것은 화면이 보여 줌 */
async function write(source: string): Promise<TrendCards | null> {
  const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') })
  let best: { cards: TrendCards; issues: string[] } | null = null
  for (let i = 0; i < 3; i++) {
    const res = await client.messages.create({ model: MODEL, max_tokens: MAX_TOKENS, system: SYSTEM, tools: [TOOL as never], tool_choice: { type: 'tool', name: TOOL.name }, messages: [{ role: 'user', content: cardRequest(source, best ?? undefined) }] })
    await sb.rpc('ai_usage_record', { p_source: 'trend-cards', p_agent: null, p_model: MODEL, p_input: res.usage.input_tokens, p_output: res.usage.output_tokens, p_cache_read: res.usage.cache_read_input_tokens ?? 0, p_cache_write: res.usage.cache_creation_input_tokens ?? 0, p_web: 0 })
    const cards = res.stop_reason === 'max_tokens' ? null : toCards(res.content.find(b => b.type === 'tool_use')?.input)
    if (cards) { const issues = cardIssues(cards, source); if (!best || issues.length <= best.issues.length) best = { cards, issues } }
    if (best && !best.issues.length || await closed()) break
  }
  return best?.cards ?? null
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const authorization = req.headers.get('Authorization') ?? ''
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } })
    const { data: { user } } = await caller.auth.getUser(authorization.replace(/^Bearer /, ''))
    if (!user) return json({ error: '로그인이 필요합니다.' }, 401)
    const { data: may } = await sb.rpc('comment_reply_may', { p_user: user.id })
    if (!may) return json({ error: '검수자만 할 수 있습니다.' }, 403)
    const b = await req.json().catch(() => ({})) as { source?: unknown }
    const source = typeof b.source === 'string' ? b.source.trim() : ''
    if (source.length < 300 || source.length > 20_000) return json({ error: '원고를 먼저 채워 주세요.' }, 400)
    const stop = await closed()
    if (stop) return json({ error: stop }, 400)
    const cards = await write(source)
    return cards ? json({ cards }) : json({ error: 'AI가 카드 글을 끝까지 쓰지 못했습니다. 다시 눌러 주세요.' }, 400)
  } catch (e) {
    console.error('trend-cards', e instanceof Error ? e.name : 'error')
    return json({ error: '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.' }, 400)
  }
})
