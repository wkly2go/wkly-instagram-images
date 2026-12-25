// 사업계획서 표 · 권한 · 반영 (DB 20261225153000)
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ADMIN = randomUUID(), MEMBER = randomUUID()
const BODY = '머리말\n\n## 목표\n\n- 월 30건\n\n### 할 일\n안쪽\n\n## 할 일\n\n1. 하나'
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean);insert into profiles values('${ADMIN}','admin',true),('${MEMBER}','member',true);
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create table api_agents(code text primary key,name text,model text,constraint api_agents_model_check check(model in('claude-opus-5-5')));insert into api_agents values('AD','광고 AI','claude-opus-5-5');
  create table ai_model_rates(model text primary key,input_usd numeric,output_usd numeric,cache_read_usd numeric,cache_write_usd numeric,note text);
  create table projects(code text,division text,status text);create table web_inquiries(submitted_at timestamptz,received_at timestamptz,kind text,is_test boolean);
  create table channel_metrics(day date,media text,metric text,value numeric);create table traffic_metrics(day date,source text,dim text,name text,metrics jsonb);
  create table seo_checks(checked_on date,item text,status text,value text);create table gov_docs(key text,title text,body text,sort int);insert into gov_docs values('invest','투자','비밀',1);
  create table vault.decrypted_secrets(name text,decrypted_secret text);insert into vault.decrypted_secrets values('GDRIVE_SYNC_KEY','k');
  create table net.calls(body jsonb);create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int)returns bigint language sql as $$insert into net.calls values(body)returning 1::bigint$$;
  grant usage on schema auth,public to authenticated,anon,service_role;`)
  await db.exec(await readFile(new URL('../supabase/migrations/20261225153000_business_plans.sql', import.meta.url), 'utf8'))
  await db.query(`insert into business_plans(key,title,body,admin_only,agent_code) values('team','팀',$1,false,'AD'),('boss','총괄',$1,true,null)`, [BODY])
})
after(() => db.close())
async function as(role, user, sql, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const planOf = async key => (await db.query('select * from business_plans where key=$1', [key])).rows[0]
const propose = async (key, edits) => (await db.query(`insert into business_plan_requests(plan_key,instruction,status,edits) values($1,'x','제안',$2) returning id`, [key, JSON.stringify(edits)])).rows[0].id

test('팀원에게는 관리자 문서와 그 수정안 · 이전 글이 안 보이고, 함수로도 못 고친다', async () => {
  const id = await propose('boss', [{ op: 'delete', heading: '목표', before: '## 목표', after: '' }])
  assert.deepEqual((await as('authenticated', MEMBER, 'select key from business_plans')).map(r => r.key), ['team'])
  assert.equal((await as('authenticated', MEMBER, 'select 1 from business_plan_requests')).length, 0)
  assert.equal((await as('authenticated', ADMIN, 'select 1 from business_plan_requests')).length, 1)
  const p = await planOf('boss')
  await assert.rejects(as('authenticated', MEMBER, "select business_plan_save('boss','x',$1)", [p.updated_at]), /고칠 수 없습니다/)
  await assert.rejects(as('authenticated', MEMBER, "select business_plan_ask('boss','x')"), /고칠 수 없습니다/)
  await assert.rejects(as('authenticated', MEMBER, 'select business_plan_decide($1,array[0])', [id]), /찾을 수 없습니다/)
})
test('표를 직접 고치거나 서버 함수용 자료를 읽는 길은 없다', async () => {
  for (const q of ["update business_plans set body='x'", "insert into business_plan_requests(plan_key,instruction) values('team','x')", 'select business_plan_context(gen_random_uuid())'])
    await assert.rejects(as('authenticated', ADMIN, q), /permission denied/)
  for (const q of ['select * from business_plans', "select business_plan_ask('team','x')"]) await assert.rejects(as('anon', null, q), /permission denied/)
})
test('저장하면 앞 글이 남고, 그 사이 바뀐 글은 덮어쓰지 않는다', async () => {
  const { updated_at } = await planOf('team')
  await as('authenticated', MEMBER, "select business_plan_save('team',$1,$2)", [BODY + '\n2. 둘', updated_at])
  await assert.rejects(as('authenticated', ADMIN, "select business_plan_save('team','늦은 글',$1)", [updated_at]), /그 사이/)
  const v = await as('authenticated', MEMBER, "select body from business_plan_versions where plan_key='team'")
  assert.deepEqual(v.map(r => r.body), [BODY])
  await as('authenticated', MEMBER, "select business_plan_save('team',$1,$2,true)", [BODY, (await planOf('team')).updated_at])
  assert.equal((await planOf('team')).updated_via, '되돌리기')
})
test('고른 수정안만 반영하고, 새 묶음은 ### 가 아닌 ## 제목 앞에 들어간다', async () => {
  const id = await propose('team', [
    { op: 'replace', heading: '목표', before: '- 월 30건', after: '- 월 40건' }, { op: 'add', heading: '위험', before: '## 할 일', after: '## 위험\n\n- 하나' }, { op: 'delete', heading: '머리말', before: '머리말', after: '' }])
  assert.equal((await as('authenticated', MEMBER, 'select business_plan_decide($1,array[1,0]) r', [id]))[0].r, '반영')
  assert.equal((await planOf('team')).body, '머리말\n\n## 목표\n\n- 월 40건\n\n### 할 일\n안쪽\n\n## 위험\n\n- 하나\n\n## 할 일\n\n1. 하나')
  await assert.rejects(as('authenticated', MEMBER, 'select business_plan_decide($1,array[2])', [id]), /이미 처리/)
  const old = await propose('team', [{ op: 'replace', heading: '목표', before: '- 월 30건', after: 'x' }])
  await assert.rejects(as('authenticated', MEMBER, 'select business_plan_decide($1,array[0])', [old]), /문서가 바뀌어/)
  assert.equal((await as('authenticated', MEMBER, "select business_plan_decide($1,'{}') r", [old]))[0].r, '거절')
})
test('맡기기는 한 문서에 하나씩, 팀 문서에는 투자유치 자료를 주지 않는다', async () => {
  await db.exec("delete from business_plan_requests")
  const [{ id }] = await as('authenticated', MEMBER, "select business_plan_ask('team','점검') id")
  await assert.rejects(as('authenticated', MEMBER, "select business_plan_ask('team','또')"), /이미 고치고/)
  assert.deepEqual((await db.query('select body from net.calls')).rows, [{ body: { id } }])
  const ctx = async i => (await as('service_role', null, 'select business_plan_context($1) c', [i]))[0].c
  const team = await ctx(id)
  assert.deepEqual([team.admin_docs, team.others, team.agent.name], [null, [], '광고 AI'])
  await db.query("update business_plan_requests set created_at=now()-interval '11 minutes' where id=$1", [id])
  await as('authenticated', MEMBER, "select business_plan_ask('team','다시')")
  assert.equal((await db.query('select status from business_plan_requests where id=$1', [id])).rows[0].status, '실패')
  const [{ id: b }] = await as('authenticated', ADMIN, "select business_plan_ask('boss','점검') id")
  assert.equal((await ctx(b)).admin_docs[0].body, '비밀')
})
