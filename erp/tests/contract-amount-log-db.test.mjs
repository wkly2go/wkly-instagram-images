import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const sql = await readFile(new URL('../supabase/migrations/20261231120000_contract_amount_log.sql', import.meta.url), 'utf8')
const A = '11111111-1111-4111-8111-111111111111', OUT = '33333333-3333-4333-8333-333333333333', P = '44444444-4444-4444-8444-444444444444'
const base = `create role anon; create role authenticated; create role service_role; create schema auth; create schema private;
 create table public.who(id uuid); grant select on public.who to authenticated, anon; grant usage on schema auth to authenticated, anon;
 create function auth.uid() returns uuid language sql stable as $$ select id from public.who limit 1 $$;
 create table public.profiles(id uuid primary key, active boolean default true); grant select on public.profiles to authenticated;
 create function public.is_active_member() returns boolean language sql stable as $$ select exists(select 1 from public.profiles p where p.id = auth.uid() and p.active) $$;
 create table public.projects(id uuid primary key);
 create table public.project_finances(project_id uuid primary key references public.projects(id) on delete cascade, contract_amount bigint, budget_cost bigint, target_margin numeric, memo text);
 grant select, insert, update on public.project_finances to authenticated;
 insert into public.profiles values ('${A}', true), ('${OUT}', false); insert into public.projects values ('${P}');`
async function setup(who = A) {
  const db = new PGlite(); await db.exec(base); await db.exec(sql); await db.exec(sql) // 두 번 돌려도 같음
  if (who) await db.exec(`insert into public.who values ('${who}')`)
  return db
}
const log = async db => (await db.query('select old_amount o, new_amount n, changed_by b from public.project_finance_log order by id')).rows
const upsert = (cols, vals) => `insert into public.project_finances(project_id, ${cols}) values ('${P}', ${vals}) on conflict (project_id) do update set ${cols.split(', ').map(c => `${c} = excluded.${c}`).join(', ')}`

test('each change of the contract amount leaves one row with who and both amounts', async () => {
  const db = await setup()
  await db.exec('set role authenticated')
  await db.exec(upsert('contract_amount', '230000'))
  await db.exec(upsert('contract_amount', '235000'))
  await db.exec(upsert('contract_amount', '235000')) // 같은 금액
  await db.exec(upsert('memo', `'메모'`)) // 다른 칸
  assert.deepEqual(await log(db), [{ o: null, n: 230000, b: A }, { o: 230000, n: 235000, b: A }])
})

test('saving only one column keeps the other columns', async () => {
  const db = await setup()
  await db.exec(upsert('contract_amount, budget_cost, target_margin, memo', `100, 70, 30, '처음'`))
  await db.exec(upsert('contract_amount', '120'))
  await db.exec(upsert('target_margin', '25'))
  assert.deepEqual((await db.query('select contract_amount::int c, budget_cost::int b, target_margin::int t, memo m from public.project_finances')).rows[0], { c: 120, b: 70, t: 25, m: '처음' })
})

test('a server change without a login is kept without a name and never blocks saving', async () => {
  const db = await setup(null)
  await db.exec(upsert('contract_amount', '5'))
  await db.exec(`insert into public.who values ('99999999-9999-4999-8999-999999999999')`)
  await db.exec(upsert('contract_amount', '6'))
  assert.deepEqual((await log(db)).map(r => r.b), [null, null])
})

test('members only read, others see nothing, nobody writes', async () => {
  const db = await setup()
  await db.exec(upsert('contract_amount', '5'))
  await db.exec('set role authenticated')
  assert.equal((await log(db)).length, 1)
  await assert.rejects(db.exec(`insert into public.project_finance_log(project_id, new_amount) values ('${P}', 1)`), /permission denied/)
  await assert.rejects(db.exec('delete from public.project_finance_log'), /permission denied/)
  await db.exec(`reset role; update public.who set id = '${OUT}'; set role authenticated`)
  assert.equal((await log(db)).length, 0)
  await db.exec('reset role; set role anon')
  await assert.rejects(log(db), /permission denied/)
})
