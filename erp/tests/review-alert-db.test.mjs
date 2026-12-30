// 제작이 끝난 편의 검수 확인 알림: 대표에게 한 편에 한 번, 나머지 제작소 알림은 그대로 막힘 (2026-12-30)
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), BOSS = randomUUID(), LEAD = randomUUID()
const sql = name => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create schema private;create schema cron;
  create function cron.schedule(text,text,text) returns bigint language sql as 'select 1::bigint';
  create table profiles(id uuid primary key,active boolean default true,is_agent boolean default false);insert into profiles(id) values('${BOSS}'),('${LEAD}');
  create table notifications(id bigint generated always as identity,user_id uuid,kind text,title text,body text,link text,created_at timestamptz default now());
  create function notify(p_user uuid,p_kind text,p_title text,p_body text,p_link text) returns bigint language sql as 'insert into public.notifications(user_id,kind,title,body,link) values(p_user,p_kind,p_title,p_body,p_link) returning id';
  create table content_review_roles(one boolean default true,makers uuid[],reviewers uuid[],quiet uuid[],quiet_to uuid[]);insert into content_review_roles values(true,'{}','{${BOSS},${LEAD}}','{${BOSS}}','{${LEAD}}');
  create table content_reviews(id uuid primary key default gen_random_uuid(),title text,kind text,status text default '검수 대기',version int default 1,created_by uuid,removed_at timestamptz,updated_at timestamptz default now()-interval '1 hour');
  create table content_review_notes(review_id uuid,version int,kind text);
  create table studio_items(id uuid primary key default gen_random_uuid(),title text,review_id uuid);
  create table video_edit_jobs(id uuid primary key default gen_random_uuid(),title text);
  create table auto_slots(id uuid primary key default gen_random_uuid(),day date,hm text,status text,studio_id uuid,job_id uuid,review_id uuid,updated_at timestamptz default now()-interval '1 hour');
  create table popups(id uuid primary key default gen_random_uuid(),doc jsonb);
  create table popup_outreach(popup_id uuid primary key,stage text,stopped boolean default false,needs text default '',subject text,body text,updated_at timestamptz default now()-interval '1 hour');`)
  await db.exec(await sql('20261229120000_studio_alert_instead.sql').then(x => x.slice(x.indexOf('create or replace function'))))
  await db.exec(await sql('20261230270000_review_alert.sql'))
  await db.exec('create trigger mute before insert on notifications for each row execute function private.notification_skip_studio()')
})
after(() => db.close())
const q = async (s, a) => (await db.query(s, a)).rows
const tick = async () => { await db.exec('delete from notifications'); await db.query('select private.review_alert_tick()'); return q('select user_id,title,link from notifications order by id') }

test('피드와 릴스만, 대표에게 한 번 알리고 그 편으로 바로 연다', async () => {
  const [{ id }] = await q("insert into content_reviews(title,kind) values('견본 피드','피드') returning id")
  await q("insert into content_reviews(title,kind) values('견본 글','홈페이지'),('견본 광고','기타')")
  await q("insert into content_reviews(title,kind,updated_at) values('방금 올린 것','피드',now())")
  assert.deepEqual(await tick(), [{ user_id: BOSS, title: '검수 확인: 견본 피드', link: `/review?id=${id}` }])
  assert.deepEqual(await tick(), [])
  // 글만 고친 새 판은 조용히, 수정 요청을 받고 고쳐 온 판은 다시
  await q('update content_reviews set version=2 where id=$1', [id])
  assert.deepEqual(await tick(), [])
  await q("insert into content_review_notes values($1,2,'수정 요청')", [id]); await q('update content_reviews set version=3 where id=$1', [id])
  assert.equal((await tick()).length, 1)
  assert.deepEqual(await tick(), [])
})
test('편성에 이어진 편은 편성 알림 하나로', async () => {
  const [{ id: r }] = await q("insert into content_reviews(title,kind) values('이어진 편','피드') returning id")
  const [{ id: i }] = await q("insert into studio_items(title,review_id) values('이어진 편',$1) returning id", [r])
  const [{ id: s }] = await q("insert into auto_slots(day,hm,status,studio_id) values('2027-01-05','12:00','확인 대기',$1) returning id", [i])
  assert.deepEqual((await tick()).map(x => [x.title, x.link]), [['검수 확인: 이어진 편', `/review?s=make&of=2027-01-05&open=${s}`]])
  await q("update auto_slots set status='자료 기다림'"); await tick(); await q("update auto_slots set status='확인 대기'")
  assert.deepEqual(await tick(), [])
})
test('섭외 메일은 준비된 것만, 그 글로 바로 연다', async () => {
  const [{ id: a }] = await q(`insert into popups(doc) values('{"title":"견본 팝업"}') returning id`), [{ id: b }] = await q("insert into popups(doc) values('{}') returning id")
  await q("insert into popup_outreach(popup_id,stage,body,subject) values($1,'보낼 준비','글','제목'),($2,'주소 찾기','','')", [a, b])
  assert.deepEqual((await tick()).map(x => [x.title, x.link]), [['검수 확인: 섭외 메일 견본 팝업', `/review?m=outreach&o=${a}`]])
  assert.deepEqual(await tick(), [])
})
test('다른 제작소 알림은 여전히 대표에게 가지 않는다', async () => {
  await db.exec('delete from notifications')
  await q("select notify($1,'시스템','영상 편집 실패','','/review?m=video')", [BOSS])
  await q("select notify($1,'승인','검수 요청: 견본','','/review?id=1')", [BOSS])
  assert.deepEqual([...new Set((await q('select user_id from notifications')).map(x => x.user_id))], [LEAD])
})

test('완성본만 이어 둔 자리는 검수 건 알림 하나로 (자리 때문에 또 알리지 않음)', async () => {
  const all = await sql('20261230300000_auto_slot_link.sql'), at = all.indexOf('create or replace function private.review_alert_tick()')
  await db.exec(all.slice(at, all.indexOf('end $$;', at) + 7))
  await tick()
  const id = (await q("insert into content_reviews(title,kind)values('이어 둘 편','피드')returning id"))[0].id
  assert.equal((await tick()).length, 1)
  await q("insert into auto_slots(day,hm,status,review_id)values(current_date,'19:00','확인 대기',$1)", [id])
  assert.equal((await tick()).length, 0)
  await q("insert into content_review_notes values($1,1,'수정 요청')", [id]); await q('update content_reviews set version=2 where id=$1', [id]) // 수정 요청 뒤 새 판은 다시
  assert.equal((await tick()).length, 1)
})
