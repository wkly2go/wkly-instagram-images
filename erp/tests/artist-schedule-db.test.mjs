// 아티스트 일정 DB (20270102080000_artist_schedule). 지어낸 자료만 씀
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), MAKER = randomUUID(), STAFF = randomUUID()
const one = async (sql, p = []) => Object.values((await db.query(sql, p)).rows[0] ?? {})[0]
const as = async (role, id, fn) => { await db.exec(`select set_config('request.jwt.claim.sub','${id ?? ''}',false);set role ${role}`); try { return await fn() } finally { await db.exec('reset role') } }
const day = n => new Date(Date.now() + 9 * 3600_000 + n * 86400_000).toISOString().slice(0, 10)
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema cron;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function public.news_member() returns boolean language sql stable as $$select auth.uid()='${MAKER}'$$;
  create table news_events(id uuid primary key);grant usage on schema auth,public to authenticated,anon,service_role;
  create function private.db_calm()returns boolean language sql as $$select true$$;create function private.auto_week_call(text,text)returns bigint language sql as $$select 7::bigint$$;
  create table cron.made(name text,at text);create function cron.schedule(a text,b text,c text)returns bigint language sql as $$insert into cron.made values(a,b) returning 1::bigint$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  const sql = await readFile(new URL('../supabase/migrations/20270102080000_artist_schedule.sql', import.meta.url), 'utf8')
  await db.exec(sql); await db.exec(sql)
})
after(() => db.close())
const ev = (uid, n, more = {}) => ({ uid, who: '시험가수', kind: '아이돌', agency: '시험기획', sport: '', cat: '공연', title: uid, starts_on: day(n), ends_on: day(n), time: '', place: '', home: true, detail: '', url: 'https://example.com', ...more })
const put = (events, people = []) => as('service_role', null, () => one('select star_put($1,$2::jsonb,$3::jsonb)', ['kbo', JSON.stringify(events), JSON.stringify(people)]))
const row = uid => db.query('select * from star_events where uid=$1', [uid]).then(r => r.rows[0])

test('다시 모으면 같은 줄을 고치고, 바뀐 날과 빠진 일정을 적는다', async () => {
  assert.equal(await put([ev('a', 3), ev('b', 5), ev('c', 9)]), 3)
  const id = (await row('a')).id
  assert.equal((await row('a')).changed_at, null)
  await put([ev('a', 4), ev('c', 9)])
  assert.equal((await row('a')).id, id); assert.ok((await row('a')).changed_at); assert.ok((await row('b')).gone_at); assert.equal((await row('c')).gone_at, null)
  await put([ev('a', 4), ev('b', 5), ev('c', 9)])
  assert.equal((await row('b')).gone_at, null, '다시 나타나면 되살아남')
})
test('갑자기 비면 지우지 않고 까닭만 적는다', async () => {
  await put([])
  assert.equal(await one('select count(*)::int from star_events where gone_at is null'), 3)
  assert.match(await one("select note from star_sources where id='kbo'"), /갑자기/)
})
test('사람이 고친 인물은 다시 모아도 그대로', async () => {
  const p = { name: '시험가수', alt: 'TEST', kind: '아이돌', agency: '가', sport: '' }
  await put([ev('a', 4)], [p]); await put([ev('a', 4)], [{ ...p, agency: '나' }])
  const saved = (await db.query("select * from star_people where name='시험가수'")).rows[0]; assert.equal(saved.agency, '나')
  await as('authenticated', MAKER, () => db.query('select star_person_save($1)', [JSON.stringify({ ...saved, agency: '다', active: false })]))
  await put([ev('a', 4)], [{ ...p, agency: '라' }])
  assert.deepEqual((await db.query("select agency,active from star_people where name='시험가수'")).rows[0], { agency: '다', active: false })
  await assert.rejects(as('authenticated', MAKER, () => db.query('select star_person_save($1)', [JSON.stringify(p)])), /이미 있는/)
})
test('더하는 곳은 구독 캘린더만, 같은 주소는 한 번. 담당자가 아니면 읽지도 바꾸지도 못한다', async () => {
  const src = { name: '시험 팬 캘린더', url: 'https://example.com/a.ics', owner: '팬', kind: '아이돌', parser: 'yg' }
  const add = (who, s) => as('authenticated', who, () => db.query('select parser,enabled from star_source_save($1)', [JSON.stringify(s)]))
  assert.deepEqual((await add(MAKER, src)).rows, [{ parser: 'ics', enabled: true }])
  await assert.rejects(add(MAKER, src), /이미/); await assert.rejects(add(MAKER, { ...src, url: 'http://example.com/b.ics' })); await assert.rejects(add(STAFF, { ...src, url: 'https://example.com/c.ics' }), /담당자/)
  await add(MAKER, { id: 'lck', enabled: false })
  assert.equal(await as('authenticated', STAFF, () => one('select count(*)::int from star_events')), 0)
  assert.ok(await as('authenticated', MAKER, () => one('select count(*)::int from star_events')) > 0)
  for (const q of ['select star_take()', "select star_put('kbo','[]','[]')", 'update star_events set hidden=true']) await assert.rejects(as('authenticated', MAKER, () => db.query(q)), /permission denied/)
})
test('방금 본 곳은 다시 두드리지 않고, 꺼 둔 곳은 읽지 않는다', async () => {
  const take = () => as('service_role', null, () => db.query('select id from star_take()')).then(r => r.rows.map(x => x.id))
  const first = await take(); assert.ok(first.includes('kpopcal') && !first.includes('lck')); assert.deepEqual(await take(), [])
  assert.equal(await one('select private.star_tick()::int'), 7)
})
