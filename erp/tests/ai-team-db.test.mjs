// 여러 회사 AI (2027-01-01 · 20270101060000): 열쇠는 금고에만 · 회사마다 한도 · 무료 몫 · 본인만
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

const db = new PGlite({ extensions: { pgcrypto } })
const [BOSS, BOSS2, STAFF] = [randomUUID(), randomUUID(), randomUUID()]
const file = n => readFile(new URL(`../supabase/migrations/${n}`, import.meta.url), 'utf8')
async function as(role, sql, args = [], user = '') {
  await db.query("select set_config('test.user', $1, false)", [user])
  await db.exec(`set role ${role}`)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const svc = async (fn, ...a) => Object.values((await as('service_role', `select public.${fn}(${a.map((_, i) => `$${i + 1}`).join(',')})`, a))[0])[0]
const boss = async (fn, ...a) => Object.values((await as('authenticated', `select public.${fn}(${a.map((_, i) => `$${i + 1}`).join(',')})`, a, BOSS))[0])[0]
const KEY = 'sk-test-0123456789abcdefghij'

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema private; create schema auth; create schema vault; create schema extensions; create extension pgcrypto schema extensions;
    grant usage on schema public, auth to anon, authenticated, service_role;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user', true), '')::uuid $$;
    create table vault.secrets(id uuid primary key default gen_random_uuid(), name text unique, secret text);
    create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
    create function vault.create_secret(v text, n text, d text default '') returns uuid language sql as $$ insert into vault.secrets(name, secret) values (n, v) returning id $$;
    create function vault.update_secret(i uuid, v text) returns void language sql as $$ update vault.secrets set secret = v where id = i $$;
    create table profiles(id uuid primary key, role text not null default 'member', active boolean not null default true, is_agent boolean not null default false);
    create function public.is_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
    create table app_settings(key text primary key, value jsonb not null, updated_at timestamptz not null default now());
    create table ai_model_rates(model text primary key, input_usd numeric, output_usd numeric, cache_read_usd numeric, cache_write_usd numeric, note text);
    create table ai_usage_log(id bigserial primary key, created_at timestamptz not null default now(), source text not null, agent_id uuid, model text not null, input_tokens int, output_tokens int, cache_read_tokens int, cache_write_tokens int, web_searches int, usd numeric not null);
    create function public.ai_month_state() returns jsonb language sql as $$ select '{}'::jsonb $$;
    create function private.ai_budget_notice() returns void language sql as $$ select $$;
    create table api_agent_runs(id uuid primary key default gen_random_uuid(), started_at timestamptz not null, usd numeric not null);
    create table growth_ai_usage(id uuid primary key default gen_random_uuid(), created_at timestamptz not null, reserved_usd numeric not null, actual_usd numeric);
    create table usage_checks(key text primary key, area text, device text, who text, title text, steps text, expect text, path text, since date, sort int, status text not null default '대기');
  `)
  await db.query("insert into profiles(id, role) values($1, 'admin'), ($2, 'admin'), ($3, 'member')", [BOSS, BOSS2, STAFF])
  const pick = (sql, name) => { const i = sql.indexOf(`create or replace function ${name}`); return sql.slice(i, sql.indexOf('$$;', i) + 3) }
  await db.exec(pick(await file('20261227150000_ai_month_budget.sql'), 'private.ai_budget_group') + pick(await file('20261230200000_ai_use_switch.sql'), 'private.ai_budget_now'))
  await db.exec(await file('20261230280000_ai_spare.sql'))
  const sql = await file('20270101060000_ai_team.sql')
  await db.exec(sql); await db.exec(sql) // 두 번 적용해도 같음
})
after(() => db.close())
const member = (rows, p) => rows.find(m => m.provider === p)

test('열쇠: 서버만 넣고 읽고, 관리자에게는 있는지만 보인다', async () => {
  await svc('ai_team_key_save', 'openai', KEY, false)
  const rows = await boss('ai_team_status')
  assert.equal(member(rows, 'openai').ready, true); assert.equal(member(rows, 'xai').ready, false); assert.equal(member(rows, 'meta').free, true)
  assert.ok(!JSON.stringify(rows).includes(KEY))
  assert.equal((await svc('ai_team_key_get', 'openai')).key, KEY)
  for (const [role, user, q] of [['authenticated', BOSS, "select public.ai_team_key_get('openai')"], ['authenticated', BOSS, `select public.ai_team_key_save('openai', '${KEY}', false)`], ['anon', '', 'select public.ai_team_status()'], ['authenticated', STAFF, 'select public.ai_team_status()'], ['authenticated', STAFF, "select public.ai_team_key_off('openai')"], ['anon', '', 'select public.ai_team_ticket()']]) await assert.rejects(as(role, q, [], user), e => e.code === '42501', q)
  await assert.rejects(svc('ai_team_key_save', 'claude', KEY, false))
  await assert.rejects(svc('ai_team_key_save', 'google', null, true))
  await boss('ai_team_key_off', 'openai')
  assert.equal((await svc('ai_team_key_get', 'openai')).key, null)
})
test('한도: 가장 많이 나올 값을 먼저 잡고, 넘으면 부르지 않는다', async () => {
  await boss('ai_team_set', 'xai', null, 0.01)
  const a = await svc('ai_team_hold', null, 'xai', 1000, 3000) // 0.00875
  assert.ok(a.call)
  assert.match((await svc('ai_team_hold', null, 'xai', 1000, 3000)).say, /한도/)
  assert.equal(Number(await svc('ai_team_done', a.call, 'done', 1000, 100)), 0.0015)
  assert.equal(await svc('ai_team_done', a.call, 'done', 1, 1), null, '두 번 적지 않음')
  const b = await svc('ai_team_hold', null, 'xai', 100, 3000)
  await svc('ai_team_done', b.call, 'rejected', 0, 0)
  assert.equal(Number(member(await boss('ai_team_status'), 'xai').spent), 0.0015, '거절된 것은 세지 않음')
  const c = await svc('ai_team_hold', null, 'xai', 100, 3000)
  await svc('ai_team_done', c.call, 'unknown', 0, 0)
  assert.ok(Number(member(await boss('ai_team_status'), 'xai').spent) > 0.009, '모르면 잡아 둔 값으로')
  await boss('ai_team_set', 'xai', false, 5)
  assert.match((await svc('ai_team_hold', null, 'xai', 1, 1)).say, /정해 두었/)
  await assert.rejects(boss('ai_team_set', 'xai', null, 500))
})
test('메타 무료 몫: 표마다 모델이 다르고, 예비 AI 몫을 다 쓰지 않는다', async () => {
  const use = t => as('anon', 'select public.ai_spare_use($1) v', [t]).then(r => r[0].v)
  const t = (await svc('ai_team_ticket')).ticket
  assert.match(await use(t), /llama-4-scout/); assert.equal(await use(t), null)
  await svc('ai_spare_done', t, true, 2000, 1000, null, '')
  assert.equal(Number((await db.query('select neurons from private.ai_spare_calls')).rows[0].neurons), 150)
  await db.exec("update private.ai_spare_calls set neurons = 4600")
  assert.match((await svc('ai_team_ticket')).say, /무료 몫/)
})
test('물음: 한 번에 하나, 물은 관리자만 보고 지운다', async () => {
  const a = await svc('ai_team_start', BOSS, 'opinion', '물음입니다', ['claude', 'meta'])
  assert.ok(a.id); assert.match((await svc('ai_team_start', BOSS, 'opinion', '또 물음', ['claude'])).say, /끝난 뒤/)
  const see = u => as('authenticated', 'select id from ai_team_requests', [], u).then(r => r.length)
  assert.deepEqual([await see(BOSS), await see(BOSS2), await see(STAFF)], [1, 0, 0])
  await assert.rejects(as('authenticated', "update ai_team_requests set status = '완료'", [], BOSS), e => e.code === '42501')
  await as('authenticated', 'delete from ai_team_requests', [], BOSS2); assert.equal(await see(BOSS), 1)
  await as('authenticated', 'delete from ai_team_requests', [], BOSS); assert.equal(await see(BOSS), 0)
})
