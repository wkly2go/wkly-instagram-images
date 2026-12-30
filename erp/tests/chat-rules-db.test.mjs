// 비서가 AI 없이 답한 기록 (2026-12-30 · 20261230230000)
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [BOSS, STAFF, ROOM, OTHER] = Array.from({ length: 4 }, () => randomUUID())
const rows = async (sql, args) => (await db.query(sql, args)).rows
async function as(role, sql, user = '') {
  await db.query("select set_config('test.user', $1, false)", [user])
  await db.exec(`set role ${role}`)
  try { return await rows(sql) } finally { await db.exec('reset role') }
}
const record = (mode, more = {}) => as('service_role', `select public.chat_rule_record('${mode}'${Object.entries(more).map(([k, v]) => `, ${k} => ${v === null || typeof v === 'boolean' || typeof v === 'number' ? v : `'${v}'`}`).join('')})`)
const denied = e => e.code === '42501'

before(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private; grant usage on schema public to anon, authenticated, service_role;
    create table profiles(id uuid primary key, role text not null);
    create table usage_checks(key text primary key, area text, device text, who text, title text, steps text, expect text, path text, since date, sort int);
    create function public.is_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id::text = current_setting('test.user', true) and role = 'admin') $$;
  `)
  await db.query("insert into profiles values ($1, 'admin'), ($2, 'member')", [BOSS, STAFF])
  const sql = await readFile(new URL('../supabase/migrations/20261230230000_chat_rules.sql', import.meta.url), 'utf8')
  await db.exec(sql)
  await db.exec(sql) // 두 번 돌려도 같음
})
after(() => db.close())

test('글을 적는 칸이 없고 아무도 바로 읽지 못한다', async () => {
  const cols = (await rows("select column_name c from information_schema.columns where table_schema = 'private' and table_name = 'chat_rule_log'")).map(r => r.c)
  assert.deepEqual(cols.sort(), ['agreed', 'created_at', 'id', 'intent', 'message_id', 'mode', 'room_id', 'sure'])
  for (const role of ['anon', 'authenticated']) {
    await assert.rejects(as(role, 'select * from private.chat_rule_log', BOSS), denied)
    await assert.rejects(as(role, "select public.chat_rule_record('live', 'tasks')", BOSS), denied)
  }
})

test('다시 물으면 그 방의 마지막 규칙 답만 틀림으로, 오래된 것은 지운다', async () => {
  await db.query("insert into private.chat_rule_log(created_at, room_id, intent, mode) values (now() - interval '61 days', $1, 'old', 'live'), (now() - interval '1 hour', $1, 'mail', 'live')", [ROOM])
  await record('reask', { p_room: ROOM })
  assert.equal((await rows("select count(*)::int n from private.chat_rule_log where agreed is false"))[0].n, 0, '10분이 지난 답은 그대로')
  await record('live', { p_intent: 'tasks', p_sure: 1, p_room: ROOM, p_message: 7 })
  await record('live', { p_intent: 'schedule', p_room: ROOM })
  await record('live', { p_intent: 'schedule', p_room: OTHER })
  await record('shadow', { p_intent: 'task_add', p_room: ROOM, p_agreed: true })
  await record('reask', { p_room: ROOM })
  assert.deepEqual(await rows('select intent, room_id from private.chat_rule_log where agreed is false'), [{ intent: 'schedule', room_id: ROOM }])
  assert.equal((await rows("select count(*)::int n from private.chat_rule_log where intent = 'old'"))[0].n, 0)
  await assert.rejects(record('write', { p_intent: 'x' }), /check/)
})

test('종류별 수는 관리자만', async () => {
  await assert.rejects(as('authenticated', 'select * from public.chat_rule_stats()', STAFF), denied)
  await assert.rejects(as('anon', 'select * from public.chat_rule_stats()'), denied)
  const got = await as('authenticated', 'select * from public.chat_rule_stats()', BOSS)
  const s = got.find(r => r.mode === 'live' && r.intent === 'schedule')
  assert.equal(Number(s.total), 2)
  assert.equal(Number(s.wrong), 1)
  assert.equal(Number(got.find(r => r.mode === 'shadow').same), 1)
})
