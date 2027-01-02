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
  await apply('20270102181325_ai_free_partners.sql','20270102193426_gpt_prepaid_balance.sql')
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

const confirmGPT=(free,paid,total,off=true,prepaid=true,approved=true,more=false)=>
  boss('wkly_gpt_balance_confirm',free,paid,total,off,prepaid,approved,more)
const reserve=(source,letter)=>svc('wkly_grant_hold',source,letter.repeat(64),'chatgpt')
const isolated=async action=>{
  await db.exec('begin')
  try {
    await db.exec(`
      truncate private.wkly_editor_jobs, private.wkly_grant_checks, public.ai_usage_log;
      update private.ai_team_members set use=true,shared=false,error=null where provider='openai';
      update private.wkly_gpt_approval set enabled=false,hard_limit_usd=4,promotional_usd=50;
      insert into app_settings(key,value) values('ai_budget','{"limit_usd":150}') on conflict(key) do update set value=excluded.value;
    `)
    await action()
  } finally { await db.exec('rollback') }
}
test('GPT 선불 확인은 실제 관리자만, 합계·자동 충전·후불 차단·기존분 동의 모두 필요', async()=>{
  const q='select public.wkly_gpt_balance_confirm(12,3,15,true,true,true,false)'
  for (const [role,who] of [['authenticated',STAFF],['anon',''],['service_role',BOSS]]) {
    await assert.rejects(as(role,q,[],who))
    await assert.rejects(as(role,'select public.wkly_credit_status()',[],who))
  }
  const before=await boss('wkly_credit_status')
  for(const v of [[12,3,14],[12,3,16],[-1,4,3],[12,3,null],[null,0,0],[1.101,1,2.101],[1,null,1],
      [12,3,15,false],[12,3,15,null],[12,3,15,true,false],[12,3,15,true,null],
      [12,3,15,true,true,false],[12,3,15,true,true,null]]) await assert.rejects(confirmGPT(...v))
  assert.deepEqual((await boss('wkly_credit_status')).checks,before.checks)
})
test('GPT 합계와 구매분은 따로 기록하고 기존 한도와 만료일을 유지하며 두 화면이 같이 예약한다',()=>isolated(async()=>{
  const limits=async()=>(await db.query("select promotional_usd,hard_limit_usd,limit_usd,ends_at,expires_at from private.wkly_gpt_approval cross join private.wkly_editor_policy where provider='chatgpt'")).rows
  const prior=await limits()
  const s=await confirmGPT(0.01,18.99,19)
  assert.equal(s.checks.chatgpt.balance,19)
  assert.equal(s.checks.chatgpt.prepaid,18.99)
  assert.equal(s.gptStop,null)
  assert.equal((await boss('wkly_credit_status')).checks.chatgpt.prepaid,18.99)
  assert.deepEqual(await limits(),prior)
  for(const [idx,route] of ['talk','team','wkly-draft','wkly-review','wkly-copy-editor'].entries()){
    const h=await reserve(route,String(idx))
    assert.ok(h.job,JSON.stringify({route,reason:h.say??h.stop}))
    assert.ok((await reserve('wkly-reel','d')).stop)
    await svc('wkly_editor_finish',h.job,'rejected',null,0,0,0,0)
  }
  const after=await confirmGPT(0,18.98,18.98)
  assert.equal(after.gptStop,null)
  assert.deepEqual(await limits(),prior)
  assert.ok((await reserve('wkly-translate','f')).job)
}))
test('GPT 승인 후 구매분 증가·추가 결제·만료·여유분 부족·공동 한도 소진은 차단',async()=>{
  await isolated(async()=>{
    await confirmGPT(3,12,15)
    await db.exec("update private.wkly_gpt_approval set checked_at=now()-interval '25 hours',valid_until=now()-interval '1 hour'")
    for (const route of ['team','talk','wkly-draft']) assert.ok((await reserve(route,'e')).stop)
    await db.exec("update private.wkly_gpt_approval set checked_at=now(),valid_until=now()+interval '1 hour',billing_off=false")
    assert.ok((await reserve('team','e')).stop)
    await confirmGPT(0,7.99,7.99)
    assert.ok((await reserve('wkly-draft','a')).stop)
    await confirmGPT(0,0,0)
    assert.ok((await reserve('talk','b')).stop)
  })
  await isolated(async()=>{
    await confirmGPT(1,12,13)
    await db.exec("insert into private.wkly_editor_jobs(provider,model,source,signature,state,max_usd,actual_usd) values('chatgpt','gpt-5.4-mini-2026-03-17','wkly-draft','test','done',4,3.99)")
    await confirmGPT(0,10,10)
    assert.ok((await reserve('team','e')).stop)
    assert.ok((await reserve('wkly-summary','d')).stop)
  })
  await confirmGPT(3,12,15)
  await assert.rejects(confirmGPT(1,13,14,true,true,true,true),/구매 잔액/)
  await assert.rejects(confirmGPT(4,11,15),/기록보다 많이/)
  assert.equal((await boss('wkly_credit_status')).checks.chatgpt.prepaid,12)
})
test('미정산 호출이 있으면 잔액 재확인으로 해제하지 않는다',async()=>{
  await db.exec("insert into private.wkly_editor_jobs(provider,model,source,signature,state,max_usd) values('chatgpt','gpt-5.4-mini-2026-03-17','wkly-draft','uncertain','unknown',0.04)")
  await assert.rejects(confirmGPT(1,10,11),/불확실/)
  assert.ok((await reserve('talk','c')).stop)
})
