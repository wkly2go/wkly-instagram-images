// 광고에 써도 되는 사진 목록 (2026-12-25)
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { PHOTO_SOURCES } from '../supabase/functions/ad-creative-week/rules.ts'

const db = new PGlite(), ADMIN = randomUUID(), MEMBER = randomUUID(), GONE = randomUUID()
const sql = readFileSync(new URL('../supabase/migrations/20261225233000_ad_photos.sql', import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,active boolean,admin boolean);insert into profiles values('${ADMIN}',true,true),('${MEMBER}',true,false),('${GONE}',false,false);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and admin)$$;
  grant usage on schema auth,public to authenticated,anon,service_role;`)
  await db.exec(sql)
  await db.exec(sql) // 두 번 실행해도 같음
})
after(() => db.close())
async function as(user, q, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const add = (user, x = {}) => { const p = { title: '공간', source: '대관 공간', origin: 'https://www.thewklyn.com/space', image_url: `https://example.com/${randomUUID()}.jpg`, width: 1200, height: 628, ...x }, k = Object.keys(p); return as(user, `insert into ad_photos(${k}) values(${k.map((_, i) => '$' + (i + 1))}) returning *`, Object.values(p)) }

test('팀원은 보기만, 올리고 고치는 것은 관리자만, 지우는 길은 없다', async () => {
  const [row] = await add(ADMIN)
  assert.equal(row.created_by, ADMIN)
  assert.equal((await as(MEMBER, 'select * from ad_photos')).length, 1)
  assert.equal((await as(GONE, 'select * from ad_photos')).length, 0)
  await assert.rejects(as(null, 'select * from ad_photos', [], 'anon'), e => e.code === '42501')
  await assert.rejects(add(MEMBER), e => e.code === '42501')
  assert.equal((await as(MEMBER, 'update ad_photos set active=false returning id')).length, 0)
  assert.equal((await as(ADMIN, 'update ad_photos set active=false returning id')).length, 1)
  await assert.rejects(as(ADMIN, 'delete from ad_photos'), e => e.code === '42501')
  await assert.rejects(as(ADMIN, "update ad_photos set image_url='https://example.com/x.jpg'"), e => e.code === '42501')
})
test('출처는 두 가지뿐이고 주소와 크기가 있어야 한다', async () => {
  for (const source of PHOTO_SOURCES) await add(ADMIN, { source })
  for (const x of [{ source: '팝업 취재' }, { origin: '' }, { image_url: 'http://example.com/a.jpg' }, { width: 100 }]) await assert.rejects(add(ADMIN, x), e => e.code === '23514')
})
