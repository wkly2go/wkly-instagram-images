// 사업계획서 폴더 — 팀원에게 잠기는지, 신청 · 승인 · 1회용 비밀번호 · 열린 기기 · 기록을 서버가 지키는지
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

const db = new PGlite({ extensions: { pgcrypto } })
const [BOSS, A, B, BOT, PLAN, PDF, D1, D2, WEB, PAIR, OPEN] = Array.from({ length: 11 }, () => randomUUID())
const read = f => readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;create schema auth;create schema private;create schema storage;create schema extensions;create extension pgcrypto schema extensions;
  create function auth.jwt() returns jsonb language sql stable as $$select nullif(current_setting('request.jwt.claims',true),'')::jsonb$$;
  create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
  create table profiles(id uuid primary key,name text,role text,active boolean,is_agent boolean);
  insert into profiles values('${BOSS}','대표','admin',true,false),('${A}','가','member',true,false),('${B}','나','member',true,false),('${BOT}','비서','member',true,true);
  create function is_admin() returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create function is_active_member() returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create table notifications(id bigint generated always as identity,user_id uuid,kind text,title text,body text,link text);
  create table company_doc_groups(id uuid primary key,tab text,auto text,name text,sort int);
  insert into company_doc_groups values('${PLAN}','docs','사업계획서','올해 계획',1),('${PDF}','docs','PDF','기획서',2);
  create table company_docs(id uuid primary key default gen_random_uuid(),kind text default '자료',category text default '',title text,file_path text,admin_only boolean,created_by uuid,pdf_doc_id uuid references company_docs(id) on delete set null,group_id uuid references company_doc_groups(id),group_sort int);
  insert into company_docs(id,title,category,file_path,admin_only,created_by,group_id) values('${D1}','잠긴 하나','사업계획서','admin/1.pdf',true,'${BOSS}',null),('${D2}','잠긴 둘','사업계획서','admin/2.pdf',true,'${BOSS}',null),
    ('${PAIR}','짝','기획서','team/w.pdf',false,'${A}',null),('${OPEN}','모두 보는 계획','사업계획서','team/o.pdf',false,'${A}',null);
  insert into company_docs(id,title,category,file_path,admin_only,created_by,group_id,pdf_doc_id) values('${WEB}','효과 버전','기획서','team/w.web.zip',false,'${A}','${PLAN}','${PAIR}');
  alter table company_docs enable row level security;
  create policy r on company_docs for select to authenticated using(is_active_member() and (not admin_only or is_admin()));
  create policy i on company_docs for insert to authenticated with check(is_active_member() and (not admin_only or is_admin()));
  create policy u on company_docs for update to authenticated using(is_admin() or created_by=auth.uid()) with check(not admin_only or is_admin());
  create table company_doc_shares(id uuid primary key default gen_random_uuid(),doc_id uuid,revoked_at timestamptz);alter table company_doc_shares enable row level security;
  create policy i on company_doc_shares for insert to authenticated with check(true);insert into company_doc_shares(doc_id) values('${WEB}'),('${OPEN}');
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);
  create table storage.objects(bucket_id text,name text,metadata jsonb,version text,created_at timestamptz default now(),primary key(bucket_id,name));alter table storage.objects enable row level security;
  create policy c on storage.objects for select to authenticated using(bucket_id='company-files' and (name like 'team/%' or is_admin()));
  insert into storage.objects(bucket_id,name) select 'company-files',file_path from company_docs;
  create function storage.operation() returns text language sql stable as $$select current_setting('storage.operation',true)$$;
  grant usage on schema auth,public,storage,private to authenticated,anon;grant select,insert,delete on storage.objects to authenticated;grant all on company_docs,company_doc_shares to authenticated;grant select on company_doc_groups to authenticated;
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create function private.mail_reply_owner(text) returns uuid language sql as 'select null::uuid';`)
  await db.exec(await read('20270101160000_secure_docs.sql'))
  const sql = await read('20270102010000_plan_folder_lock.sql')
  await db.exec(sql); await db.exec(sql)
})
after(() => db.close())
async function as(sub, q, args = [], { s = 'pc', role = 'authenticated', op = 'storage.object.get_authenticated' } = {}) {
  await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify(sub ? { sub, session_id: s } : {})]); await db.query("select set_config('storage.operation',$1,false)", [op]); await db.exec('set role ' + role)
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const call = async (who, fn, args = [], o) => Object.values((await as(who, `select ${fn}(${args.map((_, i) => '$' + (i + 1)).join()}) r`, args, o))[0] ?? { r: null })[0]
const no = (p, re = /./) => assert.rejects(p, e => e.code === '42501' && re.test(e.message))
const titles = async who => (await as(who, 'select title from company_docs order by title')).map(r => r.title)
const files = async (who, bucket, o) => (await as(who, 'select name from storage.objects where bucket_id=$1 order by name', [bucket], o)).map(r => r.name)
const state = (who, o) => call(who, 'planbox_state', [], o)
const open = async (who, code, o) => { const r = await call(who, 'planbox_open', [code], o); assert.ok(r == null || r === '', '결과를 돌려주면 안 됨'); return state(who, o) }
const draw = async (doc, src, n = 2) => { const dir = randomUUID(); for (let i = 1; i <= n; i++) await as(BOSS, "insert into storage.objects(bucket_id,name) values('secure-files',$1)", [`pages/${dir}/${i}.jpg`]); await call(BOSS, 'planbox_pages_save', [doc, src, dir, n, 0.56]); return dir }
let ask, code, dir1

test('폴더에 든 자료와 짝 PDF 는 팀원에게 표로도 파일로도 보이지 않고, 관리자는 비밀번호 없이 모두 본다', async () => {
  assert.deepEqual(await titles(A), ['모두 보는 계획']); assert.equal((await titles(BOSS)).length, 5)
  assert.deepEqual(await files(A, 'company-files'), ['team/o.pdf']); assert.equal((await files(BOSS, 'company-files')).length, 5)
  // 올린 사람이라도 고치거나 폴더에 넣지 못한다
  assert.equal((await as(A, `update company_docs set title='x' where id='${WEB}' returning 1`)).length, 0)
  await no(as(A, `update company_docs set group_id='${PLAN}' where id='${OPEN}'`)); await no(as(A, `insert into company_docs(title,file_path,admin_only,created_by,group_id) values('새것','team/n.pdf',false,'${A}','${PLAN}')`))
})
test('잠긴 자료의 공유 링크는 꺼지고 새로 만들 수 없다', async () => {
  const s = (await db.query('select doc_id,revoked_at from company_doc_shares')).rows
  assert.ok(s.find(x => x.doc_id === WEB).revoked_at); assert.ok(!s.find(x => x.doc_id === OPEN).revoked_at)
  await no(as(BOSS, `insert into company_doc_shares(doc_id) values('${D1}')`))
  await as(BOSS, `update company_docs set group_id='${PLAN}' where id='${OPEN}'`); assert.ok((await db.query(`select revoked_at r from company_doc_shares where doc_id='${OPEN}'`)).rows[0].r); assert.deepEqual(await titles(A), [])
  await as(BOSS, `update company_docs set group_id=null where id='${OPEN}'`)
})
test('예전 보안 문서 함수는 없고, 표는 직접 읽지 못한다', async () => {
  assert.equal((await db.query("select 1 from pg_proc where proname ~ '^secure_docs?_'")).rows.length, 0)
  for (const t of ['planbox_asks', 'planbox_pages', 'secure_log']) await no(as(BOSS, `select * from private.${t}`))
  for (const f of ['planbox_live()', 'secure_owner()', "planbox_note_log('x')"]) await no(as(A, `select private.${f}`))
  await no(call(null, 'planbox_state', [], { role: 'anon' })); assert.deepEqual(await state(BOT), { allowed: false }); await no(call(BOT, 'planbox_ask', ['보기']))
})
test('신청은 한 번에 하나, 관리자에게 알림과 기다리는 줄이 생긴다', async () => {
  await assert.rejects(call(A, 'planbox_ask', ['  ']), /적어 주세요/); await call(A, 'planbox_ask', ['제휴 미팅 준비']); await assert.rejects(call(A, 'planbox_ask', ['또']), /이미 신청/)
  assert.equal((await state(BOSS)).waiting, 1); assert.equal((await state(A)).status, '대기')
  const n = (await db.query('select * from notifications')).rows; assert.ok(n.length === 1 && n[0].user_id === BOSS && n[0].link === '/company?plan=asks')
  for (const f of ['planbox_asks', 'planbox_log', 'planbox_pages', 'planbox_pages_stale']) await no(call(A, f))
  ask = (await call(BOSS, 'planbox_asks'))[0].id; await no(call(A, 'planbox_decide', [ask, true, [D1]])); await no(call(A, 'planbox_docs'), /잠겨/)
})
test('승인: 그림이 있는 잠긴 자료만, 번호는 관리자에게 한 번만 · 저장은 bcrypt · 알림에 번호 없음', async () => {
  await assert.rejects(call(BOSS, 'planbox_decide', [ask, true, []]), /골라/); await assert.rejects(call(BOSS, 'planbox_decide', [ask, true, [D1]]), /그림이 아직/); await assert.rejects(call(BOSS, 'planbox_decide', [ask, true, [OPEN]]), /그림이 아직/)
  await assert.rejects(call(BOSS, 'planbox_pages_save', [D1, 'admin/옛것.pdf', randomUUID(), 1, 1]), /파일이 바뀌/); await assert.rejects(call(BOSS, 'planbox_pages_save', [D1, 'admin/1.pdf', randomUUID(), 1, 1]), /다 올리지/)
  dir1 = await draw(D1, 'admin/1.pdf'); await draw(D2, 'admin/2.pdf'); await no(as(A, "insert into storage.objects(bucket_id,name) values('secure-files',$1)", [`pages/${randomUUID()}/1.jpg`]))
  code = await call(BOSS, 'planbox_decide', [ask, true, [D1]]); assert.match(code, /^\d{8}$/)
  const r = (await db.query('select * from private.planbox_asks')).rows[0]; assert.match(r.code_hash, /^\$2a\$/); assert.ok(!JSON.stringify((await db.query('select * from notifications')).rows).includes(code)); assert.ok(!JSON.stringify(await call(BOSS, 'planbox_asks')).includes(code.slice(0, 8)))
})
test('다섯 번 틀리면 맞는 번호도 15분 동안 받지 않고, 남의 번호로는 열리지 않는다', async () => {
  await assert.rejects(open(B, code), /없습니다/)
  for (let i = 0; i < 4; i++) { const s = await open(A, '00000000x'); assert.ok(!s.left && !s.wait && s.fails === i + 1) }
  assert.ok((await open(A, '1')).wait > 890); assert.equal((await open(A, code)).left, 0)
  await db.exec("update private.secure_fail set wait_until=now()-interval '1 second'")
})
test('맞으면 그 기기에서만 1시간, 같은 번호는 다시 쓸 수 없고 고른 자료만 보인다', async () => {
  const s = await open(A, `${code.slice(0, 4)} ${code.slice(4)}`); assert.ok(s.left > 3590 && s.left <= 3600)
  assert.equal((await state(A, { s: '휴대폰' })).left, 0); await assert.rejects(open(A, code, { s: '휴대폰' }), /없습니다/); await no(call(A, 'planbox_docs', [], { s: '휴대폰' }))
  assert.deepEqual((await call(A, 'planbox_docs')).map(d => [d.title, d.n]), [['잠긴 하나', 2]]); await no(call(A, 'planbox_view', [D2]), /승인받은/)
  assert.deepEqual(await titles(A), ['모두 보는 계획']) // 열려 있어도 원본은 그대로 잠김
})
test('그림은 보기 기록을 남긴 그 기기만 받고, 주소 만들기 · 복사 · S3 는 막힌다', async () => {
  assert.deepEqual(await files(A, 'secure-files'), []); assert.equal((await call(A, 'planbox_view', [D1])).dir, dir1)
  assert.equal((await files(A, 'secure-files')).length, 2); assert.equal((await files(A, 'secure-files', { s: '휴대폰' })).length, 0); assert.equal((await files(B, 'secure-files')).length, 0)
  for (const op of ['storage.object.sign', 'object.sign_many', 'storage.object.copy', 'storage.s3.object.get']) assert.equal((await files(A, 'secure-files', { op })).length, 0, op)
  assert.equal((await as(A, "delete from storage.objects where bucket_id='secure-files' returning 1")).length, 0)
  await call(A, 'planbox_note', ['캡처 키 누름', D1]); await call(A, 'planbox_note', ['캡처 키 누름', D1])
  const log = await call(BOSS, 'planbox_log'); assert.equal(log.filter(l => l.what === '캡처 키 누름' && l.title === '잠긴 하나').length, 1); assert.ok(log.some(l => l.what === '보기' && l.user_id === A))
})
test('파일이 바뀌거나 폴더에서 빠지면 그림도 닫히고, 쓰지 않는 그림으로 잡힌다', async () => {
  await db.exec(`update company_docs set file_path='admin/1b.pdf' where id='${D1}'`); assert.equal((await files(A, 'secure-files')).length, 0); await assert.rejects(call(A, 'planbox_view', [D1]), /파일이 바뀌/)
  await db.exec("update storage.objects set created_at=now()-interval '2 hours'"); assert.equal((await as(BOSS, 'select planbox_pages_stale()')).length, 2)
  await db.exec(`update company_docs set file_path='admin/1.pdf',group_id='${PDF}' where id='${D1}'`); assert.equal((await files(A, 'secure-files')).length, 0); assert.deepEqual(await call(A, 'planbox_docs'), [])
  await db.exec(`update company_docs set group_id=null where id='${D1}'`); assert.equal((await files(A, 'secure-files')).length, 2)
})
test('거두면 바로 닫히고, 시간이 지난 번호와 열람도 닫힌다', async () => {
  await call(BOSS, 'planbox_revoke', [ask]); await no(call(A, 'planbox_docs')); assert.equal((await files(A, 'secure-files')).length, 0); await assert.rejects(call(BOSS, 'planbox_decide', [ask, true, [D1]]), /끝난/)
  await call(A, 'planbox_ask', ['다시']); ask = (await call(BOSS, 'planbox_asks'))[0].id; code = await call(BOSS, 'planbox_decide', [ask, true, [D1, D2]])
  await db.exec("update private.planbox_asks set code_until=now() where code_hash is not null"); await assert.rejects(open(A, code), /없습니다/)
  const next = await call(BOSS, 'planbox_decide', [ask, true, [D1, D2]]); assert.ok((await open(A, next)).left > 0)
  // 열린 사이에 다시 신청해도 열린 시간은 이어진다
  await call(A, 'planbox_ask', ['하나 더']); assert.ok((await state(A)).left > 0); await call(A, 'planbox_cancel')
  await db.exec("update private.planbox_asks set open_until=now() where open_until is not null"); await no(call(A, 'planbox_docs'), /잠겨/)
})
test('돌려보내기 · 그만둔 사람', async () => {
  await call(B, 'planbox_ask', ['궁금']); const id = (await call(BOSS, 'planbox_asks'))[0].id; assert.equal(await call(BOSS, 'planbox_decide', [id, false, []]), null); assert.equal((await state(B)).status, '거절')
  const c = await call(BOSS, 'planbox_decide', [ask, true, [D1]]); await open(A, c); await db.exec(`update profiles set active=false where id='${A}';update profiles set active=true where id='${A}'`); await no(call(A, 'planbox_docs'))
})
test('편집안의 제안 일정은 잠긴 뒤에도 팀원이 읽는다', async () => {
  await assert.rejects(call(BOSS, 'planbox_news_save', ['본문']), /일정 글/); await no(call(A, 'planbox_news_save', ['WKLY_SCHEDULE_V1:abcd'])); await call(BOSS, 'planbox_news_save', ['WKLY_SCHEDULE_V1:abcd']); assert.equal(await call(A, 'planbox_news'), 'WKLY_SCHEDULE_V1:abcd')
})
