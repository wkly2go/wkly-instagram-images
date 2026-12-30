// 예비 AI (2026-12-30 · 20261230260000): 언제 무료 AI 로 잇는지 · 표는 한 번만 · 하루 몫
import { before, beforeEach, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

const db = new PGlite({ extensions: { pgcrypto } })
const [BOSS, STAFF] = [randomUUID(), randomUUID()]
const file = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
const one = async (sql, args) => Object.values((await db.query(sql, args)).rows[0])[0]
async function as(role, sql, args = [], user = '') {
  await db.query("select set_config('test.user', $1, false)", [user])
  await db.exec(`set role ${role}`)
  try { return await one(sql, args) } finally { await db.exec('reset role') }
}
const state = (source, asked = true) => as('service_role', 'select ai_budget_state($1, $2)', [source, asked])
const open = source => as('service_role', 'select ai_spare_open($1)', [source])
const spend = usd => db.query("insert into ai_usage_log(source, model, usd) values('agent-chat', 'm', $1)", [usd])
const denied = e => e.code === '42501'

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private; create schema extensions; create extension pgcrypto schema extensions;
    grant usage on schema public to anon, authenticated, service_role;
    create table profiles(id uuid primary key, role text not null default 'member', active boolean not null default true, is_agent boolean not null default false);
    create function public.is_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id::text = current_setting('test.user', true) and role = 'admin') $$;
    create table app_settings(key text primary key, value jsonb not null, updated_by uuid, updated_at timestamptz not null default now());
    create table ai_model_rates(model text primary key, input_usd numeric not null, output_usd numeric not null, cache_read_usd numeric not null, cache_write_usd numeric not null, note text);
    create table ai_usage_log(id bigserial primary key, created_at timestamptz not null default now(), source text not null, agent_id uuid, model text not null, input_tokens int, output_tokens int, cache_read_tokens int, cache_write_tokens int, web_searches int, usd numeric not null);
    create function public.ai_month_state() returns jsonb language sql as $$ select '{}'::jsonb $$;
    create function private.ai_budget_notice() returns void language sql as $$ select $$;
    create table api_agent_runs(id uuid primary key default gen_random_uuid(), started_at timestamptz not null, usd numeric not null);
    create table growth_ai_usage(id uuid primary key default gen_random_uuid(), created_at timestamptz not null, reserved_usd numeric not null, actual_usd numeric);
    create table usage_checks(key text primary key, area text, device text, who text, title text, steps text, expect text, path text, since date, sort int, status text not null default '대기');
  `)
  await db.query("insert into profiles(id, role) values($1, 'admin'), ($2, 'member')", [BOSS, STAFF])
  const pick = (sql, name) => { const i = sql.indexOf(`create or replace function ${name}`); return sql.slice(i, sql.indexOf('$$;', i) + 3) }
  const month = await file('20261227150000_ai_month_budget.sql'), use = await file('20261230200000_ai_use_switch.sql')
  await db.exec(pick(month, 'private.ai_budget_group') + pick(use, 'private.ai_budget_now'))
  await db.exec(await file('20261230260000_ai_spare.sql'))
})
beforeEach(async () => {
  await db.exec(`delete from ai_usage_log; delete from private.ai_spare_calls; delete from app_settings where key like 'ai_budget%' or key = 'ai_console_block';
    update app_settings set value = value || '{"on":true}' where key = 'ai_spare';`)
  await db.query("insert into app_settings(key, value) values('ai_budget', $1)", [{ use: { chat: 'ask', write: 'ask', reply: 'ask', etc: 'ask', agents: 'ask', reels: 'ask' }, shares: { chat: 35, reels: 24, agents: 22, write: 13, reply: 4, etc: 2 }, keep_pct: 5, limit_usd: 190 }])
})
after(() => db.close())

test('한도에 닿고 사람이 눌렀을 때만 무료 AI 로 잇는다', async () => {
  assert.equal((await state('agent-chat')).spare, false, '한도가 남았으면 Claude 그대로')
  await spend(200)
  const s = await state('agent-chat')
  assert.equal(s.ok, false); assert.equal(s.mode, 'stop'); assert.equal(s.spare, true)
  assert.equal((await state('agent-chat', false)).spare, false, '예약 · 저절로 도는 일에는 쓰지 않음')
  assert.equal((await state('trend-cards')).spare, true)
  for (const no of ['plan-writer', 'api-agents', 'video-worker', 'video-plan', 'subs-sync', 'comment-reply', 'outreach', 'auto-writer', 'growth-ai', 'meeting-minutes']) assert.equal((await state(no)).spare, false, no)
})
test('Console 이 먼저 막아도 이어지고, AI 없이로 정한 일에는 쓰지 않는다', async () => {
  await db.query("insert into app_settings(key, value) values('ai_console_block', $1)", [{ until: new Date(Date.now() + 3600e3).toISOString() }])
  assert.equal((await state('agent-chat')).spare, true)
  await db.exec(`update app_settings set value = jsonb_set(value, '{use,chat}', '"off"') where key = 'ai_budget'`)
  assert.equal((await state('agent-chat')).spare, false)
})
test('표는 한 번만 · 2분만 · 모델 이름만 돌려준다', async () => {
  assert.match((await open('agent-chat')).say, /무료 AI/, '한도가 남았으면 표를 주지 않음')
  await spend(200)
  const { ticket } = await open('agent-chat')
  assert.match(ticket, /^[0-9a-f]{48}$/)
  assert.equal(await one('select ticket_hash from private.ai_spare_calls'), createHash('sha256').update(ticket).digest('hex'), '표 그대로 남기지 않음')
  assert.equal(await as('anon', 'select ai_spare_use($1)', [randomBytes(24).toString('hex')]), null)
  assert.equal(await as('anon', 'select ai_spare_use($1)', [ticket]), '@cf/google/gemma-4-26b-a4b-it')
  assert.equal(await as('anon', 'select ai_spare_use($1)', [ticket]), null)
  const old = (await open('agent-chat')).ticket
  await db.exec("update private.ai_spare_calls set created_at = now() - interval '3 minutes' where used_at is null")
  assert.equal(await as('anon', 'select ai_spare_use($1)', [old]), null)
})
test('하루 몫을 넘기지 않는다', async () => {
  await spend(200)
  const { ticket } = await open('agent-chat')
  await as('anon', 'select ai_spare_use($1)', [ticket])
  await as('service_role', "select ai_spare_done($1, true, 10000, 1000, null, '')", [ticket])
  assert.equal(Number(await one('select neurons from private.ai_spare_calls')), 118.18, '알려 준 값이 없으면 토큰으로')
  await db.exec('update private.ai_spare_calls set done_at = null')
  await as('service_role', "select ai_spare_done($1, true, 10000, 1000, 97.5, '')", [ticket])
  assert.equal(Number(await one('select neurons from private.ai_spare_calls')), 97.5)
  await db.exec('update private.ai_spare_calls set neurons = 9001')
  assert.equal((await state('agent-chat')).spare, false)
  assert.match((await open('agent-chat')).say, /오늘 무료 AI 몫/)
})
test('Cloudflare 가 오늘 몫이 끝났다고 하면 더 부르지 않는다', async () => {
  await spend(200)
  const { ticket } = await open('agent-chat')
  await as('anon', 'select ai_spare_use($1)', [ticket])
  await as('service_role', "select ai_spare_done($1, false, 0, 0, null, '502 you have used up your daily free allocation of 10,000 neurons')", [ticket])
  assert.equal((await state('agent-chat')).spare, false)
})
test('무료 AI 가 쓴 글은 Claude 사용 기록에 남지 않는다', async () => {
  await db.exec("insert into ai_model_rates values('m', 2, 10, 0.1, 2.5) on conflict do nothing")
  await as('service_role', "select ai_usage_record('trend-cards', null, 'm', 0, 0, 0, 0, 0)")
  assert.equal(Number(await one('select count(*) from ai_usage_log')), 0)
  await as('service_role', "select ai_usage_record('trend-cards', null, 'm', 1000000, 0, 0, 0, 0)")
  assert.equal(Number(await one('select usd from ai_usage_log')), 2)
})
test('권한: 표 만들기는 서버만 · 켜고 끄기는 관리자만', async () => {
  for (const role of ['anon', 'authenticated']) {
    await assert.rejects(as(role, "select ai_spare_open('agent-chat')"), denied)
    await assert.rejects(as(role, "select ai_spare_done('x', true, 1, 1, null, '')"), denied)
    await assert.rejects(as(role, "select ai_budget_state('agent-chat', true)"), denied)
    await assert.rejects(as(role, 'select count(*) from private.ai_spare_calls'), denied)
  }
  await assert.rejects(as('anon', 'select ai_spare_set(false)'), denied)
  await assert.rejects(as('authenticated', 'select ai_spare_set(false)', [], STAFF), denied)
  assert.equal((await as('authenticated', 'select ai_spare_set(false)', [], BOSS)).spare.on, false)
  await spend(200)
  assert.equal((await state('agent-chat')).spare, false)
})
