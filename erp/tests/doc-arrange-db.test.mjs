// 자료실 묶음의 권한 — 관리자만 바꾸고, 관리자만 보는 자료뿐인 묶음은 이름도 팀원에게 안 보인다
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), ADMIN = randomUUID(), A = randomUUID(), OPEN = randomUUID(), SECRET = randomUUID(), G1 = randomUUID(), G2 = randomUUID()
before(async () => {
  await db.exec(`create role authenticated;create role anon;create schema auth;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean);insert into profiles values('${ADMIN}','admin',true),('${A}','member',true);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create table company_docs(id uuid primary key,title text,admin_only boolean,created_by uuid,updated_at timestamptz);
  insert into company_docs values('${OPEN}','공개',false,'${A}'),('${SECRET}','비공개',true,'${ADMIN}');
  alter table company_docs enable row level security;
  create policy r on company_docs for select to authenticated using(public.is_active_member() and (not admin_only or public.is_admin()));
  create policy u on company_docs for update to authenticated using(public.is_admin() or created_by=auth.uid());
  grant usage on schema auth,public to authenticated,anon;grant select,update on company_docs to authenticated;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  const sql = await readFile(new URL('../supabase/migrations/20261231120000_company_doc_groups.sql', import.meta.url), 'utf8')
  await db.exec(sql); await db.exec(sql) // 두 번 돌려도 같아야 함
})
after(() => db.close())
test('사업계획서 묶음: 탭에 지어 둔 이름을 이어 쓰고, 두 번 돌려도 하나 · 나중에 바꾼 이름을 덮지 않는다', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20270101140000_company_plans_group.sql', import.meta.url), 'utf8')
  const q = "select name,sort from company_doc_groups where tab='docs' and auto='사업계획서'"
  await db.exec("update company_doc_groups set name='내년 계획' where tab='plans' and auto='PDF'"); await db.exec(sql)
  assert.deepEqual((await db.query(q)).rows, [{ name: '내년 계획', sort: 5 }])
  await db.exec("update company_doc_groups set name='바꾼 이름',sort=1 where tab='docs' and auto='사업계획서'"); await db.exec(sql)
  assert.deepEqual((await db.query(q)).rows, [{ name: '바꾼 이름', sort: 1 }])
})
test('양식 탭은 묶음을 따로 가지고 관리자만 바꾼다', async () => {
  const G = randomUUID()
  await arrange(ADMIN, 'forms', [{ id: G, name: '계약서 양식', sort: 1 }], [], [])
  assert.deepEqual((await as(ADMIN, "select name from company_doc_groups where tab='forms' order by sort,name")).map(x => x.name).sort(), ['PDF', '계약서 양식', '문서 파일'])
  await assert.rejects(arrange(A, 'forms', [], [], []), e => e.code === '42501')
  await assert.rejects(arrange(ADMIN, 'x', [], [], []), /모르는 탭/)
})
async function as(user, q, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']); await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const arrange = (user, tab, groups, removed, docs, role) => as(user, 'select company_docs_arrange($1,$2::jsonb,$3::uuid[],$4::jsonb)', [tab, JSON.stringify(groups), removed, JSON.stringify(docs)], role)

test('관리자가 묶음을 만들고 자료를 옮기고 이름을 바꾼다', async () => {
  const pdf = (await as(ADMIN, "select id from company_doc_groups where tab='docs' and auto='PDF'"))[0].id
  await arrange(ADMIN, 'docs', [{ id: G1, name: ' 기획 ', sort: 1 }, { id: G2, name: '비밀', sort: 2 }, { id: pdf, name: '보고서', sort: 3 }], [], [{ id: OPEN, group_id: G1, group_sort: 1, title: '새 이름' }, { id: SECRET, group_id: G2, group_sort: 1 }])
  assert.deepEqual(await as(ADMIN, 'select title,group_id from company_docs order by admin_only'), [{ title: '새 이름', group_id: G1 }, { title: '비공개', group_id: G2 }])
  const names = (await as(A, "select name from company_doc_groups where tab='docs' order by sort")).map(x => x.name)
  assert.ok(names.includes('기획') && names.includes('보고서') && !names.includes('비밀'), names.join())
})
test('팀원과 로그인하지 않은 사람은 바꾸지 못한다', async () => {
  await assert.rejects(arrange(A, 'docs', [{ id: G1, name: 'x', sort: 1 }], [], []), e => e.code === '42501')
  await assert.rejects(arrange(null, 'docs', [], [], [], 'anon'), e => e.code === '42501')
  assert.equal((await as(A, 'update company_doc_groups set name=$1 returning id', ['x'])).length, 0)
  await assert.rejects(as(null, 'select * from company_doc_groups', [], 'anon'), e => e.code === '42501')
})
test('지우면 자료는 남고, 기본 묶음과 다른 탭의 묶음은 지워지지 않는다', async () => {
  const pdf = (await as(ADMIN, "select id from company_doc_groups where tab='docs' and auto='PDF'"))[0].id
  await arrange(ADMIN, 'plans', [], [G1], [])
  await arrange(ADMIN, 'docs', [], [G2, pdf], [])
  assert.equal((await as(ADMIN, 'select 1 from company_doc_groups where id=any($1::uuid[])', [[G1, pdf]])).length, 2)
  assert.deepEqual(await as(ADMIN, 'select group_id from company_docs where id=$1', [SECRET]), [{ group_id: null }])
})
test('지운 폴더를 같은 번호로 되돌리고, 팀원은 자기 자료의 이름과 폴더만 바꾼다', async () => {
  const G = randomUUID()
  await arrange(ADMIN, 'docs', [{ id: G, name: '제출용', sort: 1 }], [], [{ id: OPEN, group_id: G, group_sort: 1 }])
  await arrange(ADMIN, 'docs', [], [G], [{ id: OPEN, group_id: null, group_sort: null }])
  await arrange(ADMIN, 'docs', [{ id: G, name: '제출용', sort: 1 }], [], [{ id: OPEN, group_id: G, group_sort: 1 }])
  assert.deepEqual(await as(ADMIN, 'select group_id from company_docs where id=$1', [OPEN]), [{ group_id: G }])
  assert.equal((await as(A, 'update company_docs set group_id=null,title=$2 where id=$1 returning id', [OPEN, '내 것'])).length, 1)
  assert.equal((await as(A, 'update company_docs set title=$2 where id=$1 returning id', [SECRET, 'x'])).length, 0)
})
