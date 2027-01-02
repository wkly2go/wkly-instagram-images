// 함께 만들기 DB (20270102150000_ai_talk.sql): 관리자만, 한 번에 한 건, 지급 크레딧 확인이 있어야 시작
// 서버 함수 ai-team 은 실제 코드를 가짜 AI 와 이 임시 DB 에 이어 끝까지 돌린다. 진짜 AI 는 부르지 않는다
// 이 파일은 아직 운영에 적용하지 않았다 — 적용하는 날 ai-team-fixture 의 CHAIN 과 ai-collab-rebuild 의 지문에 함께 넣는다
import { before, beforeEach, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'
import { apply, as, boss, BOSS, BOSS2, db, setup, STAFF, svc } from './ai-team-fixture.mjs'

const GPT = 'gpt-5.4-mini-2026-03-17', HAIKU = 'claude-haiku-5-5', GOAL = '성수 팝업의 대기 줄 안내 방법을 정리해 주세요'
/** 이 파일을 적용한 뒤의 md5(prosrc) */
const WKLY_GRANT_HOLD = '1af7777b6484c49c7a13b4268af33398'
const TABLES = 'private.wkly_editor_jobs, private.wkly_gpt_approval, private.wkly_grant_checks, private.wkly_editor_policy, public.ai_team_requests, public.ai_talks, public.ai_talk_marks, public.ai_usage_log, public.app_settings'
const sql = (...lines) => db.exec(lines.join(';'))
/** 모든 확인을 마친 상태. 금액은 지어낸 값 */
const approve = () => sql(
  `insert into private.wkly_editor_policy(provider, model, confirmed_at, ends_at, expires_at, available_usd, limit_usd, console_reading) values
    ('chatgpt', '${GPT}', now(), now() + interval '10 days', now() + interval '300 days', 100, 4, null), ('claude', '${HAIKU}', now(), now() + interval '10 days', now() + interval '20 days', 50, 4, '{"balance_usd": 50}')`,
  `insert into private.wkly_gpt_approval values (true, 'org-testtest', 'proj_testtest', 100, 50, now(), now() + interval '24 hours', true, true)`,
  `insert into private.wkly_grant_checks(provider, balance_usd, billing_off, checked_by, valid_until) values ('claude', 50, true, '${BOSS}', now() + interval '24 hours')`,
  `insert into app_settings(key, value) values ('ai_budget', '{"limit_usd": 190}'), ('anthropic_free_credit', jsonb_build_object('paid_allowed', false, 'grants', jsonb_build_array(jsonb_build_object('left_usd', 50, 'expires_at', now() + interval '20 days'))))`,
  `insert into ai_model_rates(model, input_usd, output_usd, cache_read_usd, cache_write_usd) values ('${HAIKU}', 0.1, 0.5, 0.01, 0.125) on conflict (model) do nothing`)
const PAIR = ['claude', 'openai'], SEATS = ['claude', 'openai', 'claude', 'openai']
const start = (over = {}) => { const v = { by: BOSS, goal: GOAL, track: 'wkly', who: PAIR, seats: SEATS, stages: 2, ...over }; return svc('ai_talk_start', v.by, v.goal, v.track, v.who, v.seats, v.stages) }
const hold = (who, sig = 'a'.repeat(64), source = 'talk') => svc('wkly_grant_hold', source, sig, who)
const turn = (step, provider, text = '글') => ({ stage: 1, step, provider, model: 'm', text })

before(async () => { await setup(); await apply('20270102150000_ai_talk.sql') })
beforeEach(() => db.exec(`truncate ${TABLES} cascade; update private.ai_team_members set use = true, shared = false; delete from vault.secrets`))
after(() => db.close())

test('확인이 없으면 시작하지 못하고, 화면에는 곳마다 까닭이 보인다', async () => {
  assert.match((await start()).say, /확인/)
  const gates = await boss('ai_talk_status')
  assert.deepEqual(gates.map(g => g.provider), ['claude', 'openai', 'meta']); assert.ok(gates.every(g => g.why))
  await approve()
  const open = await boss('ai_talk_status')
  assert.deepEqual(open.filter(g => !g.why).map(g => g.provider), ['claude', 'openai'], '무료 Llama 는 무료 확인이 따로 있어야 함')
  await db.exec("update private.ai_team_members set use = false where provider = 'claude'")
  assert.match((await boss('ai_talk_status'))[0].why, /꺼져/); assert.match((await start()).say, /꺼져/)
})

test('시작: 관리자만, 두 곳이 서로 달라야 하고, 자리는 두 곳이 모두 맡아야 한다', async () => {
  await approve()
  for (const [name, over] of Object.entries({ '직원': { by: STAFF }, '짧은 과제': { goal: '짧음' }, '모르는 분야': { track: 'x' }, '같은 곳 둘': { who: ['openai', 'openai'], seats: ['openai', 'openai', 'openai', 'openai'] },
    '한쪽이 다 맡음': { seats: ['claude', 'claude', 'claude', 'claude'] }, '밖의 곳이 자리에': { seats: ['claude', 'openai', 'xai', 'openai'] }, '구간 넷': { stages: 4 }, '모르는 곳': { who: ['claude', 'xai'], seats: ['claude', 'xai', 'claude', 'xai'] } })) {
    const r = await start(over); assert.ok(r.say && !r.id, name)
  }
  const r = await start(); assert.ok(r.id)
  const row = (await db.query('select status, stages, seats, lease_until > now() as leased from ai_talks where id = $1', [r.id])).rows[0]
  assert.deepEqual([row.status, row.stages, row.seats, row.leased], ['진행 중', 2, SEATS, true])
  await assert.rejects(as('authenticated', 'select public.ai_talk_start($1, $2, $3, $4, $5, 1)', [BOSS, GOAL, 'wkly', PAIR, SEATS], BOSS), /permission denied/, '화면에서 바로 시작할 수 없음')
  await assert.rejects(as('anon', 'select public.ai_talk_status()'), /permission denied|관리자/)
})

test('한 번에 한 건, 하루 네 번까지', async () => {
  await approve()
  const a = await start(); assert.ok(a.id)
  assert.match((await start({ by: BOSS2 })).say, /끝난 뒤/, '다른 관리자가 시작해도 함께 센다')
  assert.equal(await as('authenticated', 'select public.ai_talk_stop($1) as ok', [a.id], BOSS2).then(r => r[0].ok), false, '남의 것은 멈추지 못함')
  assert.equal(await boss('ai_talk_stop', a.id), true)
  assert.deepEqual((await db.query('select status, error, done_at is not null as done from ai_talks')).rows[0], { status: '멈춤', error: '사람이 멈췄습니다.', done: true })
  await db.exec("insert into ai_team_requests(created_by, kind, question, providers) values ('" + BOSS + "', 'opinion', '가상 질문입니다', '{openai}')")
  assert.match((await start()).say, /끝난 뒤/, '함께 묻기가 도는 동안에도 기다림')
  await db.exec('truncate ai_team_requests cascade')
  for (let i = 0; i < 3; i++) { const r = await start(); assert.ok(r.id, String(i)); await boss('ai_talk_stop', r.id) }
  assert.match((await start()).say, /네 번/)
})

test('이어 가기: 앞 서버가 넘긴 것만, 한 곳만 잡는다. 소식이 끊긴 것은 다시 부르지 않고 닫는다', async () => {
  await approve()
  const { id } = await start()
  assert.equal(await svc('ai_talk_claim', id, BOSS), null, '도는 중에는 잡지 못함')
  await db.query("update ai_talks set status = '이어 가기', lease_until = null, turns = $2 where id = $1", [id, JSON.stringify([turn('shape', 'claude')])])
  assert.equal(await svc('ai_talk_claim', id, BOSS2), null, '남의 것은 잇지 못함')
  const got = await svc('ai_talk_claim', id, BOSS)
  assert.deepEqual([got.id, got.stages, got.seats, got.turns.length], [id, 2, SEATS, 1])
  assert.equal(await svc('ai_talk_claim', id, BOSS), null, '두 곳이 함께 잇지 않음')
  await db.query("update ai_talks set lease_until = now() - interval '4 minutes' where id = $1", [id])
  assert.equal(await svc('ai_talk_claim', id, BOSS), null)
  assert.match((await db.query('select status, error from ai_talks where id = $1', [id])).rows[0].error, /서버가 답하지 않아/)
  const again = await start(); assert.ok(again.id, '닫힌 뒤에는 새로 시작할 수 있음')
  await db.query("update ai_talks set created_at = now() - interval '41 minutes', status = '이어 가기', lease_until = null where id = $1", [again.id])
  assert.equal(await svc('ai_talk_claim', again.id, BOSS), null); assert.match((await db.query('select error from ai_talks where id = $1', [again.id])).rows[0].error, /40분/)
  await assert.rejects(as('authenticated', 'select public.ai_talk_claim($1, $2)', [id, BOSS], BOSS), /permission denied/)
})

test('부르는 길은 하나: talk 에서만 두 곳이 함께, 함께 묻기의 조건은 그대로', async () => {
  await approve()
  const c = await hold('claude'); assert.ok(c.job); assert.equal(c.model, HAIKU)
  const g = await hold('chatgpt', 'b'.repeat(64)); assert.ok(g.job); assert.equal(g.model, GPT)
  assert.match((await hold('chatgpt', 'c'.repeat(64))).say, /처리 중/, 'ChatGPT 는 모든 입구를 합쳐 한 번에 하나')
  assert.equal((await hold('claude', 'd'.repeat(64), 'team')).stop, 'invalid', '함께 묻기에는 여전히 Claude 가 없음')
  assert.equal((await hold('meta', 'e'.repeat(64))).stop, 'invalid')
  await svc('wkly_editor_finish', g.job, 'rejected', null, 0, 0, 0, 0)
  await db.exec("update private.ai_team_members set use = false where provider in ('claude', 'openai')")
  assert.match((await hold('claude', 'f'.repeat(64))).say, /Claude 참여가 꺼져/); assert.match((await hold('chatgpt', '1'.repeat(64))).say, /GPT 참여가 꺼져/)
  assert.ok((await hold('claude', '2'.repeat(64), 'wkly-draft')).stop !== 'invalid', '제작실의 길은 참여 스위치와 상관없이 그대로')
  await db.exec("update private.ai_team_members set use = true; update private.wkly_grant_checks set checked_at = now() - interval '25 hours', valid_until = now() - interval '1 hour'")
  assert.match((await hold('claude', '3'.repeat(64))).say, /다시 확인/, '24시간 확인이 지나면 멈춤')
  // 적용하는 날 ai-collab-rebuild 의 지문을 이 값으로 바꾼다
  assert.equal((await db.query("select md5(prosrc) h from pg_proc where proname = 'wkly_grant_hold'")).rows[0].h, WKLY_GRANT_HOLD)
})

test('평가: 그 차례를 실제로 맡은 곳과 일로만 적히고, 글 없이 개수만 모인다', async () => {
  await approve()
  const { id } = await start()
  await db.query('update ai_talks set turns = $2 where id = $1', [id, JSON.stringify([turn('shape', 'claude', '비밀 아닌 글'), turn('make', 'openai')])])
  await boss('ai_talk_mark', id, 0, true); await boss('ai_talk_mark', id, 1, false); await boss('ai_talk_mark', id, 1, true)
  await assert.rejects(boss('ai_talk_mark', id, 2, true), /찾지 못했습니다/, '아직 없는 차례')
  await assert.rejects(as('authenticated', 'select public.ai_talk_mark($1, 0, true)', [id], BOSS2), /찾지 못했습니다/, '남의 대화')
  await assert.rejects(as('authenticated', 'select public.ai_talk_mark($1, 0, true)', [id], STAFF), /관리자/)
  assert.deepEqual(await boss('ai_talk_fit'), [{ provider: 'claude', step: 'shape', good: 1, all: 1 }, { provider: 'openai', step: 'make', good: 1, all: 1 }])
  assert.deepEqual(await svc('ai_talk_fit'), await boss('ai_talk_fit'), '서버 함수도 같은 개수를 읽음')
  await boss('ai_talk_mark', id, 0, null)
  assert.deepEqual((await boss('ai_talk_fit')).map(f => f.provider), ['openai'])
  const cols = (await db.query("select column_name from information_schema.columns where table_name = 'ai_talk_marks'")).rows.map(r => r.column_name)
  assert.ok(!cols.some(c => /text|goal|body/.test(c)), '평가에는 글을 두지 않음')
  await db.exec('delete from ai_talks'); assert.equal((await svc('ai_talk_fit')).length, 1, '대화를 지워도 평가는 남아 다음 배정에 쓰임')
})

test('읽기: 시작한 관리자만 보고 지운다', async () => {
  await approve()
  const { id } = await start()
  const read = who => as('authenticated', 'select id from ai_talks', [], who)
  assert.equal((await read(BOSS)).length, 1); assert.equal((await read(BOSS2)).length, 0); assert.equal((await read(STAFF)).length, 0)
  await assert.rejects(as('authenticated', "update ai_talks set status = '완료'", [], BOSS), /permission denied/, '화면에서 고치지 못함')
  await assert.rejects(as('authenticated', 'insert into ai_talk_marks(talk_id, seq, provider, step, good, created_by) values ($1, 0, $2, $3, true, $4)', [id, 'claude', 'shape', BOSS], BOSS), /permission denied/)
  await as('authenticated', 'delete from ai_talks where id = $1', [id], BOSS2); assert.equal((await read(BOSS)).length, 1)
  await as('authenticated', 'delete from ai_talks where id = $1', [id], BOSS); assert.equal((await read(BOSS)).length, 0)
  assert.equal((await db.query("select count(*)::int n from usage_checks where key = 'ai-talk-live'")).rows[0].n, 1)
})

/** 서버 함수를 실제 코드 그대로 돌린다. AI 를 부르려 하면 called 에 남는다 */
async function serve(body, { lost = 0, say, who = BOSS, role = 'admin' } = {}) {
  const called = [], jobs = []
  const fetch = async (url, init) => {
    const q = JSON.parse(init.body), host = new URL(url).host, system = q.system ?? q.instructions ?? ''
    called.push({ host, model: q.model, system, prompt: q.input ?? q.messages?.[0]?.content })
    if (lost === called.length) throw new Error('끊김')
    const text = say?.(called.length, system) ?? (system.includes('JSON 하나만') ? JSON.stringify({ result: '묶은 결과입니다', made: ['안내 순서'], next: [], check: ['운영 시간'], done: false }) : `${called.length}번째 차례의 글입니다`)
    const usage = { input_tokens: 10, output_tokens: 10 }
    return host === 'api.anthropic.com' ? new Response(JSON.stringify({ id: `m${called.length}`, stop_reason: 'end_turn', content: [{ type: 'text', text }], usage }))
      : new Response(JSON.stringify({ id: `r${called.length}`, status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }], usage }))
  }
  const rpc = async (fn, args = {}) => {
    const keys = Object.keys(args)
    try { return { data: Object.values((await as(fn === 'is_admin' ? 'authenticated' : 'service_role', `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')})`, Object.values(args), who))[0])[0], error: null } } catch (error) { return { data: null, error } }
  }
  const flat = v => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v)
  const from = table => (table === 'profiles' ? { select: () => ({ eq: () => ({ single: async () => ({ data: { active: true, is_agent: false, role }, error: null }) }) }) } : {
    update: patch => ({ eq: (_c, id) => {
      const run = async open => { const k = Object.keys(patch); await db.query(`update ai_talks set ${k.map((x, i) => `${x} = $${i + 2}`).join(', ')} where id = $1${open ? ' and done_at is null' : ''}`, [id, ...k.map(x => flat(patch[x]))]); return { error: null } }
      return { is: () => run(true), then: (ok, no) => run(false).then(ok, no) }
    } }),
    select: () => ({ eq: (_c, id) => ({ maybeSingle: async () => ({ data: (await db.query('select done_at from ai_talks where id = $1', [id])).rows[0] ?? null, error: null }) }) }),
  })
  const client = { rpc, from, auth: { getUser: async () => ({ data: { user: { id: who } }, error: null }) } }
  const box = { console: { error() {} }, Response, AbortSignal, TextEncoder, TextDecoder, URL, crypto: globalThis.crypto, structuredClone, fetch, addEventListener() {}, EdgeRuntime: { waitUntil: p => jobs.push(p) }, Deno: { env: { get: k => (k.endsWith('_URL') ? 'https://x.test' : k) }, serve: f => { box.handler = f } } }
  const ctx = vm.createContext(box), seen = {}
  const load = async file => {
    if (seen[file]) return seen[file]
    const src = await readFile(new URL(`../supabase/functions/ai-team/${file}`, import.meta.url), 'utf8'), m = { exports: {} }
    seen[file] = m.exports
    for (const [, dep] of src.matchAll(/from '\.\/([\w.]+)'/g)) await load(dep)
    vm.runInContext(`(function (exports, require) {${ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText}\n})`, ctx)(m.exports, n => (n.startsWith('./') ? seen[n.slice(2)] : { createClient: () => client }))
    return m.exports
  }
  await load('index.ts')
  const res = await box.handler(new Request('https://x.test', { method: 'POST', headers: { authorization: 'Bearer t', origin: 'https://wkly-erp.pages.dev', 'content-type': 'application/json' }, body: JSON.stringify(body) }))
  await Promise.all(jobs)
  const row = (await db.query('select status, error, turns, reports, seats, done_at is not null as done, lease_until from ai_talks order by created_at desc limit 1')).rows[0]
  return { status: res.status, body: await res.json(), called, row }
}
const ASK = { action: 'talk', goal: GOAL, track: 'wkly', providers: PAIR, lead: 'claude', stages: 1 }
const HOSTS = { claude: 'api.anthropic.com', openai: 'api.openai.com' }

test('서버 함수: 확인이 없거나 관리자가 아니면 한 번도 부르지 않는다', async () => {
  const shut = await serve(ASK); assert.deepEqual([shut.status, shut.called.length, shut.row], [409, 0, undefined]); assert.match(shut.body.error, /확인/)
  await approve()
  for (const more of [{ who: STAFF }, { role: 'member' }]) { const r = await serve(ASK, more); assert.deepEqual([r.status, r.called.length], [403, 0]) }
  for (const body of [{ goal: '담당자 010-1234-5678 에게 보낼 안내문을 써 주세요' }, { goal: '짧음' }, { providers: ['claude'] }, { providers: ['claude', 'xai'] }, { lead: 'meta' }, { stages: 4 }, { stages: 1.5 }, { track: 'x' }]) {
    const r = await serve({ ...ASK, ...body }); assert.deepEqual([r.status, r.called.length], [400, 0], JSON.stringify(body))
  }
})

test('서버 함수: 한 번 시작하면 두 곳이 번갈아 네 차례를 잇고 보고를 남긴다', async () => {
  await approve()
  const r = await serve(ASK)
  assert.equal(r.status, 200); assert.deepEqual(r.called.map(c => c.host), ['claude', 'openai', 'claude', 'openai'].map(p => HOSTS[p]))
  assert.deepEqual(r.called.map(c => c.model), [HAIKU, GPT, HAIKU, GPT])
  assert.deepEqual([r.row.status, r.row.done, r.row.lease_until, r.row.turns.length, r.row.reports.length], ['완료', true, null, 4, 1])
  assert.deepEqual(r.row.turns.map(t => t.step), ['shape', 'make', 'grow', 'wrap']); assert.equal(r.row.reports[0].result, '묶은 결과입니다')
  assert.match(r.called[1].prompt, /1번째 차례의 글입니다/, '앞 차례의 글을 이어받음'); assert.doesNotMatch(r.called[1].system + r.called[1].prompt, /Claude|ChatGPT/)
  const jobs = (await db.query('select provider, state, source from private.wkly_editor_jobs order by created_at')).rows
  assert.deepEqual(jobs.map(j => `${j.provider} ${j.state}`), ['claude done', 'chatgpt done', 'claude done', 'chatgpt done'], '차례마다 한도를 먼저 잡고 정산')
})

test('서버 함수: 평가가 쌓이면 그 일을 더 잘한 쪽이 맡는다', async () => {
  await approve()
  await db.exec(`insert into ai_talk_marks(talk_id, seq, provider, step, good, created_by) select gen_random_uuid(), 1, p, 'make', p = 'claude', '${BOSS}' from (values ('claude'), ('openai')) v(p), generate_series(1, 3)`)
  const r = await serve(ASK)
  assert.deepEqual(r.row.seats, ['claude', 'claude', 'claude', 'openai']); assert.deepEqual(r.called.map(c => c.host), ['claude', 'claude', 'claude', 'openai'].map(p => HOSTS[p]))
})

test('서버 함수: 답이 끊기면 그 자리에서 멈추고, 사람이 확인할 때까지 다시 부르지 않는다', async () => {
  await approve()
  const r = await serve(ASK, { lost: 2 })
  assert.deepEqual([r.status, r.called.length, r.row.status, r.row.done, r.row.turns.length], [200, 2, '멈춤', true, 1]); assert.match(r.row.error, /1구간 만들기에서 멈췄습니다.*불확실/)
  assert.equal((await db.query("select state from private.wkly_editor_jobs where provider = 'chatgpt'")).rows[0].state, 'unknown')
  const again = await serve(ASK); assert.deepEqual([again.status, again.called.length], [409, 0]); assert.match(again.body.error, /사용량 확인/)
})

test('서버 함수: AI 가 민감한 내용을 쓰면 다음 회사로 넘기지 않고 멈춘다', async () => {
  await approve()
  const r = await serve(ASK, { say: n => (n === 1 ? '담당자 연락처는 010-1234-5678 입니다' : null) })
  assert.deepEqual([r.called.length, r.row.status, r.row.turns.length], [1, '멈춤', 0]); assert.match(r.row.error, /민감한 응답/)
})

test('서버 함수: 이어 가기는 넘겨받은 자리부터만 잇고, 도는 것은 건드리지 않는다', async () => {
  await approve()
  const { id } = await start({ stages: 1 })
  const busy = await serve({ action: 'talk_next', id }); assert.deepEqual([busy.status, busy.body, busy.called.length], [200, { waiting: true }, 0])
  await db.query("update ai_talks set status = '이어 가기', lease_until = null, turns = $2 where id = $1", [id, JSON.stringify([turn('shape', 'claude', '앞에서 만든 틀입니다')])])
  const other = await serve({ action: 'talk_next', id }, { who: BOSS2 }); assert.deepEqual([other.body, other.called.length], [{ waiting: true }, 0], '남의 것은 잇지 못함')
  const r = await serve({ action: 'talk_next', id })
  assert.deepEqual([r.status, r.called.length, r.row.status, r.row.turns.length], [200, 3, '완료', 4]); assert.match(r.called[0].prompt, /앞에서 만든 틀입니다/)
  assert.deepEqual((await serve({ action: 'talk_next', id })).body, { waiting: true }, '끝난 것은 다시 잇지 않음')
  assert.equal((await serve({ action: 'talk_next', id: 'x' })).status, 400)
})
