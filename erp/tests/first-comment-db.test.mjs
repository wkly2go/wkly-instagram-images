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
  await db.exec('set check_function_bodies=off;' + await sql('20261227140000_feed_clip.sql') + ';set check_function_bodies=on')
  await db.exec(`create table if not exists auto_slots(id uuid primary key default gen_random_uuid(),status text,day date,hm text);
  create or replace function public.auto_week_on(text)returns boolean language sql as $$select true$$;
  create or replace function private.auto_week_call(text,text)returns bigint language sql as $$insert into net.calls(url,body)values($1,to_jsonb($2))returning id$$;`)
  await db.exec(await sql('20261230260000_first_comment.sql'))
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
async function reel(approve = true, drive = `drive-${randomUUID()}`) {
  const [{ id: job }] = (await db.query("insert into video_edit_jobs(title,status,created_by) values('시험 릴스','완료',$1) returning id", [MAKER])).rows
  const [{ id }] = await server("select reel_review_save($1,$2,'시험 릴스','글',$4,10,$3) id", [job, MAKER, drive, `${job}/v1/a.mp4`])
  if (approve) await as(LEAD, "select content_review_decide($1,1,true,'')", [id])
  return { id, job }
}
const begin = async (id, services, user = LEAD, version = 1) => (await server('select reel_publish_begin($1,$2,$3,$4::jsonb) b', [id, version, user, JSON.stringify(services.map(s => (typeof s === 'string' ? { service: s } : s)))]))[0].b
const mark = (post, status, buffer = null, url = null, error = null) => server('select reel_publish_mark($1,$2,$3,$4,$5)', [post, status, buffer, url, error])
const row = async id => (await db.query('select * from content_reviews where id=$1', [id])).rows[0]
const ALL = ['instagram', 'youtube', 'tiktok']


const save = (user, id, body) => as(user, 'select first_comment_save($1,$2)', [id, body])
const claim = async () => (await server('select first_comment_claim() c'))[0].c
const now = async id => (await db.query('select body,status,error from first_comments where review_id=$1', [id])).rows[0]
async function posted(url = `https://www.instagram.com/p/${randomUUID().slice(0, 8)}/`) {
  const { id } = await reel(false)
  await save(MAKER, id, '#예시 #댓글')
  await as(LEAD, "select content_review_decide($1,1,true,'')", [id])
  const b = await begin(id, ['instagram'])
  const post = (await db.query("select id from reel_posts where review_id=$1 and service='instagram'", [id])).rows[0].id
  void b
  await mark(post, '올림', null, url)
  return { id, url }
}

test('승인 전에는 만든 사람이, 승인한 뒤에는 검수자만 고친다', async () => {
  const { id } = await reel(false)
  await save(MAKER, id, ' #하나 ')
  assert.deepEqual(await now(id), { body: '#하나', status: '대기', error: null })
  await as(LEAD, "select content_review_decide($1,1,true,'')", [id])
  await assert.rejects(save(MAKER, id, '#둘'), code('42501'))
  await save(LEAD, id, '#둘')
  assert.equal((await now(id)).body, '#둘')
  await save(LEAD, id, '  ')
  assert.equal(await now(id), undefined)
  await assert.rejects(save(LEAD, id, '가'.repeat(1001)), code('22023'))
})

test('올라가기 전에는 달지 않고, 올라간 뒤 한 번만 넘긴다', async () => {
  const wait = await reel(false)
  await save(MAKER, wait.id, '#아직')
  assert.equal(await claim(), null)
  const { id, url } = await posted(), c = await claim()
  assert.deepEqual([c.review, c.body, c.url], [id, '#예시 #댓글', url])
  assert.equal(await claim(), null)
  await assert.rejects(save(LEAD, id, '#바꿈'), code('22023'))
  await server("select first_comment_done($1,'달림','c1')", [id])
  assert.equal((await now(id)).status, '달림')
  assert.equal(await claim(), null)
  await assert.rejects(save(LEAD, id, '#또'), code('22023'))
})

test('멈춘 것과 모르는 것은 저절로 다시 달지 않고, 검수자가 다시 저장하면 한 번 더', async () => {
  const { id } = await posted()
  await claim()
  await db.query("update first_comments set updated_at=now()-interval '6 minutes' where review_id=$1", [id])
  assert.equal(await claim(), null)
  assert.equal((await now(id)).status, '확인 필요')
  await assert.rejects(save(MAKER, id, '#또'), code('42501'))
  await save(LEAD, id, '#또')
  assert.equal((await claim()).body, '#또')
  await server("select first_comment_done($1,'실패',null,'달리지 않았습니다')", [id])
  const n = (await db.query('select title,link from notifications order by id desc limit 1')).rows[0]
  assert.match(n.title, /^첫 댓글을 확인해 주세요/)
  assert.equal(n.link, `/review?id=${id}`)
})

test('화면은 읽기만 하고, 달기 함수는 서버만 부른다', async () => {
  await assert.rejects(as(LEAD, 'delete from first_comments'), code('42501'))
  await assert.rejects(as(LEAD, 'select first_comment_claim()'), code('42501'))
  await assert.rejects(as(null, 'select * from first_comments', [], 'anon'), code('42501'))
})

test('달 댓글이 있을 때만 예약이 서버를 부른다', async () => {
  await db.exec("delete from first_comments;delete from net.calls")
  await db.query('select private.auto_publish_tick()')
  assert.equal((await db.query('select count(*)::int n from net.calls')).rows[0].n, 0)
  await posted()
  await db.exec('delete from net.calls')
  await db.query('select private.auto_publish_tick()')
  assert.equal((await db.query('select count(*)::int n from net.calls')).rows[0].n, 1)
})
