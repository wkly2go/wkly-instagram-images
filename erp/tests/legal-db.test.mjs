// 법률 검토 기록이 없으면 어느 길로도 '승인'이 되지 않는지
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const BOSS = '00000000-0000-4000-8000-000000000001', MAKER = '00000000-0000-4000-8000-000000000002', id = n => `00000000-0000-4000-8000-0000000000a${n}`
const db = new PGlite()
before(async () => {
  await db.exec(`create role authenticated;create role anon;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,active boolean);insert into profiles values('${BOSS}',true),('${MAKER}',true);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function private.review_is_reviewer(u uuid)returns boolean language sql stable as $$select u='${BOSS}'$$;
  create table content_reviews(id uuid primary key,kind text,status text,version int,removed_at timestamptz);create table auto_slots(id uuid,line text,review_id uuid,studio_id uuid);create table studio_items(id uuid,review_id uuid);create table auto_drafts(slot_id uuid,home_review_id uuid);create table popups(id uuid primary key default gen_random_uuid(),home_review_id uuid);
  create table private.growth_ig_publish(item_id uuid);create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);grant usage on schema auth,public to authenticated;`)
  await db.exec(await readFile(new URL('../supabase/migrations/20270101150000_content_legal_check.sql', import.meta.url), 'utf8'))
  const old = await readFile(new URL('../supabase/migrations/20270101160000_legal_old_instagram.sql', import.meta.url), 'utf8'); await db.exec(old); await db.exec(old)
})
after(() => db.close())
const q = async (s, a) => (await db.query(s, a)).rows
const code = c => e => e.code === c
const five = { face: 'none', image: 'ok', mark: 'ok', text: 'ok', ad: 'none' }, six = { ...five, sound: 'ok' }
const fresh = async (n, kind, status = '검수 대기') => { await q('delete from content_reviews where id=$1', [id(n)]); await q('insert into content_reviews values($1,$2,$3,1)', [id(n), kind, status]) }
const ok = n => q("update content_reviews set status='승인' where id=$1", [id(n)])
async function put(n, v, a, who = BOSS) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [who]); await db.exec('set role authenticated')
  try { await q('select content_legal_put($1,$2,$3)', [id(n), v, a]) } finally { await db.exec('reset role') }
}
const by = (n, a, note = '원고와 출처를 읽고 확인함') => q('select private.content_legal_by_session($1,1,$2,$3,$4)', [id(n), a, note, BOSS])

test('검토 기록이 있어야 승인되고, 판이 바뀌면 다시 막힌다', async () => {
  await fresh(1, '피드'); await assert.rejects(ok(1), /법률 검토/)
  await put(1, 1, five); await ok(1)
  await q("update content_reviews set status='검수 대기', version=2 where id=$1", [id(1)]); await assert.rejects(ok(1), code('22023'))
  await put(1, 2, five); await ok(1)
})
test('모두 답한 검수자만 적을 수 있다', async () => {
  await fresh(2, '릴스')
  await assert.rejects(put(2, 1, five), code('22023')); await assert.rejects(put(2, 1, { ...six, text: 'none' }), code('22023')); await assert.rejects(put(2, 1, {}), code('22023'))
  await assert.rejects(put(2, 2, six), code('40001')); await assert.rejects(put(2, 1, six, MAKER), code('42501'))
  await put(2, 1, { ...six, more: 'x' }); await ok(2)
  assert.deepEqual((await q('select answers, by_id from content_legal_checks where review_id=$1', [id(2)]))[0], { answers: six, by_id: BOSS })
})
test('올린 뒤 허락은 팝업 스케줄과 팝업순례의 사진에만', async () => {
  const later = { ...five, image: 'later' }
  await fresh(6, '피드'); await assert.rejects(put(6, 1, later), /먼저 받아야/); await assert.rejects(put(6, 1, { ...five, face: 'later' }), code('22023'))
  await q("insert into auto_slots values($1,'tour',$2,null)", [id(7), id(6)]); await put(6, 1, later); await ok(6)
  await fresh(8, '홈페이지'); await q('insert into auto_drafts values($1,$2)', [id(7), id(8)]); await put(8, 1, later); await ok(8)
})
test('이미 승인했거나 올린 것과 수정 요청은 막지 않는다', async () => {
  await fresh(3, '홈페이지', '승인'); await ok(3); await q("update content_reviews set status='게시함' where id=$1", [id(3)]); await ok(3)
  await fresh(4, '피드'); await q("update content_reviews set status='수정 요청' where id=$1", [id(4)])
})
test('개발 세션 기록은 팝업 스케줄 글과 릴스에만, 본 것을 적어야 한다', async () => {
  await fresh(5, '홈페이지'); await assert.rejects(by(5, five), code('42501'))
  await q('insert into popups(home_review_id) values($1)', [id(5)]); await assert.rejects(by(5, five, ''), code('22023')); await by(5, five); await ok(5)
  await db.exec('set role authenticated'); try { await assert.rejects(q("insert into content_legal_checks(review_id,version,answers) values($1,1,'{}')", [id(5)]), code('42501')) } finally { await db.exec('reset role') }
})
test('예전 인스타그램 바로 게시는 막혀 있다', async () => { await assert.rejects(q('insert into private.growth_ig_publish values(gen_random_uuid())'), /법률 검토/) })
