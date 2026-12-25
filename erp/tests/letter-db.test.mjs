import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ADMIN = randomUUID(), MAKER = randomUUID(), OTHER = randomUUID(), AI = randomUUID()
const sql = f => readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema storage;create schema cron;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean,is_agent boolean default false);
  insert into profiles values('${ADMIN}','admin',true,false),('${MAKER}','member',true,false),('${OTHER}','member',true,false),('${AI}','member',true,true);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create function public.notify(p_user uuid,p_kind text,p_title text,p_body text,p_link text)returns bigint language sql as $$select 1::bigint$$;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(bucket_id text,name text,metadata jsonb,created_at timestamptz default now());alter table storage.objects enable row level security;
  grant usage on schema storage,auth,public to authenticated,anon,service_role;grant select,insert on storage.objects to authenticated;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create table vault.decrypted_secrets(name text,decrypted_secret text);
  create table sales_interviews(id uuid primary key default gen_random_uuid(),brand text,stage text,post_url text);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  await db.exec(await sql('20261222160000_content_reviews.sql'))
  await db.exec(await sql('20261223100000_interview_articles.sql'))
  await db.exec(await sql('20261223100100_review_caption_home.sql'))
  await db.exec(await sql('20261225210000_newsletters.sql'))
  await db.exec(await sql('20261225210000_newsletters.sql')) // 두 번 돌려도 같아야 함
})
after(() => db.close())
async function as(user, q, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const code = c => e => e.code === c
const save = (user, id, rev, doc = { subject: 'a' }) => as(user, 'select newsletter_save($1,$2,$3::jsonb) n', [id, rev, JSON.stringify(doc)]).then(r => r[0].n)
const sent = (user, id, review, doc = { subject: '보낸 글' }) => as(user, 'select newsletter_sent($1,$2,$3::jsonb)', [id, review, JSON.stringify(doc)])
async function submit(user, kind, id = randomUUID(), version = 1, caption = '문구') {
  const path = `${id}/v${version}/${randomUUID()}.jpg`
  await as(user, "insert into storage.objects(bucket_id,name,metadata) values('review-files',$1,$2)", [path, { mimetype: 'image/jpeg', size: 1 }])
  await as(user, 'select content_review_submit($1,$2,$3,$4,$5,$6::jsonb)', [id, version, '제목', kind, caption, JSON.stringify([{ path, name: 'a.jpg' }])])
  return id
}

test('저장: 남이 먼저 고친 것은 덮지 않고, AI 계정과 로그인 안 한 사람은 못 함', async () => {
  assert.equal(await save(MAKER, '2027-01-07', 0), 1)
  await assert.rejects(save(OTHER, '2027-01-07', 0), code('40001'))
  assert.equal(await save(OTHER, '2027-01-07', 1), 2)
  await assert.rejects(save(MAKER, '2027-01-07', 1), code('40001'))
  await assert.rejects(save(AI, '2027-01-07', 2), code('42501'))
  await assert.rejects(as(MAKER, 'update newsletters set revision=9'), code('42501'))
  await assert.rejects(as(null, 'select * from newsletters', [], 'anon'), code('42501'))
  assert.equal((await as(OTHER, "select doc->>'subject' s from newsletters"))[0].s, 'a')
})

test('검수 잇기: 본인이 올린 뉴스레터만, 긴 글도 들어가고, 승인 뒤에는 보낸 글을 못 바꿈', async () => {
  const day = '2027-01-14'
  await save(MAKER, day, 0)
  const long = '가'.repeat(9000), mine = await submit(MAKER, '뉴스레터', randomUUID(), 1, long)
  await assert.rejects(submit(MAKER, '피드', randomUUID(), 1, long))
  await assert.rejects(sent(MAKER, day, await submit(OTHER, '뉴스레터')), code('22023'))
  await assert.rejects(sent(MAKER, day, await submit(MAKER, '피드')), code('22023'))
  await sent(MAKER, day, mine)
  await assert.rejects(sent(MAKER, day, await submit(MAKER, '뉴스레터')), code('22023')) // 이미 이어진 것이 있음
  await db.query("update content_reviews set status='승인' where id=$1", [mine])
  await assert.rejects(sent(MAKER, day, mine, { subject: '몰래' }), code('22023'))
  assert.equal((await db.query('select sent_doc from newsletters where id=$1', [day])).rows[0].sent_doc.subject, '보낸 글')
})
