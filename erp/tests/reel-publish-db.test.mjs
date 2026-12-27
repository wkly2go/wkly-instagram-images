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

test('열쇠는 관리자만 넣고 직원 화면은 있는지만 안다', async () => {
  const k = 'k'.repeat(30)
  await assert.rejects(as(LEAD, 'select buffer_key_set($1)', [k]), code('42501'))
  assert.equal((await as(LEAD, 'select buffer_key_ready() r'))[0].r, false)
  await as(ADMIN, 'select buffer_key_set($1)', [k])
  assert.equal((await as(LEAD, 'select buffer_key_ready() r'))[0].r, true)
  await assert.rejects(as(ADMIN, 'select buffer_key_get()'), code('42501'))
  assert.equal((await server('select buffer_key_get() k'))[0].k, k)
})
test('직원이 게시 함수를 직접 부르거나 기록을 고칠 수 없다', async () => {
  const { id } = await reel()
  for (const q of ["select reel_publish_begin($1,1,auth.uid(),'[]')", "select reel_publish_mark($1,'올림')", "insert into reel_posts(review_id,version,service) values($1,1,'tiktok')"]) await assert.rejects(as(ADMIN, q, [id]), code('42501'))
})
test('같은 릴스를 두 번 열어도 검수 항목은 하나', async () => {
  const { id, job } = await reel(false)
  assert.equal((await server("select reel_review_save($1,$2,'a','b','x/y.mp4',1,'d') id", [job, MAKER]))[0].id, id)
})
test('승인 · 검수자 · 지금 버전 · 드라이브 원본이 모두 맞아야 시작된다', async () => {
  const wait = await reel(false), ok = await reel(), none = await reel(true, null)
  await assert.rejects(begin(wait.id, ALL), code('22023'))
  await assert.rejects(begin(ok.id, ALL, MAKER), code('42501'))
  await assert.rejects(begin(ok.id, ALL, LEAD, 2), code('40001'))
  await assert.rejects(begin(none.id, ALL), code('22023'))
  await assert.rejects(begin(ok.id, []), code('22023'))
  assert.deepEqual(Object.keys((await begin(ok.id, ALL)).posts).sort(), [...ALL].sort())
})
test('한 채널에 두 번 올라가지 않고, 실패한 채널만 다시 올린다', async () => {
  const { id } = await reel(), { posts } = await begin(id, ALL)
  await assert.rejects(begin(id, ['tiktok']), code('23505'))
  await mark(posts.instagram, '올림', 'b1', 'https://www.instagram.com/reel/a/')
  await mark(posts.tiktok, '실패', null, null, '거절')
  assert.equal((await row(id)).status, '승인')
  await mark(posts.youtube, '확인 필요', null, null, '모름')
  const r = await row(id)
  assert.deepEqual([r.status, r.posted_url], ['게시함', 'https://www.instagram.com/reel/a/'])
  await assert.rejects(begin(id, ['youtube']), code('23505'))
  await begin(id, ['tiktok'])
})
test('한도 때문에 예약한 유튜브는 나머지 게시를 막지 않고, 올라간 뒤 주소가 남는다', async () => {
  const { id } = await reel(), at = '2026-12-26T03:00:00.000Z'
  const { posts } = await begin(id, ['instagram', { service: 'youtube', at }])
  await mark(posts.youtube, '예약', 'b2')
  await mark(posts.instagram, '올림', 'b1', 'https://www.instagram.com/reel/b/')
  assert.equal((await row(id)).status, '게시함')
  await assert.rejects(begin(id, ['youtube']), code('23505'))
  await mark(posts.youtube, '올림', null, 'https://www.youtube.com/shorts/x')
  const p = (await as(MAKER, "select status,url,due_at from reel_posts where id=$1", [posts.youtube]))[0]
  assert.deepEqual([p.status, p.url, p.due_at.toISOString()], ['올림', 'https://www.youtube.com/shorts/x', at])
  assert.equal((await db.query("select count(*)::int n from content_review_notes where review_id=$1 and kind='게시'", [id])).rows[0].n, 1)
})
test('사람이 이미 게시로 적은 릴스는 다시 올리지 않는다', async () => {
  const { id } = await reel()
  await as(LEAD, "select content_review_posted($1,'https://www.instagram.com/reel/c/')", [id])
  await assert.rejects(begin(id, ALL), code('22023'))
})
test('유튜브 토큰은 서버만 읽고, 화면은 연결됐는지만 안다', async () => {
  const t = 't'.repeat(40)
  for (const q of ["select youtube_token_set('" + t + "')", 'select youtube_token_get()']) await assert.rejects(as(ADMIN, q), code('42501'))
  assert.equal((await as(LEAD, 'select publish_ready() r'))[0].r.youtube, false)
  await server('select youtube_token_set($1)', [t])
  assert.equal((await as(LEAD, 'select publish_ready() r'))[0].r.youtube, true)
  assert.equal((await server('select youtube_token_get() t'))[0].t, t)
})
test('같은 원본 파일은 다른 항목으로도 같은 채널에 다시 올라가지 않는다', async () => {
  const a = await reel(true, 'same-file-0001'), b = await reel(true, 'same-file-0001')
  const { posts } = await begin(a.id, [{ service: 'youtube', via: 'youtube' }])
  await mark(posts.youtube, '올림', 'vid', 'https://www.youtube.com/shorts/vid')
  await assert.rejects(begin(b.id, ['youtube']), code('23505'))
  await begin(b.id, ['tiktok'])
})
const now = () => new Date().toISOString()
const order = p => db.query('select private.reel_order($1::jsonb) id', [JSON.stringify({ services: ['youtube'], caption: '글', title: '제목', by: LEAD, approval: '올려', approved_at: now(), ...p })]).then(r => r.rows[0].id)
test('채팅 승인: 승인한 말 · 시각 · 검수자가 없으면 시작되지 않고, 직원 권한으로는 부를 수 없다', async () => {
  const { id } = await reel(false)
  await assert.rejects(order({ review: id, approval: ' ' }), code('22023'))
  await assert.rejects(order({ review: id, approved_at: null }), code('22023'))
  await assert.rejects(order({ review: id, by: MAKER }), code('42501'))
  await assert.rejects(as(ADMIN, "select private.reel_order('{}')"), code('42501'))
  await assert.rejects(server("select private.reel_order('{}')"), code('42501'))
  assert.equal((await row(id)).status, '검수 대기')
})
test('채팅 승인: 승인 기록이 남고 서버 함수를 한 번 부르며, 두 번째부터는 결과만 확인한다', async () => {
  const { id } = await reel(false), o = await order({ review: id, approval: '이거 배포해' })
  assert.deepEqual([(await row(id)).status, (await row(id)).decided_by], ['승인', LEAD])
  assert.equal((await db.query("select body from content_review_notes where review_id=$1 and kind='승인'", [id])).rows[0].body, '채팅에서 승인: 이거 배포해')
  assert.deepEqual((await db.query('select body from net.calls order by id desc limit 1')).rows[0].body, { action: 'order', id: o })
  const first = (await server('select reel_order_claim($1) c', [o]))[0].c, second = (await server('select reel_order_claim($1) c', [o]))[0].c
  assert.deepEqual([first.order.review_id, first.order.approved_by, first.order.services], [id, LEAD, ['youtube']])
  assert.deepEqual(second, { review: id })
  assert.equal((await server('select reel_order_claim($1) c', [randomUUID()]))[0].c, null)
  assert.equal((await as(MAKER, 'select approval from reel_orders where id=$1', [o]))[0].approval, '이거 배포해')
})
test('채팅 승인: 제작실 밖에서 만든 완성본은 드라이브 번호로 항목을 만든다', async () => {
  const o = await order({ drive: 'drive_file_00001', name: '모던하우스.mp4', size: 10, label: '모던하우스' })
  const c = (await server('select reel_order_claim($1) c', [o]))[0].c.order
  const { posts, drive, files } = await begin(c.review_id, [{ service: 'youtube', via: 'youtube' }])
  assert.equal(drive, 'drive_file_00001')
  assert.deepEqual(files, [{ drive, name: '모던하우스.mp4', mime: 'video/mp4' }])
  await mark(posts.youtube, '올림', 'v2', 'https://www.youtube.com/shorts/v2')
  assert.equal((await row(c.review_id)).status, '게시함')
})
test('제작실 밖에서 올린 릴스도 배포 기록으로 남고, 두 번 적히지 않는다', async () => {
  const p = { title: '크리스마스 릴스', by: LEAD, posted_at: now(), folder: '촬영/크리스마스', urls: { instagram: 'https://www.instagram.com/reel/x1/', youtube: 'https://www.youtube.com/shorts/x1' } }
  const record = x => db.query('select private.reel_posted_record($1::jsonb) id', [JSON.stringify(x)]).then(r => r.rows[0].id)
  const id = await record(p), r = await row(id)
  assert.deepEqual([r.status, r.source_folder, r.posted_url], ['게시함', '촬영/크리스마스', p.urls.instagram])
  assert.deepEqual((await as(MAKER, 'select service, status from reel_posts where review_id=$1 order by service', [id])), [{ service: 'instagram', status: '올림' }, { service: 'youtube', status: '올림' }])
  await assert.rejects(record(p), code('23505'))
  await assert.rejects(record({ ...p, urls: {} }), code('22023'))
  await assert.rejects(record({ ...p, by: MAKER, urls: { tiktok: 'https://www.tiktok.com/@a/video/9' } }), code('42501'))
  await assert.rejects(as(ADMIN, "select private.reel_posted_record('{}')"), code('42501'))
})
test('손으로 올린 채널을 적어 두면 그 채널은 막히고 나머지만 올릴 수 있다', async () => {
  const { id } = await reel()
  await db.query('select private.reel_posted_by_hand($1,$2,$3::jsonb)', [id, LEAD, JSON.stringify({ instagram: 'https://www.instagram.com/reel/h/', tiktok: 'https://www.tiktok.com/@a/video/1' })])
  assert.equal((await row(id)).posted_url, 'https://www.instagram.com/reel/h/')
  await assert.rejects(begin(id, ['tiktok']), code('23505'))
  await begin(id, ['youtube'])
})
async function feed(files, kind = '피드') {
  const id = (await db.query("insert into content_reviews(title,kind,caption,status,created_by) values('시험 캐러셀',$1,'글','승인',$2) returning id", [kind, MAKER])).rows[0].id
  for (const [i, f] of files.entries()) await db.query("insert into content_review_files(review_id,version,sort,name,mime,size,path,drive_file_id) values($1,1,$2,$3,$4,10,$5,$6)", [id, files.length - i, `${files.length - i}.jpg`, f.mime ?? 'image/jpeg', `${id}/v1/${i}.jpg`, f.drive === undefined ? `d-${randomUUID()}` : f.drive])
  return id
}
test('피드는 사진을 순서대로, 인스타그램에만, 한 번만 올린다', async () => {
  const id = await feed([{ drive: 'photo-3' }, { drive: 'photo-2', mime: 'image/png' }, { drive: 'photo-1' }])
  await assert.rejects(begin(id, ['tiktok']), code('22023'))
  await assert.rejects(begin(id, ['instagram', 'youtube']), code('22023'))
  await assert.rejects(begin(id, ['instagram'], MAKER), code('42501'))
  const { posts, files, kind } = await begin(id, ['instagram'])
  assert.deepEqual([kind, files.map(f => f.drive)], ['피드', ['photo-1', 'photo-2', 'photo-3']])
  await assert.rejects(begin(id, ['instagram']), code('23505'))
  await mark(posts.instagram, '올림', 'b9', 'https://www.instagram.com/p/a/')
  assert.deepEqual([(await row(id)).status, (await row(id)).posted_url], ['게시함', 'https://www.instagram.com/p/a/'])
  await assert.rejects(begin(await feed([{}, { drive: 'photo-2' }]), ['instagram']), code('23505'))
})
test('피드: 영상 한 장은 사진 사이에 순서대로 섞을 수 있다', async () => {
  const { files } = await begin(await feed([{}, { mime: 'video/mp4' }, {}]), ['instagram'])
  assert.deepEqual(files.map(f => f.mime), ['image/jpeg', 'video/mp4', 'image/jpeg'])
})
test('피드: 영상이 둘이거나 영상뿐이거나, 원본이 드라이브에 없거나, 20장을 넘거나, 다른 종류면 막는다', async () => {
  for (const id of [await feed([{ mime: 'video/mp4' }]), await feed([{}, { mime: 'video/mp4' }, { mime: 'video/mp4' }]), await feed([{}, { drive: null }]), await feed(Array.from({ length: 21 }, () => ({}))), await feed([]), await feed([{}], '스토리')]) await assert.rejects(begin(id, ['instagram']), code('22023'))
})
