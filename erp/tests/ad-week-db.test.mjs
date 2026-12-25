import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), ADMIN = randomUUID(), LEAD = randomUUID(), STAFF = randomUUID(), P1 = randomUUID(), P2 = randomUUID()
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema cron;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean,is_agent boolean default false,title text);
  insert into profiles values('${ADMIN}','admin',true,false,'대표'),('${LEAD}','member',true,false,null),('${STAFF}','member',true,false,null);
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
  await db.exec('create function private.db_calm()returns boolean language sql as $$select true$$')
  await db.exec('create table ad_photos(id uuid primary key,active boolean)')
  await db.query('insert into ad_photos values($1,true),($2,true)', [P1, P2])
  const sql = await readFile(new URL('../supabase/migrations/20261226010000_ad_batches.sql', import.meta.url), 'utf8')
  await db.exec(sql)
  await db.exec(sql) // 두 번 돌려도 같음
  await db.exec("insert into vault.secrets(name,secret) values('GDRIVE_SYNC_KEY','k')")
})
after(() => db.close())
async function as(user, q, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const server = (q, args) => as(null, q, args, 'service_role')
const code = c => e => e.code === c
const WEEK = '2027-01-11'
const begin = async (week, by = null) => (await server('select ad_batch_begin($1,$2) r', [week, by]))[0].r
const status = async id => (await db.query('select status from ad_batches where id=$1', [id])).rows[0].status
async function fill(id) {
  const ids = []
  for (const [n, p] of [[1, P1], [2, P2]]) ids.push((await server("insert into ad_batch_items(batch_id,sort,channel,photo_id,title,landing) values($1,$2,'google',$3,'제목','https://www.thewklyn.com/space') returning id", [id, n, p]))[0].id)
  await server("update ad_batches set status='승인 대기' where id=$1", [id])
  return ids
}
const decide = (user, id, ok, seen, picks, note = '') => as(user, 'select ad_batch_decide($1,$2,$3,$4,$5)', [id, ok, seen, picks, note])
let id, items

test('처음에는 꺼져 있고 켜기는 관리자만', async () => {
  await db.query('select private.ad_batch_tick()')
  assert.equal((await db.query('select count(*)::int n from net.calls')).rows[0].n, 0)
  assert.match((await begin(WEEK)).why, /꺼져/)
  await assert.rejects(as(STAFF, 'select ad_batch_switch(true)'), code('42501'))
  await as(ADMIN, 'select ad_batch_switch(true)')
  assert.deepEqual((await as(STAFF, 'select ad_batch_desk() d'))[0].d, { on: true, may: false })
  await db.query('select private.ad_batch_tick()')
  assert.equal((await db.query('select count(*)::int n from net.calls')).rows[0].n, 1)
})
test('묶음은 한 주에 하나, 월요일에만, 화면에서는 직접 못 만든다', async () => {
  await assert.rejects(begin('2027-01-12'), code('23514'))
  await assert.rejects(begin(WEEK, STAFF), code('42501'))
  id = (await begin(WEEK)).id
  assert.match((await begin(WEEK)).why, /만드는 중/)
  await assert.rejects(as(ADMIN, 'select ad_batch_begin($1,$2)', [WEEK, ADMIN]), code('42501'))
  await assert.rejects(as(ADMIN, "insert into ad_batches(week_on) values('2027-01-18')"), code('42501'))
  await assert.rejects(as(ADMIN, "update ad_batches set status='승인'"), code('42501'))
})
test('다 되면 대표에게 한 번 알리고 제목에 금액이 없다', async () => {
  items = await fill(id)
  const n = (await db.query('select * from notifications')).rows
  assert.equal(n.length, 1); assert.equal(n[0].user_id, ADMIN); assert.doesNotMatch(n[0].title, /[0-9]/)
})
test('승인은 대표만, 본 그대로일 때만, 고른 것만', async () => {
  await assert.rejects(decide(STAFF, id, true, items, items), code('42501'))
  await assert.rejects(decide(ADMIN, id, true, [items[0]], [items[0]]), code('55000'))
  await assert.rejects(decide(ADMIN, id, true, items, []), code('22023'))
  await assert.rejects(decide(ADMIN, id, true, items, [randomUUID()]), code('22023'))
  await db.query('update ad_photos set active=false where id=$1', [P2])
  await assert.rejects(decide(ADMIN, id, true, items, items), code('55000'))
  await decide(ADMIN, id, true, items, [items[0]])
  await db.query('update ad_photos set active=true')
  assert.equal(await status(id), '승인')
  assert.deepEqual((await db.query('select picked from ad_batch_items order by sort')).rows.map(r => r.picked), [true, false])
  await assert.rejects(decide(ADMIN, id, false, items, []), code('55000'))
  assert.match((await begin(WEEK, ADMIN)).why, /이미 승인/)
})
test('돌려보낸 주는 저절로 다시 만들지 않고 사람이 누르면 새로 만든다', async () => {
  const w = '2027-01-18', b = (await begin(w)).id, its = await fill(b)
  await decide(ADMIN, b, false, its, [], '더 짧게')
  assert.equal(await status(b), '돌려보냄')
  assert.match((await begin(w)).why, /이미 만든/)
  assert.equal((await begin(w, ADMIN)).id, b)
  assert.equal((await db.query('select count(*)::int n from ad_batch_items where batch_id=$1', [b])).rows[0].n, 0)
  await db.query("update ad_batches set updated_at=now()-interval '20 minutes' where id=$1", [b])
  assert.equal((await begin(w)).id, b) // 멈춘 것은 실패로 두고 다시 만듦
})
