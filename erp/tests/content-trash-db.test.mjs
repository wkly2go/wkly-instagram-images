import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ADMIN = randomUUID(), LEAD = randomUUID(), MAKER = randomUUID(), OTHER = randomUUID(), GONE = randomUUID(), AI = randomUUID(), CAMPAIGN = randomUUID()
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
  create table clients(id uuid primary key);create table contacts(id uuid primary key,client_id uuid);create table projects(id uuid primary key,client_id uuid,division text);
  create table marketing_campaigns(id uuid primary key,document jsonb);insert into marketing_campaigns values('${CAMPAIGN}','{"brand":"wkly"}');
  create table mail_index(id text primary key,thread_id text,from_addr text,from_name text,labels text[],subject text,sent_at timestamptz,synced_at timestamptz);
  create function public.agent_token_check(text,text)returns uuid language sql as $$select null::uuid$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  for (const f of ['20261222160000_content_reviews', '20261222170000_content_studio', '0113_sales_pipeline', '0114_growth_workspace', '0117_growth_approval_context', '20261117130000_growth_instagram_publish', '20261127160000_video_edit_jobs', '20261223220000_content_trash', '20261224010000_studio_templates', '20261224020000_studio_template_update', '20261224030000_studio_free_design', '20261226170000_studio_series_design', '20261226190000_route_curation_swap'])
    await db.exec(await readFile(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'))
  await as(ADMIN, 'select content_review_roles_save($1,$2)', [[MAKER], [LEAD, AI, GONE]])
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
const list = user => as(user, 'select * from content_trash_list()')
const row = async (table, id) => (await db.query(`select * from ${table} where id=$1`, [id])).rows[0]
const seen = async (user, table, id) => (await as(user, `select id from ${table} where id=$1`, [id])).length

const video = async (status, claimed = null) => (await db.query("insert into video_edit_jobs(created_by,title,source_folder,status,claimed_at,result_path) values($1,'영상','폴더',$2,now()-$3::interval,'완성.mp4') returning id", [MAKER, status, claimed])).rows[0].id
const text = async (status = '작성 중', version = {}, campaign = null) => (await db.query("insert into growth_items(id,kind,title,owner_id,status,document,campaign_id,created_by,updated_by) values($1,'content','글',$2,$3,$4::jsonb,$5,$2,$2) returning id", [randomUUID(), MAKER, status, JSON.stringify({ versions: [{ status: '초안', publication_url: '', external_id: '', ...version }] }), campaign])).rows[0].id
const review = async (status = '검수 대기') => (await db.query("insert into content_reviews(id,title,kind,status,created_by) values($1,'완성본','피드',$2,$3) returning id", [randomUUID(), status, MAKER])).rows[0].id

test('영상 요청: 실패한 것도 지우고 되돌림 · 남의 것과 편집 중인 것은 안 됨', async () => {
  const id = await video('실패')
  for (const who of [OTHER, AI, GONE]) await assert.rejects(put(who, 'video', id), code('42501'))
  await put(MAKER, 'video', id)
  assert.equal(await seen(OTHER, 'video_edit_jobs', id), 0)
  assert.equal((await row('video_edit_jobs', id)).result_path, '완성.mp4')
  await assert.rejects(put(MAKER, 'video', id), code('22023'))
  const mine = (await list(MAKER)).find(x => x.id === id), theirs = (await list(OTHER)).find(x => x.id === id)
  assert.deepEqual([mine.kind, mine.removed_by, mine.can, theirs.can], ['video', MAKER, true, false])
  await assert.rejects(back(OTHER, 'video', id), code('42501'))
  await back(ADMIN, 'video', id)
  assert.equal((await row('video_edit_jobs', id)).status, '실패')
  assert.equal(await seen(OTHER, 'video_edit_jobs', id), 1)
  await assert.rejects(put(ADMIN, 'video', await video('편집 중', '5 minutes')), code('22023'))
  await put(MAKER, 'video', await video('편집 중', '50 minutes'))
})

test('영상 요청: 대기 중에 지우면 취소라서 되돌려도 저절로 만들지 않음', async () => {
  const id = await video('대기')
  await put(MAKER, 'video', id); await back(MAKER, 'video', id)
  assert.equal((await row('video_edit_jobs', id)).status, '취소')
})

test('글: 발행한 글 · 게시 중인 글 · 캠페인과 연결된 글은 남김', async () => {
  const id = await text()
  await assert.rejects(put(OTHER, 'text', id), code('42501'))
  const rev = (await row('growth_items', id)).revision
  await put(MAKER, 'text', id)
  assert.equal(await seen(ADMIN, 'growth_items', id), 0)
  assert.equal((await row('growth_items', id)).revision, rev + 1)
  await back(MAKER, 'text', id)
  assert.equal(await seen(OTHER, 'growth_items', id), 1)
  for (const kept of [await text('발행 기록'), await text('작성 중', { publication_url: 'https://example.com/a' }), await text('작성 중', { external_id: '1' }), await text('작성 중', {}, CAMPAIGN)])
    await assert.rejects(put(ADMIN, 'text', kept), code('22023'))
})

test('글 지우기로 영업 연락처를 지울 수 없음', async () => {
  const id = randomUUID()
  await db.query("insert into growth_items(id,kind,title,owner_id,status,document,created_by,updated_by) values($1,'contact','연락처',$2,'검토','{}',$2,$2)", [id, MAKER])
  await assert.rejects(put(ADMIN, 'text', id), code('22023'))
})

test('완성본: 승인된 것은 승인으로 돌아오고, 게시한 것과 광고가 남은 것은 지우지 않음', async () => {
  const id = await review('승인')
  await as(MAKER, 'select content_review_remove($1)', [id]) // 예전 화면이 부르는 이름
  assert.equal((await row('content_reviews', id)).status, '내림')
  await back(MAKER, 'review', id)
  assert.equal((await row('content_reviews', id)).status, '승인')
  await assert.rejects(put(ADMIN, 'review', await review('게시함')), code('22023'))
})

test('광고: 켜진 광고는 못 지우고, 승인을 기다리던 광고는 준비로 돌아옴', async () => {
  const of = await review('승인')
  const ad = async status => (await db.query('insert into content_ads(id,review_id,status,created_by) values($1,$2,$3,$4) returning id', [randomUUID(), of, status, MAKER])).rows[0].id
  const id = await ad('승인 요청')
  await assert.rejects(put(MAKER, 'review', of), code('22023'))
  await put(MAKER, 'ad', id); await put(MAKER, 'review', of)
  await assert.rejects(back(MAKER, 'ad', id), code('22023'))
  await back(MAKER, 'review', of); await back(MAKER, 'ad', id)
  assert.equal((await row('content_ads', id)).status, '준비')
  await put(MAKER, 'ad', id)
  await assert.rejects(put(ADMIN, 'ad', await ad('켜짐')), code('22023'))
})

test('제작: 지운 것을 되돌리면 다시 보임 · 비로그인은 부를 수 없음', async () => {
  const id = randomUUID()
  await as(MAKER, "select studio_item_save($1,0,'interview','제목','2026-12-21',$2::jsonb)", [id, JSON.stringify({ pages: [] })])
  await as(MAKER, 'select studio_item_remove($1)', [id])
  await back(MAKER, 'studio', id)
  assert.equal((await row('studio_items', id)).removed_at, null)
  assert.equal((await list(AI)).length, 0)
  for (const q of ["select content_trash_put('studio',$1)", "select content_trash_restore('studio',$1)"]) await assert.rejects(as(null, q, [id], 'anon'), code('42501'))
  await assert.rejects(as(null, 'select * from content_trash_list()', [], 'anon'), code('42501'))
})

test('템플릿: 저장 규칙 · 지우기와 되돌리기 · 만든 사람과 관리자만', async () => {
  const save = (who, kind, series, name, body, id = randomUUID()) => as(who, 'select studio_template_save($1,$2,$3,$4,$5::jsonb)', [id, kind, series, name, JSON.stringify(body)]).then(() => id)
  const doc = { classic: true, pages: [['cover', 'c1'], ['end', '']], photos: {} }, reel = { template: 'cuts', target_seconds: 45, review_script: true, instructions: '' }
  const id = await save(MAKER, 'carousel', 'interview', ' 인터뷰 짧게 ', doc)
  await save(OTHER, 'reel', null, '인터뷰 짧게', reel) // 종류가 다르면 같은 이름도 됨
  assert.equal((await row('studio_templates', id)).name, '인터뷰 짧게')
  assert.equal(await seen(OTHER, 'studio_templates', id), 1)
  assert.equal(await seen(GONE, 'studio_templates', id), 0)
  await assert.rejects(save(OTHER, 'carousel', 'venue', '인터뷰 짧게', doc), code('22023'))
  for (const who of [AI, GONE]) await assert.rejects(save(who, 'reel', null, '안 됨', reel), code('42501'))
  // 사진이 든 것 · 확정 전 새 디자인 · 모르는 시리즈 · 모자란 릴스 설정은 표가 거절
  for (const [kind, series, body] of [['carousel', 'interview', { ...doc, photos: { c1: 'x' } }], ['carousel', 'interview', { ...doc, classic: undefined }], ['carousel', 'items', doc], ['carousel', null, doc], ['reel', null, { ...reel, template: 'x' }], ['reel', null, { ...reel, target_seconds: 500 }], ['reel', null, { template: 'cuts' }], ['reel', 'venue', reel]])
    await assert.rejects(save(MAKER, kind, series, `거절 ${JSON.stringify(body)}`.slice(0, 40), body), code('23514'))
  // 확정한 시리즈(2026-12-26)와 20초 릴스는 저장됨
  for (const s of ['route', 'howto']) await save(MAKER, 'carousel', s, `시리즈 ${s}`, doc)
  await save(MAKER, 'reel', null, '20초', { ...reel, target_seconds: 20 })
  // 빈 화면에서 만드는 자유 디자인만 한 장짜리가 됨
  const one = { ...doc, pages: [['page', '']] }
  await save(MAKER, 'carousel', 'free', '자유 한 장', one)
  await assert.rejects(save(MAKER, 'carousel', 'interview', '한 장', one), code('23514'))
  await assert.rejects(as(MAKER, "insert into studio_templates(id,kind,name,body) values(gen_random_uuid(),'reel','직접','{}')"), code('42501'))
  await assert.rejects(put(OTHER, 'template', id), code('42501'))
  await put(MAKER, 'template', id)
  assert.equal(await seen(MAKER, 'studio_templates', id), 0)
  assert.equal((await list(MAKER)).find(x => x.id === id).kind, 'template')
  await back(ADMIN, 'template', id)
  assert.equal(await seen(OTHER, 'studio_templates', id), 1)
})

test('템플릿 고치기: 만든 사람과 관리자만 · 이름만 바꾸거나 내용까지 · 표 규칙은 그대로', async () => {
  const doc = { classic: true, pages: [['cover', 'c1'], ['end', '']], photos: {} }, id = randomUUID()
  const save = (who, x, name) => as(who, 'select studio_template_save($1,$2,$3,$4,$5::jsonb)', [x, 'carousel', 'venue', name, JSON.stringify(doc)])
  const fix = (who, name, body = null, x = id) => as(who, 'select studio_template_update($1,$2,$3::jsonb)', [x, name, body && JSON.stringify(body)])
  await save(MAKER, id, '고칠 것'); await save(OTHER, randomUUID(), '다른 것')
  await fix(MAKER, ' 새 이름 ')
  assert.deepEqual([(await row('studio_templates', id)).name, (await row('studio_templates', id)).body], ['새 이름', doc])
  await fix(ADMIN, '새 이름', { ...doc, fixed: ['0.2'] })
  assert.deepEqual((await row('studio_templates', id)).body.fixed, ['0.2'])
  for (const who of [OTHER, AI, GONE]) await assert.rejects(fix(who, '남이'), code('42501'))
  await assert.rejects(as(null, 'select studio_template_update($1,$2)', [id, 'x'], 'anon'), code('42501'))
  for (const [name, x] of [['다른 것', id], [' ', id], ['없음', randomUUID()]]) await assert.rejects(fix(MAKER, name, null, x), code('22023'))
  await assert.rejects(fix(MAKER, '새 이름', { ...doc, photos: { c1: 'x' } }), code('23514'))
  await put(MAKER, 'template', id)
  await assert.rejects(fix(MAKER, '지운 것'), code('22023'))
})
