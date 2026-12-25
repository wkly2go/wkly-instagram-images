// 외부 연결 표 · 금고 (DB 20261225100000)
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ADMIN = randomUUID(), MEMBER = randomUUID(), URL_ = 'https://mcp.site.com/mcp'
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema vault;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean);insert into profiles values('${ADMIN}','admin',true),('${MEMBER}','member',true);
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create table vault.secrets(id uuid primary key default gen_random_uuid(),name text,secret text);
  create view vault.decrypted_secrets as select name,secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(s text,n text,d text)returns uuid language sql as $$insert into vault.secrets(name,secret)values(n,s)returning id$$;
  create function vault.update_secret(i uuid,s text)returns void language sql as $$update vault.secrets set secret=s where id=i$$;
  grant usage on schema auth,public to authenticated,anon,service_role;`)
  await db.exec(await readFile(new URL('../supabase/migrations/20261225110000_connect_hub.sql', import.meta.url), 'utf8'))
})
after(() => db.close())
async function as(role, user, sql, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(sql, args)).rows } finally { await db.exec('reset role') }
}
const save = (secret, tools, error = null) => as('service_role', null, 'select connect_save($1,$2,$3,$4,$5,$6) id', [URL_, '사이트', ADMIN, secret, JSON.stringify(tools), error])

test('다시 연결해도 한 줄, 못 확인하면 앞의 기능 목록을 지우지 않는다', async () => {
  const [{ id }] = await save('t1', [{ name: 'a' }])
  assert.equal((await save('t2', [], '확인하지 못했습니다.'))[0].id, id)
  const [row] = await as('authenticated', ADMIN, 'select * from connections')
  assert.deepEqual([row.tools.length, row.error], [1, '확인하지 못했습니다.'])
  assert.equal((await as('service_role', null, 'select connect_secret_get($1) s', [id]))[0].s.secret, 't2')
  assert.equal((await db.query('select 1 from vault.secrets')).rows.length, 1)
})
test('팀원에게는 안 보이고, 열쇠와 저장은 관리자도 직접 못 한다', async () => {
  assert.equal((await as('authenticated', MEMBER, 'select * from connections')).length, 0)
  for (const q of ["select connect_secret_get(gen_random_uuid())", "select connect_flow_take('x')", "select connect_remove(gen_random_uuid())", "delete from connections"])
    for (const r of ['authenticated', 'anon']) await assert.rejects(as(r, ADMIN, q), /permission denied/)
})
test('로그인 표시는 한 번만, 15분 안에만', async () => {
  const take = async s => (await as('service_role', null, 'select connect_flow_take($1) f', [s]))[0].f
  await as('service_role', null, "select connect_flow_put('s1','{\"n\":1}')")
  assert.deepEqual([await take('s1'), await take('s1')], [{ n: 1 }, null])
  await as('service_role', null, "select connect_flow_put('s2','{}')")
  await db.exec("update private.connect_flows set created_at = now() - interval '16 minutes'")
  assert.equal(await take('s2'), null)
})
test('끊으면 금고에서도 지운다', async () => {
  const [{ id }] = await save('t3', [])
  await as('service_role', null, 'select connect_remove($1)', [id])
  assert.equal((await db.query('select 1 from vault.secrets union all select 1 from connections')).rows.length, 0)
})
