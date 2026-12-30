// 홈페이지에 저절로 올리기: 승인한 글만 줄 세움 · 하나씩 꺼냄 · 두 번 올리지 않음 · 주소를 자료에 적음 (DB 20261227120000)
import { before, after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), LEAD = randomUUID(), MAKER = randomUUID()
before(async () => {
  await db.exec(`create role authenticated;create role anon;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function public.is_active_member()returns boolean language sql stable as $$select auth.uid() is not null$$;
  create function private.review_is_reviewer(p uuid)returns boolean language sql stable as $$select coalesce(p='${LEAD}',false)$$;
  create table content_reviews(id uuid primary key default gen_random_uuid(),kind text default '홈페이지',status text default '승인',version int default 1,posted_url text,posted_at timestamptz,updated_at timestamptz,removed_at timestamptz);
  create table content_review_files(id uuid primary key default gen_random_uuid(),review_id uuid,version int default 1,mime text default 'image/jpeg',path text);
  create table content_review_notes(id serial,review_id uuid,version int,user_id uuid,kind text,body text);
  create table popups(id uuid primary key default gen_random_uuid(),links jsonb default '{}');
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  grant usage on schema auth to authenticated,anon;`)
  // 시험은 아무 때나 도니 시간대 확인만 뺌
  const sql = await readFile(new URL('../supabase/migrations/20261227120000_home_posts.sql', import.meta.url), 'utf8')
  assert.match(sql, /v_hour not between 10 and 20/)
  await db.exec(sql.replace('v_hour not between 10 and 20 or', ''))
})
beforeEach(() => db.exec('delete from home_posts'))
after(() => db.close())
async function as(user, sql, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const code = c => e => e.code === c
const one = async (sql, args) => (await db.query(sql, args)).rows[0]
async function ready(status = '승인', kind = '홈페이지') {
  const review = (await one('insert into content_reviews(status,kind) values($1,$2) returning id', [status, kind])).id
  const file = (await one("insert into content_review_files(review_id,path) values($1,'a.jpg') returning id", [review])).id
  const popup = (await one('insert into popups default values returning id')).id
  return { review, file, popup, row: (o = {}) => ({ key: 'home', source: 'popup', source_id: popup, board: 'schedule', category: '성수팝업', title: ' 팝업 ', html: '<p>[[사진 1]]</p>', photos: [file], pop: { slug: 'a', region: '성수' }, ...o }) }
}
const add = (r, rows, user = LEAD) => as(user, 'select home_post_add($1,$2::jsonb) n', [r, JSON.stringify(rows)]).then(x => x[0].n)
const claim = (user = LEAD, v = '1.0') => as(user, 'select home_post_claim($1) j', [v]).then(x => x[0].j)
const read = r => db.query('select * from home_posts where review_id=$1 order by key', [r]).then(x => x.rows)
const URLOK = 'https://www.thewklyn.com/schedule/?bmode=view&idx=177'

test('줄 세우기: 검수자가 승인된 홈페이지 글과 그 사진으로만, 같은 글은 한 번만', async () => {
  const a = await ready()
  await assert.rejects(add(a.review, [a.row()], MAKER), code('42501'))
  assert.equal(await add(a.review, [a.row()]), 1)
  assert.equal(await add(a.review, [a.row()]), 0)
  const b = await ready('검수 대기'), c = await ready('승인', '릴스')
  await assert.rejects(add(b.review, [b.row()]), code('22023'))
  await assert.rejects(add(c.review, [c.row()]), code('22023'))
  const d = await ready()
  await assert.rejects(add(d.review, [d.row({ photos: [a.file] })]), code('22023'))
  await assert.rejects(add(d.review, [d.row({ photos: [] })]), code('22023'))
  for (const html of ['<script>1</script>', '<p onclick="a">', '<style>a</style>', '<a href="javascript:1">']) await assert.rejects(add(d.review, [d.row({ html })]), code('23514'))
  await assert.rejects(as(LEAD, 'update home_posts set status=$1', ['올림']), code('42501'))
})
test('꺼내기: 한 번에 하나 · 확장이 없으면 꺼내지 않고 켜진 것만 적음', async () => {
  const a = await ready()
  await add(a.review, [a.row(), a.row({ key: 'b', source: 'item' })])
  await assert.rejects(claim(MAKER), code('42501'))
  assert.equal(await claim(LEAD, ''), null)
  assert.ok((await one('select seen_at from home_runner')).seen_at)
  const got = await claim()
  assert.deepEqual([got.board, got.title, got.photos], ['schedule', '팝업', ['a.jpg']])
  assert.equal(await claim(), null)
})
test('올림: 주소를 팝업에 적고, 모두 올라가면 배포완료 · 일정표에는 공개한 것만', async () => {
  const a = await ready()
  await add(a.review, [a.row(), a.row({ key: 'js1', source: 'item' })])
  const first = await claim()
  assert.deepEqual((await as(null, 'select home_popup_feed() j', [], 'anon'))[0].j, [])
  await assert.rejects(as(LEAD, 'select home_post_done($1,$2)', [first.id, 'https://evil.com/?idx=1']), code('22023'))
  await as(LEAD, 'select home_post_done($1,$2,$3)', [first.id, URLOK, 'https://cdn.imweb.me/a.jpg'])
  assert.equal((await one('select status from content_reviews where id=$1', [a.review])).status, '승인')
  const second = await claim()
  await as(LEAD, 'select home_post_done($1,$2)', [second.id, URLOK + '8'])
  assert.deepEqual(await one('select status,posted_url from content_reviews where id=$1', [a.review]), { status: '게시함', posted_url: URLOK })
  assert.deepEqual((await one('select links from popups where id=$1', [a.popup])).links, { home: URLOK, js1: URLOK + '8' })
  assert.deepEqual((await as(null, 'select home_popup_feed() j', [], 'anon'))[0].j, [{ slug: 'a', region: '성수', title: '팝업', imweb_idx: 177, image_url: 'https://cdn.imweb.me/a.jpg' }])
})
test('못 올림: 저장 전이면 5분 뒤 세 번까지, 모르면 확인 필요로 멈추고 다시 올리지 않음', async () => {
  const a = await ready()
  await add(a.review, [a.row()])
  for (const want of ['승인', '승인', '실패']) {
    const g = await claim()
    await as(LEAD, 'select home_post_fail($1,$2,true)', [g.id, '로그인 풀림'])
    assert.equal((await read(a.review))[0].status, want)
    assert.equal(await claim(), null)
    await db.exec('update home_posts set publish_at=now()')
  }
  const id = (await read(a.review))[0].id
  await as(LEAD, "select home_post_set($1,'retry')", [id])
  await claim()
  await db.exec("update home_posts set claimed_at=now()-interval '11 minutes'")
  assert.equal(await claim(), null)
  assert.equal((await read(a.review))[0].status, '확인 필요')
  await as(LEAD, "select home_post_set($1,'url',$2)", [id, URLOK])
  assert.equal((await read(a.review))[0].status, '올림')
  await assert.rejects(as(LEAD, "select home_post_set($1,'cancel')", [id]), code('22023'))
})
