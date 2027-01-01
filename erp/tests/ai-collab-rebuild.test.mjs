// AI 협업의 유료 호출은 저장소로 다시 만들어도 막혀 있다 (2027-01-02 최종 기획서 7-4)
//  서버 함수 ai-team 은 실제 코드를 가짜 AI 에 이어 끝까지 돌린다. 진짜 AI 는 부르지 않는다
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import vm from 'node:vm'
import ts from 'typescript'
import * as providers from '../supabase/functions/ai-team/providers.ts'
import * as rules from '../supabase/functions/ai-team/rules.ts'
import { apply, as, BOSS, db, KEY, LOCKS, OLD, setup, STAFF, svc } from './ai-team-fixture.mjs'

const ALL = ['claude', 'openai', 'google', 'meta', 'xai']
const COMBOS = [...ALL.map(p => [p]), ...ALL.flatMap((a, i) => ALL.slice(i + 1).map(b => [a, b])), ALL]
const clean = () => db.exec('delete from private.ai_team_calls; delete from public.ai_team_requests; delete from private.ai_spare_calls')
const allOn = () => db.exec('update private.ai_team_members set use = true')
const proof = (from, to) => db.query(`insert into private.ai_team_free_proof values ('wkly-erp.pages.dev/ai-spare', 'workers_free', true, now() + $1::interval, now() + $2::interval)
  on conflict (endpoint) do update set verified_at = excluded.verified_at, valid_until = excluded.valid_until`, [from, to])
/** 지금 열려 있는 확인 지점: 시작 16 · 사용 예약 · 열쇠 · 무료 표 */
async function open() {
  const o = []
  for (const c of COMBOS) { if ((await svc('ai_team_start', BOSS, 'opinion', '가상 질문입니다', c)).id) o.push(`start:${c}`); await clean() }
  for (const p of ALL) {
    if ((await svc('ai_team_hold', null, p, 100, 100).catch(() => ({}))).call) o.push(`hold:${p}`)
    const k = await svc('ai_team_key_get', p)
    if (k.key || k.shared || (p !== 'meta' && k.use)) o.push(`key:${p}`)
  }
  if ((await svc('ai_team_ticket')).ticket) o.push('ticket')
  await clean()
  return o
}
before(async () => { await setup(); for (const p of ['openai', 'google', 'xai']) await svc('ai_team_key_save', p, KEY, false); await allOn() })
after(() => db.close())

test('다시 만들기: 잠금 두 파일까지 적용하면 열린 곳이 없고, 두 번 적용해도 같다', async () => {
  assert.equal((await open()).length, 25, '잠금 전에는 열려 있음(시험이 실제로 재는지)')
  await apply(...LOCKS); assert.deepEqual(await open(), [])
  await apply(...LOCKS); assert.deepEqual(await open(), [])
})
test('무료 확인: 없거나 지나면 모두 막고, 유효해도 무료 AI 만 연다', async () => {
  await proof('0', '30 minutes'); assert.deepEqual(await open(), ['start:meta', 'ticket'])
  await proof('-50 minutes', '-1 minute'); assert.deepEqual(await open(), [])
})
test('제작실: 어느 AI · 어느 일이든 멈추고 까닭이 온다. 화면에서 바로 부를 수 없다', async () => {
  for (const p of ['chatgpt', 'claude']) for (const s of ['wkly-draft', 'wkly-review', 'wkly-translate']) {
    const r = await svc('wkly_editor_hold', p, 'm', s, 'a'.repeat(64))
    assert.deepEqual([r.stop, r.job], ['free_only', undefined]); assert.match(r.say, /멈췄습니다/)
  }
  for (const [role, user] of [['authenticated', BOSS], ['authenticated', STAFF], ['anon', '']]) for (const q of ["select public.wkly_editor_hold('a', 'b', 'c', 'd')", "select public.ai_team_key_get('claude')"]) await assert.rejects(as(role, q, [], user), e => e.code === '42501')
})
test('공용 한도와 예비 AI 함수는 바뀌지 않는다', async () => {
  const mark = async () => (await db.query("select md5(string_agg(prosrc, '' order by proname)) h from pg_proc where proname = any($1)", [['ai_budget_now', 'ai_budget_group', 'ai_spare_open', 'ai_spare_use', 'ai_spare_done']])).rows[0].h
  const was = await mark(); await apply(LOCKS[1]); assert.equal(await mark(), was)
})

/** 서버 함수를 실제 코드 그대로 돌린다. start 를 속여(예전에 시작한 물음처럼) 첫 잠금을 지나게 해도 둘째 잠금이 막는지 본다 */
async function serve(who, { skipStart = false, answer = '무료 답입니다' } = {}) {
  const called = [], saved = []
  const fetch = async url => { called.push(new URL(String(url)).host + new URL(String(url)).pathname); return new Response(JSON.stringify({ response: answer, usage: { prompt_tokens: 5, completion_tokens: 5 }, neurons: 10 })) }
  class Anthropic { beta = { messages: { stream: () => { called.push('claude'); throw new Error('불렀음') } } } }
  const rpc = async (fn, args = {}) => {
    try {
      if (fn === 'is_admin') return { data: true }
      if (fn === 'ai_budget_state') return { data: { ok: true } }
      if (fn === 'ai_team_start' && skipStart) return { data: { id: randomUUID() } }
      const keys = Object.keys(args)
      return { data: Object.values((await as('service_role', `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')})`, Object.values(args)))[0])[0] }
    } catch (e) { return { data: null, error: e } }
  }
  const client = { rpc, auth: { getUser: async () => ({ data: { user: { id: BOSS } } }) }, from: () => ({ update: patch => { saved.push(structuredClone(patch)); return { eq: () => ({ is: async () => ({}) }) } } }) }
  let handler, job
  const box = { exports: {}, console: { error() {} }, Response, AbortSignal, structuredClone, addEventListener() {}, EdgeRuntime: { waitUntil: p => { job = p } },
    Deno: { env: { get: k => (k.endsWith('_URL') ? 'https://x.test' : 'server-key') }, serve: f => { handler = f } },
    require: n => n.includes('anthropic') ? { __esModule: true, default: Anthropic } : n.includes('supabase') ? { createClient: () => client } : n.includes('rules') ? rules
      : { ...providers, askLlama: (t, q, ms) => providers.askLlama(t, q, ms, fetch), ask: (p, k, q, ms) => providers.ask(p, k, q, ms, fetch), checkKey: (p, k) => providers.checkKey(p, k, fetch) } }
  const src = await readFile(new URL('../supabase/functions/ai-team/index.ts', import.meta.url), 'utf8')
  vm.runInNewContext(ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, box)
  const res = await handler(new Request('https://x.test', { method: 'POST', body: JSON.stringify({ action: 'ask', kind: 'opinion', question: '가상 질문입니다', providers: who }) }))
  await job
  await clean()
  return { status: res.status, body: await res.json(), called, last: saved.at(-1) }
}
test('서버 함수 끝까지: 첫 잠금을 지나더라도 유료 AI 는 한 번도 부르지 않는다', async () => {
  await proof('-50 minutes', '-1 minute')
  const shut = await serve(ALL); assert.deepEqual([shut.status, shut.called], [409, []]); assert.match(shut.body.error, /무료/)
  const none = await serve(ALL, { skipStart: true })
  assert.deepEqual(none.called, []); assert.equal(none.last.status, '실패'); assert.ok(none.last.answers.every(t => t.error))
  await proof('0', '30 minutes')
  const free = await serve(ALL, { skipStart: true })
  assert.deepEqual(free.called, ['wkly-erp.pages.dev/ai-spare'], '무료 AI 한 곳만')
  assert.equal(free.last.merged.by, 'meta')
})
test('경고: 첫 판을 다시 실행하면 잠금이 풀린다. 그래서 운영에 다시 실행하지 않는다', async () => {
  await proof('-50 minutes', '-1 minute')
  await apply(OLD); await allOn(); assert.equal((await open()).length, 25)
  const r = await serve(['claude'], { skipStart: true }); assert.deepEqual(r.called, ['claude'], '이 시험이 실제 호출을 잡아내는지')
  await apply(...LOCKS); assert.deepEqual(await open(), [])
})
