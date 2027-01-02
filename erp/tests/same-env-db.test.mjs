import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
const db = new PGlite(), A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', OFF = '00000000-0000-4000-8000-00000000000c'
const as = async (u, put) => { await db.exec(`select set_config('test.uid','${u}',false);set role authenticated`); try { return (await db.query('select my_prefs($1) v', [put ? JSON.stringify(put) : null])).rows[0].v } finally { await db.exec('reset role') } }
before(async () => {
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema private;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  grant usage on schema auth,private,public to authenticated;create table profiles(id uuid primary key,active boolean);insert into profiles values('${A}',true),('${B}',true),('${OFF}',false);
  create function is_active_member() returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;`)
  await db.exec(await readFile(new URL('../supabase/migrations/20270102090000_my_prefs.sql', import.meta.url), 'utf8'))
})
after(() => db.close())
test('본인 것만 · 보낸 이름만 바뀜 · 남의 것은 안 보임', async () => {
  assert.deepEqual(await as(A), {})
  await as(A, { 'wkly-board-slides': '0', 'wkly-board-left': 'layers' })
  assert.deepEqual(await as(A, { 'wkly-board-slides': '1' }), { 'wkly-board-slides': '1', 'wkly-board-left': 'layers' })
  assert.deepEqual(await as(B), {})
})
test('다른 이름 · 글이 아닌 값 · 긴 값 · 비활성 계정은 거절 · 표는 직접 못 읽음', async () => {
  for (const bad of [{ token: 'x' }, { 'wkly-a': { b: 1 } }, { 'wkly-a': 'x'.repeat(16001) }]) await assert.rejects(as(A, bad), /저장할 수 없는/)
  await assert.rejects(as(OFF), /로그인/)
  await db.exec('set role authenticated'); await assert.rejects(db.query('select * from private.user_prefs'), /permission denied/); await db.exec('reset role')
})
