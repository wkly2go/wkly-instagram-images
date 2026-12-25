import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CALLBACK, CLIENT_DOC, ConnectError, discover, exchange, introduce, issOk, loginUrl, renew, safeUrl, tools, type Plan } from '../supabase/functions/connect/mcp.ts'
import { KEY_SITES, LOGIN_SITES, keyOf } from '../src/lib/connectCatalog.ts'

const J = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', ...headers } })
interface Seen { url: string; init: RequestInit }
/** 주소를 보고 답하는 가짜 사이트 */
const site = (over: { as?: object; prm?: object; first?: () => Response; register?: () => Response } = {}) => {
  const seen: Seen[] = []
  const f = async (url: string, init: RequestInit = {}) => {
    seen.push({ url, init })
    if (url === 'https://mcp.site.com/mcp') return over.first?.() ?? J({}, 401, { 'www-authenticate': 'Bearer error="invalid_token", resource_metadata="https://mcp.site.com/prm", scope="read"' })
    if (url === 'https://mcp.site.com/prm') return J({ resource: 'https://mcp.site.com/mcp', authorization_servers: ['https://login.site.com/t1'], ...over.prm })
    if (url === 'https://login.site.com/.well-known/oauth-authorization-server/t1') return J({ issuer: 'https://login.site.com/t1', authorization_endpoint: 'https://login.site.com/auth?x=1', token_endpoint: 'https://login.site.com/token', registration_endpoint: 'https://login.site.com/reg', code_challenge_methods_supported: ['S256'], scopes_supported: ['read', 'offline_access'], ...over.as })
    if (url === 'https://login.site.com/reg') return over.register?.() ?? J({ client_id: 'c1', client_secret: 's1', token_endpoint_auth_method: 'client_secret_basic' }, 201)
    if (url === 'https://login.site.com/token') return J({ access_token: 'A', expires_in: 3600 })
    return J({}, 404)
  }
  return { f, seen }
}

test('공개된 https 주소만 부른다', () => {
  for (const u of ['http://a.com', 'https://localhost/x', 'https://127.0.0.1/x', 'https://[::1]/', 'https://0x7f000001/', 'https://2130706433/', 'https://a.internal/', 'https://localhost./', 'https://a.com:8443/', 'https://u:p@a.com/', 'abc']) assert.throws(() => safeUrl(u), ConnectError, u)
  assert.equal(safeUrl(' https://mcp.a.com/mcp#x ').href, 'https://mcp.a.com/mcp')
})
test('주소 하나로 로그인 주소까지 만든다 (PKCE · state · resource)', async () => {
  const { f, seen } = site()
  const p = (await discover('https://mcp.site.com/mcp', f))!
  assert.equal(p.scope, 'read offline_access')
  const c = await introduce(p, f)
  assert.deepEqual(c, { id: 'c1', secret: 's1', method: 'client_secret_basic' })
  const reg = JSON.parse(String(seen.at(-1)!.init.body))
  assert.deepEqual([reg.redirect_uris, reg.application_type], [[CALLBACK], 'web'])
  // RFC 7636 부록 B 의 값
  const q = new URL(await loginUrl(p, c, 'ST', 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).searchParams
  assert.equal(q.get('code_challenge'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  assert.deepEqual([q.get('x'), q.get('state'), q.get('resource'), q.get('redirect_uri')], ['1', 'ST', 'https://mcp.site.com/mcp', CALLBACK])
})
test('소개 문서를 읽는 곳이면 등록하지 않고, 문서 내용은 코드와 같다', async () => {
  const { f, seen } = site({ as: { client_id_metadata_document_supported: true } })
  assert.equal((await introduce((await discover('https://mcp.site.com/mcp', f))!, f)).id, CLIENT_DOC)
  assert.ok(!seen.some(s => s.url.endsWith('/reg')))
  const d = JSON.parse(readFileSync(new URL('../public/connect-client.json', import.meta.url), 'utf8'))
  assert.deepEqual([d.client_id, d.redirect_uris], [CLIENT_DOC, [CALLBACK]])
})
test('서로 맞지 않거나 안전하지 않은 곳은 멈춘다', async () => {
  const no = (o: Parameters<typeof site>[0], m: RegExp) => assert.rejects(discover('https://mcp.site.com/mcp', site(o).f), m)
  await no({ as: { issuer: 'https://evil.com' } }, /서로 맞지 않아/)
  await no({ prm: { resource: 'https://other.com/mcp' } }, /주소와 맞지 않아/)
  await no({ as: { code_challenge_methods_supported: undefined } }, /안전하게/)
  await no({ as: { token_endpoint: 'http://login.site.com/token' } }, /공개 주소만/)
  await no({ first: () => J({}, 404) }, /지원하지 않습니다/)
  const { f } = site({ register: () => J({}, 403) })
  await assert.rejects(introduce((await discover('https://mcp.site.com/mcp', f))!, f), /허락한 프로그램만/)
  assert.equal(await discover('https://mcp.site.com/mcp', site({ first: () => J({}) }).f), null)
})
test('다른 사이트의 답은 받지 않는다', () => {
  const p = { issuer: 'https://a.com', issRequired: true }
  assert.deepEqual([issOk(p, 'https://a.com'), issOk(p, 'https://a.com/'), issOk(p, null), issOk({ ...p, issRequired: false }, null), issOk({ ...p, issRequired: false }, 'https://b.com')], [true, false, false, true, false])
})
test('토큰: 비밀은 머리글로, 새 refresh 를 안 주면 쓰던 것을 둔다', async () => {
  const { f, seen } = site()
  const p = { token: 'https://login.site.com/token', resource: 'https://mcp.site.com/mcp' } as Plan
  const c = { id: 'c1', secret: 's1', method: 'client_secret_basic' as const }
  assert.equal((await exchange(p, c, 'CODE', 'V', f)).refresh, null)
  const b = new URLSearchParams(String(seen[0].init.body))
  assert.deepEqual([b.get('code_verifier'), b.get('resource'), b.get('client_secret')], ['V', 'https://mcp.site.com/mcp', null])
  assert.equal((seen[0].init.headers as Record<string, string>).Authorization, `Basic ${btoa('c1:s1')}`)
  assert.equal((await renew(p, c, 'R', f)).refresh, 'R')
})
test('기능 목록: 이벤트 줄로 답해도, 여러 쪽이어도 이름만 받는다', async () => {
  const methods: string[] = []
  const f = async (_u: string, init: RequestInit = {}) => {
    const m = JSON.parse(String(init.body)); methods.push(m.method)
    if (m.method === 'initialize') return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-06-18' } })}\n\n`, { headers: { 'content-type': 'text/event-stream', 'mcp-session-id': 'S' } })
    assert.equal((init.headers as Record<string, string>)['Mcp-Session-Id'], 'S')
    if (m.method !== 'tools/list') return new Response(null, { status: 202 })
    return J({ jsonrpc: '2.0', id: m.id, result: m.params?.cursor ? { tools: [{ name: 'b', annotations: { title: '보기', readOnlyHint: true } }] } : { tools: [{ name: 'a' }], nextCursor: 'n' } })
  }
  assert.deepEqual(await tools('https://mcp.site.com/mcp', 'T', f), [{ name: 'a', title: 'a', read: false }, { name: 'b', title: '보기', read: true }])
  assert.ok(!methods.includes('tools/call'))
  await assert.rejects(tools('https://mcp.site.com/mcp', 'T', async () => J({}, 401)), /다시 연결/)
})
test('같은 사이트를 로그인과 열쇠 두 줄로 보이지 않는다', () => {
  const names = [...LOGIN_SITES, ...KEY_SITES].map(s => s.name)
  assert.equal(new Set(names).size, names.length)
  assert.ok(!LOGIN_SITES.some(s => s.url.includes('buffer.com')))
})
test('엉뚱한 글은 열쇠로 받지 않는다', () => {
  assert.equal(keyOf('bing', ` ${'a1'.repeat(16)}\n`), 'a1'.repeat(16))
  assert.equal(keyOf('bing', '안녕하세요'), null)
  assert.equal(keyOf('slack', `figd_${'x'.repeat(30)}`), null)
  assert.equal(keyOf('buffer', '여러 낱말이 든 긴 글을 잘못 복사한 경우입니다 정말로'), null)
})
