// 보안 문서 — 승인 · 비밀번호 · 열린 시간 · 기기 · 기록을 서버가 지키는지
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

const db = new PGlite({ extensions: { pgcrypto } }), BOSS = randomUUID(), A = randomUUID(), B = randomUUID(), BOT = randomUUID(), PW = '시험용 열쇠말 12'
before(async () => {
  await db.exec(`create role authenticated;create role anon;create schema auth;create schema private;create schema storage;create schema extensions;create extension pgcrypto schema extensions;
  create function auth.jwt() returns jsonb language sql stable as $$select nullif(current_setting('request.jwt.claims',true),'')::jsonb$$;
  create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
  create table profiles(id uuid primary key,name text,role text,active boolean,is_agent boolean);
  insert into profiles values('${BOSS}','대표','admin',true,false),('${A}','가','member',true,false),('${B}','나','member',true,false),('${BOT}','비서','member',true,true);
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);
  create table storage.objects(bucket_id text,name text,metadata jsonb,version text default gen_random_uuid()::text,primary key(bucket_id,name));alter table storage.objects enable row level security;
  create function storage.operation() returns text language sql stable as $$select current_setting('storage.operation',true)$$;
  grant usage on schema auth,public,storage to authenticated,anon;grant select,insert,delete on storage.objects to authenticated;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  const sql = await readFile(new URL('../supabase/migrations/20270101150000_secure_docs.sql', import.meta.url), 'utf8')
  await db.exec(sql); await db.exec(sql)
})
after(() => db.close())
async function as(sub, q, args = [], { s = 'pc', role = 'authenticated', login = 9999, op = 'storage.object.get_authenticated' } = {}) {
  const claims = sub ? { sub, session_id: s, amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) - login }] } : {}
  await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify(claims)]); await db.query("select set_config('storage.operation',$1,false)", [op]); await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const call = async (who, fn, args = [], o) => Object.values((await as(who, `select ${fn}(${args.map((_, i) => '$' + (i + 1)).join()}) r`, args, o))[0] ?? { r: null })[0]
const no = (p, re = /./) => assert.rejects(p, e => e.code === '42501' && re.test(e.message))
const put = (who, name, o) => as(who, "insert into storage.objects(bucket_id,name,metadata) values('secure-files',$1,'{\"size\":7}')", [name], o)
const seen = async (who, o) => (await as(who, "select name from storage.objects where bucket_id='secure-files'", [], o)).length
const state = (who, o) => call(who, 'secure_docs_state', [], o)
const open = async (who, pw = PW, o) => { const r = await call(who, 'secure_docs_unlock', [pw], o); assert.ok(r == null || r === '', '결과를 돌려주면 안 됨'); return state(who, o) }
const set = async (next, now = null, o) => { const was = (await state(BOSS)).set_at; await new Promise(f => setTimeout(f, 3)); await call(BOSS, 'secure_docs_password', [next, now], o); return (await state(BOSS)).set_at !== was }
let doc

test('비밀번호는 관리자만 정하고, 글자 그대로 남지 않는다', async () => {
  await no(call(A, 'secure_docs_password', [PW]))
  await assert.rejects(call(BOSS, 'secure_docs_password', ['짧음']), /8자/)
  assert.equal((await open(BOSS, 'x')).left, 0)
  assert.ok(await set(PW))
  const all = (await db.query('select hash from private.secure_pass')).rows; assert.ok(all.length === 1 && /^\$2a\$10\$/.test(all[0].hash))
})
test('승인받지 않은 사람 · AI · 로그인 전은 비밀번호를 알아도 못 연다', async () => {
  for (const w of [A, BOT]) { assert.deepEqual(await call(w, 'secure_docs_state'), { allowed: false }); await no(open(w), /승인/) }
  await no(call(null, 'secure_docs_state', [], { role: 'anon' }))
  await no(call(A, 'secure_docs_allow', [A, true])); await assert.rejects(call(BOSS, 'secure_docs_allow', [BOT, true]), /승인할 수 없는/)
  assert.deepEqual((await db.query("select proname,prorettype::regtype::text t from pg_proc where proname in ('secure_docs_unlock','secure_docs_password') order by 1")).rows.map(r => r.t), ['void', 'void'])
  for (const t of ['docs', 'pass', 'people', 'log', 'unlock']) await no(as(BOSS, `select * from private.secure_${t}`))
  for (const f of ["secure_check('x')", 'secure_owner()', 'secure_fresh_login()']) await no(as(BOSS, `select private.${f}`))
})
test('관리자도 비밀번호를 넣어야 하고, 연 기기에서만 열린다', async () => {
  await no(call(BOSS, 'secure_docs_list'), /잠겨/); await no(put(BOSS, `${BOSS}/a.pdf`))
  const r = await open(BOSS); assert.ok(r.left > 1190 && r.left <= 1200)
  await no(call(BOSS, 'secure_docs_list', [], { s: '휴대폰' }), /잠겨/)
  await no(put(BOSS, `${A}/a.pdf`))
  await put(BOSS, `${BOSS}/a.pdf`); doc = await call(BOSS, 'secure_doc_add', [`${BOSS}/a.pdf`, '계약서', '', '공통', 'a.pdf', 'application/pdf'])
  const list = await call(BOSS, 'secure_docs_list'); assert.ok(list.length === 1 && list[0].file_size === 7 && !('file_path' in list[0]))
})
test('파일은 기록을 남긴 그 사람 · 그 기기만 받는다', async () => {
  assert.equal(await seen(BOSS), 0)
  await call(BOSS, 'secure_docs_allow', [A, true]); await no(call(A, 'secure_doc_get', [doc, '보기'])); await open(A)
  assert.equal(await call(A, 'secure_doc_get', [doc, '보기']), `${BOSS}/a.pdf`)
  assert.equal(await seen(A), 1); assert.equal(await seen(BOSS), 0); assert.equal(await seen(A, { s: '휴대폰' }), 0); assert.equal(await seen(B), 0)
  await db.exec("update private.secure_log set at=at-interval '6 minutes'"); assert.equal(await seen(A), 0)
  const log = await call(BOSS, 'secure_docs_log'); assert.ok(log.some(l => l.user_id === A && l.what === '보기' && l.title === '계약서')); await no(call(A, 'secure_docs_log'))
})
test('남이 올린 문서는 지우거나 고치지 못하고, 파일이 남아 있으면 줄만 지워지지 않는다', async () => {
  await no(call(A, 'secure_doc_get', [doc, '지우기'])); await no(call(A, 'secure_doc_edit', [doc, 'x', '', '공통'])); await no(call(A, 'secure_doc_remove', [doc]))
  await call(A, 'secure_doc_get', [doc, '보기']); assert.equal((await as(A, "delete from storage.objects where bucket_id='secure-files' returning 1")).length, 0)
  await assert.rejects(call(BOSS, 'secure_doc_remove', [doc]), /지우지 못했습니다/)
})
test('승인을 거두면 열려 있어도 바로 막힌다', async () => {
  await call(A, 'secure_doc_get', [doc, '보기']); await call(BOSS, 'secure_docs_allow', [A, false])
  await no(call(A, 'secure_docs_list')); assert.equal(await seen(A), 0)
  await call(BOSS, 'secure_docs_allow', [A, true]); await no(call(A, 'secure_docs_list'), /잠겨/)
})
test('다섯 번 틀리면 맞는 비밀번호도 15분 동안 받지 않는다', async () => {
  for (let i = 0; i < 4; i++) { const r = await open(A, '아님'); assert.ok(!r.left && !r.wait) }
  const r = await open(A, '아님'); assert.ok(r.wait > 890); assert.equal((await open(A)).left, 0)
  await db.exec("update private.secure_fail set wait_until=now()-interval '1 second'"); assert.ok((await open(A)).left > 0)
})
test('시간이 지나거나 잠그면 닫힌다', async () => {
  await db.exec(`update private.secure_unlock set until=now() where user_id='${A}'`); await no(call(A, 'secure_docs_list'), /잠겨/)
  await open(A); await call(A, 'secure_docs_lock'); await no(call(A, 'secure_docs_list'), /잠겨/)
})
test('바꾸기: 지금 비밀번호나 방금 한 로그인이 있어야 하고, 바꾸면 모두 잠긴다', async () => {
  await no(set('새 열쇠말 12345'), /다시 로그인/); assert.ok(!await set('새 열쇠말 12345', '아님'))
  await open(A); assert.ok(await set('새 열쇠말 12345', PW))
  await no(call(A, 'secure_docs_list'), /잠겨/); assert.equal((await open(A)).left, 0)
  assert.ok(await set(PW, null, { login: 60 }))
})
test('지우기: 기록 → 파일 → 줄', async () => {
  await open(BOSS); await call(BOSS, 'secure_doc_get', [doc, '지우기'])
  assert.equal((await as(BOSS, "delete from storage.objects where bucket_id='secure-files' returning 1")).length, 1)
  await call(BOSS, 'secure_doc_remove', [doc]); assert.deepEqual(await call(BOSS, 'secure_docs_list'), [])
})
test('주소 만들기 · 복사 · S3 · 이어 올리기는 연 사람도 못 하고, 등록한 자리에는 다시 올리지 못한다', async () => {
  await open(A); await put(A, `${A}/b.pdf`); const id = await call(A, 'secure_doc_add', [`${A}/b.pdf`, '나', '', '공통', 'b.pdf', ''])
  await call(A, 'secure_doc_get', [id, '보기']); assert.equal(await seen(A), 1)
  for (const op of ['storage.object.sign', 'object.sign_many', 'storage.object.copy', 'storage.s3.object.get', 'storage.s3.upload.part_copy']) assert.equal(await seen(A, { op }), 0, op)
  for (const op of ['storage.object.sign_upload_url', 'storage.tus.upload.create', 'storage.s3.object.put', 'storage.object.copy']) await no(put(A, `${A}/c.pdf`, { op }))
  await call(A, 'secure_doc_get', [id, '지우기']); await as(A, "delete from storage.objects where name like '%b.pdf'"); await no(put(A, `${A}/b.pdf`))
  await call(A, 'secure_doc_remove', [id])
})
test('등록한 뒤에 파일이 바뀌면 열지 않는다', async () => {
  await put(A, `${A}/d.pdf`); const id = await call(A, 'secure_doc_add', [`${A}/d.pdf`, '다', '', '공통', 'd.pdf', ''])
  await db.exec("update storage.objects set version='다른 판' where name like '%d.pdf'")
  await assert.rejects(call(BOSS, 'secure_doc_get', [id, '보기']).catch(async e => { if (/잠겨/.test(e.message)) { await open(BOSS); return call(BOSS, 'secure_doc_get', [id, '보기']) } throw e }), /파일이 바뀌어/)
})
test('등록하지 못한 내 파일은 시간이 지나도 치울 수 있고, 그만둔 사람의 승인은 지워진다', async () => {
  await put(A, `${A}/e.pdf`); await db.exec('delete from private.secure_unlock')
  assert.equal((await as(A, "delete from storage.objects where name like '%e.pdf' returning 1", [], { op: 'storage.object.delete_many' })).length, 1)
  await db.exec(`update profiles set active=false where id='${A}';update profiles set active=true where id='${A}'`); assert.deepEqual(await state(A), { allowed: false })
})
test('기록은 이어서 더 볼 수 있다', async () => {
  await open(BOSS); await db.exec(`insert into private.secure_log(user_id,what) select '${BOSS}','잠금 풂' from generate_series(1,250)`)
  const a = await call(BOSS, 'secure_docs_log'), b = await call(BOSS, 'secure_docs_log', [a.at(-1).id]); assert.ok(a.length === 200 && b.length > 50 && b[0].id < a.at(-1).id)
})
