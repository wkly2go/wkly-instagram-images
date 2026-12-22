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
  await db.exec(await sql('20261223100100_review_caption_home.sql')) // 두 번 돌려도 같아야 함
})
after(() => db.close())
async function as(user, q, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const code = c => e => e.code === c
const interview = async (stage = '자료 수령') => (await db.query("insert into sales_interviews(brand,stage) values('시험',$1) returning id", [stage])).rows[0].id
const iv = async id => (await db.query('select stage,post_url from sales_interviews where id=$1', [id])).rows[0]
const save = (user, id, rev, doc = { title: 'a' }) => as(user, 'select interview_article_save($1,$2,$3::jsonb) n', [id, rev, JSON.stringify(doc)]).then(r => r[0].n)
const sent = (user, id, place, review, doc = { title: '보낸 글' }) => as(user, 'select interview_article_sent($1,$2,$3,$4::jsonb)', [id, place, review, JSON.stringify(doc)])
async function submit(user, kind, id = randomUUID(), version = 1, caption = '문구') {
  const path = `${id}/v${version}/${randomUUID()}.jpg`
  await as(user, "insert into storage.objects(bucket_id,name,metadata) values('review-files',$1,$2)", [path, { mimetype: 'image/jpeg', size: 1 }])
  await as(user, 'select content_review_submit($1,$2,$3,$4,$5,$6::jsonb)', [id, version, '제목', kind, caption, JSON.stringify([{ path, name: 'a.jpg' }])])
  return id
}

test('저장: 처음 쓰면 제작 단계로, 남이 먼저 고친 것은 덮지 않음', async () => {
  const id = await interview(), held = await interview('보류')
  assert.equal(await save(MAKER, id, 0), 1)
  assert.equal((await iv(id)).stage, '제작')
  await save(MAKER, held, 0)
  assert.equal((await iv(held)).stage, '보류')
  await assert.rejects(save(OTHER, id, 0), code('40001'))
  assert.equal(await save(OTHER, id, 1), 2)
  await assert.rejects(save(MAKER, id, 1), code('40001'))
  await assert.rejects(save(AI, id, 2), code('42501'))
  await assert.rejects(as(MAKER, 'update interview_articles set revision=9'), code('42501'))
  await assert.rejects(as(null, 'select * from interview_articles', [], 'anon'), code('42501'))
})

test('검수 잇기: 본인이 올린 같은 종류만, 검수 대기일 때만, 보낸 글이 남음', async () => {
  const id = await interview()
  await save(MAKER, id, 0)
  const theirs = await submit(OTHER, '홈페이지'), feed = await submit(MAKER, '피드'), home = await submit(MAKER, '홈페이지')
  await assert.rejects(sent(MAKER, id, 'home', theirs), code('22023'))
  await assert.rejects(sent(MAKER, id, 'home', feed), code('22023'))
  await assert.rejects(sent(MAKER, id, 'x', feed), code('22023'))
  await sent(MAKER, id, 'home', home)
  await sent(MAKER, id, 'feed', feed)
  await save(MAKER, id, 1, { title: '나중에 고친 글' })
  const row = (await db.query('select doc,home_doc from interview_articles where interview_id=$1', [id])).rows[0]
  assert.equal(row.home_doc.title, '보낸 글')
  await as(ADMIN, 'select content_review_decide($1,1,true)', [home])
  await assert.rejects(sent(OTHER, id, 'home', home, { title: '승인 뒤 바꿔치기' }), code('22023'))
  // 수정 요청 뒤 다른 팀원이 고친 버전을 올려도 이어짐
  await as(ADMIN, "select content_review_decide($1,1,false,'고쳐 주세요')", [home])
  await submit(OTHER, '홈페이지', home, 2)
  await sent(OTHER, id, 'home', home, { title: '고친 글' })
})

test('게시: 인스타그램 게시만 인터뷰를 업로드 완료로, 주소는 나중에 적어도 따라감', async () => {
  const id = await interview()
  await save(MAKER, id, 0)
  const feed = await submit(MAKER, '피드'), home = await submit(MAKER, '홈페이지')
  await sent(MAKER, id, 'home', home)
  await sent(MAKER, id, 'feed', feed)
  for (const r of [home, feed]) await as(ADMIN, 'select content_review_decide($1,1,true)', [r])
  assert.equal((await iv(id)).stage, '제작')
  await as(MAKER, "select content_review_posted($1,'https://example.com/home')", [home])
  assert.deepEqual(await iv(id), { stage: '제작', post_url: null })
  await as(MAKER, 'select content_review_posted($1,null)', [feed])
  assert.deepEqual(await iv(id), { stage: '업로드 완료', post_url: null })
  await as(MAKER, "select content_review_posted($1,'https://example.com/p')", [feed])
  assert.equal((await iv(id)).post_url, 'https://example.com/p')
})

test('글 길이: 홈페이지 기사만 5,000자를 넘을 수 있음', async () => {
  await submit(MAKER, '홈페이지', randomUUID(), 1, '가'.repeat(9000))
  await assert.rejects(submit(MAKER, '피드', randomUUID(), 1, '가'.repeat(5001)), code('23514'))
})
