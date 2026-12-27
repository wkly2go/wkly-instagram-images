// 회사 자료 공유 링크의 권한 — 로그인 없는 사람은 표도 함수도 못 쓰고, 관리자 전용 · 끈 · 지난 링크는 열리지 않는다
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ADMIN = randomUUID(), A = randomUUID(), B = randomUUID(), OUT = randomUUID(), DOC = randomUUID(), SECRET = randomUUID(), WEB = randomUUID()
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,role text,active boolean);
  insert into profiles values('${ADMIN}','admin',true),('${A}','member',true),('${B}','member',true),('${OUT}','member',false);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function public.is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create table company_docs(id uuid primary key,title text,company text,file_name text,file_size bigint,mime text,file_path text,admin_only boolean);
  insert into company_docs values('${DOC}','포트폴리오','더위클리','a.pdf',10,'application/pdf','team/x.pdf',false),('${SECRET}','계약','더위클리','b.pdf',10,'application/pdf','admin/y.pdf',true);
  alter table company_docs enable row level security;
  create policy d on company_docs for select to authenticated using(public.is_active_member() and (not admin_only or public.is_admin()));
  grant usage on schema auth,public to authenticated,anon,service_role;grant select on company_docs to authenticated;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  const sql = await readFile(new URL('../supabase/migrations/20261227010000_company_doc_shares.sql', import.meta.url), 'utf8')
  await db.exec(sql)
  await db.exec(sql) // 두 번 돌려도 같아야 함
  await db.exec(`update company_docs set title='포트폴리오 (누끼)' where id='${DOC}';insert into company_docs values('${WEB}','포트폴리오 (누끼, 효과)','더위클리','a.web.zip',20,'application/zip','team/w.web.zip',false)`)
  const pair = await readFile(new URL('../supabase/migrations/20261227050000_company_doc_pair.sql', import.meta.url), 'utf8')
  await db.exec(pair); await db.exec(pair)
})
after(() => db.close())
async function as(user, q, args = [], role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const token = () => randomBytes(32).toString('hex'), hash = t => createHash('sha256').update(t).digest('hex')
const make = async (user, doc = DOC, days = 30) => { const t = token(); const [r] = await as(user, `insert into company_doc_shares(doc_id,token_hash,expires_at) values($1,$2,now()+$3*interval '1 day') returning id,created_by`, [doc, hash(t), days]); return { t, ...r } }
const open = async t => (await as(null, 'select company_doc_share_open($1) r', [t], 'service_role'))[0].r

test('만들기 · 열기 · 열어 본 수', async () => {
  const s = await make(A)
  assert.equal(s.created_by, A)
  assert.equal((await open(s.t)).file_path, 'team/x.pdf')
  await open(s.t)
  assert.equal((await as(B, 'select views from company_doc_shares where id=$1', [s.id]))[0].views, 2)
  assert.equal(await open(token()), null)
  assert.equal(await open("' or 1=1"), null)
})
test('관리자 전용 자료는 관리자도 링크를 못 만들고, 나중에 바뀌어도 닫힌다', async () => {
  await assert.rejects(make(ADMIN, SECRET), e => e.code === '42501')
  const s = await make(A)
  await db.exec(`update company_docs set admin_only=true where id='${DOC}'`)
  assert.equal(await open(s.t), null)
  await db.exec(`update company_docs set admin_only=false where id='${DOC}'`)
})
test('끄기는 만든 사람과 관리자만 · 다시 켜기와 기한 늘리기는 없음', async () => {
  const s = await make(A), off = u => as(u, 'update company_doc_shares set revoked_at=now() where id=$1 returning id', [s.id])
  assert.equal((await off(B)).length, 0)
  assert.equal((await off(ADMIN)).length, 1)
  assert.equal(await open(s.t), null)
  assert.equal((await as(A, 'update company_doc_shares set revoked_at=null where id=$1 returning id', [s.id])).length, 0)
  await assert.rejects(as(A, "update company_doc_shares set expires_at=now()+interval '80 days' where id=$1", [s.id]), e => e.code === '42501')
  await assert.rejects(make(A, DOC, 400), e => e.code === '23514')
})
test('기한이 지나면 열리지 않음', async () => {
  const s = await make(A)
  await db.exec(`update company_doc_shares set created_at=now()-interval '40 days',expires_at=now()-interval '1 day' where id='${s.id}'`)
  assert.equal(await open(s.t), null)
})
test('로그인 없는 사람 · 나간 사람 · 팀원은 토큰 여는 함수를 직접 못 부름', async () => {
  await assert.rejects(as(null, 'select * from company_doc_shares', [], 'anon'), e => e.code === '42501')
  for (const [u, r] of [[null, 'anon'], [A, 'authenticated']]) await assert.rejects(as(u, 'select company_doc_share_open($1)', [token()], r), e => e.code === '42501')
  await assert.rejects(make(OUT), e => e.code === '42501')
  assert.equal((await as(OUT, 'select id from company_doc_shares')).length, 0)
})
test('효과 버전의 링크는 화면은 효과 버전, 내려받기는 짝 PDF. 짝이 관리자 전용이 되면 주지 않음', async () => {
  const [w] = await as(A, 'select title,pdf_doc_id from company_docs where id=$1', [WEB])
  assert.deepEqual(w, { title: '포트폴리오 (누끼)', pdf_doc_id: DOC })
  const s = await make(A, WEB), r = await open(s.t)
  assert.deepEqual([r.file_path, r.download_path, r.download_name], ['team/w.web.zip', 'team/x.pdf', 'a.pdf'])
  await db.exec(`update company_docs set admin_only=true where id='${DOC}'`)
  assert.equal((await open(s.t)).download_path, 'team/w.web.zip')
  await db.exec(`update company_docs set admin_only=false where id='${DOC}'`)
  await assert.rejects(db.exec(`update company_docs set pdf_doc_id='${WEB}' where id='${DOC}'`), e => e.code === '23514')
})
