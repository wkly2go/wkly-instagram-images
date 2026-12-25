// 트렌드 나우 원고: 저장 · 캐러셀 잇기 · 홈페이지 검수 잇기 · 지우고 되살리기 (DB 20261225233000)
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ADMIN = randomUUID(), LEAD = randomUUID(), MAKER = randomUUID(), OTHER = randomUUID(), AI = randomUUID()
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema storage;create schema cron;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean,is_agent boolean default false);
  insert into profiles values('${ADMIN}','admin',true,false),('${LEAD}','member',true,false),('${MAKER}','member',true,false),('${OTHER}','member',true,false),('${AI}','member',true,true);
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
  create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 1000)returns bigint language sql as $$select 1::bigint$$;
  create table clients(id uuid primary key);create table contacts(id uuid primary key,client_id uuid);create table projects(id uuid primary key,client_id uuid,division text);
  create table marketing_campaigns(id uuid primary key,document jsonb);
  create table mail_index(id text primary key,thread_id text,from_addr text,from_name text,labels text[],subject text,sent_at timestamptz,synced_at timestamptz);
  create function public.agent_token_check(text,text)returns uuid language sql as $$select null::uuid$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  for (const f of ['20261222160000_content_reviews', '20261222170000_content_studio', '0113_sales_pipeline', '0114_growth_workspace', '0117_growth_approval_context', '20261117130000_growth_instagram_publish', '20261127160000_video_edit_jobs', '20261223220000_content_trash', '20261224010000_studio_templates', '20261224070000_reel_publish', '20261224080000_youtube_direct', '20261225010000_studio_versions', '20261225020000_studio_posts_drops', '20261225233000_trend_articles', '20261225233000_trend_articles'])
    await db.exec(await readFile(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'))
  await as(ADMIN, 'select content_review_roles_save($1,$2)', [[MAKER], [LEAD]])
})
after(() => db.close())
async function as(user, sql, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const code = c => e => e.code === c
const put = (user, kind, id) => as(user, 'select content_trash_put($1,$2)', [kind, id])
const back = (user, kind, id) => as(user, 'select content_trash_restore($1,$2)', [kind, id])
const list = user => as(user, 'select * from content_drop_list()')
const save = (user, id, rev, doc = { title: '제목' }, on = '2026-12-30') => as(user, 'select trend_article_save($1,$2,$3,$4::jsonb) n', [id, rev, on, JSON.stringify(doc)]).then(r => r[0].n)
const read = id => as(MAKER, 'select * from trend_articles where id=$1', [id]).then(r => r[0])
const carousel = async (series = 'trend') => { const id = randomUUID(); await as(MAKER, "select studio_item_save($1,0,$2,'캐러셀','2026-12-28','{\"pages\":[]}'::jsonb)", [id, series]); return id }
const review = async (by = MAKER, kind = '홈페이지', status = '검수 대기') => (await db.query("insert into content_reviews(title,kind,status,created_by) values('글',$1,$2,$3) returning id", [kind, status, by])).rows[0].id
const sent = (user, id, r, doc = { title: '보낸 글' }) => as(user, 'select trend_article_sent($1,$2,$3::jsonb)', [id, r, JSON.stringify(doc)])
const make = async (by = MAKER) => { const id = randomUUID(); await save(by, id, 0); return id }

test('저장: 남이 먼저 고친 것은 덮지 않고, 함수로만 저장한다', async () => {
  const id = randomUUID()
  assert.equal(await save(MAKER, id, 0), 1)
  await assert.rejects(save(OTHER, id, 0), code('40001'))
  assert.equal(await save(OTHER, id, 1, { title: '고침' }, null), 2)
  await assert.rejects(save(MAKER, id, 1), code('40001'))
  await assert.rejects(save(AI, id, 2), code('42501'))
  await assert.rejects(as(MAKER, 'update trend_articles set revision=9'), code('42501'))
  await assert.rejects(as(null, 'select * from trend_articles', [], 'anon'), code('42501'))
  await assert.rejects(as(null, 'select trend_article_save($1,0,null,$2)', [randomUUID(), '{}'], 'anon'), code('42501'))
  const r = await read(id)
  assert.equal(r.doc.title, '고침'); assert.equal(r.publish_on, null)
})
test('캐러셀은 트렌드 것 하나만 잇고, 드랍했을 때만 새것으로 바꾼다', async () => {
  const id = await make(), a = await carousel(), b = await carousel()
  await assert.rejects(as(MAKER, 'select trend_article_studio($1,$2)', [id, await carousel('interview')]), code('22023'))
  await as(MAKER, 'select trend_article_studio($1,$2)', [id, a])
  await as(MAKER, 'select trend_article_studio($1,$2)', [id, a])
  await assert.rejects(as(MAKER, 'select trend_article_studio($1,$2)', [id, b]), code('22023'))
  await put(MAKER, 'studio', a)
  await as(MAKER, 'select trend_article_studio($1,$2)', [id, b])
  assert.equal((await read(id)).studio_id, b)
})
test('홈페이지 검수: 본인이 올린 검수 대기 항목만 잇고, 보낸 그때의 글을 남긴다', async () => {
  const id = await make(), r = await review()
  await assert.rejects(sent(OTHER, id, r), code('22023'))
  await assert.rejects(sent(MAKER, id, await review(MAKER, '피드')), code('22023'))
  await assert.rejects(sent(MAKER, id, await review(MAKER, '홈페이지', '승인')), code('22023'))
  await sent(MAKER, id, r)
  await save(MAKER, id, 1, { title: '보낸 뒤 고침' })
  assert.equal((await read(id)).home_doc.title, '보낸 글')
  await sent(OTHER, id, r, { title: '고친 버전' })
  assert.equal((await read(id)).home_doc.title, '고친 버전')
  await assert.rejects(sent(MAKER, id, await review()), code('22023'))
})
test('지우기: 만든 사람과 관리자만, 검수 중이면 안 되고, 되살릴 수 있으며 저절로 삭제되지 않는다', async () => {
  const id = await make()
  await assert.rejects(put(OTHER, 'trend', id), code('42501'))
  await put(MAKER, 'trend', id)
  await assert.rejects(save(MAKER, id, 1), code('22023'))
  const t = (await list(MAKER)).find(x => x.id === id)
  assert.equal(t.kind, 'trend'); assert.equal(t.drop_at, null)
  await back(MAKER, 'trend', id)
  assert.equal((await read(id)).removed_at, null)
  await sent(MAKER, id, await review())
  await assert.rejects(put(ADMIN, 'trend', id), code('22023'))
})
