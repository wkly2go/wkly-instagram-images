// 원고 자동 작성 DB: 자리 만들기 · 가져가기 · 넣기 · 사람이 하는 일
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ADMIN = randomUUID(), LEAD = randomUUID(), MAKER = randomUUID()
const sql = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema storage;create schema cron;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean,is_agent boolean default false);
  insert into profiles values('${ADMIN}','admin',true,false),('${LEAD}','member',true,false),('${MAKER}','member',true,false);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create table notifications(id bigint generated always as identity,user_id uuid,kind text,title text,body text,link text);
  create function public.notify(p_user uuid,p_kind text,p_title text,p_body text,p_link text)returns bigint language sql security definer set search_path='' as $$insert into public.notifications(user_id,kind,title,body,link)values(p_user,p_kind,p_title,p_body,p_link)returning id$$;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(bucket_id text,name text,metadata jsonb,created_at timestamptz default now());alter table storage.objects enable row level security;
  grant usage on schema storage,auth,public to authenticated,anon,service_role;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create table vault.secrets(id uuid primary key default gen_random_uuid(),name text,secret text);
  create view vault.decrypted_secrets as select name,secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(text,text,text)returns uuid language sql as $$insert into vault.secrets(secret,name)values($1,$2)returning id$$;
  create function vault.update_secret(uuid,text)returns void language sql as $$update vault.secrets set secret=$2 where id=$1$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create table video_edit_jobs(id uuid primary key default gen_random_uuid(),title text,status text,created_by uuid,removed_at timestamptz);`)
  await db.exec(await sql('20261222160000_content_reviews.sql'))
  await db.exec('alter table content_reviews add column if not exists removed_at timestamptz')
  await db.exec(await sql('20261224070000_reel_publish.sql'))
  await db.exec(`create table net.calls(id bigint generated always as identity,url text,body jsonb);
  create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 1000)returns bigint language sql as $$insert into net.calls(url,body)values(url,body)returning id$$;`)
  await db.exec(await sql('20261224080000_youtube_direct.sql'))
  await db.exec(await sql('20261225030000_feed_publish.sql'))
  await db.exec("create table app_settings(key text primary key,value jsonb,updated_at timestamptz);create table studio_items(id uuid primary key default gen_random_uuid(),review_id uuid,revision int default 1);create function private.db_calm()returns boolean language sql as $$select true$$;grant select on studio_items,video_edit_jobs to service_role")
  await db.exec(await sql('20261226180000_auto_week.sql'))
  await db.exec(await sql('20261226210000_route_reels.sql'))
  await db.exec(await sql('20261226210000_route_reels.sql')) // 두 번 적용해도 같아야 함

  await db.exec(await sql('20261225234500_trend_articles.sql').then(t => t.slice(0, t.indexOf('-- 저장: 그사이'))))
  // 시작 날짜 앞에서도 시험할 수 있게
  const drafts = (await sql('20261226233000_auto_drafts.sql')).replaceAll('2027-01-04', '2020-01-01')
  await db.exec(drafts)
  await db.exec(drafts) // 두 번 적용해도 같아야 함
  await as(ADMIN, 'select content_review_roles_save($1,$2)', [[MAKER], [LEAD]])
})
after(() => db.close())
async function as(user, q, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const server = (q, args) => as(null, q, args, 'service_role')
const code = c => e => e.code === c
const one = async (q, a) => (await db.query(q, a)).rows[0]
const DAY = n => new Date(Date.now() + 9 * 3600_000 + n * 86400_000).toISOString().slice(0, 10)
const take = async () => server('select * from auto_drafts_take()')
const row = id => one('select * from auto_drafts where id=$1', [id])
const doc = { title: '제목', lead: '첫 문단', body: '## 하나\n글' }

test('나흘 앞까지 하루 한 편, 사람이 넣은 날은 건너뛴다', async () => {
  await db.query("insert into trend_articles(id,doc,publish_on) values(gen_random_uuid(),'{}',$1)", [DAY(2)])
  const got = await take()
  assert.equal(got.length, 1)
  assert.equal(got[0].stage, '조사')
  assert.equal(got[0].tries, 1)
  assert.equal((await one("select count(*)::int n from auto_drafts where kind='trend'")).n, 3)
  assert.equal((await one('select count(*)::int n from auto_drafts where day=$1', [DAY(2)])).n, 0)
})
test('다 쓴 원고는 한 번만 들어가고 그 자리를 곧바로 다시 본다', async () => {
  const id = (await one("select id from auto_drafts where status='쓰는 중'")).id
  await db.query("insert into auto_slots(day,hm,line,status,tried_at) values($1,'10:00','trend','자료 기다림',now())", [DAY(1)])
  const a = (await server('select auto_draft_article($1,$2) a', [id, { title: '글' }]))[0].a
  assert.ok(a)
  assert.equal((await server('select auto_draft_article($1,$2) a', [id, { title: '글' }]))[0].a, null)
  const r = await row(id)
  assert.deepEqual([r.status, r.stage, r.article_id, r.title], ['확인 대기', '끝', a, '글'])
  assert.equal((await one("select tried_at from auto_slots where line='trend'")).tried_at, null)
  await assert.rejects(as(MAKER, "select auto_draft_set($1,'다시 쓰기')", [id]), code('55000'))
})
test('쓰는 사이 사람이 넣었으면 덮지 않는다', async () => {
  const [r] = await take()
  await db.query("insert into trend_articles(id,doc,publish_on) values(gen_random_uuid(),'{}',$1::date)", [r.day])
  assert.equal((await server('select auto_draft_article($1,$2) a', [r.id, { title: '글' }]))[0].a, null)
  assert.equal((await row(r.id)).status, '내림')
})
test('홈페이지 글은 완성된 자리마다 한 건, 트렌드와 인터뷰는 빼고', async () => {
  await db.query("insert into auto_slots(day,hm,line,status) values($1,'12:00','venue','확인 대기'),($1,'15:00','interview','확인 대기'),($1,'15:00','howto','자료 기다림')", [DAY(3)])
  const post = (await take()).find(x => x.kind === 'post')
  assert.deepEqual([post.line, post.stage], ['venue', '쓰기'])
  assert.equal((await one("select count(*)::int n from auto_drafts where kind='post'")).n, 1)
  await db.query("update auto_drafts set status='확인 대기', doc=$2 where id=$1", [post.id, doc])
})
test('고치기 · 확인함 · 게시함은 차례대로, 사람만', async () => {
  const id = (await one("select id from auto_drafts where kind='post'")).id
  await assert.rejects(as(MAKER, 'select auto_draft_save($1,9,$2,$3)', [id, doc, []]), code('40001'))
  await as(MAKER, 'select auto_draft_save($1,1,$2,$3)', [id, doc, ['짧습니다']])
  assert.equal((await row(id)).status, '고칠 것')
  await assert.rejects(as(MAKER, "select auto_draft_set($1,'확인함')", [id]), code('55000'))
  await as(MAKER, 'select auto_draft_save($1,2,$2,$3)', [id, doc, []])
  await assert.rejects(as(MAKER, "select auto_draft_set($1,'게시함','','https://www.thewklyn.com/a')", [id]), code('55000'))
  await as(MAKER, "select auto_draft_set($1,'확인함')", [id])
  await assert.rejects(as(MAKER, "select auto_draft_set($1,'게시함','','https://example.com/a')", [id]), code('22023'))
  await as(MAKER, "select auto_draft_set($1,'게시함','','https://www.thewklyn.com/a?idx=1')", [id])
  await assert.rejects(as(MAKER, "select auto_draft_set($1,'다시 쓰기')", [id]), code('55000'))
  await assert.rejects(as(null, "select auto_draft_set($1,'내림')", [id]), code('42501'))
  await assert.rejects(as(MAKER, 'select * from auto_drafts_take()'), code('42501'))
  await assert.rejects(as(MAKER, "update auto_drafts set status='확인함'"), code('42501'))
})
test('멈춘 것은 다시, 세 번이면 사람에게', async () => {
  await take()
  const r = await one("select * from auto_drafts where kind='trend' and status='쓰는 중'")
  await db.query("update auto_drafts set tried_at=now()-interval '20 minutes', tries=3 where id=$1", [r.id])
  await take()
  assert.equal((await row(r.id)).status, '고칠 것')
  await as(MAKER, "select auto_draft_set($1,'다시 쓰기','다른 주제로')", [r.id])
  const x = await row(r.id)
  assert.deepEqual([x.status, x.stage, x.note, x.tries], ['대기', '조사', '다른 주제로', 0])
})
test('자동 만들기가 꺼져 있으면 부르지 않는다', async () => {
  await db.exec('select private.auto_draft_tick()')
  assert.equal((await one('select count(*)::int n from net.calls')).n, 0)
  await as(ADMIN, 'select auto_week_switch(true,false)')
  await db.query("insert into vault.secrets(name,secret) select 'GDRIVE_SYNC_KEY','k' where not exists(select 1 from vault.secrets where name='GDRIVE_SYNC_KEY')")
  await db.exec('select private.auto_draft_tick()')
  assert.match((await one('select url from net.calls')).url, /auto-writer$/)
})
