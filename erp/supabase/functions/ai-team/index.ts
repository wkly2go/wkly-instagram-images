// 여러 회사 AI 가 함께 답하기 (2027-01-01 대표 '구글, 켓지피티, 클로드,메타, 그록의 api 연결하고, 모든 ai들이 협업할 수 있는 구조를 만들어')
//  각자 답 → 서로 검토 → 한 답으로 정리. 한 곳이 막혀도 나머지로 이어 간다
//  · 관리자가 화면에서 누를 때만 돈다. 예약 · 트리거를 붙이지 말 것 · 도구(메일 · 게시 · 결제 · DB 고치기)를 주지 말 것: 글만 주고받는다
//  · 개인정보 · 금액 · 계약 내용이 든 물음은 Claude 에게만 (rules.ts privateIn)
//  · 열쇠는 금고에만. 답 · 기록 · 오류 글에 넣지 않는다
import Anthropic from 'npm:@anthropic-ai/sdk@0.134.0'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { ask, askLlama, checkKey, FREE_DONE, TeamError, type Reply } from './providers.ts'
import { firstAsk, keyFits, KINDS, mergeAsk, NAMES, plain, privateIn, PROVIDERS, QUESTION_MAX, readMerged, reviewAsk, type Kind, type Provider, type Turn } from './rules.ts'

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
/** 생각하는 몫까지 넣은 답의 길이 */
const MAX = 3000
const running = new Set<string>()

async function db<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw new Error(fn)
  return data as T
}
interface Member { key: string | null; shared: boolean; model: string; use: boolean; in_usd: number; out_usd: number }
/** 제작실 시범에 쓰던 ChatGPT 열쇠는 관리자가 '같이 쓰기'를 누른 때만 */
const keyOf = (p: Provider, m: Member) => m.key ?? (p === 'openai' && m.shared ? Deno.env.get('WKLY_OPENAI_PILOT_KEY') ?? null : null)

type Said = Reply & { model: string; usd: number }
async function askClaude(q: { system: string; prompt: string }, ms: number): Promise<Said> {
  const s = await sb.rpc('ai_budget_state', { p_source: 'ai-team', p_asked: true })
  const state = s.data as { ok?: boolean; say?: string } | null
  if (s.error || state?.ok !== true) throw new TeamError(state?.say || '한도를 확인하지 못해 부르지 않았습니다.')
  const { model, use, in_usd, out_usd } = await db<Member>('ai_team_key_get', { p_provider: 'claude' })
  const keep = async (u: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }) => {
    const { error } = await sb.rpc('ai_usage_record', { p_source: 'ai-team', p_agent: null, p_model: model, p_input: u.input_tokens ?? 0, p_output: u.output_tokens ?? 0, p_cache_read: u.cache_read_input_tokens ?? 0, p_cache_write: u.cache_creation_input_tokens ?? 0, p_web: 0 })
    if (error) console.error('ai-team usage', error.message.slice(0, 120))
  }
  if (!use) throw new TeamError('쓰지 않도록 정해 두었습니다.')
  const client = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY'), timeout: ms, maxRetries: 0 })
  // deno-lint-ignore no-explicit-any
  let r: any
  try {
    r = await client.beta.messages.stream({ model, max_tokens: MAX, output_config: { effort: 'low' }, system: q.system, messages: [{ role: 'user', content: q.prompt }], betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } as never, { signal: AbortSignal.timeout(ms) }).finalMessage()
  } catch (e) {
    const said = e instanceof Error ? e.message : ''
    if (/credit balance|API usage limits/i.test(said)) { await sb.rpc('ai_console_blocked'); throw new TeamError('이번 달 AI 한도에 닿았습니다.') }
    console.error('ai-team claude', said.slice(0, 200))
    // 거절(4xx)이 아니면 돈이 나갔을 수 있어, 가장 많이 나올 값으로 적어 한도가 새지 않게
    const status = (e as { status?: number }).status
    if (!status || status >= 500) await keep({ input_tokens: Math.ceil((q.system.length + q.prompt.length) * 1.5), output_tokens: MAX })
    throw new TeamError('제때 답이 오지 않았습니다.', 'unknown')
  }
  const u = r.usage ?? {}
  await keep(u)
  if (r.stop_reason === 'refusal') throw new TeamError('이 물음에는 답하지 않았습니다.')
  const text = r.content.filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('').trim()
  return { text, input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cut: r.stop_reason === 'max_tokens', model, usd: ((u.input_tokens ?? 0) * Number(in_usd) + (u.output_tokens ?? 0) * Number(out_usd)) / 1e6 }
}

async function askLlamaOnce(q: { system: string; prompt: string }, ms: number): Promise<Said> {
  const t = await db<{ ticket?: string; say?: string }>('ai_team_ticket')
  if (!t.ticket) throw new TeamError(t.say || '지금은 쓸 수 없습니다.')
  const done = (ok: boolean, r?: { input: number; output: number; neurons: number | null }, note = '') => sb.rpc('ai_spare_done', { p_ticket: t.ticket, p_ok: ok, p_input: r?.input ?? 0, p_output: r?.output ?? 0, p_neurons: r?.neurons ?? null, p_note: note })
  try {
    const r = await askLlama(t.ticket, { ...q, max: 1500 }, ms)
    await done(true, r)
    return { ...r, model: 'Llama 4 Scout', usd: 0 }
  } catch (e) { await done(false, undefined, !(e instanceof TeamError) ? 'error' : e.message === FREE_DONE ? 'daily allocation' : e.message); throw e }
}

async function askOne(id: string, p: Provider, q: { system: string; prompt: string }, ms: number): Promise<Said> {
  const good = (r: Said) => { if (!r.text) throw new TeamError('빈 답이 왔습니다.'); return { ...r, text: plain(r.text) + (r.cut ? '\n(길어서 여기까지만 받았습니다)' : '') } }
  if (p === 'claude') return good(await askClaude(q, ms))
  const m = await db<Member>('ai_team_key_get', { p_provider: p })
  const key = keyOf(p, m)
  if (!key) { if (p === 'meta') return good(await askLlamaOnce(q, ms)); throw new TeamError('아직 연결하지 않았습니다.') }
  // 한글은 한 글자가 한 토큰보다 많이 나올 수 있어 넉넉히 잡는다
  const held = await db<{ call?: string; say?: string }>('ai_team_hold', { p_request: id, p_provider: p, p_in: Math.ceil((q.system.length + q.prompt.length) * 1.5), p_out: MAX })
  if (!held.call) throw new TeamError(held.say || '한도를 확인하지 못해 부르지 않았습니다.')
  let r: Reply, usd: number | null
  try {
    r = await ask(p, key, { model: m.model, ...q, max: MAX }, ms)
    usd = await db<number | null>('ai_team_done', r.input + r.output > 0 ? { p_call: held.call, p_state: 'done', p_in: r.input, p_out: r.output } : { p_call: held.call, p_state: 'unknown', p_in: 0, p_out: 0 })
  } catch (e) {
    const known = e instanceof TeamError
    await sb.rpc('ai_team_done', { p_call: held.call, p_state: known ? e.state : 'unknown', p_in: 0, p_out: 0 })
    if (known && e.account) await sb.rpc('ai_team_problem', { p_provider: p, p_error: e.message })
    throw e
  }
  await sb.rpc('ai_team_problem', { p_provider: p, p_error: '' })
  return good({ ...r, model: m.model, usd: Number(usd ?? 0) })
}
const said = (e: unknown) => { if (e instanceof TeamError) return e.message; console.error('ai-team', e instanceof Error ? e.message.slice(0, 120) : 'error'); return '답을 받지 못했습니다.' }

async function work(id: string, kind: Kind, question: string, who: Provider[]) {
  running.add(id)
  const turns: Turn[] = who.map(provider => ({ provider, model: '' }))
  let usd = 0, line: Promise<unknown> = Promise.resolve()
  // 답이 오는 대로 화면에 보이게 차례로 적는다
  const save = (patch: Record<string, unknown> = {}) => (line = line.then(async () => {
    const { error } = await sb.from('ai_team_requests').update({ answers: turns, usd: Math.round(usd * 1e6) / 1e6, ...patch }).eq('id', id).is('done_at', null)
    if (error) console.error('ai-team save', error.message.slice(0, 120))
  }))
  const end = (patch: Record<string, unknown>) => save({ ...patch, done_at: new Date().toISOString() })
  try {
    const first = firstAsk(kind, question)
    await Promise.all(turns.map(async t => {
      try { const r = await askOne(id, t.provider, first, 50_000); t.first = r.text; t.model = r.model; usd += r.usd } catch (e) { t.error = said(e) }
      await save()
    }))
    const good = turns.filter(t => t.first)
    if (!good.length) return await end({ status: '실패', error: '답한 AI가 없습니다. AI마다 적힌 까닭을 확인해 주세요.' })
    if (good.length === 1) return await end({ status: '완료', merged: { by: good[0].provider, answer: good[0].first, agree: [], differ: [], check: ['한 곳만 답해 서로 검토하지 못했습니다.'] } })
    await save({ status: '서로 검토 중' })
    await Promise.all(good.map(async t => {
      try { const r = await askOne(id, t.provider, reviewAsk(question, t.first!, good.filter(o => o !== t).map(o => o.first!)), 45_000); t.second = r.text; usd += r.usd } catch (e) { t.error = `검토는 하지 못했습니다. ${said(e)}` }
      await save()
    }))
    await save({ status: '정리 중' })
    const q = mergeAsk(question, good)
    // 정리는 Claude 가 맡고, 막히면 답한 AI 가 차례로 이어받는다
    for (const t of good) try {
      const r = await askOne(id, t.provider, q, 45_000)
      usd += r.usd
      const merged = readMerged(r.text, t.provider)
      if (merged) return await end({ status: '완료', merged })
    } catch (e) { said(e) }
    await end({ status: '실패', error: '답은 받았지만 한 답으로 정리하지 못했습니다. 아래에서 각자의 답을 볼 수 있습니다.' })
  } catch (e) {
    await end({ status: '실패', error: said(e) })
  } finally { running.delete(id) }
}
// 시간이 다 돼 멈추면 '하는 중'으로 남지 않게
addEventListener('beforeunload', () => { for (const id of running) void sb.from('ai_team_requests').update({ status: '실패', error: '시간이 오래 걸려 멈췄습니다. 다시 물어 주세요.', done_at: new Date().toISOString() }).eq('id', id).is('done_at', null).then(() => {}) })

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } })
    if ((await caller.rpc('is_admin')).data !== true) return json({ error: '관리자만 쓸 수 있습니다.' }, 403)
    const by = (await caller.auth.getUser()).data.user?.id
    if (!by) return json({ error: '다시 로그인해 주세요.' }, 401)
    const b = await req.json().catch(() => ({})) as { action?: string; provider?: string; key?: string; question?: string; kind?: string; providers?: string[] }

    if (b.action === 'connect' || b.action === 'share') {
      const p = b.provider as Exclude<Provider, 'claude'>
      const shared = b.action === 'share'
      if (!['openai', 'google', 'meta', 'xai'].includes(p) || (shared && p !== 'openai')) return json({ error: '연결할 AI를 골라 주세요.' }, 400)
      const key = shared ? Deno.env.get('WKLY_OPENAI_PILOT_KEY') ?? '' : (b.key ?? '').trim()
      if (!keyFits(p, key)) return json({ error: shared ? '제작실에 등록한 열쇠가 없습니다.' : '복사한 글이 이 회사의 열쇠가 아닙니다. 다시 복사해 주세요.' }, 400)
      // 맞는 열쇠일 때만 저장해, 잘못 붙여 넣어도 쓰던 열쇠가 남는다
      try { await checkKey(p, key) } catch (e) { return json({ error: said(e) }, 400) }
      await db('ai_team_key_save', { p_provider: p, p_value: shared ? null : key, p_shared: shared })
      return json({ ok: true })
    }
    if (b.action === 'ask') {
      const question = (b.question ?? '').trim(), kind = b.kind as Kind
      const who = PROVIDERS.filter(p => b.providers?.includes(p))
      if (question.length < 2 || question.length > QUESTION_MAX) return json({ error: `물음을 2자에서 ${QUESTION_MAX.toLocaleString()}자 사이로 적어 주세요.` }, 400)
      if (!Object.hasOwn(KINDS, kind) || !who.length) return json({ error: '함께 답할 AI를 골라 주세요.' }, 400)
      const found = who.some(p => p !== 'claude') ? privateIn(question) : null
      if (found) return json({ error: `${found}이(가) 들어 있어 다른 회사 AI에는 보내지 않습니다. 그 부분을 지우거나 ${NAMES.claude}만 골라 주세요.` }, 400)
      const r = await db<{ id?: string; say?: string }>('ai_team_start', { p_by: by, p_kind: kind, p_question: question, p_providers: who })
      if (!r.id) return json({ error: r.say ?? '시작하지 못했습니다.' }, 409)
      EdgeRuntime.waitUntil(work(r.id, kind, question, who))
      return json({ id: r.id })
    }
    return json({ error: '할 수 없는 일입니다.' }, 400)
  } catch (e) {
    return json({ error: e instanceof TeamError ? e.message : (said(e), '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.') }, 500)
  }
})
