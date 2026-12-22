import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ADMIN = randomUUID(), LEAD = randomUUID(), MAKER = randomUUID(), OTHER = randomUUID(), GONE = randomUUID(), AI = randomUUID()
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema storage;create schema cron;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean,is_agent boolean default false);
  insert into profiles values('${ADMIN}','admin',true,false),('${LEAD}','member',true,false),('${MAKER}','member',true,false),('${OTHER}','member',true,false),('${GONE}','member',false,false),('${AI}','member',true,true);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create table notifications(id bigint generated always as identity,user_id uuid,kind text,title text,body text,link text);
  create function public.notify(p_user uuid,p_kind text,p_title text,p_body text,p_link text)returns bigint language sql security definer set search_path='' as $$insert into public.notifications(user_id,kind,title,body,link)values(p_user,p_kind,p_title,p_body,p_link)returning id$$;
  revoke all on function public.notify(uuid,text,text,text,text) from public;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(bucket_id text,name text,metadata jsonb,created_at timestamptz default now());alter table storage.objects enable row level security;
  grant usage on schema storage,auth,public to authenticated,anon,service_role;grant select,insert on storage.objects to authenticated;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create table vault.decrypted_secrets(name text,decrypted_secret text);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  await db.exec(await readFile(new URL('../supabase/migrations/20261222160000_content_reviews.sql', import.meta.url), 'utf8'))
  await as(ADMIN, 'select content_review_roles_save($1,$2)', [[MAKER], [LEAD, AI, GONE]])
})
after(() => db.close())
async function as(user, sql, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const code = c => e => e.code === c
async function submit(user, id = randomUUID(), version = 1, mime = 'image/jpeg') {
  const path = `${id}/v${version}/${randomUUID()}.jpg`
  await as(user, "insert into storage.objects(bucket_id,name,metadata) values('review-files',$1,$2)", [path, { mimetype: mime, size: 123 }])
  await as(user, 'select content_review_submit($1,$2,$3,$4,$5,$6::jsonb)', [id, version, '제목', '피드', '문구', JSON.stringify([{ path, name: 'a.jpg' }])])
  return id
}
const row = async id => (await db.query('select * from content_reviews where id=$1', [id])).rows[0]
const told = async id => (await db.query('select user_id,title from notifications where link=$1 order by id', ['/review?id=' + id])).rows

test('roles keep only working people, and only an admin sets them', async () => {
  assert.deepEqual((await db.query('select reviewers from content_review_roles')).rows[0].reviewers, [LEAD])
  await assert.rejects(as(MAKER, 'select content_review_roles_save($1,$1)', [[MAKER]]), code('42501'))
})

test('maker uploads, reviewer asks for a fix, new version is approved and posted', async () => {
  const id = await submit(MAKER)
  assert.deepEqual(await told(id), [{ user_id: LEAD, title: '검수 요청: 제목' }])
  await assert.rejects(as(OTHER, 'select content_review_decide($1,1,true)', [id]), code('42501'))
  await assert.rejects(as(MAKER, 'select content_review_decide($1,1,true)', [id]), code('42501'))
  await assert.rejects(as(LEAD, 'select content_review_decide($1,1,false)', [id]), code('22023'))
  await assert.rejects(as(MAKER, 'select content_review_posted($1)', [id]), code('22023'))
  await as(LEAD, "select content_review_decide($1,1,false,'고쳐 주세요')", [id])
  assert.equal((await row(id)).status, '수정 요청')
  assert.equal((await told(id)).at(-1).user_id, MAKER)
  await submit(MAKER, id, 2)
  assert.deepEqual([(await row(id)).status, (await row(id)).version], ['검수 대기', 2])
  await assert.rejects(as(LEAD, 'select content_review_decide($1,1,true)', [id]), code('40001'))
  await as(LEAD, 'select content_review_decide($1,2,true)', [id])
  await assert.rejects(submit(MAKER, id, 3), code('40001'))
  await assert.rejects(as(MAKER, "select content_review_posted($1,'javascript:alert(1)')", [id]), code('22023'))
  await as(MAKER, "select content_review_posted($1,'https://www.instagram.com/p/x')", [id])
  assert.equal((await row(id)).status, '게시함')
  await assert.rejects(as(LEAD, "select content_review_decide($1,2,false,'x')", [id]), code('40001'))
  await assert.rejects(as(ADMIN, 'select content_review_remove($1)', [id]), code('42501'))
})

test('a reviewer cannot approve their own upload; an admin can', async () => {
  const mine = await submit(LEAD)
  await assert.rejects(as(LEAD, 'select content_review_decide($1,1,true)', [mine]), code('42501'))
  await as(ADMIN, 'select content_review_decide($1,1,true)', [mine])
  const boss = await submit(ADMIN)
  await as(ADMIN, 'select content_review_decide($1,1,true)', [boss])
})

test('everyone on the team reads and comments; tables cannot be written directly; outsiders see nothing', async () => {
  const id = await submit(MAKER)
  await as(OTHER, "select content_review_note($1,1,'좋아요')", [id])
  const f = (await as(OTHER, 'select id from content_review_files where review_id=$1', [id]))[0].id
  await as(OTHER, "select content_review_note($1,1,'여기',$2,12.34)", [id, f])
  const foreign = (await db.query('select id from content_review_files where review_id<>$1 limit 1', [id])).rows[0].id
  await assert.rejects(as(OTHER, "select content_review_note($1,1,'x',$2)", [id, foreign]), code('22023'))
  await assert.rejects(as(OTHER, "update content_reviews set status='승인' where id=$1", [id]), code('42501'))
  await assert.rejects(as(OTHER, "insert into content_review_roles(reviewers) values('{}')"), code('42501'))
  assert.equal((await as(GONE, 'select * from content_reviews')).length, 0)
  await assert.rejects(as(null, 'select * from content_reviews', [], 'anon'), code('42501'))
  await assert.rejects(as(null, 'select content_review_decide($1,1,true)', [id], 'anon'), code('42501'))
  await assert.rejects(as(AI, "select content_review_note($1,1,'x')", [id]), code('42501'))
  await assert.rejects(as(GONE, "select content_review_note($1,1,'x')", [id]), code('42501'))
  await assert.rejects(as(OTHER, 'select content_review_remove($1)', [id]), code('42501'))
  await as(MAKER, 'select content_review_remove($1)', [id])
})

test('uploads must really be in the bucket, in this item, with an allowed type; odd paths are refused', async () => {
  const id = randomUUID()
  await assert.rejects(as(MAKER, "select content_review_submit($1,1,'t','피드','',$2::jsonb)", [id, JSON.stringify([{ path: `${id}/v1/none.jpg`, name: 'a' }])]), code('22023'))
  assert.equal(await row(id), undefined)
  await assert.rejects(submit(MAKER, id, 1, 'text/html'), code('23514'))
  await assert.rejects(as(MAKER, "insert into storage.objects(bucket_id,name) values('review-files','x/../a.jpg')"), code('42501'))
  await assert.rejects(as(GONE, "insert into storage.objects(bucket_id,name) values('review-files',$1)", [`${id}/v1/${id}.jpg`]), code('42501'))
})

test('drive import: once per folder, late files join, next version reopens; only the server may call it', async () => {
  const id = randomUUID(), f = n => JSON.stringify([{ sort: 1, name: n, mime: 'video/mp4', size: 9, path: null, drive_file_id: 'd-' + n }])
  const run = (rid, v, files) => as(null, "select content_review_import($1,'folder-1',$2,'드라이브 릴스','릴스','글',$3::jsonb)", [rid, v, files], 'service_role')
  await assert.rejects(as(ADMIN, "select content_review_import($1,'f',1,'t','릴스','',$2::jsonb)", [id, f('a')]), code('42501'))
  await run(id, 1, f('a'))
  await run(id, 1, f('a'))
  await run(id, 1, f('b'))
  await assert.rejects(run(randomUUID(), 1, f('a')), code('40001'))
  assert.equal((await db.query('select count(*)::int n from content_review_files where review_id=$1', [id])).rows[0].n, 2)
  assert.equal((await told(id)).length, 1)
  await as(LEAD, "select content_review_decide($1,1,false,'더 짧게')", [id])
  assert.deepEqual((await told(id)).at(-1), { user_id: MAKER, title: '수정 요청: 드라이브 릴스' })
  const claimed = (await as(null, 'select content_review_claim() c', [], 'service_role'))[0].c
  assert.equal(claimed.notes.find(n => n.folder === 'folder-1').body, '더 짧게')
  assert.ok(claimed.files.length > 0 && claimed.files.every(x => x.path))
  const again = (await as(null, 'select content_review_claim() c', [], 'service_role'))[0].c
  assert.deepEqual(again, { files: [], notes: [] })
  await run(id, 2, f('c'))
  assert.deepEqual([(await row(id)).status, (await row(id)).version], ['검수 대기', 2])
})

test('preview copies go only when unused or safely kept in Drive for 30 days', async () => {
  const id = await submit(MAKER)
  await as(ADMIN, 'select content_review_decide($1,1,true)', [id])
  await as(MAKER, 'select content_review_posted($1)', [id])
  const path = (await db.query('select path from content_review_files where review_id=$1', [id])).rows[0].path
  const stale = async () => (await as(null, 'select content_review_stale() p', [], 'service_role')).map(x => x.p)
  await db.query("update content_reviews set updated_at=now()-interval '31 days' where id=$1", [id])
  assert.ok(!(await stale()).includes(path))
  await db.query("update content_review_files set drive_file_id='kept' where review_id=$1", [id])
  assert.ok((await stale()).includes(path))
})
