import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), ADMIN = randomUUID(), LEAD = randomUUID(), STAFF = randomUUID()
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema cron;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean,is_agent boolean default false);
  insert into profiles values('${ADMIN}','admin',true,false),('${LEAD}','member',true,false),('${STAFF}','member',true,false);
  create table content_review_roles(reviewers uuid[],makers uuid[]);insert into content_review_roles values(array['${LEAD}'::uuid],'{}');
  create function public.is_active_member()returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function public.is_admin()returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles where id=auth.uid() and role='admin')$$;
  create function private.review_is_reviewer(p_user uuid)returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles p where p.id=p_user and (p.role='admin' or p.id=any(select unnest(reviewers) from public.content_review_roles)))$$;
  create table notifications(user_id uuid,title text,link text);
  create function public.notify(p_user uuid,p_kind text,p_title text,p_body text,p_link text)returns bigint language sql as $$insert into public.notifications values(p_user,p_title,p_link)returning 1::bigint$$;
  create table app_settings(key text primary key,value jsonb,updated_at timestamptz);
  grant usage on schema auth,public to authenticated,service_role;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create table vault.secrets(id uuid primary key default gen_random_uuid(),name text,secret text);
  create view vault.decrypted_secrets as select name,secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(text,text,text)returns uuid language sql as $$insert into vault.secrets(secret,name)values($1,$2)returning id$$;
  create function vault.update_secret(uuid,text)returns void language sql as $$update vault.secrets set secret=$2 where id=$1$$;
  create table net.calls(url text);
  create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 1000)returns bigint language sql as $$insert into net.calls values(url)returning 1::bigint$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  await db.exec(await readFile(new URL('../supabase/migrations/20261225150000_comment_reply.sql', import.meta.url), 'utf8'))
  await db.exec(await readFile(new URL('../supabase/migrations/20261225200000_comment_manage.sql', import.meta.url), 'utf8'))
  await db.exec(await readFile(new URL('../supabase/migrations/20261230260000_comment_map_dm.sql', import.meta.url), 'utf8'))
  await db.exec("insert into vault.secrets(name,secret) values('GDRIVE_SYNC_KEY','k')")
})
after(() => db.close())
async function as(user, q, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const server = (q, args) => as(null, q, args, 'service_role')
const collect = (ids, answered = []) => server('select comment_reply_collect($1,$2::jsonb,$3::jsonb)', ['instagram', JSON.stringify(ids.map(id => ({ comment_id: id, thread_id: id, body: '예뻐요', author: 'a', commented_at: new Date().toISOString() }))), JSON.stringify(answered)])
const row = async id => (await db.query('select * from comment_replies where comment_id=$1', [id])).rows[0]
const judged = async (id, status, reply = '반가워요') => server('select comment_reply_judged($1::jsonb)', [JSON.stringify([{ id: (await row(id)).id, status, reply, reason: '' }])])
const claim = async (id, by = null, text = null) => (await server('select comment_reply_claim($1,$2,$3) r', [(await row(id)).id, by, text]))[0].r
const code = c => e => e.code === c

test('처음에는 꺼져 있고 읽기만 하며 답글은 나가지 않음', async () => {
  await collect(['a']); await judged('a', '답글 준비')
  assert.equal(await claim('a'), null)
  await db.query('select private.comment_reply_tick()')
  assert.equal((await db.query('select count(*)::int n from net.calls')).rows[0].n, 1)
})
test('켜고 끄는 것은 관리자만', async () => {
  await assert.rejects(as(LEAD, 'select comment_reply_switch(true)'), code('42501'))
  await as(ADMIN, 'select comment_reply_switch(true)')
  assert.equal((await as(STAFF, 'select comment_desk() d'))[0].d.on, true)
})
test('같은 댓글을 두 번 내주지 않고, 다시 읽어도 되살아나지 않음', async () => {
  assert.equal((await claim('a')).reply, '반가워요')
  assert.equal(await claim('a'), null); assert.equal(await claim('a', ADMIN, '또'), null)
  await server("select comment_reply_done($1,'답함','r1',null)", [(await row('a')).id])
  await collect(['a']); assert.equal((await row('a')).status, '답함'); assert.equal((await row('a')).sent_by, null)
})
test('사람에게 넘긴 것은 자동으로 못 나가고, 검수자만 답하고, 검수자에게 알림', async () => {
  await collect(['b']); await judged('b', '사람 확인', '')
  assert.deepEqual((await db.query('select user_id from notifications')).rows.map(r => r.user_id), [LEAD])
  assert.equal(await claim('b'), null)
  await assert.rejects(claim('b', STAFF, '네'), code('42501'))
  assert.equal((await claim('b', LEAD, ' 네 ')).reply, '네')
})
test('달렸는지 모르는 것은 다시 달 수 없고, 매체에서 답이 보이면 답함', async () => {
  await server("select comment_reply_done($1,'확인 필요',null,'모름')", [(await row('b')).id])
  assert.equal(await claim('b', LEAD, '다시'), null)
  await collect([], ['b']); assert.equal((await row('b')).status, '답함')
})
test('앱에서 직접 답한 것은 자동 답글을 달지 않음', async () => {
  await collect(['c']); await judged('c', '답글 준비'); await collect([], ['c'])
  assert.equal((await row('c')).status, '답함'); assert.equal(await claim('c'), null)
})
test('숨김 권함은 알리고 자동 답글은 안 나가며, 검수자만 숨기고 되돌림', async () => {
  await db.exec('delete from notifications'); await collect(['h']); await judged('h', '숨김 권함', '')
  assert.equal((await db.query('select * from notifications')).rows.length, 1)
  assert.equal(await claim('h'), null)
  const id = (await row('h')).id, hidden = (by, on) => server('select comment_reply_hidden($1,$2,$3)', [id, by, on])
  await assert.rejects(hidden(STAFF, true), code('42501'))
  await hidden(LEAD, true); assert.equal((await row('h')).status, '숨김'); assert.equal((await row('h')).hidden_by, LEAD)
  await collect(['h']); assert.equal((await row('h')).status, '숨김'); assert.equal(await claim('h', LEAD, '답'), null)
  await hidden(LEAD, false); assert.equal((await row('h')).status, '사람 확인')
  const a = (await row('a')).id; await server('select comment_reply_hidden($1,$2,true)', [a, LEAD]); assert.equal((await row('a')).status, '답함')
})
test('직원은 읽기만 하고 서버 함수는 부르지 못함', async () => {
  assert.ok((await as(STAFF, 'select id from comment_replies')).length)
  await assert.rejects(as(STAFF, "update comment_replies set status='답글 준비'"), code('42501'))
  await assert.rejects(as(ADMIN, "select comment_secret_get('INSTAGRAM_ACCESS_TOKEN')"), code('42501'))
  await assert.rejects(as(STAFF, 'select comment_reply_skip($1)', [(await row('a')).id]), code('42501'))
})
test("'지도' 메시지는 댓글마다 한 번, 같은 사람에게는 이레에 한 번, 꺼져 있으면 내주지 않음", async () => {
  const dm = async id => (await server('select comment_dm_claim($1) r', [(await row(id)).id]))[0].r
  await collect(['m1', 'm2', 'm3']); await db.query("update comment_replies set author='x' where comment_id in ('m1','m2')"); await db.query("update comment_replies set author='y',commented_at=now()-interval '8 days' where comment_id='m3'")
  await as(ADMIN, 'select comment_reply_switch(false)'); assert.equal(await dm('m1'), null)
  await as(ADMIN, 'select comment_reply_switch(true)'); assert.equal(await dm('m1'), 'm1'); assert.equal(await dm('m1'), null)
  await server("select comment_dm_done($1,'확인 필요','모름')", [(await row('m1')).id]); assert.equal((await row('m1')).dm_state, '확인 필요')
  assert.equal(await dm('m1'), null); assert.equal(await dm('m2'), null); assert.equal(await dm('m3'), null)
  await assert.rejects(as(ADMIN, 'select comment_dm_claim($1)', [(await row('m2')).id]), code('42501'))
})
