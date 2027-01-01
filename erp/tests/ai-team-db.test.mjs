// 여러 회사 AI (2027-01-01 · 20270101060000, 무료 잠금 20270101132538 · 20270102020000): 열쇠는 금고에만 · 무료만 · 본인만
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, as, boss, BOSS, BOSS2, db, KEY, LOCKS, setup, STAFF, svc } from './ai-team-fixture.mjs'

before(async () => { await setup(); await apply(...LOCKS) })
after(() => db.close())
const member = (rows, p) => rows.find(m => m.provider === p)

test('열쇠: 서버만 넣고 읽고, 관리자에게는 있는지만 보인다', async () => {
  await svc('ai_team_key_save', 'openai', KEY, false)
  const rows = await boss('ai_team_status')
  assert.equal(member(rows, 'openai').key, true); assert.equal(member(rows, 'xai').key, false)
  assert.ok(rows.every(m => !m.ready && m.error), '무료 확인 전에는 모두 쉬고 까닭이 있음')
  assert.ok(!JSON.stringify(rows).includes(KEY))
  assert.equal((await svc('ai_team_key_get', 'openai')).key, null, '등록한 열쇠도 협업에는 나가지 않음')
  for (const [role, user, q] of [['authenticated', BOSS, "select public.ai_team_key_get('openai')"], ['authenticated', BOSS, `select public.ai_team_key_save('openai', '${KEY}', false)`], ['anon', '', 'select public.ai_team_status()'], ['authenticated', STAFF, 'select public.ai_team_status()'], ['authenticated', STAFF, "select public.ai_team_key_off('openai')"], ['anon', '', 'select public.ai_team_ticket()']]) await assert.rejects(as(role, q, [], user), e => e.code === '42501', q)
  await assert.rejects(svc('ai_team_key_save', 'claude', KEY, false))
  await assert.rejects(svc('ai_team_key_save', 'google', null, true))
  await boss('ai_team_key_off', 'openai')
  assert.equal(member(await boss('ai_team_status'), 'openai').key, false)
})
const prove = () => db.exec("delete from private.ai_team_free_proof; insert into private.ai_team_free_proof values ('wkly-erp.pages.dev/ai-spare', 'workers_free', true, now(), now() + interval '30 minutes')")
test('지난 기록: 앞서 부른 것의 비용은 그대로 세고, 두 번 적지 않는다', async () => {
  const held = async () => (await db.query("insert into private.ai_team_calls(provider, model, max_usd) select 'xai', model, 0.00875 from private.ai_team_members where provider = 'xai' returning id")).rows[0].id
  const spent = async () => Number(member(await boss('ai_team_status'), 'xai').spent)
  const a = await held()
  assert.equal(Number(await svc('ai_team_done', a, 'done', 1000, 100)), 0.0015)
  assert.equal(await svc('ai_team_done', a, 'done', 1, 1), null, '두 번 적지 않음')
  await svc('ai_team_done', await held(), 'rejected', 0, 0); assert.equal(await spent(), 0.0015, '거절된 것은 세지 않음')
  await svc('ai_team_done', await held(), 'unknown', 0, 0); assert.ok(await spent() > 0.009, '모르면 잡아 둔 값으로')
  await assert.rejects(boss('ai_team_set', 'xai', null, 500))
})
test('메타 무료 몫: 표마다 모델이 다르고, 예비 AI 몫을 다 쓰지 않는다', async () => {
  const use = t => as('anon', 'select public.ai_spare_use($1) v', [t]).then(r => r[0].v)
  assert.match((await svc('ai_team_ticket')).say, /확인 전까지/)
  await prove()
  const t = (await svc('ai_team_ticket')).ticket
  assert.match(await use(t), /llama-4-scout/); assert.equal(await use(t), null)
  await svc('ai_spare_done', t, true, 2000, 1000, null, '')
  assert.equal(Number((await db.query('select neurons from private.ai_spare_calls')).rows[0].neurons), 150)
  await db.exec("update private.ai_spare_calls set neurons = 4600")
  assert.match((await svc('ai_team_ticket')).say, /무료 한도/)
  await db.exec('delete from private.ai_spare_calls')
})
test('물음: 한 번에 하나, 물은 관리자만 보고 지운다', async () => {
  await prove()
  const a = await svc('ai_team_start', BOSS, 'opinion', '물음입니다', ['meta'])
  assert.ok(a.id); assert.match((await svc('ai_team_start', BOSS, 'opinion', '또 물음', ['meta'])).say, /끝난 뒤/)
  const see = u => as('authenticated', 'select id from ai_team_requests', [], u).then(r => r.length)
  assert.deepEqual([await see(BOSS), await see(BOSS2), await see(STAFF)], [1, 0, 0])
  await assert.rejects(as('authenticated', "update ai_team_requests set status = '완료'", [], BOSS), e => e.code === '42501')
  await as('authenticated', 'delete from ai_team_requests', [], BOSS2); assert.equal(await see(BOSS), 1)
  await as('authenticated', 'delete from ai_team_requests', [], BOSS); assert.equal(await see(BOSS), 0)
})
