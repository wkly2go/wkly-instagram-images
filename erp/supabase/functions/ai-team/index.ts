import { grantText, GrantError } from './grant.ts'
import { acceptsFreeTeam, FREE_ONLY, type RouteStatus } from './freeOnly.ts'
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { askLlama, FREE_DONE, TeamError, type Reply } from './providers.ts'
import { KINDS, plain, privateIn, PROVIDERS, QUESTION_MAX, type Kind, type Provider } from './rules.ts'
import { readPlan, type Plan } from './roles.ts'
import { runTeam } from './workflow.ts'

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }
const cors = { 'Access-Control-Allow-Origin': 'https://wkly-erp.pages.dev', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const running = new Set<string>()

async function db<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw new Error(fn)
  return data as T
}
type Said = Reply & { model: string; usd: 0 }
async function askLlamaOnce(q: { system: string; prompt: string }, ms: number): Promise<Said> {
  const t = await db<{ ticket?: string; free_only?: boolean; say?: string }>('ai_team_ticket')
  if (!t?.ticket || t.free_only !== true) throw new TeamError(t?.say || FREE_ONLY)
  const done = (ok: boolean, r?: { input: number; output: number; neurons: number | null }, note = '') => sb.rpc('ai_spare_done', { p_ticket: t.ticket, p_ok: ok, p_input: r?.input ?? 0, p_output: r?.output ?? 0, p_neurons: r?.neurons ?? null, p_note: note })
  try {
    const r = await askLlama(t.ticket, { ...q, max: 1500 }, ms)
    await done(true, r)
    return { ...r, model: 'Llama 4 Scout', usd: 0 }
  } catch (e) { await done(false, undefined, !(e instanceof TeamError) ? 'error' : e.message === FREE_DONE ? 'daily allocation' : e.message); throw e }
}

async function askOne(p: Provider, q: { system: string; prompt: string }, ms: number) {
  if (p === 'openai') {
    if (privateIn(q.prompt) || privateIn(q.prompt.normalize('NFKC').replace(/[\s\u200b-\u200f\ufeff]/gu,''))) throw new TeamError('민감한 내용은 보낼 수 없습니다.')
    try {
      const r = await grantText(sb, 'chatgpt', 'team', 'together', q.system, q.prompt)
      if (privateIn(r.after)) throw new TeamError('민감한 응답을 차단했습니다.')
      return { text: plain(r.after), model:r.model, usd:0 as const }
    } catch(e) { if(e instanceof GrantError) throw new TeamError(e.message); throw e }
  }
  if (p !== 'meta') throw new TeamError(FREE_ONLY)
  // ai_team_ticket checks both quota pools, the provider switch and key state under the same lock.
  const r = await askLlamaOnce(q, ms)
  if (!r.text) throw new TeamError('빈 답이 왔습니다.')
  return { ...r, text: plain(r.text) + (r.cut ? '\n(길어서 여기까지만 받았습니다)' : '') }
}
const said = (e: unknown) => { if (e instanceof TeamError) return e.message; console.error('ai-team', e instanceof Error ? e.message.slice(0, 120) : 'error'); return '답을 받지 못했습니다.' }

async function work(id: string, kind: Kind, question: string, who: Provider[], plan?: Plan) {
  running.add(id)
  const persist = async (patch: Record<string, unknown>) => {
    const { error } = await sb.from('ai_team_requests').update(patch).eq('id', id).is('done_at', null)
    if (error) throw new Error('ai-team save')
  }
  try {
    await runTeam({ kind, question, who, plan }, {
      free: p => p === 'meta' || p === 'openai', ask: askOne, persist, problem: said,
    })
  } catch (e) {
    await persist({ status: '실패', error: said(e), done_at: new Date().toISOString() })
  } finally { running.delete(id) }
}
// 시간이 다 돼 멈추면 '하는 중'으로 남지 않게
addEventListener('beforeunload', () => { for (const id of running) void sb.from('ai_team_requests').update({ status: '실패', error: '시간이 오래 걸려 멈췄습니다. 다시 물어 주세요.', done_at: new Date().toISOString() }).eq('id', id).is('done_at', null).then(() => {}) })

Deno.serve(async req => {
  if (req.headers.has('origin') && req.headers.get('origin') !== cors['Access-Control-Allow-Origin']) return json({error:'인트라넷에서만 요청할 수 있습니다.'},403)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } })
    if ((await caller.rpc('is_admin')).data !== true) return json({ error: '관리자만 쓸 수 있습니다.' }, 403)
    const user = (await caller.auth.getUser()).data.user
    const by = user?.id
    if (!by || user?.is_anonymous) return json({ error: '다시 로그인해 주세요.' }, 401)
    const profile = await caller.from('profiles').select('active,is_agent,role').eq('id',by).single()
    if (profile.error || profile.data?.active !== true || profile.data.is_agent !== false || profile.data.role !== 'admin') return json({error:'관리자만 쓸 수 있습니다.'},403)
    const b = await req.json().catch(() => ({})) as { action?: string; provider?: string; key?: string; question?: string; kind?: string; providers?: string[]; plan?: unknown }

    if (b.action === 'connect' || b.action === 'share') return json({error: FREE_ONLY},409)
    if (b.action === 'ask' || b.action === 'divide') {
      if (typeof b.question !== 'string' || typeof b.kind !== 'string' || !Array.isArray(b.providers)) return json({ error: '물음과 AI를 확인해 주세요.' }, 400)
      const question = b.question.trim(), kind = b.kind as Kind
      const who = PROVIDERS.filter(p => b.providers?.includes(p))
      if (question.length < 2 || question.length > QUESTION_MAX) return json({ error: `물음을 2자에서 ${QUESTION_MAX.toLocaleString()}자 사이로 적어 주세요.` }, 400)
      if (!Object.hasOwn(KINDS, kind) || !who.length) return json({ error: '함께 답할 AI를 골라 주세요.' }, 400)
      const plan = readPlan(b.plan, who)
      if (b.action === 'divide' ? !plan || b.providers.length !== who.length : b.plan !== undefined) return json({ error: '두 곳 이상을 고르고 역할과 종합 담당을 확인해 주세요.' }, 400)
      const found = privateIn(question)
      if (found) return json({ error: found + ' 등 민감한 내용은 보낼 수 없습니다.' }, 400)
      const status = await caller.rpc('ai_team_status')
      if (status.error || who.length !== b.providers.length || !acceptsFreeTeam(status.data as RouteStatus[], who, !!plan)) {
        return json({ error: FREE_ONLY }, 409)
      }
      const r = await db<{ id?: string; say?: string }>('ai_team_start', { p_by: by, p_kind: kind, p_question: question, p_providers: who })
      if (!r.id) return json({ error: r.say ?? '시작하지 못했습니다.' }, 409)
      EdgeRuntime.waitUntil(work(r.id, kind, question, who, plan ?? undefined))
      return json({ id: r.id })
    }
    return json({ error: '할 수 없는 일입니다.' }, 400)
  } catch (e) {
    return json({ error: e instanceof TeamError ? e.message : (said(e), '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.') }, 500)
  }
})
