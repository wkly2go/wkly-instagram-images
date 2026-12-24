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
  await db.exec(await readFile(new URL('../supabase/migrations/20261222170000_content_studio.sql', import.meta.url), 'utf8'))
  await db.exec(await readFile(new URL('../supabase/migrations/20261225010000_studio_versions.sql', import.meta.url), 'utf8'))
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

const DOC = JSON.stringify({ pages: [] })
const save = (user, id, rev, title = '이번 주 인터뷰') => as(user, "select studio_item_save($1,$2,'interview',$3,'2026-12-21',$4::jsonb) n", [id, rev, title, DOC]).then(r => r[0].n)

test('제작: 여럿이 고치되 먼저 고친 것을 덮지 않음', async () => {
  const id = randomUUID()
  assert.equal(await save(MAKER, id, 0), 1)
  assert.equal(await save(OTHER, id, 1, '고친 제목'), 2)
  await assert.rejects(save(MAKER, id, 1), code('40001'))
  await assert.rejects(save(AI, id, 2), code('42501'))
  await assert.rejects(save(GONE, id, 2), code('42501'))
  await assert.rejects(as(OTHER, "update studio_items set title='x' where id=$1", [id]), code('42501'))
  await assert.rejects(as(OTHER, 'select studio_item_remove($1)', [id]), code('42501'))
  await as(MAKER, 'select studio_item_remove($1)', [id])
  await assert.rejects(save(MAKER, id, 2), code('22023'))
})

test('제작: 본인이 올린 검수 항목만 잇고, 내린 뒤에만 새로 이음', async () => {
  const id = randomUUID()
  await save(MAKER, id, 0)
  const theirs = await submit(OTHER), mine = await submit(MAKER)
  await assert.rejects(as(MAKER, 'select studio_item_sent($1,$2)', [id, theirs]), code('22023'))
  await as(MAKER, 'select studio_item_sent($1,$2)', [id, mine])
  await as(OTHER, 'select studio_item_sent($1,$2)', [id, mine])
  const next = await submit(MAKER)
  await assert.rejects(as(MAKER, 'select studio_item_sent($1,$2)', [id, next]), code('22023'))
  await as(MAKER, 'select content_review_remove($1)', [mine])
  await as(MAKER, 'select studio_item_sent($1,$2)', [id, next])
})

test('제작 사진: 보관함에 있고 이 콘텐츠 자리일 때만 · 원본은 서버가 한 번만 가져감', async () => {
  const item = randomUUID(), p = randomUUID()
  await save(MAKER, item, 0)
  const path = `${item}/${p}.jpg`, orig = `${item}/${p}-orig.png`
  await assert.rejects(as(MAKER, "select studio_photo_add($1,$2,'a.png',$3,$4)", [p, item, path, orig]), code('22023'))
  for (const [n, m] of [[path, 'image/jpeg'], [orig, 'image/png']]) await as(MAKER, "insert into storage.objects(bucket_id,name,metadata) values('studio-photos',$1,$2)", [n, { mimetype: m, size: 9 }])
  await assert.rejects(as(MAKER, "select studio_photo_add($1,$2,'a.png',$3,$4)", [randomUUID(), item, path, orig]), code('22023'))
  await as(MAKER, "select studio_photo_add($1,$2,'a.png',$3,$4)", [p, item, path, orig])
  const claim = async () => (await as(null, 'select studio_photo_claim() c', [], 'service_role'))[0].c
  assert.deepEqual((await claim()).map(x => [x.id, x.path, x.mime, x.title]), [[p, orig, 'image/png', '이번 주 인터뷰']])
  assert.deepEqual(await claim(), [])
  await assert.rejects(as(MAKER, 'select studio_photo_claim()'), code('42501'))
  await assert.rejects(as(MAKER, "insert into storage.objects(bucket_id,name) values('studio-photos','x/a.jpg')"), code('42501'))
})

const AD = { source: '새 광고', goal: '트래픽', landing_url: 'https://www.thewklyn.com/space', headline: '제목', body: '문구', cta: '문의하기', area: '서울', gender: '모두', age_min: 20, age_max: 45, start_date: '2026-12-24', end_date: '2099-12-30', daily_budget: 20000 }
const adSave = (user, id, review, more = {}) => as(user, 'select content_ad_save($1,$2,$3::jsonb)', [id, review, JSON.stringify({ ...AD, ...more })])
const adRow = async id => (await db.query('select * from content_ads where id=$1', [id])).rows[0]
const approved = async () => { const id = await submit(MAKER); await as(LEAD, 'select content_review_decide($1,1,true)', [id]); return id }

test('광고: 승인한 콘텐츠만 준비하고, 다 적어야 요청되고, 제목에 금액 없이 관리자에게 알림', async () => {
  const waiting = await submit(MAKER), id = randomUUID()
  await assert.rejects(adSave(MAKER, id, waiting), code('22023'))
  const review = await approved()
  await adSave(MAKER, id, review, { end_date: null })
  await assert.rejects(as(MAKER, 'select content_ad_request($1)', [id]), code('22023'))
  await adSave(MAKER, id, review, { landing_url: 'http://x.com' })
  await assert.rejects(as(MAKER, 'select content_ad_request($1)', [id]), code('22023'))
  await adSave(MAKER, id, review, { source: '게시물' })
  await assert.rejects(as(MAKER, 'select content_ad_request($1)', [id]), code('22023'))
  await assert.rejects(adSave(MAKER, id, review, { daily_budget: 500 }), code('23514'))
  await assert.rejects(adSave(MAKER, id, review, { start_date: '2027-02-02', end_date: '2027-01-01' }), code('23514'))
  await adSave(OTHER, id, review)
  await as(MAKER, 'select content_ad_request($1)', [id])
  const told = (await db.query("select user_id,title,body from notifications where link='/review?s=ads&ad='||$1", [id])).rows
  assert.deepEqual(told.map(x => x.user_id), [ADMIN])
  assert.ok(!/\d{4}|원/.test(told[0].title))
  await assert.rejects(as(MAKER, "select content_ad_return($1,'x')", [id]), code('42501'))
  await as(ADMIN, "select content_ad_return($1,'기간을 줄여 주세요')", [id])
  assert.deepEqual([(await adRow(id)).status, (await adRow(id)).note], ['준비', '기간을 줄여 주세요'])
})

test('광고: 서버만 만들기를 잡고 두 번 잡히지 않음 · 만든 뒤에는 고치거나 다시 요청할 수 없음', async () => {
  const review = await approved(), id = randomUUID()
  await adSave(MAKER, id, review)
  const claim = () => as(null, 'select (content_ad_claim($1,$2)).status s', [id, ADMIN], 'service_role')
  await assert.rejects(as(ADMIN, 'select content_ad_claim($1,$1)', [id]), code('42501'))
  await assert.rejects(claim(), code('40001'))
  await as(MAKER, 'select content_ad_request($1)', [id])
  assert.equal((await claim())[0].s, '만드는 중')
  await assert.rejects(claim(), code('40001'))
  await assert.rejects(adSave(MAKER, id, review), code('40001'))
  await db.query("update content_ads set status='켜짐' where id=$1", [id])
  await assert.rejects(as(ADMIN, 'select content_ad_remove($1)', [id]), code('42501'))
  await assert.rejects(as(MAKER, "update content_ads set status='멈춤' where id=$1", [id]), code('42501'))
  await db.query("update content_ads set status='멈춤' where id=$1", [id])
  await assert.rejects(as(OTHER, 'select content_ad_remove($1)', [id]), code('42501'))
  await as(MAKER, 'select content_ad_remove($1)', [id])
})

test('광고: 승인을 되돌린 콘텐츠는 만들 수 없음', async () => {
  const review = await approved(), id = randomUUID()
  await adSave(MAKER, id, review)
  await as(MAKER, 'select content_ad_request($1)', [id])
  await as(LEAD, "select content_review_decide($1,1,false,'다시')", [review])
  await assert.rejects(as(null, 'select content_ad_claim($1,$2)', [id, ADMIN], 'service_role'), code('40001'))
})

test('밖에서는 아무것도 못 봄', async () => {
  for (const t of ['studio_items', 'studio_photos', 'content_ads']) {
    assert.equal((await as(GONE, `select * from ${t}`)).length, 0)
    await assert.rejects(as(null, `select * from ${t}`, [], 'anon'), code('42501'))
  }
})

test('제안서: 큰 자료까지 저장되고 검수로는 이어지지 않음', async () => {
  for (const f of ['20261224030000_studio_free_design', '20261226010000_studio_proposal']) {
    const sql = await readFile(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')
    await db.exec(sql.split('\n').some(l => l.includes('studio_templates')) ? sql.split(';').filter(q => !q.includes('studio_templates')).join(';') : sql)
  }
  const big = JSON.stringify({ pages: [['cover', '', 'x'.repeat(300000)]] }), id = randomUUID()
  const put = (series, key) => as(MAKER, 'select studio_item_save($1,0,$2,$3,$4,$5::jsonb)', [key, series, '제목', '2026-12-21', big])
  await put('proposal', id)
  await assert.rejects(put('interview', randomUUID()), code('23514'))
  const review = await submit(MAKER)
  await assert.rejects(db.query('update studio_items set review_id=$1 where id=$2', [review, id]), code('23514'))
})
test('제작 이전 버전: 고치기 전 모양을 10분에 한 벌씩 40벌까지 · 팀원은 보기만', async () => {
  const id = randomUUID(), keep = (rev, n, title = '제목') => as(MAKER, "select studio_item_save($1,$2,'interview',$3,'2026-12-21',$4::jsonb)", [id, rev, title, JSON.stringify({ pages: [], n })])
  const kept = async () => (await as(OTHER, 'select title,doc,saved_by from studio_versions where item_id=$1 order by id', [id])).map(v => v.doc.n)
  await keep(0, 0)
  await keep(1, 0, '제목만 고침')
  assert.deepEqual(await kept(), [])
  await keep(2, 1)
  await keep(3, 2)
  assert.deepEqual(await kept(), [0])
  assert.equal((await as(OTHER, 'select title from studio_versions where item_id=$1', [id]))[0].title, '제목만 고침')
  for (let n = 3; n <= 45; n++) {
    await db.exec("update studio_versions set created_at=now()-interval '11 minutes'")
    await keep(n + 1, n)
  }
  const all = await kept()
  assert.deepEqual([all.length, all.at(-1), all[0]], [40, 44, 5])
  await assert.rejects(as(MAKER, 'delete from studio_versions where item_id=$1', [id]), code('42501'))
  await assert.rejects(as(MAKER, "insert into studio_versions(item_id,title,doc,saved_at) values($1,'x','{}',now())", [id]), code('42501'))
  assert.equal((await as(GONE, 'select id from studio_versions')).length, 0)
  await assert.rejects(as(null, 'select id from studio_versions', [], 'anon'), code('42501'))
  await db.query('delete from studio_items where id=$1', [id])
  assert.deepEqual(await kept(), [])
})
