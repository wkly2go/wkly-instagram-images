// 시리즈 편의 홈페이지 글: 글이 생기는 편 · 본 판 그대로 검수 건과 잇기 · 올라간 뒤 주소 · 홈페이지가 받는 목록 (DB 20270101100000)
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), ADMIN = randomUUID(), LEAD = randomUUID(), MAKER = randomUUID(), OUT = randomUUID()
const sql = name => readFile(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema storage;create schema cron;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean,is_agent boolean default false);
  insert into profiles values('${ADMIN}','admin',true,false),('${LEAD}','member',true,false),('${MAKER}','member',true,false),('${OUT}','member',true,true);
  create function public.is_active_member()returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function public.is_admin()returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create function public.notify(p_user uuid,p_kind text,p_title text,p_body text,p_link text)returns bigint language sql as $$select 1::bigint$$;
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  create table storage.objects(bucket_id text,name text,metadata jsonb,created_at timestamptz default now());alter table storage.objects enable row level security;
  grant usage on schema storage,auth,public to authenticated,anon,service_role;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create table vault.decrypted_secrets(name text,decrypted_secret text);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create table video_edit_jobs(id uuid primary key default gen_random_uuid(),title text,status text,created_by uuid,removed_at timestamptz);
  create table popups(id uuid primary key default gen_random_uuid(),home_review_id uuid,item_review_id uuid,created_by uuid,links jsonb default '{}');
  create table interview_articles(home_review_id uuid,feed_review_id uuid,created_by uuid);
  create table app_settings(key text primary key,value jsonb,updated_at timestamptz);
  create table studio_items(id uuid primary key default gen_random_uuid(),review_id uuid,created_by uuid,revision int default 1);
  create function private.db_calm()returns boolean language sql as $$select true$$;
  create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 1000)returns bigint language sql as $$select 1::bigint$$;`)
  await db.exec(await sql('20261222160000_content_reviews'))
  await db.exec('alter table content_reviews add column if not exists removed_at timestamptz;set check_function_bodies=off')
  for (const m of ['20261224070000_reel_publish', '20261224080000_youtube_direct', '20261225020000_studio_posts_drops', '20261225030000_feed_publish', '20261226180000_auto_week', '20261226210000_route_reels']) await db.exec(await sql(m))
  await db.exec(await sql('20261225234500_trend_articles').then(t => t.slice(0, t.indexOf('-- 저장: 그사이'))))
  await db.exec('alter table trend_articles add column if not exists studio_id uuid;alter table trend_articles add column if not exists home_review_id uuid;alter table trend_articles add column if not exists created_by uuid')
  await db.exec(await sql('20261226233000_auto_drafts'))
  await db.exec('alter table auto_drafts add column if not exists asked_by uuid,add column if not exists asked_at timestamptz') // 20261230250000
  for (const m of ['20261227120000_home_posts', '20261228160000_popup_stories', '20261228170000_home_feature_board']) await db.exec((await sql(m)).replace('v_hour not between 10 and 20 or', ''))
  const mine = await sql('20270101100000_series_home_posts')
  assert.match(mine, /date '2027-01-01'/)
  for (let i = 0; i < 2; i++) await db.exec(mine.replace("date '2027-01-01'", "date '2020-01-01'")) // 두 번 적용해도 같아야 함
  await db.exec('set check_function_bodies=on')
  await as(ADMIN, 'select content_review_roles_save($1,$2)', [[MAKER], [LEAD]])
})
after(() => db.close())
async function as(user, q, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const code = c => e => e.code === c
const one = async (q, a) => (await db.query(q, a)).rows[0]
const DAY = n => new Date(Date.now() + 9 * 3600_000 + n * 86400_000).toISOString().slice(0, 10)
const slot = async (o = {}) => (await one("insert into auto_slots(day,hm,line,form,status,review_id) values($1,$2,$3,$4,$5,$6) returning id", [o.day ?? DAY(0), o.hm ?? '12:00', o.line ?? 'howto', o.form ?? 'PLAY', o.status ?? '확인 대기', o.review ?? null])).id
const review = async (o = {}) => (await one("insert into content_reviews(title,kind,status,created_by) values('예시',$1,$2,$3) returning id", [o.kind ?? '홈페이지', o.status ?? '검수 대기', o.by ?? LEAD])).id
const draft = async (o = {}) => (await one("insert into auto_drafts(kind,day,line,form,slot_id,status,title,doc,revision) values('post',$1,'howto','PLAY',$2,$3,'예시',$4,3) returning id", [DAY(0), o.slot ?? await slot({ hm: `1${Math.floor(Math.random() * 10)}:${10 + Math.floor(Math.random() * 49)}` }), o.status ?? '확인 대기', { title: '예시', body: '글' }])).id
const HOME = { title: '예시 글', lead: '첫 문단', body: '## 하나\n글', series: 'HOW TO PLAY', region: '', photoBy: '더위클리' }
const sent = (user, id, r, rev = 3, doc = HOME) => as(user, 'select auto_draft_sent($1,$2,$3,$4::jsonb)', [id, r, rev, JSON.stringify(doc)])
const row = id => one('select * from auto_drafts where id=$1', [id])

test('SNS 로 나가는 편마다 글 자리가 하나: 트렌드와 인터뷰, 쉬는 편, 이미 기사로 이은 릴스는 뺌', async () => {
  const a = await slot(), b = await slot({ line: 'route', form: '홍대', hm: '21:00', status: '승인' })
  await slot({ line: 'interview', form: '', hm: '15:00' }); await slot({ line: 'trend', form: '', hm: '10:00' }); await slot({ line: 'spot', form: '', hm: '20:00', status: '자료 기다림' })
  const reel = await review({ kind: '릴스' }); await slot({ line: 'route', form: '성수', hm: '21:05', review: reel })
  const y = await one('select column_name from information_schema.columns where table_name=$1 and column_name=$2', ['popup_stories', 'doc'])
  assert.ok(y)
  await db.query("insert into popup_stories(id,doc,home_doc,home_review_id) values(gen_random_uuid(),'{}',$1,$2)", [{ reels: [reel] }, await review()])
  for (let i = 0; i < 2; i++) await as(null, 'select * from auto_drafts_take(false,false)', [], 'service_role')
  assert.deepEqual((await db.query("select slot_id from auto_drafts where kind='post'")).rows.map(x => x.slot_id).sort(), [a, b].sort())
})
test('본 판 그대로 내가 만든 홈페이지 검수 건에만 잇는다', async () => {
  const id = await draft(), r = await review()
  await assert.rejects(sent(OUT, id, r), code('42501'))
  await assert.rejects(sent(LEAD, id, r, 2), code('40001'))
  await assert.rejects(sent(LEAD, id, r, 3, { title: '예시', body: ' ' }), code('22023'))
  await assert.rejects(sent(LEAD, id, await review({ by: MAKER })), code('22023'))
  await assert.rejects(sent(LEAD, id, await review({ kind: '릴스' })), code('22023'))
  await assert.rejects(sent(LEAD, id, await review({ status: '승인' })), code('22023'))
  await assert.rejects(sent(LEAD, await draft({ status: '고칠 것' }), r), code('22023'))
  await sent(LEAD, id, r)
  const d = await row(id)
  assert.equal(d.status, '확인함'); assert.equal(d.home_review_id, r); assert.equal(d.home_doc.title, '예시 글')
  await sent(LEAD, id, r) // 같은 건으로 다시 보내도 됨
  await db.query("update content_reviews set status='승인' where id=$1", [r])
  await assert.rejects(sent(LEAD, id, await review()), code('22023')) // 이미 승인한 글을 다른 건으로 또 보내지 못함
  await assert.rejects(as(null, 'select auto_draft_sent($1,$2,3,$3::jsonb)', [id, r, '{}'], 'anon'), code('42501'))
})
test('올라가면 글에 주소가 적히고, 홈페이지 목록에는 승인한 사본의 공개할 것만 나간다', async () => {
  const post = await review({ kind: '피드', status: '게시함' }), s = await slot({ hm: '17:00', line: 'howto', form: 'DISPLAY', review: post })
  await db.query("update content_reviews set posted_url='https://www.instagram.com/p/AbC/',posted_at=now() where id=$1", [post])
  const id = await draft({ slot: s }), r = await review()
  await sent(LEAD, id, r)
  await db.query("update content_reviews set status='승인' where id=$1", [r])
  const h = (await one("insert into home_posts(review_id,key,source,source_id,board,category,title,html,photos,status,approved_by) values($1,'home','draft',$2,'feature','HOW TO DISPLAY','예시 글','<p>글</p>',$3,'올리는 중',$4) returning id", [r, id, [randomUUID()], LEAD])).id
  assert.deepEqual((await as(null, 'select home_channel_feed() j', [], 'anon'))[0].j.stories, [])
  await db.query("select private.home_post_finish($1,'https://thewklyn.com/feature/?bmode=view&idx=123456789','https://cdn.imweb.me/a.jpg')", [h])
  const d = await row(id)
  assert.equal(d.status, '게시함'); assert.equal(d.url, 'https://www.thewklyn.com/feature/?bmode=view&idx=123456789')
  assert.equal((await one('select status from content_reviews where id=$1', [r])).status, '게시함')
  const feed = (await as(null, 'select home_channel_feed() j', [], 'anon'))[0].j
  assert.equal(feed.stories.length, 1)
  assert.deepEqual(Object.keys(feed.stories[0]).sort(), ['edited', 'idx', 'image', 'key', 'lead', 'photo_by', 'posted', 'region', 'series', 'title'])
  assert.equal(feed.stories[0].series, 'HOW TO PLAY'); assert.equal(feed.links['123456789'].instagram, 'https://www.instagram.com/p/AbC/')
})
