// 인용 관리 표 (DB 20261226160000)
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), MEMBER = randomUUID(), OUT = randomUUID()
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema cron;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function public.is_active_member()returns boolean language sql stable as $$select auth.uid()='${MEMBER}'::uuid$$;
  create function private.db_calm()returns boolean language sql as $$select true$$;
  create function cron.schedule(text,text,text)returns bigint language sql as $$select 1::bigint$$;
  create table app_settings(key text primary key,value jsonb,updated_at timestamptz);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  grant usage on schema auth,public to authenticated,anon,service_role;`)
  const sql = await readFile(new URL('../supabase/migrations/20261226160000_citations.sql', import.meta.url), 'utf8')
  await db.exec(sql); await db.exec(sql) // 두 번 적용해도 그대로
})
after(() => db.close())
async function as(role, user, sql, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const add = (who, url) => as('authenticated', who, "insert into cite_mentions(url,media,title,abroad,how,status,seen_on) values($1,'매체','글',false,'링크','인용','2026-12-26')", [url])

test('팀원은 적고 고치지만 지우지 못하고, 밖에서는 아무것도 못 한다', async () => {
  await add(MEMBER, 'https://a.kr/1')
  await as('authenticated', MEMBER, "update cite_mentions set status='아님' where url='https://a.kr/1'")
  await assert.rejects(as('authenticated', MEMBER, 'delete from cite_mentions'), /permission/)
  await assert.rejects(as('authenticated', MEMBER, "update cite_mentions set alive=false"), /permission/)
  await assert.rejects(as('authenticated', MEMBER, "insert into cite_days values('2026-12-26','{}')"), /permission/)
  await assert.rejects(add(OUT, 'https://a.kr/2'), /row-level/)
  assert.equal((await as('authenticated', OUT, 'select * from cite_outlets')).length, 0)
  await assert.rejects(as('anon', null, 'select * from cite_mentions'), /permission/)
  assert.equal((await as('authenticated', MEMBER, 'select * from cite_outlets')).length, 13)
})
test('사람이 아니라고 한 곳은 서버가 다시 찾아도 그대로', async () => {
  const r = await as('service_role', null, "insert into cite_mentions(url,media,found_by) values('https://a.kr/1','a.kr','기사 검색') on conflict(url) do nothing returning id")
  assert.equal(r.length, 0)
  assert.equal((await db.query("select status s from cite_mentions where url='https://a.kr/1'")).rows[0].s, '아님')
})
test('설정은 정한 칸만, 우리 홈페이지 주소만', async () => {
  const set = (p, who = MEMBER) => as('authenticated', who, 'select cite_setup($1) v', [JSON.stringify(p)])
  await set({ name_en: 'The WKLY' })
  assert.deepEqual((await set({ scenes_ok: true }))[0].v, { name_en: 'The WKLY', scenes_ok: true })
  for (const bad of [{ other: 1 }, { name_en: 'x' }, { page_url: 'https://evil.com/' }, { scenes_ok: 'yes' }]) await assert.rejects(set(bad))
  await assert.rejects(set({ scenes_ok: false }, OUT), /팀원/)
  assert.equal((await as('authenticated', MEMBER, 'select cite_status() v'))[0].v.setup.name_en, 'The WKLY')
  assert.equal((await as('authenticated', OUT, 'select cite_status() v'))[0].v, null)
})
