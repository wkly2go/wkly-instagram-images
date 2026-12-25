// 클로드의 커넥터와 같은 방식(MCP 인증 규격 2026-07-28)으로 바깥 사이트에 연결하는 절차 — 순수 함수(시험 tests/connect.test.ts)
// 주소 하나로 로그인 화면을 찾고(RFC 9728 · 8414), 우리 인트라넷을 알리고(CIMD, 없으면 자동 등록), 로그인 뒤 받은 코드를 토큰으로 바꾼다
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>
export class ConnectError extends Error {}

export const CALLBACK = 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/connect'
/** 우리 인트라넷 소개 문서 (public/connect-client.json). 이 주소가 곧 client_id */
export const CLIENT_DOC = 'https://wkly-erp.pages.dev/connect-client.json'
const CLIENT_NAME = 'WKLY 인트라넷'
const VERSION = '2025-11-25'

type Json = Record<string, unknown>
const str = (v: unknown) => typeof v === 'string' ? v : ''
const list = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []

/** 바깥에 공개된 https 주소만 (서버가 안쪽 주소를 부르지 않게) */
export function safeUrl(raw: string): URL {
  let u: URL
  try { u = new URL(raw.trim()) } catch { throw new ConnectError('주소를 확인해 주세요.') }
  const h = u.hostname
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !h.includes('.') || h.endsWith('.') || h.startsWith('[') || /^[\d.]+$/.test(h) || /\.(local|localhost|internal|lan|home|arpa|test)$/.test(h))
    throw new ConnectError('https로 시작하는 공개 주소만 연결할 수 있습니다.')
  u.hash = ''
  return u
}
/** 끝의 / 만 다른 것은 같은 주소로 봄 */
const bare = (s: string) => s.replace(/\/$/, '')

const call = (f: Fetch, url: string, init: RequestInit = {}) =>
  f(safeUrl(url).href, { ...init, redirect: 'manual', signal: AbortSignal.timeout(15_000) }).catch(() => { throw new ConnectError('사이트가 답하지 않습니다. 잠시 뒤 다시 해 주세요.') })
async function doc(f: Fetch, url: string): Promise<Json | null> {
  const r = await call(f, url, { headers: { Accept: 'application/json' } })
  const b = r.ok ? await r.json().catch(() => null) : null
  return b && typeof b === 'object' && !Array.isArray(b) ? b as Json : null
}
async function first(f: Fetch, urls: string[]): Promise<Json | null> {
  for (const u of urls) { const d = await doc(f, u); if (d) return d }
  return null
}

const rpc = (id: number | null, method: string, params?: Json) => JSON.stringify({ jsonrpc: '2.0', ...(id === null ? {} : { id }), method, ...(params ? { params } : {}) })
const post = (f: Fetch, url: string, body: string, headers: Record<string, string> = {}) =>
  call(f, url, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers }, body })
const HELLO = () => rpc(1, 'initialize', { protocolVersion: VERSION, capabilities: {}, clientInfo: { name: 'wkly-intranet', version: '1.0.0' } })

export interface Plan {
  url: string; resource: string; issuer: string; issRequired: boolean
  authorize: string; token: string; revoke: string | null; register: string | null; cimd: boolean; scope: string | null; methods: string[]
}
/** 주소 하나로 로그인에 필요한 것을 모두 찾는다. 로그인이 필요 없는 곳이면 null */
export async function discover(raw: string, f: Fetch): Promise<Plan | null> {
  const u = safeUrl(raw), url = u.href
  const r = await post(f, url, HELLO())
  if (r.ok) { await r.body?.cancel(); return null }
  if (r.status !== 401) throw new ConnectError('이 주소는 자동 연결을 지원하지 않습니다. 사이트의 안내에 적힌 MCP 주소인지 확인해 주세요.')
  const said = r.headers.get('www-authenticate') ?? ''
  const part = (k: string) => new RegExp(`(?:^|[\\s,])${k}="([^"]*)"`, 'i').exec(said)?.[1] ?? ''
  const path = u.pathname === '/' ? '' : bare(u.pathname)
  const at = part('resource_metadata')
  const prm = await first(f, [...(at ? [at] : []), `${u.origin}/.well-known/oauth-protected-resource${path}`, ...(path ? [`${u.origin}/.well-known/oauth-protected-resource`] : [])])
  const resource = str(prm?.resource) || url
  if (safeUrl(resource).origin !== u.origin) throw new ConnectError('사이트가 알려 준 연결 정보가 주소와 맞지 않아 멈췄습니다.')
  const issuer = list(prm?.authorization_servers)[0] ?? u.origin
  const i = safeUrl(issuer), ip = i.pathname === '/' ? '' : bare(i.pathname)
  const as = await first(f, [`${i.origin}/.well-known/oauth-authorization-server${ip}`, `${i.origin}/.well-known/openid-configuration${ip}`, ...(ip ? [`${i.origin}${ip}/.well-known/openid-configuration`] : [])])
  if (!as || !str(as.authorization_endpoint) || !str(as.token_endpoint)) throw new ConnectError('이 사이트의 로그인 화면을 찾지 못했습니다.')
  if (bare(str(as.issuer)) !== bare(issuer)) throw new ConnectError('사이트가 알려 준 로그인 정보가 서로 맞지 않아 멈췄습니다.')
  if (!list(as.code_challenge_methods_supported).includes('S256')) throw new ConnectError('이 사이트의 로그인 방식은 안전하게 연결할 수 없습니다.')
  const scopes = part('scope') || list(prm?.scopes_supported).join(' ')
  const offline = scopes && list(as.scopes_supported).includes('offline_access') && !scopes.split(' ').includes('offline_access')
  return {
    url, resource, issuer: str(as.issuer), issRequired: as.authorization_response_iss_parameter_supported === true,
    authorize: safeUrl(str(as.authorization_endpoint)).href, token: safeUrl(str(as.token_endpoint)).href,
    revoke: str(as.revocation_endpoint) || null, register: str(as.registration_endpoint) || null,
    cimd: as.client_id_metadata_document_supported === true, scope: scopes ? scopes + (offline ? ' offline_access' : '') : null,
    methods: list(as.token_endpoint_auth_methods_supported),
  }
}

export interface Client { id: string; secret: string | null; method: 'none' | 'client_secret_post' | 'client_secret_basic' }
/** 우리 인트라넷을 그 사이트에 알린다: 소개 문서를 읽는 곳이면 그 주소로, 아니면 자동 등록 */
export async function introduce(p: Plan, f: Fetch): Promise<Client> {
  if (p.cimd) return { id: CLIENT_DOC, secret: null, method: 'none' }
  if (!p.register) throw new ConnectError('이 사이트는 자동 연결을 받지 않고 미리 등록한 프로그램만 받습니다.')
  const method = !p.methods.length || p.methods.includes('none') ? 'none' : p.methods.includes('client_secret_post') ? 'client_secret_post' : 'client_secret_basic'
  const r = await call(f, p.register, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_name: CLIENT_NAME, client_uri: 'https://wkly-erp.pages.dev', redirect_uris: [CALLBACK], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: method, application_type: 'web', ...(p.scope ? { scope: p.scope } : {}) }),
  })
  const b = await r.json().catch(() => ({})) as Json
  if (!r.ok || !str(b.client_id)) throw new ConnectError(r.status === 401 || r.status === 403 ? '이 사이트는 허락한 프로그램만 연결할 수 있어 우리 인트라넷을 받지 않습니다.' : '이 사이트가 자동 등록을 받지 않았습니다.')
  const secret = str(b.client_secret) || null, got = str(b.token_endpoint_auth_method)
  return { id: str(b.client_id), secret, method: !secret ? 'none' : got === 'client_secret_basic' || got === 'client_secret_post' ? got : method === 'none' ? 'client_secret_post' : method }
}

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const random = () => b64(crypto.getRandomValues(new Uint8Array(32)))
export async function loginUrl(p: Plan, c: Client, state: string, verifier: string): Promise<string> {
  const u = new URL(p.authorize)
  const challenge = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
  for (const [k, v] of Object.entries({ response_type: 'code', client_id: c.id, redirect_uri: CALLBACK, state, code_challenge: challenge, code_challenge_method: 'S256', resource: p.resource, ...(p.scope ? { scope: p.scope } : {}) })) u.searchParams.set(k, v)
  return u.href
}
/** 다른 곳의 답이 섞이지 않았는지 (RFC 9207) */
export const issOk = (p: Pick<Plan, 'issuer' | 'issRequired'>, iss: string | null) => iss === null ? !p.issRequired : iss === p.issuer

export interface Token { access: string; refresh: string | null; expires_at: string | null }
async function token(p: Pick<Plan, 'token' | 'resource'>, c: Client, grant: Record<string, string>, f: Fetch): Promise<Token> {
  const body = new URLSearchParams({ ...grant, resource: p.resource })
  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }
  if (c.method === 'client_secret_basic') headers.Authorization = `Basic ${btoa(`${encodeURIComponent(c.id)}:${encodeURIComponent(c.secret ?? '')}`)}`
  else { body.set('client_id', c.id); if (c.method === 'client_secret_post') body.set('client_secret', c.secret ?? '') }
  const r = await call(f, p.token, { method: 'POST', headers, body: body.toString() })
  const b = await r.json().catch(() => ({})) as Json
  if (!r.ok || !str(b.access_token)) throw new ConnectError(grant.grant_type === 'refresh_token' ? '연결이 끊겼습니다. 다시 연결해 주세요.' : '로그인은 했지만 연결을 마치지 못했습니다. 다시 눌러 주세요.')
  const sec = Number(b.expires_in)
  return { access: str(b.access_token), refresh: str(b.refresh_token) || null, expires_at: sec > 0 ? new Date(Date.now() + sec * 1000).toISOString() : null }
}
export const exchange = (p: Pick<Plan, 'token' | 'resource'>, c: Client, code: string, verifier: string, f: Fetch) =>
  token(p, c, { grant_type: 'authorization_code', code, redirect_uri: CALLBACK, code_verifier: verifier }, f)
/** 새 refresh 토큰을 주지 않는 곳은 쓰던 것을 그대로 */
export const renew = async (p: Pick<Plan, 'token' | 'resource'>, c: Client, refresh: string, f: Fetch) => {
  const t = await token(p, c, { grant_type: 'refresh_token', refresh_token: refresh }, f)
  return { ...t, refresh: t.refresh ?? refresh }
}
/** 그 사이트에서도 연결을 거둔다. 못 해도 우리 쪽 열쇠는 지운다 */
export async function revoke(url: string, c: Client, value: string, f: Fetch) {
  const body = new URLSearchParams({ token: value, client_id: c.id, ...(c.secret ? { client_secret: c.secret } : {}) })
  await call(f, url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() }).catch(() => null)
}

/** 답이 JSON 이든 이벤트 줄(SSE)이든 그 번호의 결과를 꺼낸다 */
async function answer(r: Response, id: number): Promise<Json> {
  if (r.status === 401) throw new ConnectError('연결이 끊겼습니다. 다시 연결해 주세요.')
  if (!r.ok) throw new ConnectError(`사이트가 답을 주지 않았습니다. (${r.status})`)
  const text = await r.text()
  const rows = (r.headers.get('content-type') ?? '').includes('event-stream')
    ? text.split(/\r?\n\r?\n/).map(e => e.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('\n')) : [text]
  for (const row of rows) {
    let m: Json | null = null
    try { m = JSON.parse(row) as Json } catch { continue }
    if (m?.id === id && m.result && typeof m.result === 'object') return m.result as Json
  }
  throw new ConnectError('사이트의 답을 읽지 못했습니다.')
}
export interface Tool { name: string; title: string; read: boolean }
/** 연결이 정말 되는지 보고, 쓸 수 있는 기능의 이름만 받는다 (기능을 실행하지는 않음) */
export async function tools(url: string, access: string | null, f: Fetch): Promise<Tool[]> {
  const auth: Record<string, string> = access ? { Authorization: `Bearer ${access}` } : {}
  const r = await post(f, url, HELLO(), auth)
  const session = r.headers.get('mcp-session-id'), hello = await answer(r, 1)
  const h = { ...auth, 'MCP-Protocol-Version': str(hello.protocolVersion) || VERSION, ...(session ? { 'Mcp-Session-Id': session } : {}) }
  await (await post(f, url, rpc(null, 'notifications/initialized'), h)).body?.cancel()
  const out: Tool[] = []
  let cursor = ''
  for (let page = 0; page < 10; page++) {
    const got = await answer(await post(f, url, rpc(page + 2, 'tools/list', cursor ? { cursor } : {}), h), page + 2)
    for (const t of (Array.isArray(got.tools) ? got.tools : []) as Json[]) {
      const a = (t.annotations ?? {}) as Json
      if (str(t.name)) out.push({ name: str(t.name).slice(0, 100), title: (str(t.title) || str(a.title) || str(t.name)).slice(0, 120), read: a.readOnlyHint === true })
    }
    cursor = str(got.nextCursor)
    if (!cursor) break
  }
  return out.slice(0, 300)
}
