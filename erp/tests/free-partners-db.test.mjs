import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, as, boss, BOSS, db, setup, STAFF, svc } from './ai-team-fixture.mjs'

before(async () => {
  await setup()
  await db.exec(`
    insert into private.wkly_editor_policy(provider, model, confirmed_at, ends_at, expires_at, available_usd, limit_usd, console_reading)
      values('chatgpt','gpt-5.4-mini-2026-03-17',now(),now()+interval '5 days',now()+interval '30 days',60,4,null);
    insert into private.wkly_gpt_approval values(true,'org-testtest','proj_testtest',60,30,now(),now()+interval '24 hours',true,true);
  `)
  await db.query("insert into private.wkly_grant_checks(provider,balance_usd,billing_off,checked_by,valid_until) values('claude',30,true,$1,now()+interval '24 hours')",[BOSS])
  await apply('20270102181325_ai_free_partners.sql')
})
after(()=>db.close())

test('관리자만 Workers Free 확인, 중지, 유효기간 만료와 할당량 소진 시 즉시 차단',async()=>{
  const sql="select public.ai_meta_free_plan('workers_free',true)"
  for (const [role,who] of [['authenticated',STAFF],['anon',''],['service_role',BOSS]]) await assert.rejects(as(role,sql,[],who))
  for(const [plan,off] of [['workers_paid',true],['workers_free',null],['workers_free',false],[null,true]]) await assert.rejects(boss('ai_meta_free_plan',plan,off))
  assert.ok((await svc('ai_team_ticket')).say)
  const enable=()=>boss('ai_meta_free_plan','workers_free',true)
  await enable()
  assert.equal((await svc('ai_team_ticket')).free_only,true)
  await db.exec("update private.ai_team_free_proof set verified_at=now()-interval '1 hour',valid_until=now()")
  assert.ok((await svc('ai_team_ticket')).say)
  await enable()
  await db.exec("update private.ai_spare_calls set neurons=5000, done_at=now()")
  assert.match((await svc('ai_team_ticket')).say,/한도/)
  await db.exec("delete from private.ai_spare_calls")
  await boss('ai_meta_free_plan','stop',false)
  assert.ok((await svc('ai_team_ticket')).say)
})
test('기존 미분리 기록과 구버전 RPC 차단. 무료액만 저장하고 시범 한도 유지',async()=>{
  const confirm=(free,paid,total,off=true,block=true)=>boss('wkly_free_grant_confirm','chatgpt',free,paid,total,off,block,false)
  assert.ok((await boss('wkly_grant_status')).gptStop)
  await assert.rejects(boss('wkly_grant_confirm','chatgpt',50,true,false),/permission denied/)
  await assert.rejects(as('authenticated',"select public.wkly_free_grant_confirm('chatgpt',50,4,54,true,true,false)",[],STAFF))
  for(const values of [[50,4,50],[50,-1,49],[50,null,50],[50,1,51,false,true],[50,1,51,true,false],[50,1,51,true,null],[50.001,0,50.001]]) await assert.rejects(confirm(...values))
  assert.equal((await db.query("select count(*)::int n from private.wkly_grant_checks where provider='chatgpt'")).rows[0].n,0)
  assert.equal((await db.query("select valid_until<=now()+interval '2 minutes' ended from private.wkly_grant_checks where provider='claude'")).rows[0].ended,true)
  for(const provider of ['claude','chatgpt']) await assert.rejects(boss('wkly_free_grant_confirm',provider,50,4,54,true,true,false),/구매 잔액/)
  for(const values of [[50,0,50,false,true],[50,0,50,true,false],[50,0,50,true,null]]) await assert.rejects(confirm(...values))
  const s=await confirm(50,0,50)
  assert.equal(s.checks.chatgpt.balance,50)
  assert.equal(Number((await db.query('select hard_limit_usd as n from private.wkly_gpt_approval')).rows[0].n),4)
  assert.equal(Number((await db.query("select available_usd as n from private.wkly_editor_policy where provider='chatgpt'")).rows[0].n),50)
})
