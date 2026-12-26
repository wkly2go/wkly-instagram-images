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
test('릴스는 맥이 끝내면 확인 대기로', async () => {
  const j = (await one("insert into video_edit_jobs(title,status) values('예시','완료') returning id")).id
  await db.query("update auto_slots set status='만드는 중',job_id=$1 where line='trend'", [j])
  await server("select * from auto_slots_take('[]',1)")
  assert.equal((await one("select status from auto_slots where line='trend'")).status, '확인 대기')
  await db.exec('select private.auto_week_tell()')
  assert.deepEqual((await db.query("select user_id from notifications where link='/review?s=make'")).rows.map(r => r.user_id), [LEAD])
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
