// 팝업 아이템 표와 홈페이지 함수 (DB 20261231220000 · homepage/wkly_item_feed.sql)
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), MEMBER = randomUUID(), OUT = randomUUID(), KEY = 'test-key'
const file = f => readFile(new URL(`../supabase/${f}`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema cron;create schema vault;create schema net;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function public.is_active_member()returns boolean language sql stable as $$select coalesce(auth.uid()='${MEMBER}'::uuid,false)$$;
  create function private.db_calm()returns boolean language sql as $$select true$$;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create table app_settings(key text primary key,value jsonb,updated_at timestamptz);
  create table auto_slots(id uuid default gen_random_uuid(),day date,line text,used text[],status text);
  create table popups(id uuid primary key default gen_random_uuid(),doc jsonb,links jsonb,updated_at timestamptz default now(),removed_at timestamptz);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  insert into usage_checks(key) values('howto-rule');
  create table wkly_contents(idx bigint,url text,kind text,title text,summary text,category text,thumb text,photo text,published_at timestamptz,start_date date,end_date date,hidden boolean);
  create table wkly_pageviews(idx bigint,vid uuid,created_at timestamptz);
  grant usage on schema auth,public to authenticated,anon,service_role;`)
  await db.exec(await file('migrations/20261231230000_popup_item_db.sql'))
  await db.exec((await file('homepage/wkly_item_feed.sql')).replaceAll('<열쇠 지문>', createHash('sha256').update(KEY).digest('hex')))
})
after(() => db.close())
async function as(role, user, sql, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const row = (idx, x = {}) => ({ idx, url: `https://www.thewklyn.com/POPUP-ITEMS/?idx=${idx}&bmode=view`, title: '가상 팝업', popup: '가상 팝업', cat: 'VMD', summary: '요약', body: '설명', credit: '', place: '', starts: null, ends: null, posted_on: '2026-12-29', week: '2026-12-28', photo: null, thumb: null, tags: ['가'], views: 1, ...x })
const put = (rows, from = '2026-12-20', to = '2026-12-31') => as('service_role', null, 'select popup_items_put($1,$2,$3) n', [JSON.stringify(rows), from, to])
const all = async () => (await db.query('select * from popup_items order by idx')).rows

test('다시 맞춰도 읽어 둔 이름과 사진은 남고, 글이 바뀌면 다시 읽으며, 내린 글만 빠진다', async () => {
  await put([row(1), row(2), row(3, { posted_on: '2026-12-10', week: '2026-12-07' })])
  await db.query("update popup_items set heading='이름',body='읽은 설명',photo='https://cdn.imweb.me/upload/a.jpg',read_at=now(),tries=1 where idx=1")
  await put([row(1, { views: 9 }), row(2, { views: 0 })])
  let a = await all()
  assert.deepEqual(a.map(x => [x.idx, x.heading, x.body, x.views]), [[1, '이름', '읽은 설명', 9], [2, null, '설명', 1], [3, null, '설명', 1]], '구간 밖의 글은 그대로')
  await put([row(1, { summary: '새 요약', body: '새 설명' })])
  a = await all()
  assert.deepEqual(a.map(x => [x.idx, x.heading, x.body, x.read_at, x.tries]), [[1, null, '새 설명', null, 0], [3, null, '설명', null, 0]])
  await put([])
  assert.equal((await all()).length, 2, '빈 목록으로는 지우지 않음')
})
test('제작실에서 만든 아이템은 적은 이름과 설명을 쓴다', async () => {
  await db.query('insert into popups(doc,links) values($1,$2)', [JSON.stringify({ items: [{ id: 'k', heading: '적은 이름', body: '적은 설명', img: 'https://cdn.imweb.me/upload/k.jpg' }, { id: 'z', heading: '올리지 않음', body: '글', img: '' }] }), JSON.stringify({ home: 'https://www.thewklyn.com/schedule/?idx=5', k: 'https://www.thewklyn.com/POPUP-ITEMS/?bmode=view&idx=5' })])
  await put([row(1, { summary: '새 요약' }), row(5)])
  const five = (await all()).find(x => x.idx === 5)
  assert.deepEqual([five.heading, five.body, five.photo, !!five.read_at], ['적은 이름', '적은 설명', 'https://cdn.imweb.me/upload/k.jpg', true])
})
test('읽을 차례는 새 글부터 세 번까지', async () => {
  const next = async () => (await as('service_role', null, 'select idx from popup_items_next(1)')).map(x => x.idx)
  assert.deepEqual([await next(), await next(), await next(), await next()], [[3], [3], [3], [1]])
})
test('팀원은 보기만 한다', async () => {
  await db.query("insert into auto_slots(day,line,used,status) values('2027-01-05','howto','{5}','확인 대기'),('2027-01-06','howto','{1}','쉼'),('2027-01-07','tour','{3}','올림')")
  const i = (await as('authenticated', MEMBER, 'select popup_items_info() i'))[0].i
  assert.deepEqual([i.used, i.left], [{ 5: '2027-01-05' }, 1]); assert.deepEqual(i.counts[0], ['2026-12-28', 'VMD', 2])
  assert.equal((await as('authenticated', MEMBER, 'select idx from popup_items')).length, 3)
  assert.equal((await as('authenticated', OUT, 'select idx from popup_items')).length, 0)
  await assert.rejects(as('authenticated', OUT, 'select popup_items_info()'), /팀원만/)
  for (const q of ['delete from popup_items', "select popup_items_put('[]',current_date,current_date)", 'select * from popup_items_next(1)']) await assert.rejects(as('authenticated', MEMBER, q), /permission denied/)
  await assert.rejects(as('anon', null, 'select * from popup_items'), /permission denied/)
  assert.deepEqual((await db.query('select key from usage_checks order by key')).rows.map(r => r.key), ['howto-month-end', 'howto-weekly', 'popup-item-db'])
})
test('홈페이지: 열쇠가 맞아야 하고, 한국 날짜로 자르며, 방문은 올린 뒤 6일의 사람 수만', async () => {
  const v = randomUUID()
  await db.query("insert into wkly_contents values(1,'u1','item','가','요약','VMD',null,null,'2026-12-27T15:30Z',null,null,false),(2,'u2','item','숨김','','VMD',null,null,'2026-12-28T00:00Z',null,null,true),(3,'u3','popup','다른 글','','',null,null,'2026-12-28T00:00Z',null,null,false)")
  await db.query("insert into wkly_pageviews values(1,$1,'2026-12-28T00:00Z'),(1,$1,'2026-12-29T00:00Z'),(1,gen_random_uuid(),'2026-12-30T00:00Z'),(1,gen_random_uuid(),'2027-01-20T00:00Z')", [v])
  const feed = async (key, from, to) => (await as('anon', null, 'select wkly_item_feed($1,$2,$3) f', [key, from, to]))[0].f
  await assert.rejects(feed('no', '2026-12-28', '2026-12-28'), /forbidden/)
  await assert.rejects(feed(KEY, '2026-10-01', '2026-12-28'), /range/)
  const got = await feed(KEY, '2026-12-28', '2026-12-28')
  assert.deepEqual(got.map(x => [x.idx, x.views]), [[1, 2]]); assert.ok(!JSON.stringify(got).includes(v))
  assert.deepEqual(await feed(KEY, '2026-12-27', '2026-12-27'), [])
})
