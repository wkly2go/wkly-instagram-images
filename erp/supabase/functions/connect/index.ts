// 외부 연결 (2026-12-25 대표 '클로드에서 mcp를 설치할때 외부싸이트에 자동으로 연결하는 방법을 우리 인트라넷에 넣어서 쉽게 설치하고 게정 연결하고')
//  - POST(관리자): start = 로그인 주소 만들기 · check = 연결 확인 · remove = 끊기
//  - GET: 그 사이트가 로그인 뒤 돌려보내는 곳. 관리자가 15분 안에 만든 한 번짜리 state 가 없으면 아무것도 안 함(그래서 verify_jwt false)
//  - 토큰은 금고에만. 화면 · 기록 · 답에 넣지 않는다. 사이트의 기능은 목록만 읽고 실행하지 않는다
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { ConnectError, discover, exchange, introduce, issOk, loginUrl, random, renew, revoke, safeUrl, tools, type Client, type Plan, type Token } from './mcp.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
const back = (ok: boolean, msg: string) => new Response(null, { status: 302, headers: { Location: `https://wkly-erp.pages.dev/connect?${new URLSearchParams({ done: ok ? 'ok' : 'fail', msg: msg.slice(0, 200) })}`, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } })

type Kept = Pick<Plan, 'url' | 'token' | 'resource' | 'revoke'> & { client: Client | null; got: Token | null }
type Flow = { plan: Plan; client: Client; verifier: string; name: string; by: string }

async function db<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args)
  if (error) throw new Error(fn)
  return data as T
}
/** 확인한 뒤 저장. 기능 목록을 못 받아도 로그인이 됐으면 남기고 이유를 적는다 */
async function keep(name: string, by: string, k: Kept) {
  let found: Awaited<ReturnType<typeof tools>> = [], problem: string | null = null
  try { found = await tools(k.url, k.got?.access ?? null, fetch) } catch (e) { problem = e instanceof ConnectError ? e.message : '확인하지 못했습니다.' }
  await db('connect_save', { p_url: k.url, p_name: name, p_by: by, p_secret: JSON.stringify(k), p_tools: found, p_error: problem })
  return problem
}

async function finish(q: URLSearchParams): Promise<Response> {
  const flow = /^[\w-]{43}$/.test(q.get('state') ?? '') ? await db<Flow | null>('connect_flow_take', { p_state: q.get('state') }) : null
  if (!flow) return back(false, '연결 시간이 지났습니다. 다시 눌러 주세요.')
  if (!issOk(flow.plan, q.get('iss'))) return back(false, '다른 사이트의 답이 섞여 연결을 멈췄습니다.')
  if (q.get('error') || !q.get('code')) return back(false, q.get('error') === 'access_denied' ? '허용을 누르지 않아 연결하지 않았습니다.' : `${flow.name}에서 연결을 받지 않았습니다.`)
  const { url, token, resource, revoke: off } = flow.plan
  const got = await exchange(flow.plan, flow.client, q.get('code')!, flow.verifier, fetch)
  const problem = await keep(flow.name, flow.by, { url, token, resource, revoke: off, client: flow.client, got })
  return problem ? back(false, `${flow.name}에 로그인했지만 확인하지 못했습니다. ${problem}`) : back(true, `${flow.name}에 연결했습니다.`)
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const known = (e: unknown) => {
    if (e instanceof ConnectError) return e.message
    console.error('connect', e instanceof Error ? e.message.slice(0, 80) : 'error')
    return '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.'
  }
  if (req.method === 'GET') try { return await finish(new URL(req.url).searchParams) } catch (e) { return back(false, known(e)) }
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } })
    if ((await caller.rpc('is_admin')).data !== true) return json({ error: '관리자만 연결할 수 있습니다.' }, 403)
    const by = (await caller.auth.getUser()).data.user?.id
    if (!by) return json({ error: '다시 로그인해 주세요.' }, 401)
    const body = await req.json().catch(() => ({})) as { action?: string; url?: string; name?: string; id?: string }

    if (body.action === 'start') {
      const site = safeUrl(body.url ?? ''), name = (body.name ?? '').trim().slice(0, 40) || site.hostname
      const plan = await discover(site.href, fetch)
      if (!plan) {
        const problem = await keep(name, by, { url: site.href, token: '', resource: site.href, revoke: null, client: null, got: null })
        if (problem) throw new ConnectError(problem)
        return json({ done: true })
      }
      const client = await introduce(plan, fetch), state = random(), verifier = random()
      await db('connect_flow_put', { p_state: state, p_flow: { plan, client, verifier, name, by } satisfies Flow })
      return json({ login: await loginUrl(plan, client, state, verifier) })
    }
    const row = await db<{ name: string; secret: string } | null>('connect_secret_get', { p_id: body.id })
    if (!row) return json({ error: '연결을 찾지 못했습니다.' }, 404)
    const k = JSON.parse(row.secret) as Kept
    if (body.action === 'remove') {
      if (k.revoke && k.client && k.got) await revoke(k.revoke, k.client, k.got.refresh ?? k.got.access, fetch)
      await db('connect_remove', { p_id: body.id })
      return json({ ok: true })
    }
    if (body.action === 'check') {
      if (k.got?.refresh && k.client && k.got.expires_at && Date.parse(k.got.expires_at) < Date.now() + 60_000) {
        k.got = await renew(k, k.client, k.got.refresh, fetch)
        // 한 번 쓴 refresh 토큰은 버려지는 곳이 많아 확인보다 먼저 저장
        await db('connect_secret_put', { p_id: body.id, p_secret: JSON.stringify(k) })
      }
      const problem = await keep(row.name, by, k)
      if (problem) throw new ConnectError(problem)
      return json({ ok: true })
    }
    return json({ error: '요청 형식을 확인해 주세요.' }, 400)
  } catch (e) { return json({ error: known(e) }, 400) }
})
