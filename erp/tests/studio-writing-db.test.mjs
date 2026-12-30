// 제작실 글을 AI 없이 (20261230250000_studio_writing_rules): 저절로 쓰는 것과 사람이 맡긴 것을 나눠 가져가고, 한 주 세 편까지만
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { makeHowto, PIN_WAIT } from '../src/lib/studio/autoMake.ts'
import { ruleHowto } from '../src/lib/studio/howtoRule.ts'

const db = new PGlite(), ADMIN = randomUUID(), MAKER = randomUUID()
const sql = n => readFile(new URL(`../supabase/migrations/${n}`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema private;create schema auth;create schema cron;grant usage on schema auth,public to authenticated,service_role;
  create function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean default true,is_agent boolean default false);insert into profiles(id,role)values('${ADMIN}','admin'),('${MAKER}','member');
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and role='admin')$$;
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid())$$;
  create function private.review_person(p uuid)returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=p)$$;
  create table content_review_roles(one boolean,makers uuid[],reviewers uuid[],quiet uuid[],quiet_to uuid[]);
  create function public.auto_week_on(text)returns boolean language sql as $$select true$$;create function private.db_calm()returns boolean language sql as $$select true$$;
  create function private.auto_week_call(text,text)returns bigint language sql as $$select 1::bigint$$;
  create table trend_articles(id uuid primary key default gen_random_uuid(),doc jsonb default '{}',publish_on date,studio_id uuid,removed_at timestamptz,updated_at timestamptz);
  create table auto_slots(id uuid primary key default gen_random_uuid(),day date,hm text default '15:00',line text,form text default '',status text default '자료 기다림',title text default '',wait text[] default '{}',studio_id uuid,job_id uuid,tried_at timestamptz,updated_at timestamptz);
  create table tasks(id uuid primary key default gen_random_uuid(),title text,memo text,start_date date,due_date date,assignee_id uuid,project_id uuid,status text,completed_at timestamptz,created_by uuid,origin_ref text);
  create function private.task_card()returns trigger language plpgsql as $$begin return null;end$$;create function private.task_guess_project(text,text)returns uuid language sql as $$select null::uuid$$;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create table ai(use text,ok boolean);insert into ai values('ask',true);
  create function public.ai_budget_state(p_source text,p_asked boolean default false)returns jsonb language sql stable security definer set search_path='' as $$select jsonb_build_object('use',use,'ok',ok and case use when 'off' then false when 'ask' then p_asked else true end,'say','AI 멈춤') from public.ai$$;`)
  await db.exec(await sql('20261226233000_auto_drafts.sql')); await db.exec(await sql('20261230130000_studio_material_tasks.sql'))
  const mine = await sql('20261230250000_studio_writing_rules.sql')
  await db.exec(mine); await db.exec(mine) // 두 번 적용해도 같아야 함
})
after(() => db.close())
beforeEach(() => db.exec("delete from auto_drafts;delete from auto_slots;delete from trend_articles;update ai set use='ask',ok=true"))
const rows = async (q, a) => (await db.query(q, a)).rows
async function as(user, q, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']); await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const take = (trend, asked) => as(null, 'select * from auto_drafts_take($1,$2)', [trend, asked], 'service_role')
const DAY = n => new Date(Date.now() + 9 * 3600_000 + n * 86400_000).toISOString().slice(0, 10)
const ask = (n, who = MAKER) => as(who, 'select auto_draft_ask($1)', [DAY(n)])

test('저절로 쓰지 않는 동안에는 맡긴 날만 가져가고, 홈페이지 글은 늘 가져간다', async () => {
  await db.query("insert into auto_slots(day,line,status)values('2027-02-01','venue','확인 대기')")
  assert.deepEqual((await take(false, true)).map(x => x.kind), ['post'])
  assert.equal((await rows("select * from auto_drafts where kind='trend'")).length, 0)
  await db.query("insert into auto_slots(day,line,wait)values($1,'trend',$2)", [DAY(2), ['이 날짜의 트렌드 원고를 기다립니다']])
  await ask(2)
  assert.match((await rows("select wait from auto_slots where line='trend'"))[0].wait[0], /쓰는 중/)
  assert.deepEqual(await take(false, false), [])
  const [d] = await take(false, true)
  assert.deepEqual([d.kind, d.stage, d.asked_by, d.tries], ['trend', '조사', MAKER, 1])
  await assert.rejects(ask(2), /이미 맡긴/)
})
test('AI 가 저절로 쓰던 때와 같이: 인자 없이 부르는 예전 함수', async () => {
  await db.query("insert into auto_drafts(kind,day)values('trend',$1)", [DAY(1)])
  assert.equal((await as(null, 'select * from auto_drafts_take()', [], 'service_role')).length, 1)
  assert.deepEqual(await take(false, true), [])
})
test('한 주 세 편까지, 관리자는 넘길 수 있고, 사람이 넣은 원고는 덮지 않는다', async () => {
  for (const n of [1, 2, 3]) await ask(n)
  await assert.rejects(ask(4), /세 편을 다/)
  await ask(4, ADMIN)
  await db.query('insert into trend_articles(publish_on)values($1)', [DAY(5)])
  await assert.rejects(ask(5, ADMIN), /이미 있습니다/)
  await assert.rejects(ask(0, ADMIN), /내일 이후/); await assert.rejects(ask(20, ADMIN), /2주/)
  await db.query("update auto_drafts set status='고칠 것' where day=$1", [DAY(1)])
  await as(MAKER, "select auto_draft_set((select id from auto_drafts where day=$1),'다시 쓰기','다른 주제로')", [DAY(1)]) // 같은 날을 다시 쓰는 것은 세지 않음
  await db.query("update auto_drafts set status='고칠 것',asked_at=now()-interval '8 days' where day=$1", [DAY(1)])
  await assert.rejects(as(MAKER, "select auto_draft_set((select id from auto_drafts where day=$1),'다시 쓰기')", [DAY(1)]), /세 편을 다/)
  await assert.rejects(as(null, 'select auto_draft_ask($1)', [DAY(6)]), e => e.code === '42501')
  await assert.rejects(as(MAKER, 'select * from auto_drafts_take(true,true)'), e => e.code === '42501')
})
test('AI 를 쓸 수 없으면 맡기지 못한다. 이미 쓴 글은 그대로', async () => {
  await db.query("insert into auto_drafts(kind,day,line,stage,status,doc)values('post',$1,'venue','끝','확인 대기','{\"title\":\"글\"}')", [DAY(1)])
  await db.exec("update ai set use='off'")
  await assert.rejects(ask(2), /AI 멈춤/)
  await assert.rejects(as(MAKER, "select auto_draft_set((select id from auto_drafts),'다시 쓰기')"), /AI 멈춤/)
  assert.equal((await rows('select status from auto_drafts'))[0].status, '확인 대기')
  await as(MAKER, "select auto_draft_set((select id from auto_drafts),'확인함')")
})
test('자료 요청: 저절로 쓰지 않으면 빈 날의 원고와 번호 자리도 사람 일', async () => {
  const say = async () => (await rows("select kind,say from private.studio_request_open('2027-01-11','2027-01-17')")).map(x => `${x.kind}: ${x.say}`)
  await db.query("insert into auto_slots(day,line,wait)values('2027-01-13','trend',$1)", [['이 날짜의 트렌드 원고를 기다립니다']])
  assert.deepEqual(await say(), ['원고 · 사진: 트렌드 원고 넣기'])
  await db.exec("insert into auto_drafts(kind,day,asked_at)values('trend','2027-01-13',now())"); assert.deepEqual(await say(), [])
  await db.exec("delete from auto_drafts;update ai set use='auto'"); assert.deepEqual(await say(), [])
  await db.exec('delete from auto_slots')
  const items = [1, 2, 3, 4].map(i => ({ idx: i, title: `가상${i} 팝업`, summary: '', cat: '이벤트존', images: ['a', 'b'] }))
  const { wait } = makeHowto('PLAY', '2027-01-13', items, ruleHowto('PLAY', '2027-01-13', items))
  assert.deepEqual(wait, [PIN_WAIT])
  for (const w of [wait, ['1장 번호 자리 1, 2, 3', '2장 번호 자리 2']]) {
    await db.query("delete from auto_slots"); await db.query("insert into auto_slots(day,line,form,wait)values('2027-01-13','howto','PLAY',$1)", [w])
    assert.deepEqual(await say(), ['원고 · 사진: 사진에서 번호 자리 누르기'])
  }
})
