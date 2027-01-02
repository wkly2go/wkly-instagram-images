// 느린 조회 · 화면 오류 · 결제 기록 (20270102120000)
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const sql = await readFile(new URL('../supabase/migrations/20270102120000_speed_and_care.sql', import.meta.url), 'utf8')
const [BOSS, STAFF, GONE, P, Q] = ['1', '2', '3', '4', '5'].map(n => `${n.repeat(8)}-${n.repeat(4)}-4${n.repeat(3)}-8${n.repeat(3)}-${n.repeat(12)}`)
const db = new PGlite()
const as = async (role, who, q, args = []) => { await db.query("select set_config('t.u', $1, false)", [who]); await db.exec(`set role ${role}`); try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') } }
const care = async () => (await as('authenticated', BOSS, 'select public.admin_care() v'))[0].v
before(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema private; create schema auth; grant usage on schema auth, public to anon, authenticated;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.u', true), '')::uuid $$;
    create table profiles(id uuid primary key, name text, role text, active boolean);
    insert into profiles values ('${BOSS}','대표','admin',true), ('${STAFF}','담당자','member',true), ('${GONE}','퇴사','member',false);
    create function is_active_member() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id=auth.uid() and active) $$;
    create function is_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='admin' and active) $$;
    create table projects(id uuid primary key, name text); insert into projects values ('${P}','가상 하나'),('${Q}','가상 둘');
    create table payments(id uuid primary key default gen_random_uuid(), project_id uuid references projects(id), title text, payee text, amount bigint, status text, account_no text, account_holder text, bank_name text, labor jsonb, updated_at timestamptz default now());
    alter table payments enable row level security; grant select, insert, update, delete on payments to authenticated;
    create policy a on payments for all to authenticated using (is_active_member()) with check (is_active_member());
    create table drive_index(id text primary key, project_id uuid, name text, modified_at timestamptz); create index drive_index_project_idx on drive_index(project_id, modified_at desc);
    create table mail_index(id text primary key, thread_id text, subject text, snippet text, from_name text, from_addr text, project_ids uuid[] not null default '{}', sent_at timestamptz); create index mail_index_projects on mail_index using gin(project_ids); create index mail_index_sent on mail_index(sent_at desc);
    create table chat_rooms(id uuid primary key, project_id uuid, name text); create table chat_messages(id uuid primary key, room_id uuid, user_id uuid, content text, created_at timestamptz); create table chat_message_projects(message_id uuid, project_id uuid);
    create table slack_messages(project_id uuid, posted_at timestamptz, user_name text, text text, channel_name text); create table kakao_messages(project_id uuid, sent_at timestamptz, sender text, content text, import_id uuid);
    create table collab_rooms(id uuid, project_id uuid); create table collab_guests(id uuid, name text, org text); create table collab_messages(room_id uuid, guest_id uuid, user_id uuid, body text, created_at timestamptz, deleted_at timestamptz);
    insert into drive_index select 'f'||g, case when g<=20000 then '${P}'::uuid else '${Q}'::uuid end, 'n', case when g%50=0 then null else now()-g*interval '1 min' end from generate_series(1,24000) g;
    insert into mail_index select 'm'||g, 't'||g, '제목'||g, '글', '보낸이', 'a@x.test', case when g%400=0 then array['${P}'::uuid] when g%401=0 then array['${Q}'::uuid,'${P}'::uuid] else '{}'::uuid[] end, now()-g*interval '1 min' from generate_series(1,8000) g;`)
  await db.exec(sql); await db.exec(sql) // 두 번 돌려도 같음
  await db.exec('analyze')
})
after(() => db.close())

test('the project drive list reads only the page it shows, in the same order as before', async () => {
  const q = `select id from drive_index where project_id='${P}' order by modified_at desc nulls last, id limit 1000`
  const plan = (await db.query(`explain (analyze, format json) ${q}`)).rows[0]['QUERY PLAN'][0].Plan
  assert.equal(plan.Plans[0]['Index Name'], 'drive_index_project_list_idx'); assert.ok(plan.Plans[0]['Actual Rows'] <= 1000)
  const got = (await db.query(q)).rows.map(r => r.id)
  await db.exec('begin; drop index drive_index_project_list_idx'); assert.deepEqual((await db.query(q)).rows.map(r => r.id), got); await db.exec('rollback')
})
test('the project timeline finds the same mail as the old wording', async () => {
  const now = (await as('authenticated', STAFF, `select ref from project_timeline('${P}', null, 200)`).catch(async () => (await db.query(`select ref from project_timeline('${P}', null, 200)`)).rows)).map(r => r.ref)
  const old = (await db.query(`select 'mail:'||thread_id r from mail_index where '${P}'::uuid = any(project_ids) order by sent_at desc limit 200`)).rows.map(r => r.r)
  assert.ok(old.length > 30); assert.deepEqual(now, old)
  // 시험 표는 작아서 훑는 편이 싸다. 훑기를 막고도 색인을 쓸 수 있는 식인지만 본다 (예전 식은 막아도 못 씀)
  await db.exec('set enable_seqscan = off')
  const plan = JSON.stringify((await db.query(`explain (format json) select 1 from mail_index where project_ids @> array['${P}'::uuid]`)).rows)
  await db.exec('reset enable_seqscan')
  assert.match(plan, /mail_index_projects/)
})
test('anyone in the team can still delete a payment, and an admin can bring it back as it was', async () => {
  const [{ id }] = await as('authenticated', STAFF, `insert into payments(project_id,title,payee,amount,status,account_no,labor) values ('${P}','가상 결제','가상 업체',1000,'예정','000-00','{"days":1}') returning id`)
  await as('authenticated', STAFF, `update payments set amount=1200, account_no='111-11' where id='${id}'`)
  await as('authenticated', STAFF, `update payments set updated_at=now() where id='${id}'`) // 바뀐 것이 없으면 적지 않음
  const before = (await db.query(`select to_jsonb(p) v from payments p where id='${id}'`)).rows[0].v
  await as('authenticated', STAFF, `delete from payments where id='${id}'`)
  const log = (await db.query('select op, old, new, changed_by from private.payments_log order by id')).rows
  assert.deepEqual(log.map(l => l.op), ['고침', '지움']); assert.equal(log[1].changed_by, STAFF)
  assert.deepEqual(log[0].new, { amount: 1200, account_no: '(바뀜)' }); assert.doesNotMatch(JSON.stringify(log[0]), /000-00|111-11/)
  const d = (await care()).deleted[0]; assert.deepEqual([d.who, d.title, d.amount, d.restored], ['담당자', '가상 결제', 1200, false]); assert.doesNotMatch(JSON.stringify(d), /111-11/)
  await assert.rejects(as('authenticated', STAFF, 'select public.payment_restore($1)', [d.id]), e => e.code === '42501')
  await as('authenticated', BOSS, 'select public.payment_restore($1)', [d.id])
  assert.deepEqual((await db.query(`select to_jsonb(p) v from payments p where id='${id}'`)).rows[0].v, before)
  await assert.rejects(as('authenticated', BOSS, 'select public.payment_restore($1)', [d.id]), /이미 되살린/)
  assert.equal((await care()).deleted[0].restored, true)
})
test('screen errors are counted without a name, only by the team, and a flood stays small', async () => {
  const add = (who, area, note) => as('authenticated', who, 'select public.screen_error_add($1,$2,$3)', ['abc-123', area, note])
  for (let i = 0; i < 3; i++) await add(STAFF, '프로젝트', 'TypeError: x')
  await assert.rejects(add(GONE, '프로젝트', 'x'), e => e.code === '42501')
  await assert.rejects(as('anon', '', "select public.screen_error_add('a','b','c')"), e => e.code === '42501')
  const e = (await care()).errors; assert.equal(e.length, 1); assert.deepEqual([e[0].n, e[0].area, e[0].build], [3, '프로젝트', 'abc-123'])
  assert.deepEqual((await db.query("select column_name c from information_schema.columns where table_name='screen_errors'")).rows.map(r => r.c).filter(c => /user|by|who/.test(c)), [])
  for (let i = 0; i < 320; i++) await add(STAFF, '설정', `Error: kind ${i}`)
  assert.equal((await db.query('select count(*)::int n from private.screen_errors')).rows[0].n, 300)
})
test('only an admin sees the list and nobody reads the tables directly', async () => {
  await assert.rejects(as('authenticated', STAFF, 'select public.admin_care()'), e => e.code === '42501')
  for (const t of ['payments_log', 'screen_errors']) for (const r of ['authenticated', 'service_role']) await assert.rejects(as(r, BOSS, `select * from private.${t}`), e => e.code === '42501')
})
