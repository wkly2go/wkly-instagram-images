// 도면을 지우면 그 도면의 핀만 함께 지워지고(다른 사람이 놓은 핀 포함) 사진은 남는다 · 지우기는 올린 사람과 관리자만
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [ADMIN, A, B, P, P2] = Array.from({ length: 5 }, () => randomUUID())
const file = n => readFile(new URL(`../supabase/migrations/${n}`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean);
  insert into profiles values('${ADMIN}','admin',true),('${A}','member',true),('${B}','member',true);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create table projects(id uuid primary key);insert into projects values('${P}'),('${P2}');
  create table site_survey_items(id uuid primary key);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  await db.exec(await file('0087_site_photos_plans.sql'))
  await db.exec(await file('20261222121000_drawing_pins.sql'))
  const sql = await file('20261227074500_drawing_pin_photos.sql')
  await db.exec(sql)
  await db.exec(sql)
  await db.exec('grant usage on schema auth,public to authenticated;grant all on all tables in schema public to authenticated')
})
after(() => db.close())
async function as(user, q, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user])
  await db.exec('set role authenticated')
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const plan = async (user, path, project = P) => (await as(user, 'insert into site_plans(project_id,path) values($1,$2) returning id', [project, path]))[0].id
const pin = async (user, path, project = P) => (await as(user, "insert into drawing_pins(project_id,file_key,x,y,kind,note) values($1,$2,.5,.5,'하자','금') returning id", [project, path]))[0].id
const has = async id => (await db.query('select 1 from drawing_pins where id=$1', [id])).rows.length === 1

test('도면을 지우면 그 핀만 정리되고 사진은 남는다', async () => {
  const id = await plan(A, 'a.jpg'), other = await pin(A, 'b.jpg'), far = await pin(A, 'a.jpg', P2), mine = await pin(B, 'a.jpg')
  const [shot] = await as(B, "insert into site_photos(project_id,path,plan_id,pin_id) values($1,'s.jpg',$2,$3) returning id", [P, id, mine])
  assert.equal((await as(B, 'delete from site_plans where id=$1 returning id', [id])).length, 0)
  assert.ok(await has(mine))
  assert.equal((await as(A, 'delete from site_plans where id=$1 returning id', [id])).length, 1)
  assert.equal(await has(mine), false)
  assert.ok(await has(other) && await has(far))
  assert.deepEqual((await as(B, 'select plan_id,pin_id from site_photos where id=$1', [shot.id]))[0], { plan_id: null, pin_id: null })
})
test('같은 그림을 쓰는 도면이 남아 있으면 핀을 그대로 · 관리자는 남의 도면도 지움', async () => {
  const one = await plan(A, 'c.jpg'), two = await plan(B, 'c.jpg'), p = await pin(B, 'c.jpg')
  await as(ADMIN, 'delete from site_plans where id=$1', [one])
  assert.ok(await has(p))
  await as(ADMIN, 'delete from site_plans where id=$1', [two])
  assert.equal(await has(p), false)
})
test('프로젝트를 지워도 막히지 않는다', async () => {
  await plan(A, 'd.jpg', P2); await pin(A, 'd.jpg', P2)
  await db.query('delete from projects where id=$1', [P2])
  assert.equal((await db.query('select 1 from drawing_pins where project_id=$1', [P2])).rows.length, 0)
})
