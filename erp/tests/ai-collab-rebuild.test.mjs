// AI 협업은 지급받은 크레딧 안에서만 (2027-01-02 대표 '지급 크레딧 사용 유지')
//  · 저장소의 파일만으로 다시 만들어도 운영과 같은 함수가 되는지
//  · 확인이 없거나 끝났거나, 결제 차단이 풀렸거나, 한도에 닿으면 멈추는지
//  · 서버 함수 두 개는 실제 코드를 가짜 AI 에 이어 끝까지 돌린다. 진짜 AI 는 부르지 않는다
import { before, beforeEach, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'
import { apply, as, boss, BOSS, db, KEY, setup, STAFF, svc } from './ai-team-fixture.mjs'

const GPT = 'gpt-5.4-mini-2026-03-17', HAIKU = 'claude-haiku-5-5', SIG = 'a'.repeat(64)
const TABLES = 'private.wkly_editor_jobs, private.wkly_gpt_approval, private.wkly_grant_checks, private.wkly_editor_policy, private.ai_team_calls, private.ai_spare_calls, private.ai_team_free_proof, public.ai_team_requests, public.ai_usage_log, public.app_settings'
const sql = (...lines) => db.exec(lines.join(';'))
/** 모든 확인을 마친 상태. 금액은 지어낸 값 */
async function approve() {
  await sql(
    `insert into private.wkly_editor_policy(provider, model, confirmed_at, ends_at, expires_at, available_usd, limit_usd, console_reading) values
      ('chatgpt', '${GPT}', now(), now() + interval '10 days', now() + interval '300 days', 100, 4, null), ('claude', '${HAIKU}', now(), now() + interval '10 days', now() + interval '20 days', 50, 4, '{"balance_usd": 50}')`,
    `insert into private.wkly_gpt_approval values (true, 'org-testtest', 'proj_testtest', 100, 50, now(), now() + interval '24 hours', true, true)`,
    `insert into private.wkly_grant_checks(provider, balance_usd, billing_off, checked_by, valid_until) values ('claude', 50, true, '${BOSS}', now() + interval '24 hours')`,
    `insert into app_settings(key, value) values ('ai_budget', '{"limit_usd": 190}'), ('anthropic_free_credit', jsonb_build_object('paid_allowed', false, 'grants', jsonb_build_array(jsonb_build_object('left_usd', 50, 'expires_at', now() + interval '20 days'))))`,
    `insert into ai_model_rates(model, input_usd, output_usd, cache_read_usd, cache_write_usd) values ('${HAIKU}', 0.1, 0.5, 0.01, 0.125) on conflict (model) do nothing`,
    `update private.ai_team_members set use = true where provider = 'openai'`)
}
const hold = (source = 'wkly-draft', who = 'chatgpt', sig = SIG) => svc('wkly_grant_hold', source, sig, who)
before(setup)
beforeEach(() => db.exec(`truncate ${TABLES} cascade; update private.ai_team_members set use = true, shared = false; delete from vault.secrets`))
after(() => db.close())

test('저장소 파일을 번호순으로 적용하면 운영과 같은 함수가 된다', async () => {
  // 2027-01-02 운영의 md5(pg_proc.prosrc). 함수를 일부러 바꾸는 날에만 함께 고친다
  const live = { 'private.ai_budget_group': '63e59bda351ba2f82138de9970ba7c81', 'private.ai_budget_now': '2c11b732107e2374f332003c09ebc099', 'public.ai_usage_record': '35e1f8173d7caab2933a7e4a6b977e7c',
    'private.ai_team_block': '951d68a4bb37a6e09a2d7427c07162d4', 'public.ai_team_hold': '9acc554b3adf03d49d82502e4b61d74f', 'public.ai_team_start': '13fa21175f0af2a5628133f067a1abda', 'public.ai_team_status': '4cdb31033bc0d8e52c1dffdeef2c0145', 'public.ai_team_ticket': '2cc3516156480c30bb7336d350b8c13e',
    'private.wkly_gpt_block': 'e06cf7dacfbf25a34ecdbf2a6fc46567', 'private.wkly_other_block': '9f4c0f477097987ba23e33257388565d', 'public.wkly_grant_hold': '1af7777b6484c49c7a13b4268af33398', 'public.wkly_grant_status': '66de658cfe0b4d296f7e35e152bb1235',
    'public.wkly_editor_hold': '1967b111e166cdec7dc4bc08defeaaa6', 'public.wkly_editor_finish': '5bc18267c5b4b089aa74fa1748393722', 'public.wkly_editor_receipt': 'b8296aa99256f4bb4ec11227bddaeae0', 'public.wkly_editor_totals': 'f8a1a4dbaa996e26112eac8fe5e804ba',
    'private.wkly_grant_used': 'f766634f79662eb672fd67d734662c5b', 'public.wkly_grant_confirm': '07107aca93825aa7b426d7e229ee34c4',
    'public.admin_ai_usage': '319462b342a9e77c782b769ee6c390dd', 'public.admin_console_overview': '7e488c930227b7a59418b1e77a1f526e' }
  const now = Object.fromEntries((await db.query("select n.nspname || '.' || p.proname n, md5(p.prosrc) h from pg_proc p join pg_namespace n on n.oid = p.pronamespace")).rows.filter(r => r.n in live).map(r => [r.n, r.h]))
  assert.deepEqual(now, live)
})
test('새로 만든 DB 에는 잔액 확인이 없어 모두 멈춰 있다', async () => {
  assert.match((await hold()).say, /다시 확인/); assert.match((await hold('wkly-draft', 'claude')).say, /확인해야/); await assert.rejects(boss('wkly_grant_confirm', 'chatgpt', 10, true, false), /등록되지/)
  const all = ['claude', 'openai', 'google', 'meta', 'xai']
  for (const who of [...all.map(p => [p]), ['openai', 'meta'], ['claude', 'openai'], all]) assert.equal((await svc('ai_team_start', BOSS, 'opinion', '가상 질문입니다', who)).id, undefined, String(who))
  assert.equal((await svc('ai_team_ticket')).ticket, undefined)
})
test('확인을 마치면 ChatGPT 는 열리고, 한 번에 하나만 부른다', async () => {
  await approve()
  const a = await hold(); assert.ok(a.job); assert.deepEqual([a.model, a.org, a.project], [GPT, 'org-testtest', 'proj_testtest'])
  assert.match((await hold('team', 'chatgpt', 'b'.repeat(64))).say, /처리 중/, '다른 화면에서도 함께 센다')
  await svc('wkly_editor_finish', a.job, 'unknown', null, 0, 0, 0, 0)
  assert.match((await hold('wkly-draft', 'chatgpt', 'c'.repeat(64))).say, /사용량 확인/, '결과를 모르면 사람이 볼 때까지 멈춤')
})
test('조건이 하나라도 어긋나면 멈춘다', async () => {
  const bad = {
    '확인을 끔': 'update private.wkly_gpt_approval set enabled = false', '결제 차단이 풀림': 'update private.wkly_gpt_approval set billing_off = false',
    '24시간이 지남': "update private.wkly_gpt_approval set checked_at = now() - interval '25 hours', valid_until = now() - interval '1 hour'",
    '시범 기간 끝': "update private.wkly_editor_policy set ends_at = now() where provider = 'chatgpt'", '크레딧 만료 하루 전': "update private.wkly_editor_policy set expires_at = now() + interval '20 hours' where provider = 'chatgpt'",
    '잔액 부족': "update private.wkly_editor_policy set available_usd = 60 where provider = 'chatgpt'", '모델이 바뀜': "update private.wkly_editor_policy set model = 'other' where provider = 'chatgpt'",
    '모르는 단가': `update ai_model_rates set input_usd = 9 where model = '${GPT}'`,
    '정책을 끔': "update private.wkly_editor_policy set enabled = false where provider = 'chatgpt'", '한도가 승인보다 큼': "update private.wkly_editor_policy set limit_usd = 50.01, available_usd = 1000 where provider = 'chatgpt'",
    '아직 오지 않은 확인 시각': "update private.wkly_gpt_approval set checked_at = now() + interval '1 hour', valid_until = now() + interval '2 hours'", '곧 끝나는 확인': "update private.wkly_gpt_approval set valid_until = now() + interval '90 seconds'",
    '정산이 비어 있음': `insert into private.wkly_editor_jobs(provider, model, source, signature, state, max_usd) values ('chatgpt', '${GPT}', 'wkly-draft', 'x', 'done', 0.03)`,
    '모르는 출력 단가': `update ai_model_rates set output_usd = 9 where model = '${GPT}'`,
    '공동 한도에 닿음': `insert into private.wkly_editor_jobs(provider, model, source, signature, state, max_usd, actual_usd) values ('chatgpt', '${GPT}', 'wkly-draft', 'x', 'done', 4, 3.96)`,
  }
  for (const [name, change] of Object.entries(bad)) {
    await db.exec(`truncate ${TABLES} cascade`); await approve(); await db.exec(change)
    const r = await hold(); assert.ok(r.stop && r.say && !r.job, name)
    assert.ok((await boss('wkly_grant_status')).gptStop, `${name}: 화면에도 까닭이 보임`)
    await db.exec(`update ai_model_rates set input_usd = 0.75, output_usd = 4.5 where model = '${GPT}'`)
  }
  await db.exec(`truncate ${TABLES} cascade`); await approve()
  await assert.rejects(db.exec("update private.wkly_gpt_approval set valid_until = checked_at + interval '25 hours'"), '확인은 24시간보다 길게 둘 수 없음')
  await assert.rejects(db.exec('update private.wkly_gpt_approval set hard_limit_usd = 60'), '한도는 받은 크레딧의 절반까지')
})
test('함께 묻기: 등록한 유료 열쇠가 있으면 ChatGPT 를 쓰지 않고, 유료 AI 는 시작할 수 없다', async () => {
  await approve()
  const start = who => svc('ai_team_start', BOSS, 'opinion', '가상 질문입니다', who)
  for (const who of [['claude'], ['xai'], ['google'], ['openai', 'claude']]) assert.equal((await start(who)).id, undefined)
  await svc('ai_team_key_save', 'openai', KEY, false); assert.match((await start(['openai'])).say, /지급 전용/)
  await boss('ai_team_key_off', 'openai'); assert.ok((await start(['openai'])).id)
  await db.exec('truncate public.ai_team_requests cascade; update private.ai_team_members set use = false')
  assert.equal((await start(['openai'])).id, undefined); assert.match((await hold('team')).say, /꺼져/)
  await db.exec('update private.ai_team_members set use = true, shared = true')
  assert.match((await start(['openai'])).say, /지급 전용/); assert.match((await hold('team')).say, /지급 전용/)
})
test('예전 예약 함수는 바로 부를 수 없고, 직원과 바깥 사람은 아무것도 못 부른다', async () => {
  await approve()
  const old = `select public.wkly_editor_hold('chatgpt', '${GPT}', 'wkly-draft', '${SIG}')`, now = `select public.wkly_grant_hold('wkly-draft', '${SIG}', 'chatgpt')`
  for (const [role, user, q] of [['service_role', '', old], ['authenticated', BOSS, old], ['authenticated', BOSS, now], ['anon', '', now], ['authenticated', STAFF, 'select public.wkly_grant_status()'], ['anon', '', 'select public.wkly_grant_status()']]) await assert.rejects(as(role, q, [], user), e => e.code === '42501', q)
  await assert.rejects(as('service_role', 'select * from private.wkly_gpt_approval'), e => e.code === '42501')
})

/** 서버 함수를 실제 코드 그대로 돌린다. AI 를 부르려 하면 called 에 남는다 */
async function serve(name, body, { status = 200, lost = false, usage, who = BOSS, role = 'admin' } = {}) {
  const called = [], saved = [], jobs = []
  const fetch = async (url, init) => {
    const q = JSON.parse(init.body); called.push({ host: new URL(url).host, key: init.headers.Authorization ?? init.headers['x-api-key'], org: init.headers['OpenAI-Organization'], project: init.headers['OpenAI-Project'], model: q.model, max: q.max_output_tokens ?? q.max_tokens, tier: q.service_tier, store: q.store })
    if (lost) throw new Error('끊김')
    if (new URL(url).host.endsWith('pages.dev')) return new Response(JSON.stringify({ response: '무료 답입니다', usage: { prompt_tokens: 5, completion_tokens: 5 } }))
    if (new URL(url).host === 'api.anthropic.com') return new Response(JSON.stringify({ id: crypto.randomUUID(), stop_reason: 'end_turn', content: [{ type: 'text', text: '검토입니다' }], usage: usage === undefined ? { input_tokens: 10, output_tokens: 10 } : usage }), { status })
    return new Response(JSON.stringify({ id: crypto.randomUUID(), status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: '초안입니다' }] }], usage: usage === undefined ? { input_tokens: 10, output_tokens: 10 } : usage }), { status })
  }
  const rpc = async (fn, args = {}) => {
    const keys = Object.keys(args), admin = fn === 'ai_team_status' || fn === 'is_admin' || fn === 'wkly_desk'
    try { return { data: Object.values((await as(admin ? 'authenticated' : 'service_role', `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')})`, Object.values(args), who))[0])[0], error: null } } catch (error) { return { data: null, error } }
  }
  const profile = { data: { active: true, is_agent: false, role }, error: null }
  const client = { rpc, auth: { getUser: async () => ({ data: { user: { id: who } }, error: null }) }, from: () => ({ select: () => ({ eq: () => ({ single: async () => profile }) }), update: patch => { saved.push(structuredClone(patch)); return { eq: () => ({ is: async () => ({}) }) } } }) }
  const box = { console: { error() {} }, Response, AbortSignal, TextEncoder, TextDecoder, URL, crypto: globalThis.crypto, structuredClone, fetch, addEventListener() {}, EdgeRuntime: { waitUntil: p => jobs.push(p) }, Deno: { env: { get: k => (k.endsWith('_URL') ? 'https://x.test' : k) }, serve: f => { box.handler = f } } }
  const ctx = vm.createContext(box), seen = {}
  const load = async file => {
    if (seen[file]) return seen[file]
    const src = await readFile(new URL(`../supabase/functions/${name}/${file}`, import.meta.url), 'utf8'), m = { exports: {} }
    seen[file] = m.exports
    for (const [, dep] of src.matchAll(/from '\.\/([\w.]+)'/g)) await load(dep)
    vm.runInContext(`(function (exports, require) {${ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText}\n})`, ctx)(m.exports, n => (n.startsWith('./') ? seen[n.slice(2)] : { createClient: () => client }))
    return m.exports
  }
  await load('index.ts')
  const text = JSON.stringify(body)
  const res = await box.handler(new Request('https://x.test', { method: 'POST', headers: { authorization: 'Bearer t', origin: 'https://wkly-erp.pages.dev', 'content-type': 'application/json' }, body: text }))
  await Promise.all(jobs)
  return { status: res.status, body: await res.json(), called, last: saved.at(-1) }
}
const studio = (provider, more = {}) => serve('wkly-studio-ai', { document: 'studio', provider, task: provider === 'chatgpt' ? 'draft' : 'check', ref: 'manual', confirmed: true, confirmedFor: provider, before: '가상 행사는 성수에서 열립니다.', instruction: '제목과 본문을 써 주세요.', ...more.body }, more)
const together = (providers, more) => serve('ai-team', { action: 'ask', kind: 'opinion', question: '가상 질문입니다', providers }, more)

test('제작실 서버 함수: 확인이 없으면 0번, 있으면 정해 둔 계정으로 한 번', async () => {
  const shut = await studio('chatgpt'); assert.deepEqual([shut.status, shut.called], [429, []]); assert.match(shut.body.error, /다시 확인/)
  await approve()
  const ok = await studio('chatgpt'); assert.equal(ok.status, 200); assert.equal(ok.body.after, '초안입니다')
  assert.deepEqual(ok.called, [{ host: 'api.openai.com', key: 'Bearer WKLY_OPENAI_PILOT_KEY', org: 'org-testtest', project: 'proj_testtest', model: GPT, max: 2300, tier: 'default', store: false }])
  const second = await studio('claude'); assert.deepEqual([second.status, second.called.map(c => c.host)], [200, ['api.anthropic.com']]); assert.deepEqual([second.called[0].key, second.called[0].max], ['ANTHROPIC_API_KEY', 2300])
  await db.exec('update private.wkly_gpt_approval set billing_off = false')
  assert.deepEqual((await studio('chatgpt', { body: { before: '다른 가상 행사입니다.' } })).called, [], '막히면 다른 AI 로 넘어가지 않음')
})
test('제작실 서버 함수: 답이 끊기면 다시 부르지 않고 뒤도 멈춘다', async () => {
  await approve()
  const r = await studio('chatgpt', { lost: true }); assert.deepEqual([r.status, r.called.length], [503, 1])
  assert.equal((await studio('chatgpt', { body: { before: '다른 가상 행사입니다.' } })).called.length, 0)
})
test('예전 탭의 자동 대화, 이어가기, 추가 의견과 교차 검토를 거절한다', async () => {
  await approve()
  for (const action of ['ask', 'divide', 'talk', 'talk_next', 'free_contribution', 'connect', 'share']) {
    const r = await serve('ai-team', {action, providers: ['openai', 'claude'], question: '가상 질문입니다'})
    assert.deepEqual([r.status, r.called, r.last], [410, [], undefined])
  }
  await studio('chatgpt')
  for (const body of [{prior: '초안입니다'}, {prior: ''}, {providers:['chatgpt','claude']}, {confirmedFor: undefined}, {before: '내 부 용 문서'}, {instruction: '담당자 0 1 0 - 1 2 3 4 - 5 6 7 8'}]) {
    const r = await studio('claude', {body})
    assert.deepEqual([r.status, r.called], [400, []])
  }
})
test('업무별 한 곳만 호출하고 잘못 지정한 회사는 비용을 예약하기 전에 막는다', async () => {
  await approve()
  for (const [provider, tasks] of [['chatgpt',['draft','plan','space','translate','reel','seo']], ['claude',['summary','check','feasibility','facts','edit']]]) {
    for (const task of tasks) {
      const body = {task, instruction: task === 'translate' ? '영어 번역. 명칭을 유지하세요.' : '자료에 맞게 작성하세요.'}
      const wrong = await studio(provider === 'chatgpt' ? 'claude' : 'chatgpt', {body})
      assert.deepEqual([wrong.status, wrong.called], [400, []], task)
      const r = await studio(provider, {body})
      assert.deepEqual([r.status, r.called.map(c => c.host)], [200, [provider === 'chatgpt' ? 'api.openai.com' : 'api.anthropic.com']], task + ' ' + JSON.stringify(r.body))
    }
  }
})
test('제작실의 Claude 도 기한 · 잔액 · 결제 허용 · 모르는 결과가 어긋나면 부르지 않는다', async () => {
  const claude = "where provider = 'claude'"
  for (const c of [`update private.wkly_editor_policy set enabled = false ${claude}`, `update private.wkly_editor_policy set ends_at = now() ${claude}`, `update private.wkly_editor_policy set expires_at = now() + interval '20 hours' ${claude}`,
    `update private.wkly_editor_policy set console_reading = '{"balance_usd": 1}' ${claude}`, `update private.wkly_editor_policy set console_reading = null ${claude}`, `update public.app_settings set value = value || '{"paid_allowed": true}' where key = 'anthropic_free_credit'`,
    `insert into public.ai_usage_log(source, model, usd) values ('agent-chat', '${HAIKU}', 46)`, `insert into private.wkly_editor_jobs(provider, model, source, signature, state, max_usd) values ('claude', '${HAIKU}', 'wkly-draft', 'x', 'unknown', 0.01)`]) {
    await db.exec(`truncate ${TABLES} cascade`); await approve(); await db.exec(c)
    const r = await studio('claude'); assert.deepEqual([r.status, r.called], [429, []], c); assert.ok((await boss('wkly_grant_status')).otherStop, c)
  }
})
test('오류나 사용량 없는 답은 모르는 결과로 두고, 다시 부르지 않는다', async () => {
  for (const more of [{ status: 500 }, { usage: null }]) {
    await db.exec(`truncate ${TABLES} cascade`); await approve()
    assert.equal((await studio('chatgpt', more)).called.length, 1); assert.equal((await db.query('select state from private.wkly_editor_jobs')).rows[0].state, 'unknown')
    assert.deepEqual((await studio('chatgpt', { body: { before: '다른 행사' } })).called, [])
  }
})
test('서버 함수: 관리자가 아니거나 보낼 곳을 확인하지 않았으면 부르지 않는다', async () => {
  await approve()
  for (const more of [{ who: STAFF, role: 'member' }, { role: 'member' }]) { assert.deepEqual((await studio('chatgpt', more)).called, []); assert.deepEqual((await together(['openai'], more)).called, []) }
  assert.deepEqual((await together(['openai'], { who: STAFF })).called, [])
  for (const body of [{ confirmed: false }, { confirmedFor: 'claude' }, { prior: '받은 적 없는 답' }]) assert.deepEqual((await studio('chatgpt', { body })).called, [])
})
test('정산은 실제 사용량으로 한다', async () => {
  await approve(); await studio('chatgpt', { usage: { input_tokens: 1000, output_tokens: 200, input_tokens_details: { cached_tokens: 400 } } })
  assert.equal(Number((await db.query('select actual_usd from private.wkly_editor_jobs')).rows[0].actual_usd), 0.00138)
})
test('예약 · 정산 함수는 로그인한 사람도 직접 부를 수 없다', async () => {
  const fns = ['wkly_grant_hold(text,text,text)', 'wkly_editor_hold(text,text,text,text)', 'wkly_editor_finish(uuid,text,text,integer,integer,integer,integer)', 'wkly_editor_receipt(uuid,text,text)', 'ai_team_start(uuid,text,text,text[])']
  for (const f of fns) for (const r of ['anon', 'authenticated']) assert.equal((await db.query('select has_function_privilege($1, $2, $3) v', [r, `public.${f}`, 'execute'])).rows[0].v, false, r + f)
  for (const f of ['wkly_grant_status()', 'wkly_editor_totals()', 'ai_team_status()']) assert.equal((await db.query("select has_function_privilege('anon', $1, 'execute') v", [`public.${f}`])).rows[0].v, false, f)
})
test('두 AI 를 더한 한도와 이번 달 전체 한도에서 멈춘다', async () => {
  await approve(); await db.exec(`insert into private.wkly_editor_jobs(provider, model, source, signature, state, max_usd, actual_usd) values ('claude', '${HAIKU}', 'wkly-draft', 'x', 'done', 4, 3.98)`)
  assert.equal((await hold()).stop, 'budget')
  await db.exec(`truncate ${TABLES} cascade`); await approve(); await db.exec(`insert into public.ai_usage_log(source, model, usd) values ('agent-chat', 'm', 185)`)
  assert.equal((await hold()).stop, 'budget')
})
test('세 서버 함수가 쓰는 크레딧 코드는 같은 파일이다', async () => {
  const [a, b, c] = await Promise.all(['ai-team', 'wkly-studio-ai', 'wkly-copy-editor'].map(d => readFile(new URL(`../supabase/functions/${d}/grant.ts`, import.meta.url), 'utf8')))
  assert.equal(a, b); assert.equal(a, c)
})
test('경고: 함께 묻기의 첫 판을 다시 실행하면 DB 잠금이 풀린다. 운영에 다시 실행하지 않는다', async () => {
  await apply('20270101060000_ai_team.sql')
  assert.ok((await svc('ai_team_start', BOSS, 'opinion', '가상 질문입니다', ['claude'])).id)
  await apply('20270101132538_ai_team_free_only.sql', '20270101174728_shared_approved_credit_gate.sql', '20270102030000_grant_check_screen.sql'); await db.exec('delete from public.ai_team_requests')
  assert.equal((await svc('ai_team_start', BOSS, 'opinion', '가상 질문입니다', ['claude'])).id, undefined)
})

const confirm = (who, balance, off = true, fresh = false) => boss('wkly_grant_confirm', who, balance, off, fresh)
const late = "update private.wkly_gpt_approval set checked_at = now() - interval '25 hours', valid_until = now() - interval '1 hour'; update private.wkly_grant_checks set checked_at = now() - interval '25 hours', valid_until = now() - interval '1 hour'"
test('확인 화면: 끝난 확인을 다시 적으면 두 AI 가 24시간 열린다', async () => {
  await approve(); await db.exec(late)
  for (const who of ['chatgpt', 'claude']) {
    assert.deepEqual((await studio(who)).called, [], who)
    const s = await confirm(who, who === 'chatgpt' ? 90 : 40); assert.equal(s[who === 'chatgpt' ? 'gptStop' : 'otherStop'], null, who)
    const c = s.checks[who]; assert.equal(Number(c.balance), who === 'chatgpt' ? 90 : 40); assert.equal(Date.parse(c.until) - Date.parse(c.at), 24 * 3600000)
    assert.equal((await studio(who)).called.length, 1, who)
  }
  assert.equal((await db.query('select count(*)::int n from private.wkly_grant_checks where checked_by = $1', [BOSS])).rows[0].n, 3, '누가 적었는지 남음')
})
test('확인 화면: 자동 충전이 켜져 있거나, 금액이 없거나, 까닭 없이 늘었으면 적지 않는다', async () => {
  await approve(); await db.exec(late)
  for (const [who, bal, off] of [['chatgpt', 90, false], ['chatgpt', 90, null], ['chatgpt', null, true], ['chatgpt', -1, true], ['chatgpt', 'NaN', true], ['chatgpt', 1000000, true], ['google', 10, true], [null, 10, true], ['chatgpt', 100.01, true], ['claude', 50.01, true]]) await assert.rejects(confirm(who, bal, off), undefined, `${who} ${bal} ${off}`)
  assert.ok((await hold()).stop); assert.ok((await hold('wkly-draft', 'claude')).stop)
  assert.equal((await confirm('chatgpt', 120, true, true)).gptStop, null, '새로 받은 무료 크레딧')
})
test('확인 화면: 잔액이 모자라면 적어도 열리지 않고, 한도와 시범 기간은 그대로다', async () => {
  await approve()
  const terms = async () => (await db.query('select provider, limit_usd, ends_at, expires_at, enabled from private.wkly_editor_policy order by 1')).rows
  const before = await terms()
  for (const [who, bal] of [['chatgpt', 7.99], ['chatgpt', 0], ['claude', 4], ['claude', 0]]) { const s = await confirm(who, bal, true, true); assert.ok(s[who === 'chatgpt' ? 'gptStop' : 'otherStop'], `${who} ${bal}`); assert.ok((await hold('wkly-draft', who)).stop) }
  assert.deepEqual(await terms(), before)
  assert.equal((await confirm('chatgpt', 8, true, true)).gptStop, null)
})
test('확인 화면: 누적과 한도는 다시 적어도 0으로 돌아가지 않는다', async () => {
  await approve(); await studio('chatgpt', { usage: { input_tokens: 1000, output_tokens: 200 } }); await studio('claude')
  const was = await boss('wkly_grant_status'); await confirm('chatgpt', 90); const now = await confirm('claude', 40)
  assert.deepEqual(now.rows, was.rows); assert.equal(Number(now.checks.chatgpt.used), 0)
  await db.exec("update private.wkly_editor_jobs set actual_usd = 3.98, max_usd = 4 where provider = 'chatgpt'")
  assert.match((await confirm('chatgpt', 89)).gptStop, /공동 사용 한도/)
})
test('확인 화면: 결과를 모르던 요청은 가장 큰 금액으로 세고 풀린다. 방금 보낸 것은 그대로 기다린다', async () => {
  await approve(); await studio('chatgpt', { lost: true }); assert.ok((await boss('wkly_grant_status')).gptStop)
  assert.equal((await boss('wkly_grant_status')).checks.chatgpt.open, 1)
  const max = Number((await db.query('select max_usd from private.wkly_editor_jobs')).rows[0].max_usd)
  const s = await confirm('chatgpt', 90); assert.equal(s.gptStop, null); assert.equal(Number(s.rows.find(r => r.provider === 'chatgpt').usd), max); assert.equal(s.checks.chatgpt.open, 0)
  const going = await hold('wkly-draft', 'chatgpt', 'd'.repeat(64)); assert.ok(going.job)
  assert.match((await confirm('chatgpt', 89)).gptStop, /처리 중/); assert.equal((await db.query('select state from private.wkly_editor_jobs where id = $1', [going.job])).rows[0].state, 'held')
})
test('확인 화면: 관리자만 적고, 직원 · AI 팀원 · 서버는 적지 못한다', async () => {
  await approve()
  const q = "select public.wkly_grant_confirm('chatgpt', 90, true, false)"
  for (const [role, user] of [['authenticated', STAFF], ['authenticated', ''], ['anon', ''], ['service_role', ''], ['service_role', BOSS]]) await assert.rejects(as(role, q, [], user), e => e.code === '42501', `${role} ${user}`)
  await db.query('update profiles set is_agent = true where id = $1', [BOSS])
  try { await assert.rejects(as('authenticated', q, [], BOSS), e => e.code === '42501') } finally { await db.query('update profiles set is_agent = false where id = $1', [BOSS]) }
  for (const role of ['authenticated', 'service_role']) await assert.rejects(as(role, 'select * from private.wkly_grant_checks', [], BOSS), e => e.code === '42501')
})
test('Claude 잔액에서는 에이전트와 광고 AI 가 쓴 것도 뺀다', async () => {
  for (const add of ["insert into api_agent_runs(started_at, usd) values (now(), 46.5)", "insert into growth_ai_usage(created_at, reserved_usd) values (now(), 46.5)"]) {
    await db.exec('delete from api_agent_runs; delete from growth_ai_usage'); await db.exec(`truncate ${TABLES} cascade`); await approve(); await db.exec(add)
    assert.match((await boss('wkly_grant_status')).otherStop, /잔액이 부족/); assert.deepEqual((await studio('claude')).called, [])
  }
  await db.exec('delete from api_agent_runs; delete from growth_ai_usage')
})
test('문장 교정도 같은 확인을 거친다', async () => {
  const edit = (provider, more) => serve('wkly-copy-editor', { document: 'wkly-content-202612', provider, id: 'p1-l1', before: '가상 문장입니다.', instruction: '짧게 고쳐 주세요.' }, more)
  for (const who of ['chatgpt', 'claude']) assert.deepEqual((await edit(who)).called, [], who)
  await approve()
  const r = await edit('chatgpt'); assert.deepEqual([r.status, r.body], [200, { after: '초안입니다' }]); assert.deepEqual([r.called.length, r.called[0].key, r.called[0].org], [1, 'Bearer WKLY_OPENAI_PILOT_KEY', 'org-testtest'])
  assert.deepEqual((await edit('claude', { role: 'member' })).called, [])
  await db.exec(late); assert.deepEqual((await edit('claude')).called, [])
})
test('문장 교정은 사람이 누른 것이라 AI 를 필요할 때만 쓰는 설정에서도 되고, 끄면 까닭을 알린다', async () => {
  const edit = more => serve('wkly-copy-editor', { document: 'wkly-content-202612', provider: 'chatgpt', id: 'p1-l1', before: '가상 문장입니다.', instruction: '짧게 고쳐 주세요.' }, more)
  const use = how => db.query("update app_settings set value = jsonb_build_object('limit_usd', 190, 'use', jsonb_build_object('etc', $1::text, 'write', $1::text)) where key = 'ai_budget'", [how])
  await approve()
  await use('ask'); const r = await edit(); assert.deepEqual([r.status, r.body, r.called.length], [200, { after: '초안입니다' }, 1])
  assert.deepEqual((await edit({ role: 'member' })).called, [], '관리자만')
  await use('off'); const off = await edit(); assert.equal(off.status, 429); assert.match(off.body.error, /AI 없이 쓰도록/); assert.deepEqual(off.called, [])
})

test('확인 화면: 쓴 만큼 줄지 않았으면 결제한 돈이 섞였는지 묻는다', async () => {
  await approve(); await db.exec(`insert into public.ai_usage_log(source, model, usd) values ('agent-chat', '${HAIKU}', 20)`)
  await assert.rejects(confirm('claude', 45), /기록보다 많이/); await assert.rejects(confirm('claude', 32.01), /기록보다 많이/)
  assert.equal(Number((await confirm('claude', 32)).checks.claude.balance), 32, '집계가 늦은 만큼은 봐줌')
})
test('확인 화면: 적기 전에 시작해 뒤에 끝난 에이전트 실행도 센다', async () => {
  await approve(); await db.exec('delete from api_agent_runs'); await confirm('claude', 10, true, true)
  await db.exec("insert into api_agent_runs(started_at, finished_at, usd) values (now() - interval '5 minutes', now() + interval '1 second', 9)")
  try { const s = await boss('wkly_grant_status'); assert.equal(Number(s.checks.claude.used), 9); assert.match(s.otherStop, /잔액이 부족/) } finally { await db.exec('delete from api_agent_runs') }
})
test('확인 화면: 낮춰 둔 한도와 일부러 끈 것은 다시 적어도 그대로다', async () => {
  await approve(); await db.exec("update private.wkly_gpt_approval set hard_limit_usd = 1; update private.wkly_editor_policy set enabled = false where provider = 'claude'")
  assert.ok((await confirm('chatgpt', 90)).gptStop); assert.equal(Number((await db.query('select hard_limit_usd from private.wkly_gpt_approval')).rows[0].hard_limit_usd), 1)
  assert.ok((await confirm('claude', 40)).otherStop); assert.equal((await db.query("select enabled from private.wkly_editor_policy where provider = 'claude'")).rows[0].enabled, false)
})
test('확인 화면: 모르던 요청은 한도에도 세고, 그 회사 것만 정리하며, 늦게 온 정산은 두 번 세지 않는다', async () => {
  await approve(); const a = await hold(); await svc('wkly_editor_finish', a.job, 'unknown', null, 0, 0, 0, 0)
  await db.exec(`update private.wkly_editor_jobs set max_usd = 3.98; insert into private.wkly_editor_jobs(provider, model, source, signature, state, max_usd) values ('claude', '${HAIKU}', 'wkly-draft', 'x', 'unknown', 0.01)`)
  assert.match((await confirm('chatgpt', 90)).gptStop, /공동 사용 한도/); assert.equal((await boss('wkly_grant_status')).checks.claude.open, 1)
  await db.exec('truncate private.wkly_editor_jobs; truncate public.ai_usage_log'); const b = await hold()
  await db.exec("update private.wkly_editor_jobs set created_at = now() - interval '11 minutes'")
  assert.equal((await confirm('chatgpt', 89)).gptStop, null)
  assert.equal((await svc('wkly_editor_finish', b.job, 'done', 'late', 10, 10, 0, 0)).state, 'done'); assert.equal((await db.query('select count(*)::int n from ai_usage_log')).rows[0].n, 1)
})
test('확인 화면: 마지막으로 적은 것을 기준으로 하고, 적은 뒤에는 그 전 사용을 빼지 않는다', async () => {
  await approve(); await confirm('claude', 30); await confirm('claude', 40, true, true); await assert.rejects(confirm('claude', 41.5), /기록보다 많이/)
  await db.exec(`insert into public.ai_usage_log(created_at, source, model, usd) values (now() - interval '1 minute', 'agent-chat', '${HAIKU}', 20)`)
  await db.exec("update private.wkly_editor_policy set confirmed_at = now() - interval '1 hour' where provider = 'claude'")
  assert.equal(Number((await confirm('claude', 20)).checks.claude.used), 0)
})
test('확인 화면: 두 AI 를 더한 한도나 이달 한도에 닿으면 열림으로 보이지 않는다', async () => {
  await approve(); await db.exec(`insert into private.wkly_editor_jobs(provider, model, source, signature, state, max_usd, actual_usd) values ('claude', '${HAIKU}', 'wkly-draft', 'x', 'done', 4, 3.995)`)
  const s = await confirm('chatgpt', 90); assert.match(s.gptStop, /공동 사용 한도/); assert.match(s.otherStop, /공동 사용 한도/)
  await db.exec(`truncate ${TABLES} cascade`); await approve(); await db.exec("insert into public.ai_usage_log(source, model, usd) values ('agent-chat', 'm', 195)")
  const m = await boss('wkly_grant_status'); assert.match(m.gptStop, /한도|몫/); assert.ok((await hold()).stop)
})
test('확인 화면: 쓰지 않는 관리자 계정은 적지 못한다', async () => {
  await approve(); await db.query('update profiles set active = false where id = $1', [BOSS])
  try { await assert.rejects(confirm('chatgpt', 90), e => e.code === '42501') } finally { await db.query('update profiles set active = true where id = $1', [BOSS]) }
})
