// 팝업 아이템 금 · 토 배포: 때 정하기 · 꺼내기 · 두 번 올리지 않기 · 손으로 올린 주소 적기 (DB 20261231235000)
import { before, after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), LEAD = randomUUID(), sqlOf = f => readFile(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function public.is_active_member()returns boolean language sql stable as $$select auth.uid() is not null$$;
  create function private.review_is_reviewer(p uuid)returns boolean language sql stable as $$select coalesce(p='${LEAD}',false)$$;
  create function private.review_person(p uuid)returns boolean language sql stable as $$select p is not null$$;
  create table content_reviews(id uuid primary key default gen_random_uuid(),kind text default '홈페이지',status text default '승인',version int default 1,created_by uuid,posted_url text,posted_at timestamptz,updated_at timestamptz,removed_at timestamptz);
  create table content_review_files(id uuid primary key default gen_random_uuid(),review_id uuid,version int default 1,mime text default 'image/jpeg',path text);
  create table content_review_notes(id serial,review_id uuid,version int,user_id uuid,kind text,body text);
  create table popups(id uuid primary key default gen_random_uuid(),doc jsonb,ends date,links jsonb default '{}',home_review_id uuid,home_doc jsonb,item_review_id uuid,item_doc jsonb,removed_at timestamptz);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  grant usage on schema auth to authenticated,anon;`)
  await db.exec(await sqlOf('20261227120000_home_posts'))
  // 시험은 아무 때나 도니 시간대 확인만 뺌. 요일은 item_open 을 바꿔 가며 봄
  const sql = await sqlOf('20261231235000_popup_item_days')
  assert.match(sql, /v_hour not between 10 and 20/)
  await db.exec(sql.replace('v_hour not between 10 and 20 or', '').replace('function private.item_open(', 'function private.item_open_real(').replace('revoke all on function private.item_slot', () => 'create function private.item_open(p timestamptz) returns boolean language sql as $$select true$$; revoke all on function private.item_slot'))
})
beforeEach(() => db.exec('delete from home_posts;delete from popups;create or replace function private.item_open(p timestamptz) returns boolean language sql as $$select true$$'))
after(() => db.close())
const one = async (sql, args) => (await db.query(sql, args)).rows[0]
async function as(sql, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [LEAD]); await db.exec('set role authenticated')
  try { return (await db.query(sql, args)).rows[0] } finally { await db.exec('reset role') }
}
const code = c => e => e.code === c
const popup = async (ids, ends = '2027-01-10') => (await one('insert into popups(doc,ends) values($1,$2) returning id', [{ items: ids.map(id => ({ id })) }, ends])).id
const review = async (status = '승인') => (await one('insert into content_reviews(status,created_by) values($1,$2) returning id', [status, LEAD])).id
async function add(p, keys, source = 'item') {
  const r = await review(), f = (await one("insert into content_review_files(review_id,path) values($1,'a.jpg') returning id", [r])).id
  return { r, n: (await as('select home_post_add($1,$2::jsonb) n', [r, JSON.stringify(keys.map(key => ({ key, source, source_id: p, board: source === 'item' ? 'POPUP-ITEMS' : 'schedule', category: 'VMD', title: key, html: '<p>[[사진 1]]</p>', photos: [f], pop: null })))])).n }
}
const claim = async () => (await as("select home_post_claim('1.0') j")).j?.title ?? null
const due = () => db.exec("update home_posts set publish_at=now()-interval '1 minute'")
const U = n => `https://www.thewklyn.com/POPUP-ITEMS/?bmode=view&idx=${n}`

test('때: 금 · 토 오전 10시, 그날 낮이면 바로, 밤 9시 뒤면 다음 날', async () => {
  for (const [from, to] of [['2026-12-31 20:00', '2027-01-01 10:00'], ['2027-01-01 09:00', '2027-01-01 10:00'], ['2027-01-01 12:30', '2027-01-01 12:30'], ['2027-01-01 21:00', '2027-01-02 10:00'], ['2027-01-02 21:00', '2027-01-08 10:00'], ['2027-01-03 00:10', '2027-01-08 10:00']])
    assert.equal((await one("select private.item_slot($1::timestamp at time zone 'Asia/Seoul') = $2::timestamp at time zone 'Asia/Seoul' ok", [from, to])).ok, true, from)
})
test('꺼내는 날: 금 · 토만, 손으로 올린 것까지 하루 65건', async () => {
  const open = async t => (await one("select private.item_open_real($1::timestamp at time zone 'Asia/Seoul') ok", [t])).ok
  assert.deepEqual([await open('2026-12-31 12:00'), await open('2027-01-01 12:00'), await open('2027-01-02 12:00'), await open('2027-01-03 12:00')], [false, true, true, false])
  const ids = Array.from({ length: 65 }, (_, i) => `a${i}`), p = await popup(ids)
  await db.query("select private.popup_items_by_hand($1,'2027-01-01',$2)", [p, ids.slice(0, 64)])
  assert.equal(await open('2027-01-01 12:00'), true)
  await db.query("select private.popup_items_by_hand($1,'2027-01-01')", [p])
  assert.deepEqual([await open('2027-01-01 12:00'), await open('2027-01-02 12:00')], [false, true])
})
test('아이템은 정한 날까지 기다리고, 스케줄은 바로 · 먼저 끝나는 팝업부터', async () => {
  const late = await popup(['l1'], '2027-02-01'), soon = await popup(['s1'], '2027-01-03')
  await add(late, ['l1']); await add(soon, ['s1']); await due()
  await db.exec('create or replace function private.item_open(p timestamptz) returns boolean language sql as $$select false$$')
  assert.equal(await claim(), null)
  await add(late, ['home'], 'popup')
  assert.equal(await claim(), 'home')
  await db.exec("update home_posts set status='올림' where title='home';create or replace function private.item_open(p timestamptz) returns boolean language sql as $$select true$$")
  assert.equal(await claim(), 's1')
})
test('두 번 올리지 않음: 줄에 있거나 올린 것은 건너뛰고, 직접 올리는 것은 거절', async () => {
  const p = await popup(['a', 'b', 'c'])
  assert.equal((await add(p, ['a'])).n, 1); assert.equal((await add(p, ['a', 'b'])).n, 1)
  await db.query('update popups set links=$2 where id=$1', [p, { c: U(1) }])
  assert.equal((await add(p, ['c'])).n, 0)
  const q = await popup(['x', 'y'])
  assert.equal((await one("select private.popup_items_by_hand($1,'2027-01-02') n", [q])).n, 2)
  await assert.rejects(add(q, ['x']), code('22023'))
  await assert.rejects(db.query("select private.popup_items_by_hand($1,'2027-01-03')", [q]), code('22023'))
  await db.query('select private.popup_items_by_hand($1,null,$2)', [q, ['x']])
  assert.equal((await add(q, ['x'])).n, 1)
})
test('손으로 올린 주소: 그 팝업 번호와 홈페이지 글 주소만, 정한 날은 그대로', async () => {
  const p = await popup(['a', 'b'])
  await db.query("select private.popup_items_by_hand($1,'2027-01-01',$2)", [p, ['a']])
  const put = links => db.query('select private.popup_items_posted($1,$2::jsonb)', [p, JSON.stringify(links)])
  for (const bad of [{ z: U(1) }, { a: 'https://evil.com/?idx=1' }, { a: U(1), b: U(1) }, []]) await assert.rejects(put(bad), code('22023'))
  await put({ a: U(1), b: U(2) })
  const r = await one('select links,item_hand from popups where id=$1', [p])
  assert.deepEqual(r.links, { a: U(1), b: U(2) }); assert.equal(r.item_hand.a, '2027-01-01'); assert.match(r.item_hand.b, /^\d{4}-\d\d-\d\d$/)
  await assert.rejects(as('select private.popup_items_posted($1,$2::jsonb)', [p, '{}']), code('42501'))
})
test('앞 묶음이 줄에 서 있으면 다음 묶음을 새 검수로 잇고, 줄에 없으면 잇지 못함', async () => {
  const p = await popup(['a', 'b']), link = (r, part = 'item') => as('select popup_sent($1,$2,$3,$4::jsonb)', [p, part, r, '{}'])
  const stuck = await review(); await db.query('update popups set item_review_id=$2 where id=$1', [p, stuck])
  await assert.rejects(link(await review('검수 대기')), code('22023'))
  const { r } = await add(p, ['a']); await db.query('update popups set item_review_id=$2 where id=$1', [p, r])
  await link(await review('검수 대기'))
})
