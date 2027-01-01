// 트렌드 원고만 저절로 (2027-01-01 · 20270101090000): 백링크 글은 그대로 막힘 · 원고 몫까지만 · 끄기는 관리자가
import { before, beforeEach, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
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
const state = (source, asked = false) => as('service_role', 'select ai_budget_state($1, $2)', [source, asked])
const spend = (source, usd) => db.query('insert into ai_usage_log(source, model, usd) values($1, $2, $3)', [source, 'm', usd])
const denied = e => e.code === '42501'
const BUDGET = { limit_usd: 190, keep_pct: 5, shares: { chat: 35, reels: 24, agents: 22, write: 13, reply: 4, etc: 2 }, use: { chat: 'ask', reels: 'ask', agents: 'ask', write: 'ask', reply: 'ask', etc: 'ask' } }
let sql, was

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private; create schema auth; create schema extensions; create extension pgcrypto schema extensions;
    grant usage on schema public to anon, authenticated, service_role;
    create table profiles(id uuid primary key, role text not null default 'member', active boolean not null default true, is_agent boolean not null default false);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user', true), '')::uuid $$;
    create function public.is_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
    create function public.is_active_member() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id = auth.uid()) $$;
    create function public.auto_week_on(text) returns boolean language sql as $$ select true $$;
    create function private.review_is_reviewer(uuid) returns boolean language sql as $$ select true $$;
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
  const pick = (s, name) => { const i = s.indexOf(`create or replace function ${name}`); return s.slice(i, s.indexOf('$$;', i) + 3) }
  const month = await file('20261227150000_ai_month_budget.sql'), use = await file('20261230200000_ai_use_switch.sql')
  await db.exec(pick(month, 'private.ai_budget_group') + pick(use, 'private.ai_budget_now'))
  await db.exec(await file('20261230280000_ai_spare.sql'))
  await db.query("insert into app_settings(key, value) values('ai_budget', $1)", [BUDGET])
  was = {}
  for (const s of ['backlink-writer', 'trend-cards', 'agent-chat', 'auto-writer']) for (const a of [true, false]) was[`${s} ${a}`] = await state(s, a)
  sql = await file('20270101090000_trend_auto_write.sql')
  await db.exec(sql)
})
after(() => db.close())
beforeEach(() => db.exec(`delete from ai_usage_log; update app_settings set value = value || '{"self":["auto-writer"],"use":${JSON.stringify(BUDGET.use)}}' where key = 'ai_budget'`))

test('트렌드 원고만 예약에서 열리고 나머지는 한 글자도 달라지지 않는다', async () => {
  assert.equal(was['auto-writer false'].why, 'ask')
  assert.deepEqual([(await state('auto-writer')).ok, (await state('auto-writer')).use, (await state('auto-writer')).why], [true, 'auto', ''])
  for (const k of Object.keys(was).filter(k => !k.startsWith('auto-writer'))) { const [s, a] = k.split(' '); assert.deepEqual(await state(s, a === 'true'), was[k], k) }
})

test('저절로 쓰는 것은 원고 몫까지만. 사람이 누른 것은 전과 같다', async () => {
  const share = (await state('auto-writer')).share
  await spend('auto-writer', share - 0.01)
  assert.equal((await state('auto-writer')).ok, true)
  await spend('trend-cards', 0.01)
  const s = await state('auto-writer')
  assert.deepEqual([s.ok, s.mode, s.why, s.spare], [false, 'stop', 'share', false])
  assert.match(s.say, /몫을 다 써/)
  const before = await one("select value from app_settings where key = 'ai_budget'")
  const asked = await state('auto-writer', true)
  await db.exec("update app_settings set value = value - 'self' where key = 'ai_budget'")
  const { use: _a, ...x } = asked, { use: _b, ...y } = await state('auto-writer', true)
  assert.deepEqual(x, y)
  await db.query("update app_settings set value = $1 where key = 'ai_budget'", [before])
})

test('AI 없이로 두거나 전체 한도에 닿으면 저절로도 쓰지 않는다', async () => {
  await spend('agent-chat', 189)
  assert.equal((await state('auto-writer')).ok, false)
  await db.exec("delete from ai_usage_log; update app_settings set value = jsonb_set(value, '{use,write}', '\"off\"') where key = 'ai_budget'")
  assert.equal((await state('auto-writer')).why, 'off')
})

test('끄고 켜기는 관리자만, 다른 설정은 그대로. 다시 적용해도 끈 것은 꺼진 채', async () => {
  const set = (on, who = BOSS, role = 'authenticated') => as(role, 'select ai_trend_self_set($1)', [on], who)
  await assert.rejects(set(false, STAFF), denied)
  await assert.rejects(set(false, BOSS, 'anon'), denied)
  await assert.rejects(as('authenticated', "select ai_budget_state('auto-writer')", [], BOSS), denied)
  const desk = () => as('authenticated', 'select auto_week_desk()', [], STAFF)
  assert.equal((await desk()).trend, true)
  assert.equal((await set(false)).trend_self, false)
  assert.equal((await state('auto-writer')).why, 'ask')
  assert.equal((await desk()).trend, false)
  await db.exec(sql)
  assert.equal((await state('auto-writer')).why, 'ask')
  assert.deepEqual(await one("select value - 'self' from app_settings where key = 'ai_budget'"), BUDGET)
  assert.equal((await set(true)).trend_self, true)
})
