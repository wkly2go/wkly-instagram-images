// 홈페이지 색인 표 (DB 20261225123000)
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), MEMBER = randomUUID(), W = 'https://www.thewklyn.com'
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema cron;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function public.is_active_member()returns boolean language sql stable as $$select auth.uid()='${MEMBER}'::uuid$$;
  create function private.db_calm()returns boolean language sql as $$select true$$;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create table app_settings(key text primary key,value jsonb);create table content_reviews(id int,title text);create table content_posts(url text,label text,review_id int,media text,posted_at timestamptz);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  grant usage on schema auth,public to authenticated,anon,service_role;`)
  for (const f of ['20261225123000_search_index', '20261225130500_search_index_naver', '20261226230000_search_index_all']) await db.exec(await readFile(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'))
})
after(() => db.close())
async function as(role, user, sql, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const ago = h => new Date(Date.now() - h * 3600_000).toISOString()
const pages = Array.from({ length: 25 }, (_, i) => ({ url: `${W}/POPUP-ITEMS/?bmode=view&idx=${i + 1}`, kind: 'item', lang: 'ko', title: `글 ${i + 1}`, published_at: ago(24 * 10 + i) }))
const sync = async p => (await as('service_role', null, 'select search_index_sync($1) n', [JSON.stringify(p)]))[0].n
const put = rows => as('service_role', null, 'select search_index_put($1)', [JSON.stringify(rows)])
const work = async () => (await as('service_role', null, 'select search_index_work(100,100) w'))[0].w

test('새 글만 더하고, 빠진 글은 끄기만 하고, 방금 올린 글은 사이트맵보다 먼저 넣는다', async () => {
  await db.query("insert into content_posts values($1,'방금 올린 글',null,'homepage',now()-interval '1 hour'),('https://www.instagram.com/p/x/','',null,'instagram',now())", [`${W}/trend/?bmode=view&idx=900`])
  assert.equal(await sync(pages), 26)
  assert.equal(await sync(pages.slice(1)), 0)
  const off = (await db.query('select url from search_index_pages where not listed')).rows
  assert.deepEqual(off.map(r => r.url), [pages[0].url])
  await assert.rejects(sync([]), /비어/) // 홈페이지가 빈 답을 주면 모두 꺼지지 않게
})
test('빙에는 읽지 않은 것을 확인한 글만, 한 번만 보낸다', async () => {
  assert.equal((await work()).bing_send.length, 0)
  const [a, b, c] = [pages[1].url, pages[2].url, `${W}/trend/?bmode=view&idx=900`], now = ago(0)
  await put([{ url: a, bing_checked_at: now }, { url: b, bing_checked_at: now, bing_crawled_at: now }, { url: c, bing_checked_at: now }])
  assert.deepEqual((await work()).bing_send, [c, a])
  await put([{ url: c, bing_sent_at: now }])
  assert.deepEqual((await work()).bing_send, [a])
})
test('네이버에는 모든 글을 새 글부터 한 번만 알린다', async () => {
  const naver = async () => (await work()).naver_send, c = `${W}/trend/?bmode=view&idx=900`
  assert.equal((await naver()).length, 25)
  assert.equal((await naver())[0], c)
  await put([{ url: c, naver_sent_at: ago(0) }])
  assert.ok(!(await naver()).includes(c))
})
test('45일이 지난 글은 화면 목록에 넣지 않고 새 글 다음에 챙긴다', async () => {
  const old = { url: `${W}/space/?bmode=view&idx=700`, kind: 'space', lang: 'ko', title: '예전 공간', published_at: ago(24 * 200) }
  assert.equal(await sync([...pages.slice(1), old]), 1)
  assert.deepEqual((await db.query('select listed, archive from search_index_pages where url=$1', [old.url])).rows, [{ listed: false, archive: true }])
  const w = await work()
  for (const k of ['google', 'bing_check', 'naver_send']) assert.equal(w[k].at(-1), old.url)
  await sync(pages.slice(1)) // 홈페이지에서 빠지면 더 챙기지 않는다
  assert.ok(!(await work()).naver_send.includes(old.url))
})
test('구글은 처음 보는 글부터, 확인한 글은 때가 되면 다시', async () => {
  const w = await work()
  assert.equal(w.google.length, 25)
  assert.equal(w.google[0], `${W}/trend/?bmode=view&idx=900`)
  await put(w.google.map((url, i) => ({ url, google_state: i ? 'indexed' : 'waiting', google_note: '확인', google_checked_at: ago(25) })))
  assert.deepEqual((await work()).google, [w.google[0]]) // 새 글인데 아직이면 다음 날, 나온 글은 2주 뒤
  await put([{ url: w.google[0], bing_checked_at: ago(0) }]) // 빙만 적어도 구글 값은 그대로
  assert.equal((await db.query('select google_note n from search_index_pages where url=$1', [w.google[0]])).rows[0].n, '확인')
})
test('팀원은 보고 요청만 적을 수 있고, 밖에서는 아무것도 못 한다', async () => {
  const url = pages[3].url
  await as('authenticated', MEMBER, "select search_index_asked($1,'google')", [url])
  assert.ok((await as('authenticated', MEMBER, 'select google_asked_at t from search_index_pages where url=$1', [url]))[0].t)
  await as('authenticated', MEMBER, "select search_index_asked($1,'google',false)", [url])
  assert.equal((await as('authenticated', MEMBER, 'select google_asked_at t from search_index_pages where url=$1', [url]))[0].t, null)
  assert.equal((await as('authenticated', randomUUID(), 'select * from search_index_pages')).length, 0)
  await assert.rejects(as('authenticated', randomUUID(), "select search_index_asked($1,'google')", [url]), /팀원만/)
  for (const q of ["update search_index_pages set title='x'", "select search_index_put('[]')", 'select search_index_work(1,1)']) await assert.rejects(as('authenticated', MEMBER, q), /permission denied/)
  await assert.rejects(as('anon', null, 'select * from search_index_pages'), /permission denied/)
})
