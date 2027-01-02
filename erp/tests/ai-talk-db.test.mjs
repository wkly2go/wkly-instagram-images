// 함께 만들기 DB (20270102150000_ai_talk.sql): 관리자만, 한 번에 한 건, 지급 크레딧 확인이 있어야 시작
// 2027-01-02 운영에 적용했다. ai-team-fixture 의 CHAIN 과 ai-collab-rebuild 의 지문에 함께 들어 있다
import { before, beforeEach, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, as, boss, BOSS, BOSS2, db, setup, STAFF, svc } from './ai-team-fixture.mjs'

const GPT = 'gpt-5.4-mini-2026-03-17', HAIKU = 'claude-haiku-5-5', GOAL = '성수 팝업의 대기 줄 안내 방법을 정리해 주세요'
/** 이 파일을 적용한 뒤의 md5(prosrc) */
const WKLY_GRANT_HOLD = '1af7777b6484c49c7a13b4268af33398'
const TABLES = 'private.wkly_editor_jobs, private.wkly_gpt_approval, private.wkly_grant_checks, private.wkly_editor_policy, private.ai_spare_calls, private.ai_team_free_proof, private.ai_talk_starts, public.ai_team_requests, public.ai_talks, public.ai_talk_marks, public.ai_usage_log, public.app_settings'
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
  await as('authenticated', 'delete from ai_talks', [], BOSS); assert.equal((await db.query('select count(*)::int n from ai_talks')).rows[0].n, 0)
  assert.match((await start()).say, /네 번/, '화면에서 지워도 오늘 시작한 횟수는 남음')
  await assert.rejects(as('authenticated', 'select count(*) from private.ai_talk_starts', [], BOSS), /permission denied/)
  await db.exec("update private.ai_talk_starts set created_at = created_at - interval '1 day'"); assert.ok((await start()).id, '날이 바뀌면 다시 됨')
})

test('도는 것은 지우지 못하고, 끝나지 않은 동안에는 함께 묻기가 시작하지 않는다', async () => {
  await approve()
  const ask = (by = BOSS) => svc('ai_team_start_after_talk', by, 'opinion', '이번 주 안내문의 말투를 골라 주세요', ['openai'])
  const { id } = await start()
  await as('authenticated', 'delete from ai_talks where id = $1', [id], BOSS)
  assert.equal((await db.query('select count(*)::int n from ai_talks')).rows[0].n, 1, '도는 것을 지우면 한 번에 한 건이 풀림')
  assert.match((await start()).say, /끝난 뒤/)
  assert.match((await ask()).say, /함께 만들기가 끝나거나/); assert.match((await ask(BOSS2)).say, /40분/, '다른 관리자에게도 언제 풀리는지 알림')
  assert.equal((await db.query('select count(*)::int n from ai_team_requests')).rows[0].n, 0)
  for (const role of ['authenticated', 'anon']) await assert.rejects(as(role, "select public.ai_team_start_after_talk($1, 'opinion', '물음입니다', '{openai}')", [BOSS], BOSS), /permission denied/, role)
  await db.query("update ai_talks set lease_until = now() - interval '4 minutes' where id = $1", [id])
  assert.ok((await ask()).id, '소식이 끊긴 것은 닫고 나서 시작함')
  assert.match((await start()).say, /끝난 뒤/, '함께 묻기가 도는 동안에는 함께 만들기도 시작하지 않음')
})

test('시작 횟수 표는 아무 역할도 읽지 못하고, 하루는 한국 날짜로 바뀐다', async () => {
  await approve()
  const t = (await db.query("select c.relrowsecurity rls, has_table_privilege('authenticated', c.oid, 'select') a, has_table_privilege('anon', c.oid, 'select') n, has_table_privilege('service_role', c.oid, 'select, insert, update, delete') s from pg_class c where c.oid = 'private.ai_talk_starts'::regclass")).rows[0]
  assert.deepEqual(t, { rls: true, a: false, n: false, s: false })
  const put = at => db.query(`insert into private.ai_talk_starts(created_by, created_at) select $1, (date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') ${at} from generate_series(1, 4)`, [BOSS])
  await put("- interval '1 second'"); const r = await start(); assert.ok(r.id, '어제(한국 날짜) 것은 세지 않음'); await boss('ai_talk_stop', r.id)
  await db.exec('truncate private.ai_talk_starts'); await put(''); assert.match((await start()).say, /네 번/, '오늘 0시(한국)부터 셈')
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
  // ai-collab-rebuild 의 지문과 같은 값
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
  await boss('ai_talk_stop', id)
  await as('authenticated', 'delete from ai_talks where id = $1', [id], BOSS2); assert.equal((await read(BOSS)).length, 1)
  await as('authenticated', 'delete from ai_talks where id = $1', [id], BOSS); assert.equal((await read(BOSS)).length, 0)
  assert.equal((await db.query("select count(*)::int n from usage_checks where key = 'ai-talk-live'")).rows[0].n, 1)
})
