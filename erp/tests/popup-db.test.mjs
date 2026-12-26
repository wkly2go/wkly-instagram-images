// 팝업: 저장 · 허락 상태 · 스케줄과 아이템 검수 잇기 · 올린 주소 · 사진 · 지우고 되살리기 (DB 20261226020000)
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
  for (const f of ['20261222160000_content_reviews', '20261222170000_content_studio', '0113_sales_pipeline', '0114_growth_workspace', '0117_growth_approval_context', '20261117130000_growth_instagram_publish', '20261127160000_video_edit_jobs', '20261223220000_content_trash', '20261224010000_studio_templates', '20261224070000_reel_publish', '20261224080000_youtube_direct', '20261225010000_studio_versions', '20261225020000_studio_posts_drops', '20261225234500_trend_articles', '20261226020000_popups', '20261226020000_popups'])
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
const save = (user, id, rev, doc = { title: '팝업', items: [] }) => as(user, 'select popup_save($1,$2,$3::jsonb,$4,$5) n', [id, rev, JSON.stringify(doc), '2026-12-20', '2026-12-31']).then(r => r[0].n)
const read = id => as(MAKER, 'select * from popups where id=$1', [id]).then(r => r[0])
const review = async (by = MAKER, kind = '홈페이지', status = '검수 대기') => (await db.query("insert into content_reviews(title,kind,status,created_by) values('글',$1,$2,$3) returning id", [kind, status, by])).rows[0].id
const move = (id, status) => db.query('update content_reviews set status=$2 where id=$1', [id, status])
const sent = (user, id, part, r, doc = { title: '보낸 글' }) => as(user, 'select popup_sent($1,$2,$3,$4::jsonb)', [id, part, r, JSON.stringify(doc)])
const post = (user, id, links) => as(user, 'select popup_posted($1,$2::jsonb)', [id, JSON.stringify(links)])
const make = async (by = MAKER) => { const id = randomUUID(); await save(by, id, 0); return id }
const URL1 = 'https://www.thewklyn.com/POPUP-ITEMS/?bmode=view&idx=1'

test('저장: 남이 먼저 고친 것은 덮지 않고, 함수로만 저장한다', async () => {
  const id = randomUUID()
  assert.equal(await save(MAKER, id, 0), 1)
  await assert.rejects(save(OTHER, id, 0), code('40001'))
  assert.equal(await save(OTHER, id, 1, { title: '고침' }), 2)
  await assert.rejects(save(MAKER, id, 1), code('40001'))
  await assert.rejects(save(AI, id, 2), code('42501'))
  await assert.rejects(as(MAKER, 'update popups set revision=9'), code('42501'))
  for (const t of ['popups', 'popup_photos']) await assert.rejects(as(null, `select * from ${t}`, [], 'anon'), code('42501'))
  await assert.rejects(as(null, "select popup_posted($1,'{}')", [id], 'anon'), code('42501'))
})
test('허락 상태: 정해 둔 값만, 바꾼 때를 남긴다', async () => {
  const id = await make(), put = (u, p, n = '') => as(u, 'select popup_permit($1,$2,$3)', [id, p, n])
  await put(MAKER, '요청함', ' 출처 표기 ')
  const a = await read(id)
  assert.equal(a.permit, '요청함'); assert.equal(a.permit_note, '출처 표기'); assert.ok(a.permit_at)
  await put(OTHER, '요청함', '메모만')
  assert.deepEqual((await read(id)).permit_at, a.permit_at)
  await assert.rejects(put(MAKER, '몰라'), code('23514'))
  await assert.rejects(put(AI, '허락'), code('42501'))
})
test('검수: 스케줄과 아이템을 따로 잇고, 아이템은 앞의 묶음을 올린 뒤에만 다음 묶음을 잇는다', async () => {
  const id = await make(), h = await review(), i = await review()
  await assert.rejects(sent(OTHER, id, 'home', h), code('22023'))
  await assert.rejects(sent(MAKER, id, 'home', await review(MAKER, '피드')), code('22023'))
  await assert.rejects(sent(MAKER, id, 'other', h), code('22023'))
  await sent(MAKER, id, 'home', h)
  await assert.rejects(sent(MAKER, id, 'item', h), code('22023'))
  await sent(MAKER, id, 'item', i, { title: '아이템', items: [{ id: 'a' }] })
  assert.equal((await read(id)).item_doc.items[0].id, 'a')
  await assert.rejects(sent(MAKER, id, 'item', await review()), code('22023'))
  await move(i, '게시함'); await move(h, '게시함')
  const next = await review()
  await sent(MAKER, id, 'item', next)
  assert.equal((await read(id)).item_review_id, next)
  await assert.rejects(sent(MAKER, id, 'home', await review()), code('22023'))
})
test('올린 주소: 더위클리 홈페이지 주소만 받고, 빈 주소는 뺀다', async () => {
  const id = await make()
  await post(MAKER, id, { home: URL1, a: ` ${URL1} `, b: '' })
  assert.deepEqual((await read(id)).links, { home: URL1, a: URL1 })
  await post(MAKER, id, { a: '' })
  assert.deepEqual((await read(id)).links, { home: URL1 })
  for (const bad of ['https://example.com/a', 'http://www.thewklyn.com/a', 'javascript:alert(1)', 'https://www.thewklyn.com.evil.com/a']) await assert.rejects(post(MAKER, id, { a: bad }), code('22023'))
})
test('사진: 올린 파일이 있을 때만 적고, 드라이브로 옮길 것은 서버만 한 번씩 가져간다', async () => {
  const id = await make(), p = randomUUID(), path = `${id}/${p}.jpg`, orig = `${id}/${p}-orig.png`, add = () => as(MAKER, 'select popup_photo_add($1,$2,$3,$4,$5)', [p, id, '현장.png', path, orig])
  await assert.rejects(add(), code('22023'))
  await db.query("insert into storage.objects(bucket_id,name) values('studio-photos',$1),('studio-photos',$2)", [path, orig])
  await add()
  await assert.rejects(as(MAKER, 'select popup_photo_claim()'), code('42501'))
  const claim = () => as(null, 'select popup_photo_claim() j', [], 'service_role').then(r => r[0].j)
  const [x] = await claim()
  assert.deepEqual([x.id, x.mime, x.path, x.title], [p, 'image/png', orig, '팝업'])
  assert.deepEqual(await claim(), [])
})
test('지우기: 만든 사람과 관리자만, 올렸거나 검수 중이면 안 되고, 되살릴 수 있으며 저절로 삭제되지 않는다', async () => {
  const id = await make()
  await assert.rejects(put(OTHER, 'popup', id), code('42501'))
  await put(MAKER, 'popup', id)
  await assert.rejects(save(MAKER, id, 1), code('22023'))
  const t = (await list(MAKER)).find(x => x.id === id)
  assert.deepEqual([t.kind, t.title, t.drop_at], ['popup', '팝업', null])
  await back(MAKER, 'popup', id)
  await post(MAKER, id, { a: URL1 })
  await assert.rejects(put(ADMIN, 'popup', id), code('22023'))
  await post(MAKER, id, { a: '' })
  await sent(MAKER, id, 'home', await review())
  await assert.rejects(put(ADMIN, 'popup', id), code('22023'))
})
