// 사업계획서 담당 AI (2026-12-25 대표 '인트라넷에서 바로 ai를 활용해서 수정가능하도록 만들어')
//  - DB 함수 business_plan_ask 가 요청 줄을 만들고 x-sync-key(금고 GDRIVE_SYNC_KEY)로 부름. 화면은 직접 부르지 않음(verify_jwt false)
//  - 문서를 바꾸지 않는다: 수정안(business_plan_requests.edits)만 남기고, 사람이 반영을 누르면 DB 가 바꾼다
//  - 도구는 수정안 남기기와 웹 검색뿐. 메일 · 게시 · 결제 도구를 붙이지 말 것 · 예약하지 말 것(사람이 맡길 때만)
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
import { resolveEdits, systemPrompt, TOOL, userPrompt, type Context, type RawEdit } from './plan.ts'

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })
const running = new Set<string>()

async function close(id: string, patch: Record<string, unknown>) {
  const { error } = await sb.from('business_plan_requests').update({ ...patch, done_at: new Date().toISOString() }).eq('id', id).eq('status', '작성 중')
  if (error) console.error('plan-writer close', error.message)
}

async function work(id: string) {
  running.add(id)
  let model = '', usd = 0
  try {
    const { data, error } = await sb.rpc('business_plan_context', { p_id: id })
    if (error || !data) throw new Error('context')
    const c = data as Context
    if (c.request.status !== '작성 중') return
    const { data: month } = await sb.rpc('ai_budget_state', { p_source: 'plan-writer', p_asked: true })
    const m = month as { ok?: boolean; say?: string } | null
    if (m?.ok === false) return await close(id, { status: '실패', summary: m.say || '이번 달 AI 한도에 닿았습니다.' })
    model = c.agent?.model ?? c.plan.model
    const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') })
    const messages: unknown[] = [{ role: 'user', content: userPrompt(c) }]
    for (let step = 0; step < 4; step++) {
      const stream = client.beta.messages.stream({
        model, max_tokens: 24000, output_config: { effort: 'medium' }, system: [{ type: 'text', text: systemPrompt(c), cache_control: { type: 'ephemeral' } }], messages,
        tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 3 }, TOOL],
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      } as never)
      // deno-lint-ignore no-explicit-any
      const res = (await stream.finalMessage()) as any
      const u = res.usage ?? {}
      const web = u.server_tool_use?.web_search_requests ?? 0
      const { data: rate } = await sb.from('ai_model_rates').select('input_usd, output_usd, cache_read_usd, cache_write_usd').eq('model', model).maybeSingle()
      if (rate) usd += ((u.input_tokens ?? 0) * rate.input_usd + (u.output_tokens ?? 0) * rate.output_usd + (u.cache_read_input_tokens ?? 0) * rate.cache_read_usd + (u.cache_creation_input_tokens ?? 0) * rate.cache_write_usd) / 1e6 + web * 0.01
      await sb.rpc('ai_usage_record', { p_source: 'plan-writer', p_agent: null, p_model: model, p_input: u.input_tokens ?? 0, p_output: u.output_tokens ?? 0, p_cache_read: u.cache_read_input_tokens ?? 0, p_cache_write: u.cache_creation_input_tokens ?? 0, p_web: web })
      if (res.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: res.content }); continue }
      const cost = { model: res.model ?? model, usd: Math.round(usd * 10000) / 10000 }
      if (res.stop_reason === 'refusal') return await close(id, { status: '실패', summary: '이 부탁은 처리할 수 없습니다. 다르게 적어 주세요.', ...cost })
      if (res.stop_reason === 'max_tokens') return await close(id, { status: '실패', summary: '고칠 양이 많아 끝까지 쓰지 못했습니다. 묶음을 나눠 맡겨 주세요.', ...cost })
      const text = res.content.filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('').trim().slice(0, 4000)
      const use = res.stop_reason === 'tool_use' ? res.content.find((b: { type: string; name?: string }) => b.type === 'tool_use' && b.name === TOOL.name) : null
      if (!use) return await close(id, text ? { status: '의견', summary: text, ...cost } : { status: '실패', summary: '답을 받지 못했습니다. 다시 맡겨 주세요.', ...cost })
      const input = use.input as { summary?: string; edits?: RawEdit[] }
      const { edits } = resolveEdits(c.plan.body, Array.isArray(input.edits) ? input.edits : [])
      const summary = String(input.summary ?? text).slice(0, 4000)
      return await close(id, edits.length ? { status: '제안', summary, edits, ...cost } : { status: '의견', summary: summary || '고칠 곳을 찾지 못했습니다.', ...cost })
    }
    await close(id, { status: '실패', summary: '찾아볼 것이 많아 끝내지 못했습니다. 범위를 줄여 다시 맡겨 주세요.', model, usd })
  } catch (e) {
    console.error('plan-writer', e instanceof Error ? e.message.slice(0, 300) : 'error')
    await close(id, { status: '실패', summary: '담당 AI 가 답하지 못했습니다. 잠시 뒤 다시 맡겨 주세요.', model: model || null, usd })
  } finally { running.delete(id) }
}

// 시간이 다 돼 멈추면 '작성 중'으로 남지 않게
addEventListener('beforeunload', () => { for (const id of running) void close(id, { status: '실패', summary: '시간이 오래 걸려 멈췄습니다. 묶음을 나눠 다시 맡겨 주세요.' }) })

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  const { data: want } = await sb.rpc('gdrive_secret_get', { p_name: 'GDRIVE_SYNC_KEY' })
  if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
  const id = String(((await req.json().catch(() => null)) as { id?: string } | null)?.id ?? '')
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ error: '요청 번호가 없습니다.' }, 400)
  EdgeRuntime.waitUntil(work(id))
  return json({ ok: true })
})
