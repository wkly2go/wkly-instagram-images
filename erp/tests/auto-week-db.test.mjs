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
  await db.exec("create table app_settings(key text primary key,value jsonb,updated_at timestamptz);create table studio_items(id uuid primary key default gen_random_uuid(),review_id uuid,revision int default 1,created_by uuid);create table trend_articles(home_review_id uuid,created_by uuid);create table popups(home_review_id uuid,item_review_id uuid,created_by uuid);create table interview_articles(home_review_id uuid,feed_review_id uuid,created_by uuid);create function private.db_calm()returns boolean language sql as $$select true$$;grant select on studio_items,video_edit_jobs to service_role")
  await db.exec(await sql('20261226180000_auto_week.sql'))
  await db.exec(await sql('20261226210000_route_reels.sql'))
  await db.exec(await sql('20261226210000_route_reels.sql')) // 두 번 적용해도 같아야 함
  for (let i = 0; i < 2; i++) await db.exec(await sql('20261227020000_auto_slot_ready.sql'))
  for (let i = 0; i < 2; i++) await db.exec(await sql('20261227160000_auto_slot_posted.sql'))
  for (let i = 0; i < 2; i++) await db.exec(await sql('20261228100000_review_maker.sql'))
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
const kst = "(now() at time zone 'Asia/Seoul')"
const DAY = new Date(Date.now() + 9 * 3600_000 + 86400_000).toISOString().slice(0, 10)
const spots = [{ day: DAY, hm: '10:00', line: 'trend', form: '' }, { day: DAY, hm: '15:00', line: 'tour', form: '성수' }]

test('기본은 꺼짐: 켜고 끄기는 관리자만', async () => {
  assert.deepEqual((await as(MAKER, 'select auto_week_desk() d'))[0].d, { make: false, publish: false, admin: false, reviewer: false })
  await assert.rejects(as(LEAD, 'select auto_week_switch(true,true)'), code('42501'))
  await db.exec('select private.auto_week_tick(), private.auto_publish_tick()')
  assert.equal((await one('select count(*)::int n from net.calls')).n, 0)
  await as(ADMIN, 'select auto_week_switch(true,true)')
  assert.equal((await as(LEAD, 'select auto_week_desk() d'))[0].d.reviewer, true)
})
test('자리는 한 번만 생기고, 못 찾은 자리는 3시간 뒤에 다시. 팀원은 직접 못 고침', async () => {
  assert.equal((await server('select * from auto_slots_take($1,8)', [JSON.stringify(spots)])).length, 2)
  assert.equal((await server('select * from auto_slots_take($1,8)', [JSON.stringify(spots)])).length, 0)
  await db.exec("update auto_slots set status='자료 기다림'")
  assert.equal((await server('select * from auto_slots_take($1,8)', [JSON.stringify(spots)])).length, 0)
  await as(MAKER, "select auto_permit_set('p1','예시',true)")
  assert.deepEqual((await server('select line from auto_slots_take($1,8)', [JSON.stringify(spots)])).map(x => x.line), ['tour'])
  await assert.rejects(as(ADMIN, "update auto_slots set status='승인'"), code('42501'))
  await assert.rejects(as(MAKER, 'select * from auto_slots_due()'), code('42501'))
})
test('검수자가 승인된 그 콘텐츠에만 누르고, 시각이 되면 한 번만 나감', async () => {
  const rid = randomUUID(), other = randomUUID(), id = (await one("select id from auto_slots where line='tour'")).id
  for (const r of [rid, other]) await db.query("insert into content_reviews(id,title,kind,status,version,created_by) values($1,'제목','피드','승인',1,$2)", [r, MAKER])
  const st = (await one('insert into studio_items(review_id) values($1) returning id', [rid])).id
  await db.query("update auto_slots set status='확인 대기',studio_id=$2 where id=$1", [id, st])
  const ok = (u, r, s = ['instagram']) => as(u, 'select auto_slot_approve($1,$2,$3,$4,$5)', [id, r, '글', '', s])
  await assert.rejects(ok(MAKER, rid), code('42501'))
  await assert.rejects(ok(LEAD, other), code('22023'))
  await assert.rejects(ok(LEAD, rid, ['instagram', 'tiktok']), code('22023'))
  await ok(LEAD, rid)
  await assert.rejects(ok(LEAD, rid), code('55000'))
  assert.equal((await server('select * from auto_slots_due()')).length, 0) // 내일 것
  await as(LEAD, "select auto_slot_set($1,'멈춤')", [id])
  await ok(LEAD, rid)
  await db.query(`update auto_slots set day=${kst}::date, hm='10:00', updated_at=now()-interval '2 minutes' where id=$1`, [id])
  const open = (await one(`select extract(hour from ${kst}) between 10 and 21 v`)).v, got = await server('select * from auto_slots_due()')
  assert.equal(got.length, open ? 1 : 0)
  if (!open) await db.query("update auto_slots set status='올리는 중',tries=1 where id=$1", [id])
  assert.equal((await server('select * from auto_slots_due()')).length, 0)
  await assert.rejects(as(LEAD, "select auto_slot_set($1,'멈춤')", [id]), code('55000'))
  await server('select auto_slot_fail($1,$2)', [id, '드라이브에 원본 사진이 아직 없습니다. 10분쯤 뒤에 다시 눌러 주세요.'])
  assert.equal((await one('select status from auto_slots where id=$1', [id])).status, '승인')
  await db.query("update auto_slots set status='올리는 중',updated_at=now()-interval '20 minutes' where id=$1", [id])
  await server('select * from auto_slots_due()')
  assert.equal((await one('select status from auto_slots where id=$1', [id])).status, '확인 필요')
})
test('배포 기록이 끝나야 올림으로', async () => {
  const s = await one("select id, review_id from auto_slots where line='tour'")
  await db.query("update auto_slots set status='올리는 중',updated_at=now()-interval '1 minute' where id=$1", [s.id])
  const st = async () => { await server('select * from auto_slots_due()'); return (await one('select status from auto_slots where id=$1', [s.id])).status }
  await db.query("insert into reel_posts(review_id,version,service,status) values($1,1,'instagram','올리는 중')", [s.review_id])
  assert.equal(await st(), '올리는 중')
  await db.exec("update reel_posts set status='올림'")
  assert.equal(await st(), '올림')
})
test('승인한 자리를 사람이 먼저 올리면 바로 올림이 되어 예약이 다시 올리지 않음', async () => {
  const s = await one("select id, review_id from auto_slots where line='tour'"), st = async () => (await one('select status from auto_slots where id=$1', [s.id])).status
  await db.query("update content_reviews set status='승인' where id=$1", [s.review_id])
  await db.query(`update auto_slots set status='승인', day=${kst}::date, hm='10:00', updated_at=now()-interval '2 minutes' where id=$1`, [s.id])
  await db.query("update content_reviews set status='수정 요청' where id=$1", [s.review_id])
  assert.equal(await st(), '승인')
  await db.query("update content_reviews set status='게시함' where id=$1", [s.review_id])
  assert.equal(await st(), '올림')
  assert.equal((await server('select * from auto_slots_due()')).length, 0)
})
test('릴스는 맥이 끝내면 확인 대기로', async () => {
  const j = (await one("insert into video_edit_jobs(title,status) values('예시','완료') returning id")).id
  await db.query("update auto_slots set status='만드는 중',job_id=$1 where line='trend'", [j])
  await server("select * from auto_slots_take('[]',1)")
  assert.equal((await one("select status from auto_slots where line='trend'")).status, '확인 대기')
  await db.exec('select private.auto_week_tell()')
  assert.deepEqual((await db.query("select user_id from notifications where link='/review?s=make'")).rows.map(r => r.user_id), [LEAD])
})
test('ROUTE 자리는 금요일 21시, 촬영한 지역만큼: 예전 토 · 일 빈 자리는 치우고 네 편까지', async () => {
  const day = (await one(`select (${kst}::date + (12 - extract(isodow from ${kst})::int))::text d`)).d, sync = (...r) => server('select auto_routes_sync($1,$2) n', [day, r])
  const has = async () => (await db.query("select day-$1::date d,hm,form from auto_slots where line='route' and day between $1::date and $1::date+2 order by day,hm,form", [day])).rows.map(r => `${r.d} ${r.hm} ${r.form}`)
  // 금요일 21시 CURATION 의 빈 자리만 토요일 15시로
  await db.query("insert into auto_slots(day,hm,line,form,status) values($1,'21:00','curation','','자료 기다림'),($1::date+7,'21:00','curation','','승인')", [day])
  for (let i = 0; i < 2; i++) await db.exec(await sql('20261231210000_route_by_area.sql').then(x => x.slice(0, x.indexOf('-- 촬영 할 일: ROUTE 는'))))
  assert.deepEqual((await db.query("select day-$1::date d,hm from auto_slots where line='curation' and day>=$1 order by day", [day])).rows.map(r => `${r.d} ${r.hm}`), ['1 15:00', '7 21:00'])
  await db.query("insert into auto_slots(day,hm,line,form) values($1::date+1,'15:00','route','성수'),($1::date+1,'18:00','route','홍대')", [day])
  await sync('성수'); assert.deepEqual(await has(), ['0 21:00 성수'])
  await sync('홍대', '잠실'); await sync('잠실', '여의도', '홍대', '성수', '용산')
  assert.deepEqual((await has()).sort(), ['성수', '여의도', '잠실', '홍대'].map(x => `0 21:00 ${x}`))
  // 맛집을 적은 지역과 사람이 쉬게 한 지역은 남음
  await db.query("update auto_slots set meal='{}' where line='route' and form='홍대' and day=$1", [day]); await db.query("update auto_slots set status='쉼' where line='route' and form='여의도'")
  await sync('여의도'); assert.deepEqual((await has()).sort(), ['0 21:00 여의도', '0 21:00 홍대'])
  assert.equal((await one("select status from auto_slots where line='route' and form='여의도'")).status, '쉼')
  await assert.rejects(server('select auto_routes_sync($1,$2)', ['2027-01-09', []]), /금요일/)
  await assert.rejects(as(MAKER, 'select auto_routes_sync($1,$2)', [day, []]), code('42501'))
  await db.query("delete from auto_slots where line in ('route','curation') and day>=$1", [day])
})
test('ROUTE 맛집은 팀원이 적고, 적으면 바로 다음 차례. 만들기 시작한 뒤에는 못 바꿈', async () => {
  const row = [{ day: DAY, hm: '12:00', line: 'route', form: '홍대' }], take = () => server('select * from auto_slots_take($1,8)', [JSON.stringify(row)]), save = (u, id, dish = '비빔국수') => as(u, 'select auto_meal_save($1,$2,$3,$4,$5)', [id, '예시국수', dish, '쫄깃했어요', true])
  const s = (await take()).find(x => x.line === 'route')
  await assert.rejects(save(MAKER, s.id), /이미 만들고/)
  await db.query("update auto_slots set status='자료 기다림' where id=$1", [s.id])
  assert.equal((await take()).filter(x => x.line === 'route').length, 0)
  await assert.rejects(save(MAKER, s.id, ' '), /모두 적어/)
  await assert.rejects(as(null, 'select auto_meal_save($1,$2,$3,$4,$5)', [s.id, 'a', 'b', 'c', false], 'anon'), code('42501'))
  await save(MAKER, s.id)
  const got = (await take()).find(x => x.id === s.id)
  assert.deepEqual([got.meal.name, got.meal.ad, got.meal.by], ['예시국수', true, MAKER])
  await assert.rejects(db.query("update auto_slots set meal='{}' where line='trend'"), /auto_slots_meal_check/)
})

test('이미지 허락: 팝업 스케줄과 자동 생성 가운데 한 곳에만 적으면 된다', async () => {
  // 앞의 팝업 파일에서 표와 상태 함수만 씀(나머지는 popup-db 시험)
  const file = await sql('20261226020000_popups.sql')
  await db.exec('drop table popups')
  await db.exec(file.slice(0, file.indexOf('-- 사진: 원본')))
  await db.exec('alter table popups enable row level security; grant all on popups to service_role')
  await db.exec(file.match(/create or replace function public\.popup_permit[\s\S]*?end \$\$;/)[0])
  for (let i = 0; i < 2; i++) await db.exec(await sql('20261226220000_popup_permit_link.sql'))
  const seen = (slug, title, start = '2026-12-20') => server("insert into auto_popups(slug,title,start_on,end_on) values($1,$2,$3,'2027-01-10') on conflict (slug) do update set seen_at=now()", [slug, title, start])
  const popup = async (title, permit = '요청 전', start = '2026-12-20') => { const id = randomUUID(); await server('insert into popups(id,doc,starts,permit) values($1,$2::jsonb,$3,$4)', [id, JSON.stringify({ title }), start, permit]); return id }
  const permit = (id, v) => as(MAKER, 'select popup_permit($1,$2,$3)', [id, v, '메모'])
  const click = (slug, ok) => as(MAKER, 'select auto_permit_set($1,$2,$3)', [slug, slug, ok])
  const state = async (id, slug) => [(await one('select permit from popups where id=$1', [id])).permit, (await one('select ok from auto_permits where slug=$1', [slug]))?.ok ?? null]

  await seen('a', '등불 팝업 @성수'); await seen('b', '등불 팝업 @성수', '2026-12-21')
  const a = await popup('등불  팝업 @성수 ')
  await permit(a, '요청함'); assert.deepEqual(await state(a, 'a'), ['요청함', null])
  await permit(a, '필요 없음'); assert.deepEqual(await state(a, 'a'), ['필요 없음', null])
  await db.exec("update auto_slots set tried_at=now(), status='자료 기다림' where line='tour'")
  await permit(a, '허락'); assert.deepEqual(await state(a, 'a'), ['허락', true])
  assert.equal((await one("select count(*)::int n from auto_slots where line='tour' and tried_at is not null")).n, 0)
  assert.equal(await one("select 1 from auto_permits where slug='b'"), undefined) // 시작일이 다르면 다른 팝업
  await click('a', false); assert.deepEqual(await state(a, 'a'), ['허락', false]) // 받은 허락은 그대로, 순례에만 안 씀
  await permit(a, '요청함'); await permit(a, '허락'); assert.deepEqual(await state(a, 'a'), ['허락', true])
  await permit(a, '요청함'); assert.deepEqual(await state(a, 'a'), ['요청함', null])
  await permit(a, '거절'); assert.deepEqual(await state(a, 'a'), ['거절', false])

  await permit(a, '요청함'); await click('a', true); assert.deepEqual(await state(a, 'a'), ['허락', true])
  await click('a', false); assert.deepEqual(await state(a, 'a'), ['요청함', false]) // 잘못 누른 것은 앞 상태로
  await click('a', true); await permit(a, '거절'); await click('a', false); assert.deepEqual(await state(a, 'a'), ['거절', false])
  assert.equal((await one('select permit_note from popups where id=$1', [a])).permit_note, '메모')

  // 나중에 나타난 쪽도 이미 정한 것을 가져온다
  const c = await popup('컵 팝업', '허락'); await seen('c', '컵 팝업'); assert.deepEqual(await state(c, 'c'), ['허락', true])
  await click('c', false); await seen('c', '컵 팝업'); assert.deepEqual(await state(c, 'c'), ['허락', false])
  await seen('d', '모자 팝업'); await click('d', true)
  const d = await popup(''); await server(`update popups set doc='{"title":"모자 팝업"}' where id=$1`, [d]); assert.deepEqual(await state(d, 'd'), ['허락', true])
  await assert.rejects(as(null, "select auto_permit_set('a','a',true)", [], 'anon'), code('42501'))
})

test('모자란 사진을 사람이 채우면 바로 확인 대기로. 서버가 만든 그대로면 그대로 둠', async () => {
  const item = (await one('insert into studio_items default values returning id')).id
  const id = (await one("insert into auto_slots(day,hm,line,form,status,studio_id,made_rev,wait,tried_at) values($1,'12:00','venue','ready','자료 기다림',$2,1,array['공간 사진 1장이 더 필요합니다'],now()) returning id", [DAY, item])).id
  const ready = u => as(u, 'select auto_slot_ready($1) ok', [id]), slot = () => one('select status,wait,tried_at from auto_slots where id=$1', [id])
  assert.equal((await ready(MAKER))[0].ok, false)
  await as(null, 'update studio_items set revision=1 where id=$1', [item], 'postgres')
  assert.ok((await slot()).tried_at)
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [MAKER])
  await db.query('update studio_items set revision=2 where id=$1', [item])
  assert.equal((await slot()).tried_at, null)
  await assert.rejects(ready(randomUUID()), code('42501'))
  assert.equal((await ready(MAKER))[0].ok, true)
  assert.deepEqual([(await slot()).status, (await slot()).wait], ['확인 대기', []])
  assert.equal((await ready(MAKER))[0].ok, false)
})
test('관리자가 아닌 검수자도 저절로 만든 편은 한 번에 확인하고, 직접 만든 것은 다른 검수자가 확인', async () => {
  const sent = async (table, col, maker) => {
    const id = randomUUID()
    await db.query("insert into content_reviews(id,title,kind,created_by) values($1,'제목','피드',$2)", [id, LEAD]) // 누른 사람 이름으로 올라감
    if (table) await db.query(`insert into ${table}(${col},created_by${table === 'popups' ? ',id,doc' : ''}) values($1,$2${table === 'popups' ? ",gen_random_uuid(),'{}'" : ''})`, [id, maker])
    return id
  }
  const yes = id => as(LEAD, 'select content_review_decide($1,1,true)', [id])
  for (const x of [['studio_items', 'review_id'], ['trend_articles', 'home_review_id'], ['popups', 'home_review_id'], ['popups', 'item_review_id'], ['interview_articles', 'home_review_id']]) {
    await yes(await sent(...x, null))
    await yes(await sent(...x, ADMIN))
    await assert.rejects(yes(await sent(...x, LEAD)), code('42501'))
  }
  await assert.rejects(yes(await sent()), code('42501')) // 손으로 올린 완성본
  await assert.rejects(as(MAKER, 'select content_review_decide($1,1,true)', [await sent('studio_items', 'review_id', null)]), code('42501'))
  await assert.rejects(as(LEAD, 'select private.review_made_by($1,$2)', [randomUUID(), LEAD]), code('42501'))
})

// 완성본만 있는 검수 건을 편성에 잇기 (2026-12-30 대표 '확정 답변 오는 이메일은 반영해서 … 한주 편성에 배치해놔')
test('확정된 인터뷰 잇기: 검수 건은 하나 그대로, 승인은 사람이, 다른 편은 덮지 않음', async () => {
  await db.exec(`create table if not exists sales_interviews(id uuid primary key default gen_random_uuid(),brand text);insert into sales_interviews(brand)values('예시 문구'),('다른 곳');`)
  if (!(await one("select to_regclass('private.review_alerts') r")).r) await db.exec('create table private.review_alerts(ref uuid,version int,at timestamptz default now())')
  await db.exec("create or replace function private.reel_faces_open(p_job uuid) returns boolean language sql as 'select false'")
  for (let i = 0; i < 2; i++) await db.exec(await sql('20261230300000_auto_slot_link.sql'))
  const D2 = new Date(Date.now() + 9 * 3600_000 + 3 * 86400_000).toISOString().slice(0, 10)
  const made = async (title, files = 1) => { const { id } = await one("insert into content_reviews(title,kind,status,version,created_by)values($1,'피드','검수 대기',1,$2)returning id", [title, MAKER]); if (files) await db.query("insert into content_review_files(review_id,version,sort,name,mime,size,path)values($1,1,1,'1.jpg','image/jpeg',10,$2)", [id, id + '/1/1.jpg']); return id }
  const link = async (r, d = D2, hm = '15:00') => (await one('select private.auto_slot_link($1,$2,$3) id', [r, d, hm])).id
  const slot = id => one('select * from auto_slots where id=$1', [id]), many = async r => (await db.query('select id from auto_slots where review_id=$1', [r])).rows.length
  const a = await made('[인터뷰] 예시문구 X 전시')
  await assert.rejects(as(ADMIN, 'select private.auto_slot_link($1,$2,$3)', [a, D2, '15:00'])) // 화면에서는 부를 수 없음
  await assert.rejects(link(a, D2, '09:00'), code('22023')); await assert.rejects(link(a, '2026-01-01'), code('22023'))
  await assert.rejects(link(await made('그림 없음', 0)), code('22023'))
  // 빈 자리는 넘겨받고, 같은 브랜드 답변은 자동 만들기가 다시 쓰지 않게 적음
  await db.query("insert into auto_slots(day,hm,line,form)values($1,'15:00','interview','')", [D2])
  const id = await link(a), s = await slot(id)
  assert.deepEqual([s.status, s.form, s.review_id, s.used.length], ['확인 대기', '', a, 1])
  assert.equal(await link(a), id); assert.equal(await many(a), 1)
  // 잇기만 해서는 예약되지 않음. 검수자가 승인한 검수 건만
  const ok = (u, r = a) => as(u, "select auto_slot_approve($1,$2,'글','',array['instagram'])", [id, r])
  await assert.rejects(ok(LEAD)); await db.query("update content_reviews set status='승인' where id=$1", [a])
  await assert.rejects(ok(MAKER)); await assert.rejects(ok(LEAD, await made('남의 것')))
  await ok(LEAD); assert.equal((await slot(id)).status, '승인')
  assert.equal(await link(a), id); assert.equal((await slot(id)).status, '승인') // 같은 자리면 승인을 풀지 않음
  await link(a, D2, '16:00'); const m = await slot(id); assert.deepEqual([m.hm, m.status, m.approved_by], ['16:00', '확인 대기', null]) // 옮기면 다시 확인
  // 쉬게 했다가 되돌리면 새로 만들지 않고 확인 대기로
  await as(LEAD, "select auto_slot_set($1,'쉼')", [id]); await as(LEAD, "select auto_slot_set($1,'다시')", [id]); assert.equal((await slot(id)).status, '확인 대기')
  // 쉬는 다른 편은 그대로 두고 옆에, 쉬지 않는 편이 있으면 거절
  const st = (await one('insert into studio_items default values returning id')).id
  const other = (await one("insert into auto_slots(day,hm,line,form,status,title,studio_id)values($1,'15:00','interview','','쉼','다른 인터뷰',$2)returning id", [D2, st])).id, b = await made('[인터뷰] 둘째')
  const bid = await link(b); assert.equal((await slot(bid)).form, '완성본'); assert.equal((await slot(other)).studio_id, st)
  await db.query("update auto_slots set status='확인 대기' where id=$1", [other]); await assert.rejects(link(await made('셋째')), code('23505'))
  // 검수 화면에서 먼저 올리면 자리도 올림이 되고 더는 못 옮김
  await db.query("update content_reviews set status='게시함' where id=$1", [b]); assert.equal((await slot(bid)).status, '올림'); await assert.rejects(link(b, D2, '18:00'))
})
