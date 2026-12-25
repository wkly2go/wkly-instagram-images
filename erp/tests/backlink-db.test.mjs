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
  await db.exec('create function private.db_calm()returns boolean language sql as $$select true$$')
  const sql = await readFile(new URL('../supabase/migrations/20261225220000_backlink_articles.sql', import.meta.url), 'utf8')
  await db.exec(sql)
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
const begin = async (outlet, by = null) => (await server('select backlink_begin($1,$2) r', [outlet, by]))[0].r
const set = (id, status, more = '') => db.query(`update backlink_articles set status=$2${more} where id=$1`, [id, status])

test('매체는 8곳뿐이고 더 넣을 수 없음', async () => {
  assert.equal((await db.query('select count(*)::int n from backlink_outlets')).rows[0].n, 8)
  await assert.rejects(db.query("insert into backlink_outlets select 'other',9,name,region,lang,topic,apply_url,apply_note,form,structure,before_post,min_len,max_len,cadence_days from backlink_outlets limit 1"), code('23514'))
})
test('처음에는 꺼져 있고 켜기는 관리자만', async () => {
  await db.query('select private.backlink_tick()')
  assert.equal((await db.query('select count(*)::int n from net.calls')).rows[0].n, 0)
  assert.match((await begin('ditoday')).why, /꺼져/)
  await assert.rejects(as(LEAD, 'select backlink_switch(true)'), code('42501'))
  await as(ADMIN, 'select backlink_switch(true)')
  assert.equal((await as(STAFF, 'select backlink_desk() d'))[0].d.on, true)
  await db.query('select private.backlink_tick()')
  assert.equal((await db.query('select count(*)::int n from net.calls')).rows[0].n, 1)
})
test('한 번에 한 편, 매체마다 확인 전 글 한 편, 저절로는 하루 두 편', async () => {
  const a = (await begin('ditoday')).id
  assert.ok(a); assert.match((await begin('naver')).why, /쓰는 중/)
  await set(a, '확인 대기'); assert.match((await begin('ditoday')).why, /올리지 않은/)
  const b = (await begin('naver')).id; await set(b, '확인 대기')
  assert.match((await begin('vocus')).why, /오늘/)
  const c = (await begin('vocus', LEAD)).id; assert.ok(c); await set(c, '실패')
  await assert.rejects(begin('vocus', STAFF), code('42501'))
})
test('돈을 요구해 멈춘 매체에는 사람이 눌러도 쓰지 않음', async () => {
  await assert.rejects(as(STAFF, "select backlink_outlet_state('tenmag','쉼')"), code('42501'))
  await as(LEAD, "select backlink_outlet_state('tenmag','유료라 멈춤')")
  assert.match((await begin('tenmag', LEAD)).why, /멈춘/)
  await assert.rejects(as(LEAD, "select backlink_outlet_state('tenmag','유료')"), code('23514'))
})
test('확인할 글과 달라진 링크만 검수자에게 한 번 알림', async () => {
  const seen = async () => (await db.query('select * from notifications')).rows
  assert.equal((await seen()).length, 2); assert.ok((await seen()).every(n => n.user_id === LEAD))
  const id = (await db.query("select id from backlink_articles where outlet='naver'")).rows[0].id
  await set(id, '게시함', ",posted_url='https://blog.naver.com/a/1'")
  await db.query("update backlink_articles set link_state='정상' where id=$1", [id]); assert.equal((await seen()).length, 2)
  for (let i = 0; i < 2; i++) await db.query("update backlink_articles set link_state='없음' where id=$1", [id])
  assert.equal((await seen()).length, 3)
})
test('화면에서 표를 직접 못 고치고, 배운 규칙만 더하고 끔', async () => {
  await assert.rejects(as(ADMIN, "update backlink_articles set status='승인'"), code('42501'))
  await assert.rejects(as(ADMIN, "select backlink_begin('naver',null)"), code('42501'))
  await as(LEAD, "select backlink_rule_add('이름','내용')")
  const [r] = await as(STAFF, "select id from backlink_rules where part='배운 것'")
  await as(LEAD, 'select backlink_rule_active($1,false)', [r.id])
  await assert.rejects(as(LEAD, "select backlink_rule_active((select id from backlink_rules where key='one-link'),false)"), code('22023'))
  await assert.rejects(as(STAFF, "select backlink_rule_add('이름','내용')"), code('42501'))
})
test('마이그레이션을 두 번 적용해도 사람이 바꾼 상태가 남음', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261225220000_backlink_articles.sql', import.meta.url), 'utf8')
  await db.exec(sql)
  assert.equal((await db.query("select state from backlink_outlets where key='tenmag'")).rows[0].state, '유료라 멈춤')
})
