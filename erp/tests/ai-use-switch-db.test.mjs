// AI 를 쓰는 방법 고르기: AI 없이 · 필요할 때만 · 예전처럼, 비서의 정해진 일 끄기 (2026-12-30 · 20261230200000)
import { before, beforeEach, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [BOSS, STAFF] = Array.from({ length: 2 }, () => randomUUID())
const OTHER = randomUUID() // 끄지 않을 예약
const file = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
const clocked = sql => sql.replace(/\bnow\(\)/g, 'public.fake_now()')
const rows = async (sql, args) => (await db.query(sql, args)).rows
const one = async (sql, args) => Object.values((await rows(sql, args))[0])[0]
const spend = (source, usd) => db.query("insert into ai_usage_log(source, model, usd, created_at) values($1, 'm', $2, '2027-01-05T00:00:00Z')", [source, usd])
const state = (source, asked) => asked === undefined ? one('select ai_budget_state($1) s', [source]) : one('select ai_budget_state($1, $2) s', [source, asked])
async function as(role, sql, user = '') {
  await db.query("select set_config('test.user', $1, false)", [user])
  await db.exec(`set role ${role}`)
  try { return await one(sql) } finally { await db.exec('reset role') }
}
const use = (group, how, user = BOSS) => as('authenticated', `select ai_use_set('${group}', '${how}')`, user)
const denied = e => e.code === '42501'
let sql = '', ids = [], parity

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private; grant usage on schema public to anon, authenticated, service_role;
    create function public.fake_now() returns timestamptz language sql stable as $$ select '2027-01-10T00:00:00Z'::timestamptz $$;
    create table profiles(id uuid primary key, role text not null default 'member', active boolean not null default true, is_agent boolean not null default false);
    create function public.is_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id::text = current_setting('test.user', true) and role = 'admin') $$;
    create table app_settings(key text primary key, value jsonb not null, updated_by uuid, updated_at timestamptz not null default now());
    create table ai_model_rates(model text primary key, input_usd numeric not null, output_usd numeric not null, cache_read_usd numeric not null, cache_write_usd numeric not null, note text);
    create table ai_usage_log(id bigserial primary key, created_at timestamptz not null default now(), source text not null, agent_id uuid, model text not null, input_tokens int not null default 0, output_tokens int not null default 0,
      cache_read_tokens int not null default 0, cache_write_tokens int not null default 0, web_searches int not null default 0, usd numeric not null);
    create table api_agent_runs(id uuid primary key default gen_random_uuid(), started_at timestamptz not null, usd numeric not null);
    create table growth_ai_usage(id uuid primary key default gen_random_uuid(), created_at timestamptz not null, reserved_usd numeric not null, actual_usd numeric);
    create table api_agents(code text primary key, times text[], weekdays int[], web_max int, instructions text);
    create table agent_schedules(id uuid primary key, title text, enabled boolean not null default true);
    create table notifications(id bigserial primary key, user_id uuid, title text);
    create function public.notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text) returns bigint language sql security definer as $$ insert into public.notifications(user_id, title) values(p_user, p_title) returning id $$;
    create table usage_checks(key text primary key, area text, device text, who text, title text, steps text, expect text, path text, since date, sort int, status text not null default '대기');
  `)
  await db.query("insert into profiles(id, role) values($1, 'admin'), ($2, 'member')", [BOSS, STAFF])
  await db.exec(clocked(await file('20261227150000_ai_month_budget.sql')))
  await db.exec(clocked(await file('20261230170000_ai_budget_modes.sql')))
  sql = clocked(await file('20261230200000_ai_use_switch.sql'))
  ids = [...sql.slice(sql.indexOf('v_ids uuid[]')).matchAll(/'([0-9a-f-]{36})'/g)].map(m => m[1])
  for (const [i, id] of [...ids, OTHER].entries()) await db.query('insert into agent_schedules values($1, $2, $3)', [id, '시험', i !== 1]) // 하나는 이미 꺼져 있던 것
  // 적용 앞뒤가 같은지 견줄 값: 여유 · 비서 몫 넘음 · 모두 한도
  parity = async () => {
    const out = []
    for (const [s, n] of [['agent-chat', 1], ['agent-chat', 70], ['video-plan', 115]]) {
      await spend(s, n)
      for (const src of ['agent-chat', 'video-plan', 'api-agents', 'auto-writer', '모르는 이름']) { const { use: _, ...v } = await state(src); out.push(v) }
    }
    await db.exec('truncate ai_usage_log')
    return out
  }
  const was = await parity()
  await db.exec(sql)
  assert.deepEqual(await parity(), was, '고르기 전에는 모두 예전과 같다')
})
after(() => db.close())
beforeEach(() => db.exec("truncate ai_usage_log, notifications; delete from app_settings where key = 'ai_budget_notice'; update app_settings set value = (value - 'use') || '{\"limit_usd\": 190}'::jsonb where key = 'ai_budget'"))

test('ai_budget_state 는 하나뿐이고, p_source 만 적어도 된다', async () => {
  assert.equal(Number(await one("select count(*) from pg_proc where proname = 'ai_budget_state'")), 1)
  assert.equal((await one("select ai_budget_state(p_source => 'agent-chat')")).use, 'auto')
  assert.equal((await one("select ai_budget_state(p_source => 'agent-chat', p_asked => null)")).ok, true)
})

test('세 가지 방법 × 사람이 물음 × 몫 안팎', async () => {
  for (const over of [false, true]) {
    if (over) await spend('video-plan', 130)
    const today = await state('video-plan')
    assert.equal(today.ok, !over)
    for (const [how, asked, why] of [['off', false, 'off'], ['off', true, 'off'], ['ask', false, 'ask'], ['ask', true, null], ['auto', false, null], ['auto', true, null]]) {
      await use('reels', how)
      const s = await state('video-plan', asked), name = `${how} ${asked} ${over}`
      assert.equal(s.use, how, name)
      if (why) {
        assert.deepEqual([s.ok, s.mode, s.why], [false, 'stop', why], name)
        assert.match(s.say, why === 'off' ? /^AI 없이 쓰도록/ : /^필요할 때만 쓰도록/, name)
      } else assert.deepEqual([s.ok, s.mode, s.why, s.say], [today.ok, today.mode, today.why, today.say], name)
      assert.equal((await state('agent-chat')).use, 'auto', '다른 일은 그대로')
    }
  }
})

test('필요할 때만이어도 비서 채팅은 물으면 가벼운 답까지 그대로 쓴다', async () => {
  await use('chat', 'ask')
  await spend('agent-chat', 80)
  assert.deepEqual([(await state('agent-chat', true)).mode, (await state('agent-chat')).mode], ['light', 'stop'])
})

test('쓰는 방법은 관리자만, 정해진 값만, 다른 설정은 그대로', async () => {
  const was = await one("select value from app_settings where key = 'ai_budget'")
  await assert.rejects(use('chat', 'ask', STAFF), denied)
  await assert.rejects(as('anon', "select ai_use_set('chat', 'ask')", BOSS), denied)
  await assert.rejects(as('authenticated', "select ai_budget_state('agent-chat', true)", BOSS), denied)
  for (const [g, u] of [['없는 일', 'ask'], ['chat', '가끔']]) await assert.rejects(use(g, u), e => e.code === '22023')
  const b = await use('chat', 'ask')
  assert.deepEqual(b.groups.map(g => g.use), ['ask', 'auto', 'auto', 'auto', 'auto', 'auto'])
  await use('reels', 'off')
  await as('authenticated', 'select ai_budget_set_limit(200)', BOSS)
  assert.deepEqual(await one("select value from app_settings where key = 'ai_budget'"), { ...was, limit_usd: 200, use: { chat: 'ask', reels: 'off' } })
})

test('저절로 쓰지 않는 일은 몫을 다 써도 알리지 않는다', async () => {
  await spend('video-plan', 60)
  await use('reels', 'ask')
  const said = async () => { await db.query('select private.ai_budget_notice()'); return (await rows('select title from notifications')).map(x => x.title).filter(t => t.includes('몫을 다 쓴')) }
  assert.deepEqual(await said(), [])
  await use('reels', 'auto')
  assert.deepEqual(await said(), ['이번 달 몫을 다 쓴 AI: 릴스'])
})

test('비서의 정해진 일: 끄기만 하고, 한 번에 되돌릴 수 있고, 다시 돌려도 사람이 켠 것을 끄지 않는다', async () => {
  assert.equal(ids.length, 16)
  const on = () => rows('select id::text from agent_schedules where enabled').then(r => r.map(x => x.id).sort())
  assert.deepEqual(await on(), [OTHER])
  const undo = sql.match(/-- 되돌리기: (update .*;)/)[1]
  await db.exec(undo)
  assert.deepEqual(await on(), [...ids.filter((_, i) => i !== 1), OTHER].sort(), '원래 꺼져 있던 것은 꺼진 채로')
  await db.exec(sql)
  assert.equal((await on()).length, 16)
})
