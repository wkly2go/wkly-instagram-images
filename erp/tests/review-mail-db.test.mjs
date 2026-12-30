// 브랜드에 보낼 메일 검수: 본 그대로만 확인되고, 바뀌면 다시 '확인 대기', 알림은 새 초안에만 (2026-12-30)
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), BOSS = randomUUID(), MAKER = randomUUID()
const sql = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
const q = async (s, a) => (await db.query(s, a)).rows
const as = id => db.query("select set_config('app.me', $1, false)", [id])
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role;create schema private;create schema cron;create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.me',true),'')::uuid $$;
  create function cron.schedule(text,text,text) returns bigint language sql as 'select 1::bigint';
  create function is_active_member() returns boolean language sql as 'select true';
  create table profiles(id uuid primary key);insert into profiles values('${BOSS}'),('${MAKER}');
  create function private.review_person(uuid) returns boolean language sql as $$ select $1 in ('${BOSS}','${MAKER}') $$;
  create function private.review_is_reviewer(uuid) returns boolean language sql as $$ select $1 = '${BOSS}' $$;
  create table content_reviews(id uuid primary key default gen_random_uuid(),title text,status text default '검수 대기',removed_at timestamptz);
  create table private.review_alerts(ref uuid primary key,version int);create table sent(title text,link text,body text);
  create function private.review_alert(p_ref uuid,p_title text,p_body text,p_link text,p_version int default 1,p_maker uuid default null) returns boolean language plpgsql as $$ begin
    insert into private.review_alerts values(p_ref,p_version) on conflict(ref) do update set version=excluded.version; insert into public.sent values(p_title,p_link,p_body); return true; end $$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  await db.exec(await sql('20261230290000_review_mail.sql'))
})
after(() => db.close())
const row = async r => (await q('select status,version,mail_to,confirmed_by from review_mails where review_id=$1', [r]))[0]

test('본 그대로 확인하고, 내용이 바뀌면 확인이 풀린다', async () => {
  const [{ id: r }] = await q("insert into content_reviews(title) values('견본') returning id")
  await as('')
  await q("insert into review_mails(review_id,mail_to,subject,body,files) values($1,'brand@example.com','제목',$2,'{시안.jpg}')", [r, '가'.repeat(5000)])
  await as(MAKER)
  await assert.rejects(q('select review_mail_confirm($1,1)', [r]), /검수자만/)
  assert.equal((await q("select review_mail_save($1,1,'a@example.com','','제목','고친 글') v", [r]))[0].v, 2)
  await as(BOSS)
  await assert.rejects(q('select review_mail_confirm($1,1)', [r]), /바뀌었습니다/)
  await q('select review_mail_confirm($1,2)', [r])
  assert.deepEqual(await row(r), { status: '확인함', version: 2, mail_to: 'a@example.com', confirmed_by: BOSS })
  await assert.rejects(q("select review_mail_save($1,1,'','','제목','옛 화면')", [r]), /바뀌었습니다/)
  await as('')
  await q("update review_mails set files='{시안2.jpg}' where review_id=$1", [r])
  assert.deepEqual([(await row(r)).status, (await row(r)).confirmed_by], ['확인 대기', null])
  await as(BOSS)
  await q("select review_mail_save($1,3,'','','제목','글')", [r])
  await assert.rejects(q('select review_mail_confirm($1,4)', [r]), /받는 사람/)
  await as(randomUUID())
  await assert.rejects(q("select review_mail_save($1,4,'','','제목','글')", [r]), /고칠 수 없는/)
})
test('새 초안만 한 번 알리고, 알림에 받는 사람 주소를 적지 않는다', async () => {
  const [{ id: r }] = await q("insert into content_reviews(title) values('알림 견본') returning id")
  await as('')
  await q("delete from review_mails"); await q("insert into review_mails(review_id,mail_to,subject,body) values($1,'brand@example.com','제목','글')", [r])
  const tick = async () => (await q('select private.review_mail_tick() n'))[0].n
  assert.equal(await tick(), 0)
  const old = () => q("update review_mails set updated_at=now()-interval '5 minutes'")
  await old(); assert.equal(await tick(), 1); assert.equal(await tick(), 0)
  const [s] = await q('select * from sent')
  assert.equal(s.link, `/review?id=${r}&part=mail`); assert.ok(!`${s.title}${s.body}`.includes('@'))
  await as(BOSS); await q("select review_mail_save($1,1,'b@example.com','','제목','사람이 고침')", [r]); await old(); assert.equal(await tick(), 0)
  await as(''); await q("update review_mails set body='다시 쓴 글'"); await old(); assert.equal(await tick(), 1)
})
test('메일을 보내는 코드가 이 표를 읽지 않는다', async () => {
  const dir = new URL('../supabase/functions/', import.meta.url)
  for (const f of await readdir(dir, { recursive: true })) if (/\.ts$/.test(f)) assert.ok(!(await readFile(new URL(f, dir), 'utf8')).includes('review_mails'), f)
})
