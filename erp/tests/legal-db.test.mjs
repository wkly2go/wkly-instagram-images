// 법률 검토 기록이 없으면 어느 길로도 '승인'이 되지 않는지
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const BOSS = '00000000-0000-4000-8000-000000000001', MAKER = '00000000-0000-4000-8000-000000000002', id = n => `00000000-0000-4000-8000-0000000000a${n}`
const db = new PGlite()
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role;create schema cron;create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;create table app_settings(key text primary key,value jsonb);insert into app_settings values('ai_budget','{"self":["auto-writer"],"limit_usd":190}');create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,active boolean);insert into profiles values('${BOSS}',true),('${MAKER}',true);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function private.review_is_reviewer(u uuid)returns boolean language sql stable as $$select u='${BOSS}'$$;
  create table content_reviews(id uuid primary key,kind text,status text,version int,removed_at timestamptz,updated_at timestamptz default now());create table video_edit_jobs(id uuid,look jsonb,plan jsonb,faces_ok_at timestamptz,finished_at timestamptz,created_at timestamptz);create table auto_slots(id uuid,line text,review_id uuid,studio_id uuid,job_id uuid,status text,day date,hm text);create table studio_items(id uuid,review_id uuid,updated_at timestamptz);create table auto_drafts(slot_id uuid,home_review_id uuid);create table popups(id uuid primary key default gen_random_uuid(),home_review_id uuid);
  create table private.growth_ig_publish(item_id uuid);create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);grant usage on schema auth,public to authenticated;`)
  await db.exec(await readFile(new URL('../supabase/migrations/20270101150000_content_legal_check.sql', import.meta.url), 'utf8'))
  const old = await readFile(new URL('../supabase/migrations/20270101160000_legal_old_instagram.sql', import.meta.url), 'utf8'); await db.exec(old); await db.exec(old)
  const claude = await readFile(new URL('../supabase/migrations/20270101170000_legal_by_claude.sql', import.meta.url), 'utf8'); await db.exec(claude); await db.exec(claude)
})
after(() => db.close())
const q = async (s, a) => (await db.query(s, a)).rows
const code = c => e => e.code === c
const five = { face: 'none', image: 'ok', mark: 'ok', text: 'ok', ad: 'none' }, six = { ...five, sound: 'ok' }
const fresh = async (n, kind, status = '검수 대기') => { await q('delete from content_reviews where id=$1', [id(n)]); await q('insert into content_reviews values($1,$2,$3,1)', [id(n), kind, status]) }
const ok = n => q("update content_reviews set status='승인' where id=$1", [id(n)])
async function put(n, v, a, role = 'service_role') {
  await db.exec('set role ' + role)
  try { await q("select content_legal_pass($1,$2,$3,'본 것')", [id(n), v, a]) } finally { await db.exec('reset role') }
}
const by = (n, a, note = '원고와 출처를 읽고 확인함') => q('select private.content_legal_by_session($1,1,$2,$3,$4)', [id(n), a, note, BOSS])

test('검토 기록이 있어야 승인되고, 판이 바뀌면 다시 막힌다', async () => {
  await fresh(1, '피드'); await assert.rejects(ok(1), /법률 검토/)
  await put(1, 1, five); await ok(1)
  await q("update content_reviews set status='검수 대기', version=2 where id=$1", [id(1)]); await assert.rejects(ok(1), code('22023'))
  await put(1, 2, five); await ok(1)
})
test('서버만 적을 수 있고 항목이 모자라면 거절한다', async () => {
  await fresh(2, '릴스')
  await assert.rejects(put(2, 1, five), code('22023')); await assert.rejects(put(2, 1, { ...six, text: 'none' }), code('22023')); await assert.rejects(put(2, 1, {}), code('22023'))
  await assert.rejects(put(2, 2, six), code('40001')); await assert.rejects(put(2, 1, six, 'authenticated'), code('42501'))
  await put(2, 1, six); await ok(2)
  assert.deepEqual((await q('select answers, by_id from content_legal_checks where review_id=$1', [id(2)]))[0], { answers: six, by_id: null })
})
test('올린 뒤 허락은 팝업 스케줄과 팝업순례의 사진에만', async () => {
  const later = { ...five, image: 'later' }
  await fresh(6, '피드'); await assert.rejects(by(6, later), /먼저 받아야/); await assert.rejects(by(6, { ...five, face: 'later' }), code('22023'))
  await q("insert into auto_slots(id,line,review_id) values($1,'tour',$2)", [id(7), id(6)]); await by(6, later); await ok(6)
})
test('미리 볼 편은 확인 대기이고 아직 안 봤거나 바뀐 것만', async () => {
  const due = async () => (await q('select content_legal_due() d'))[0].d
  await q("insert into studio_items values($1,null,now())", [id(9)]); await q("insert into auto_slots(id,line,studio_id,status,day,hm) values($1,'trend',$1,'확인 대기',current_date+2,'10:00')", [id(9)])
  assert.deepEqual(await due(), [`slot:${id(9)}`])
  await q("insert into content_legal_looks(target,state) values($1,'ok')", [`slot:${id(9)}`]); assert.deepEqual(await due(), [])
  await q("update studio_items set updated_at=now()+interval '1 minute' where id=$1", [id(9)]); assert.equal((await due()).length, 1)
  assert.deepEqual((await q("select value->'self' s from app_settings"))[0].s, ['auto-writer', 'legal-check'])
})
test('이미 승인했거나 올린 것과 수정 요청은 막지 않는다', async () => {
  await fresh(3, '홈페이지', '승인'); await ok(3); await q("update content_reviews set status='게시함' where id=$1", [id(3)]); await ok(3)
  await fresh(4, '피드'); await q("update content_reviews set status='수정 요청' where id=$1", [id(4)])
})
test('개발 세션 기록은 본 것을 적어야 하고, 화면에서는 직접 쓸 수 없다', async () => {
  await fresh(5, '홈페이지'); await assert.rejects(by(5, five, ''), code('22023')); await by(5, five); await ok(5)
  await db.exec('set role authenticated'); try { await assert.rejects(q("insert into content_legal_checks(review_id,version,answers) values($1,1,'{}')", [id(5)]), code('42501')) } finally { await db.exec('reset role') }
})
test('예전 인스타그램 바로 게시는 막혀 있다', async () => { await assert.rejects(q('insert into private.growth_ig_publish values(gen_random_uuid())'), /법률 검토/) })
