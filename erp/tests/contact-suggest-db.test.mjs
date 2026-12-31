// 메일에서 찾은 담당자 DB (20261231130000) — 이름과 주소는 모두 지어낸 것
import { before, after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ME = randomUUID(), OUT = randomUUID(), P = { a: randomUUID(), b: randomUUID(), done: randomUUID() }, K = { gaon: randomUUID(), naru: randomUUID() }
const read = f => readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
const cut = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b))
before(async () => {
  await db.exec(`create role authenticated;create role anon;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table profiles(id uuid primary key,name text,email text,active boolean);
  insert into profiles values('${ME}','시험 직원','staff@home.example',true),('${OUT}','그만둔 사람','out@home.example',false);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create table projects(id uuid primary key,status text,client_id uuid);
  create table clients(id uuid primary key,name text,email text,tax_email text);
  create table contacts(id uuid primary key default gen_random_uuid(),name text,email text,client_id uuid,created_at timestamptz default now());
  create table project_contacts(project_id uuid,contact_id uuid);
  create table private.personal_accounts(email text);
  create table app_settings(key text primary key,value jsonb);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  create table mail_sender_rules(addr text primary key,action text,project_id uuid);
  create table mail_index(id text primary key default gen_random_uuid()::text,from_name text,from_addr text,to_addr text,subject text,sent_at timestamptz,project_ids uuid[] not null default '{}',link_maybe uuid[] not null default '{}');
  grant usage on schema public,auth to authenticated;`)
  // 거르는 규칙은 메일을 붙일 때 쓰는 원문 그대로
  const rules = await read('20261220160000_mail_sender_rules.sql'), auto = await read('20261230160000_mail_auto_project.sql')
  await db.exec(cut(rules, 'create or replace function private.mail_other', 'revoke all on function private.mail_other'))
  await db.exec(cut(auto, 'create or replace function private.mail_free_domain', '-- 답장 머리말을 뗀 제목'))
  await db.exec(cut(auto, 'create or replace function private.mail_own', '-- 연번의 달보다'))
  const m = await read('20261231130000_project_contact_suggest.sql')
  await db.exec(m)
  await db.exec(m) // 두 번 적용해도 같아야 함
  await db.exec(`insert into clients values('${K.gaon}','가온상사','office@gaon.example',null),('${K.naru}','나루','naru@gmail.com',null)`)
})
after(() => db.close())
beforeEach(() => db.exec(`delete from mail_index;delete from project_contacts;delete from project_contact_skips;delete from contacts;delete from mail_sender_rules;delete from projects;
  insert into projects values('${P.a}','진행',null),('${P.b}','문의','${K.naru}'),('${P.done}','완료',null)`))

const mail = (from, to = 'info@thewklyn.com', more = {}) => db.query('insert into mail_index(from_name,from_addr,to_addr,subject,sent_at,project_ids,link_maybe) values($1,$2,$3,$4,$5,$6,$7)',
  [more.name ?? '', from, to, more.subject ?? '도면 드립니다', more.at ?? new Date().toISOString(), more.p ?? [P.a], more.maybe ?? []])
async function as(user, q, args = []) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? ''])
  await db.exec('set role authenticated')
  try { return (await db.query(q, args)).rows } finally { await db.exec('reset role') }
}
const ask = (p = null, who = ME) => as(who, 'select * from project_contact_suggest($1)', [p])

test('받은 메일과 보낸 메일의 상대를 모으고, 많이 주고받은 사람부터 다섯 명까지', async () => {
  await mail('han@gaon.example', undefined, { name: '"한가온"', at: '2026-12-20T00:00:00Z' })
  await mail('info@thewklyn.com', '한가온 <Han@gaon.example>, 다른사람 <x@else.example>')
  for (let i = 0; i < 6; i++) await mail(`p${i}@other.example`)
  const r = await ask()
  assert.equal(r.length, 5)
  assert.deepEqual([r[0].email, r[0].name, r[0].n, r[0].received, r[0].sent], ['han@gaon.example', '한가온', 2, 1, 1])
  assert.equal(r[0].client_name, '가온상사', '같은 도메인의 거래처를 짐작')
  assert.equal(r[0].contact_id, null)
})

test('우리 주소 · 알림 · 광고 · 영수증 · 무관한 상대 · 1년 넘은 것 · 후보로만 남은 메일은 뺀다', async () => {
  await db.exec(`insert into mail_sender_rules values('skip@news.example','ignore',null)`)
  await mail('me@thewklyn.com', 'staff@home.example')
  await mail('staff@home.example', 'info@thewklyn.com')
  await mail('no-reply@shop.example'); await mail('newsletter@shop.example'); await mail('skip@news.example')
  await mail('ad@shop.example', undefined, { subject: '(광고) 새 소식' })
  await mail('bill@shop.example', undefined, { subject: '전자세금계산서가 발행되었습니다' })
  await mail('old@shop.example', undefined, { at: '2024-01-01T00:00:00Z' })
  await mail('maybe@shop.example', undefined, { p: [], maybe: [P.a] })
  assert.deepEqual(await ask(), [])
  // 팀원의 다른 주소로 보낸 메일도 받는 사람이 상대
  await mail('staff@home.example', 'real@shop.example')
  assert.deepEqual((await ask()).map(x => x.email), ['real@shop.example'])
})

test('있는 연락처는 그 사람과 거래처를 알려 주고, 개인 메일 도메인은 거래처를 짐작하지 않는다', async () => {
  const id = randomUUID()
  await db.query(`insert into contacts(id,name,email,client_id) values($1,'한가온','Han@gaon.example','${K.gaon}')`, [id])
  await mail('han@gaon.example'); await mail('han@gaon.example'); await mail('someone@gmail.com')
  const [a, b] = await ask(P.a)
  assert.deepEqual([a.contact_id, a.contact_name, a.client_id], [id, '한가온', K.gaon])
  assert.deepEqual([b.email, b.contact_id, b.client_id], ['someone@gmail.com', null, null])
})

test('모두 볼 때는 담당자가 없는 열린 프로젝트만, 한 프로젝트는 이미 연결한 사람만 뺀다', async () => {
  const id = randomUUID()
  await db.query(`insert into contacts(id,name,email,client_id) values($1,'한가온','han@gaon.example','${K.gaon}')`, [id])
  await mail('han@gaon.example', undefined, { p: [P.a, P.b, P.done] }); await mail('two@gaon.example')
  assert.deepEqual([...new Set((await ask()).map(x => x.project_id))].sort(), [P.a, P.b].sort())
  await db.query('insert into project_contacts values($1,$2)', [P.a, id])
  assert.deepEqual((await ask()).map(x => x.project_id), [P.b])
  assert.deepEqual((await ask(P.a)).map(x => x.email), ['two@gaon.example'])
})

test("'아님'은 그 프로젝트에서만 남고 되돌릴 수 있다 · 팀원이 아니면 못 본다", async () => {
  await mail('han@gaon.example', undefined, { p: [P.a, P.b] })
  await as(ME, 'insert into project_contact_skips(project_id,email) values($1,$2) on conflict do nothing', [P.a, 'han@gaon.example'])
  assert.deepEqual((await ask()).map(x => x.project_id), [P.b])
  assert.equal((await db.query('select by from project_contact_skips')).rows[0].by, ME)
  await as(ME, 'delete from project_contact_skips where project_id=$1 and email=$2', [P.a, 'han@gaon.example'])
  assert.equal((await ask()).length, 2)
  await assert.rejects(ask(null, OUT), /팀원만/)
  await assert.rejects(as(OUT, 'insert into project_contact_skips(project_id,email) values($1,$2)', [P.a, 'z@z.example']), /row-level security/)
  await db.exec('set role anon')
  try { await assert.rejects(db.query('select * from project_contact_suggest(null)'), /permission denied/) } finally { await db.exec('reset role') }
})

test('주소 규칙은 그 프로젝트의 메일에만 부른다 (메일 전체를 훑지 않음)', async () => {
  for (let i = 0; i < 40; i++) await mail(`p${i}@other.example`, undefined, { p: [P.b] })
  await mail('han@gaon.example')
  // 불린 횟수를 세는 규칙으로 잠깐 바꿔 봄
  await db.exec(`create sequence private.calls; alter function private.mail_other(text, text) rename to mail_other_real;
    create function private.mail_other(p_from text, p_to text) returns text language plpgsql volatile as $$begin perform nextval('private.calls'); return private.mail_other_real(p_from, p_to); end$$;`)
  try {
    assert.deepEqual((await ask(P.a)).map(x => x.email), ['han@gaon.example'])
    assert.equal(Number((await db.query('select last_value from private.calls')).rows[0].last_value), 1)
  } finally {
    await db.exec('drop function private.mail_other(text, text); alter function private.mail_other_real(text, text) rename to mail_other; drop sequence private.calls')
  }
})
