import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const read = f => readFile(new URL(`../supabase/${f}`, import.meta.url), 'utf8')
const BOSS = '00000000-0000-4000-8000-000000000001', MAKER = '00000000-0000-4000-8000-000000000002', R = '00000000-0000-4000-8000-0000000000aa'
const db = new PGlite(), home = new PGlite()
// 지금을 마음대로 옮기려고 now() 를 시험용 시계로 바꿔 읽음
const clock = s => s.replaceAll('now()', 'public.t_now()')
const at = (d, t) => d.query("select set_config('t.now',$1,false)", [t])
const CLOCK = "create function public.t_now() returns timestamptz language sql stable as $$select coalesce(nullif(current_setting('t.now',true),'')::timestamptz, pg_catalog.now())$$;"
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema cron;create schema vault;${CLOCK}
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean,is_agent boolean default false);insert into profiles values('${BOSS}','admin',true,false),('${MAKER}','member',true,false);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create table content_reviews(id uuid primary key,kind text,status text,version int,decided_by uuid,decided_at timestamptz,posted_at timestamptz,updated_at timestamptz);
  create table content_review_notes(id bigint generated always as identity,review_id uuid,version int,user_id uuid,kind text,body text);
  create table newsletters(id date primary key,review_id uuid,sent_doc jsonb,doc jsonb);
  create table vault.decrypted_secrets(name text,decrypted_secret text);create table calls(fn text,action text);
  create function private.auto_week_call(a text,b text)returns bigint language sql as $$insert into public.calls values(a,b) returning 1::bigint$$;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  grant usage on schema auth,public to authenticated,service_role;`)
  const sql = clock(await read('migrations/20261231238000_letter_send.sql'))
  await db.exec(sql); await db.exec(sql)
  await home.exec(`create role authenticated;create role anon;create role service_role bypassrls;${CLOCK}
  create table wkly_subscribers(id bigint primary key,email text,status text,ad_consent boolean,ad_consent_at timestamptz,ad_notice_at timestamptz,unsub_token uuid default gen_random_uuid());
  insert into wkly_subscribers values(1,'a@x.example','구독',true,'2026-12-28',null),(2,'b@x.example','구독',true,'2026-12-28','2026-12-29'),(3,'c@x.example','구독',false,null,null),(4,'d@x.example','해지',true,'2026-12-28',null);`)
  const h = clock(await read('homepage/wkly_letter_send.sql'))
  await home.exec(h); await home.exec(h)
})
after(async () => { await db.close(); await home.close() })
const q = async (s, a) => (await db.query(s, a)).rows
async function as(user, s, role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]); await db.exec('set role ' + role)
  try { return (await db.query(s)).rows } finally { await db.exec('reset role') }
}
const DOC = { subject: '예시' }, HTML = 'a {{unsubscribe_url}}'
async function reset(status = '검수 대기') {
  await db.exec('delete from letter_sends;delete from newsletters;delete from content_reviews;delete from content_review_notes;delete from calls')
  await q("insert into content_reviews(id,kind,status,version) values($1,'뉴스레터',$2,1)", [R, status])
  await q('insert into newsletters values($1,$2,$3)', ['2027-01-04', R, DOC])
  await at(db, '2027-01-03T20:00:00+09:00')
}
const put = (o = {}) => q('select letter_send_put($1,$2,$3,$4,$5,$6,$7,$8)', [o.user ?? BOSS, o.issue ?? '2027-01-04', R, o.version ?? 1, o.doc ?? DOC, '(광고) 예시', HTML, HTML])
const state = async () => (await q('select status,sent,note from letter_sends'))[0]
const take = () => q('select * from letter_send_take()')
const code = c => e => e.code === c

test('관리자가 본 글 그대로일 때만 예약되고 승인까지 적힘', async () => {
  await reset()
  await assert.rejects(put({ user: MAKER }), code('42501')); await assert.rejects(put({ version: 2 }), code('40001')); await assert.rejects(put({ doc: { subject: '다른 글' } }), code('40001')); await assert.rejects(put({ issue: '2027-01-05' }), code('22023'))
  await at(db, '2027-01-04T10:00:00+09:00'); await assert.rejects(put(), code('22023'))
  await at(db, '2027-01-04T09:59:00+09:00'); await put()
  assert.equal((await state()).status, '예약'); assert.equal((await q('select status from content_reviews'))[0].status, '승인')
  assert.equal((await as(MAKER, 'select status from letter_sends'))[0].status, '예약')
  await assert.rejects(as(BOSS, 'select html from letter_sends'), code('42501')); await assert.rejects(as(BOSS, `select letter_send_take()`), code('42501'))
  await assert.rejects(as(BOSS, `select letter_send_put('${BOSS}','2027-01-04','${R}',1,'{}','(광고) a','b','c')`), code('42501'))
})
test('확인한 뒤 바뀌거나 취소하면 나가지 않음', async () => {
  for (const change of ["update content_reviews set status='수정 요청'", 'update content_reviews set version=2', `update newsletters set sent_doc='{"subject":"고침"}'`]) {
    await reset(); await put(); await db.exec(change)
    assert.equal((await state()).status, '취소', change); await at(db, '2027-01-04T10:00:00+09:00'); assert.equal((await take()).length, 0)
  }
  await reset(); await put(); await assert.rejects(as(MAKER, "select letter_send_cancel('2027-01-04')"), code('42501')); await as(BOSS, "select letter_send_cancel('2027-01-04')"); assert.equal((await state()).status, '취소')
  await put(); assert.equal((await state()).status, '예약')
})
test('월요일 10시에 한 번 가져가고, 끊기면 5분 뒤 이어서, 다 보내면 배포완료', async () => {
  await reset(); await put()
  await at(db, '2027-01-04T09:59:59+09:00'); await q('select private.letter_send_tick()'); assert.equal((await q('select * from calls')).length, 0); assert.equal((await take()).length, 0)
  await at(db, '2027-01-04T10:00:00+09:00'); await q('select private.letter_send_tick()'); assert.equal((await q('select * from calls')).length, 1)
  assert.equal((await take())[0].html, HTML); assert.equal((await take()).length, 0)
  await q("select letter_send_done('2027-01-04',0,null,null,'끊김')"); assert.equal((await state()).status, '보내는 중')
  await assert.rejects(put({}), code('22023'))
  await at(db, '2027-01-04T10:05:00+09:00'); assert.equal((await take()).length, 1)
  await q("select letter_send_done('2027-01-04',2,0,0,null)")
  assert.deepEqual([(await state()).status, (await state()).sent, (await q('select status from content_reviews'))[0].status], ['보냄', 2, '게시함'])
  await at(db, '2027-01-04T10:10:00+09:00'); assert.equal((await take()).length, 0)
})
test('시간을 넘기면 늦게 보내지 않음', async () => {
  await reset(); await put(); await at(db, '2027-01-04T10:55:00+09:00'); await q('select private.letter_send_tick()')
  assert.equal((await state()).status, '못 보냄'); assert.equal((await q('select * from calls')).length, 0); assert.equal((await take()).length, 0)
})
test('홈페이지: 동의한 구독자만, 한 사람에 한 번', async () => {
  const h = async (s, a) => (await home.query(s, a)).rows, I = '2027-01-04'
  await at(home, '2027-01-04T10:00:00+09:00')
  const claim = () => h('select id::int,notice from wkly_letter_claim($1,40) order by id', [I]), count = async () => (await h('select wkly_letter_count($1) c', [I]))[0].c
  assert.deepEqual(await count(), { readers: 2, notice: 1, sent: 0, failed: 0, left: 2 })
  assert.deepEqual(await claim(), [{ id: 1, notice: true }, { id: 2, notice: false }]); assert.deepEqual(await claim(), [])
  await h("select wkly_letter_mark($1,1,'보냄','r',null,true)", [I])
  assert.ok((await h('select ad_notice_at n from wkly_subscribers where id=1'))[0].n)
  await at(home, '2027-01-04T10:05:00+09:00'); assert.deepEqual(await claim(), [{ id: 2, notice: false }])
  // 기다리는 사이 해지하면 다시 고르지 않음
  await home.exec("update wkly_subscribers set status='해지' where id=2"); await at(home, '2027-01-04T10:10:00+09:00'); assert.deepEqual(await claim(), [])
  assert.deepEqual(await count(), { readers: 1, notice: 0, sent: 1, failed: 0, left: 0 })
  await home.exec('set role authenticated'); await assert.rejects(home.query('select * from wkly_letter_sends'), code('42501')); await assert.rejects(claim(), code('42501')); await home.exec('reset role')
})
