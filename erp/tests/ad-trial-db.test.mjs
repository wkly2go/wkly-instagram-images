// 집행안 한도 지키기 DB (20261225075000_ad_trial_guard)
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), ADMIN = randomUUID(), MEMBER = randomUUID()
const sql = f => readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema cron;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean);insert into profiles values('${ADMIN}','admin',true),('${MEMBER}','member',true);
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create table app_settings(key text primary key,value jsonb);create table ad_daily(date date,platform text,cost int);
  create table cron.job(jobname text);create function cron.schedule(text,text,text)returns bigint language sql as $$insert into cron.job values($1) returning 1::bigint$$;create function cron.unschedule(text)returns boolean language sql as $$select true$$;
  create table vault.secrets(id uuid primary key default gen_random_uuid(),name text,secret text);create view vault.decrypted_secrets as select id,name,secret decrypted_secret from vault.secrets;
  create function vault.create_secret(s text,n text,d text)returns uuid language sql as $$insert into vault.secrets(name,secret)values(n,s)returning id$$;
  create function vault.update_secret(i uuid,s text)returns void language sql as $$update vault.secrets set secret=s where id=i$$;
  create table net.calls(body jsonb);create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int)returns bigint language sql as $$insert into net.calls values(body) returning 1::bigint$$;
  insert into vault.secrets(name,secret)values('GDRIVE_SYNC_KEY','k'),('META_ADS_TOKEN','m');
  grant usage on schema public,auth to authenticated,anon,service_role;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  for (const f of ['20261120210000_ad_autopilot.sql', '20261121000000_ad_autopilot_naver.sql', '20261225075000_ad_trial_guard.sql', '20261225131600_ad_google_report.sql', '20261225181000_ad_google_report_sheet.sql']) await db.exec(await sql(f))
  await db.exec(`update ad_autopilot_settings set mode='off',meta_account_id='12345'`)
})
after(() => db.close())
const as = async (user, q, role = 'authenticated') => {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(q)).rows } finally { await db.exec('reset role') }
}
const calls = async () => { const r = (await db.query('select body from net.calls')).rows.map(x => x.body.action); await db.exec('delete from net.calls'); return r }

test('집행안 기능이 없거나 승인된 안이 없으면 아무것도 부르지 않음', async () => {
  assert.equal((await as(null, 'select ad_trial_plan() p', 'service_role'))[0].p, null)
  await db.exec('select private.ad_trial_tick()')
  assert.deepEqual(await calls(), [])
})
test('승인된 안이 있으면 한 시간 점검이 돌고, 끝난 뒤에는 멈출 것이 남은 동안만', async () => {
  await db.exec(`create table ad_plans(id uuid default gen_random_uuid(),total int,start_on date,end_on date,media jsonb);insert into ad_plans(total,start_on,end_on,media)values(2000000,'2026-12-26','2027-01-24','[{"name":"메타","amount":1}]');
    create function private.ad_plan_live()returns setof ad_plans language sql stable as $$select * from public.ad_plans$$;`)
  const p = (await as(null, 'select ad_trial_plan() p', 'service_role'))[0].p
  assert.deepEqual([p.total, p.start_on, p.end_on, p.media[0].name], [2000000, '2026-12-26', '2027-01-24', '메타'])
  await db.exec('select private.ad_trial_tick()')
  assert.deepEqual(await calls(), ['guard'])
  await db.exec('delete from ad_plans;update ad_trial_state set running=true;select private.ad_trial_tick()')
  assert.deepEqual(await calls(), ['guard'])
  await db.exec('update ad_trial_state set running=false;select private.ad_trial_tick()')
  assert.deepEqual(await calls(), [])
})
test('권한: 열쇠는 관리자만 만들고 서버만 읽음 · 상태는 관리자만 보고 아무도 고치지 못함', async () => {
  const a = (await as(ADMIN, 'select ad_google_key_new() k'))[0].k, b = (await as(ADMIN, 'select ad_google_key_new() k'))[0].k
  assert.match(a, /^[0-9a-f]{64}$/); assert.notEqual(a, b)
  assert.equal((await as(null, 'select ad_google_key_get() k', 'service_role'))[0].k, b)
  await assert.rejects(as(MEMBER, 'select ad_google_key_new()'), /관리자만/)
  // 아트리어 수치 받기는 열쇠를 쓰지 않음
  await assert.rejects(as(ADMIN, 'select ad_report_key_new()'), /does not exist/)
  await assert.rejects(as(ADMIN, 'select private.ad_google_report_tick()'), /permission denied/)
  for (const q of ['select ad_google_key_get()', 'select ad_trial_plan()', 'update ad_trial_state set running=true', "insert into ad_trial_paused(platform,campaign_id,reason)values('meta','1','하루')"]) await assert.rejects(as(ADMIN, q), /permission denied/)
  assert.equal((await as(MEMBER, 'select * from ad_trial_state')).length, 0)
  assert.equal((await as(ADMIN, 'select * from ad_trial_state')).length, 1)
  await as(null, "insert into ad_autopilot_actions(campaign_id,kind,platform)values('9','pause','google')", 'service_role').catch(e => { if (!/permission denied/.test(e.message)) throw e })
})
test('집행안이 도는 동안 예산 늘리기는 적히지 않아 실행되지 않고, 멈춤과 줄이기는 그대로', async () => {
  await db.exec(await sql('20261231110000_ad_plan_no_raise.sql'))
  const add = (kind, auto = true) => db.query('insert into ad_autopilot_actions(day,campaign_id,campaign_name,kind,reason,auto,platform)values(current_date,gen_random_uuid()::text,$1,$1,$1,$2,$3)', [kind, auto, 'naver'])
  await db.exec("delete from ad_plans")
  await add('scale_up')
  await db.exec("insert into ad_plans(total,start_on,end_on,media)values(2300000,'2026-12-28','2027-01-22','[]')")
  await assert.rejects(add('scale_up'), /대표 승인이 필요합니다/)
  await add('pause'); await add('scale_down')
})
