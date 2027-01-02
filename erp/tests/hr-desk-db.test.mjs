// 인사관리 서류 · 급여명세서 · 법정 의무 (20270102190000_hr_desk) — 이름과 금액은 모두 지어낸 것
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
const db = new PGlite(), [BOSS, MEM, OTHER, IN] = Array.from({ length: 4 }, () => randomUUID())
const all = async (q, a) => (await db.query(q, a)).rows
async function as(uid, q, a = []) {
  await db.exec(`select set_config('test.uid','${uid ?? ''}',false);set role authenticated`)
  try { return await all(q, a) } finally { await db.exec(`reset role;select set_config('test.uid','',false)`) }
}
const no = (p, re) => assert.rejects(p, e => { assert.match(e.message, re); return true })
const slip = (who, more = {}) => ({ profile_id: who, company: '아트리어', month: '2027-01', pay_on: '2027-02-05', from_on: '2027-01-05', to_on: '2027-02-04', pays: [{ name: '기본급', amount: 2300000, how: '209시간' }, { name: '고정연장수당', amount: 181600, how: '통상시급 11,005 × 1.5 × 11시간' }], cuts: [{ name: '국민연금', amount: 100000 }], note: '', ...more })
const save = async (v, id = null, by = BOSS) => (await as(by, 'select payslip_save($1,$2) v', [id, JSON.stringify(v)]))[0].v
const seen = async id => (await all('select updated_at::text t from payslips where id=$1', [id]))[0].t
const send = async (id, by = BOSS) => (await as(by, 'select payslip_send($1,$2) v', [id, await seen(id)]))[0].v
const mine = async u => (await as(u, 'select payslips_mine() v'))[0].v
before(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema private;create schema storage;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  grant usage on schema public,auth,private,storage to authenticated;
  create table profiles(id uuid primary key,name text,role text default 'member',active boolean default true,is_agent boolean default false);
  create table hr_records(profile_id uuid primary key,employee_no text,birthday date);create table tasks(id uuid,created_by uuid);
  create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
  alter table storage.objects enable row level security;grant all on storage.objects to authenticated;
  create table notes(u uuid,k text,t text,b text,l text);
  create function notify(a uuid,b text,c text,d text,e text) returns bigint language sql security definer as $$insert into public.notes select a,b,c,d,e from public.profiles where id=a and active returning 1::bigint$$;
  create function is_active_member() returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles p where p.id=auth.uid() and p.active)$$;
  create function is_admin() returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles p where p.id=auth.uid() and p.active and p.role='admin')$$;
  create function private.intern_on(u uuid) returns boolean language sql stable security definer as $$select u='${IN}'::uuid$$;
  create function private.notification_staff(u uuid) returns boolean language sql stable security definer as $$select exists(select 1 from public.profiles p where p.id=u and p.active and p.role<>'admin')$$;
  insert into profiles(id,name,role,active) values('${BOSS}','가온','admin',true),('${MEM}','나래','member',true),('${OTHER}','다솜','member',true),('${IN}','마루','member',false);
  insert into hr_records values('${MEM}','A-01','1999-01-02');`)
  const sql = await readFile(new URL('../supabase/migrations/20270102190000_hr_desk.sql', import.meta.url), 'utf8')
  await db.exec(sql); await db.exec(sql)
})
after(() => db.close())

test('서류와 파일은 관리자만 읽고 넣음', async () => {
  const put = "insert into hr_docs(company,person,kind,title,file_path,file_name) values('아트리어','나래','근로계약서','계약','a/1','a.pdf')"
  await as(BOSS, put); await as(BOSS, "insert into storage.objects(bucket_id,name) values('hr-files','a/1')")
  for (const u of [MEM, IN, null]) {
    assert.equal((await as(u, 'select * from hr_docs')).length, 0)
    assert.equal((await as(u, 'select * from storage.objects')).length, 0)
    assert.equal((await as(u, 'select * from payslips')).length, 0)
    assert.equal((await as(u, 'select * from hr_firms')).length, 0)
  }
  await no(as(MEM, put.replace('a/1', 'a/2')), /row-level security/)
  await no(as(MEM, "insert into storage.objects(bucket_id,name) values('hr-files','x')"), /row-level security/)
  assert.equal((await all('select public from storage.buckets'))[0].public, false)
})
test('명세서: 합계는 서버가 계산하고, 보내기 전에는 본인도 못 봄 · 보내면 본인만 봄', async () => {
  const id = await save(slip(MEM))
  const r = (await all('select gross,cut,net from payslips where id=$1', [id]))[0]
  assert.deepEqual([r.gross, r.cut, r.net].map(Number), [2481600, 100000, 2381600])
  assert.deepEqual(await mine(MEM), [])
  assert.equal(await send(id), true)
  const [v] = await mine(MEM)
  assert.deepEqual([v.name, v.no, v.birthday, v.net, v.seen], ['나래', 'A-01', '1999-01-02', 2381600, false])
  assert.deepEqual(await mine(OTHER), [])
  const n = (await all('select * from notes')).at(-1)
  assert.equal(n.t, '급여명세서 도착 · 1월'); assert.doesNotMatch(n.t + n.b, /\d{3},?\d{3}/)
  await as(OTHER, 'select payslip_seen($1)', [id]); assert.equal((await mine(MEM))[0].seen, false)
  await as(MEM, 'select payslip_seen($1)', [id]); assert.equal((await mine(MEM))[0].seen, true)
  await no(send(id), /이미 보냈거나/)
  await no(save(slip(MEM), id), /고치기를 누른 뒤/)
  await no(as(BOSS, 'select payslip_drop($1)', [id]), /지울 수 없습니다/)
  // 고치는 동안에는 먼저 받은 판이 보이고, 다시 보내면 새 판과 앞 판 기록
  await as(BOSS, 'select payslip_fix($1)', [id]); await save(slip(MEM, { cuts: [] }), id)
  assert.equal((await mine(MEM))[0].net, 2381600)
  await send(id); assert.equal((await mine(MEM))[0].net, 2481600); assert.equal((await mine(MEM))[0].again, true)
  assert.equal((await all('select jsonb_array_length(history) n from payslips where id=$1', [id]))[0].n, 1)
})
test('본 뒤에 바뀐 것 · 팀원이 보내기 · 잘못 적은 것은 막음', async () => {
  const id = await save(slip(OTHER)), old = await seen(id)
  await save(slip(OTHER, { note: '고침' }), id)
  await no(as(BOSS, 'select payslip_send($1,$2)', [id, old]), /내용이 바뀌었습니다/)
  await no(send(id, MEM), /관리자만/); await no(save(slip(OTHER, { month: '2027-02' }), null, MEM), /관리자만/)
  await no(save(slip(OTHER)), /이미 있습니다/)
  await no(save(slip(OTHER, { month: '2027-03', pays: [{ name: '야간수당', amount: 1000, how: '' }] })), /시간과 계산 방법/)
  await no(save(slip(OTHER, { month: '2027-03', note: '990101-2345678' })), /주민등록번호/)
  await no(save(slip(OTHER, { month: '2027-03', cuts: [{ name: '세금', amount: 9999999 }] })), /공제가/)
  await as(BOSS, 'select payslip_drop($1)', [id])
})
test('인턴은 본인 명세서만 보고 알림은 가지 않음', async () => {
  const id = await save(slip(IN)); assert.equal(await send(id), false)
  assert.equal((await mine(IN)).length, 1); assert.equal((await as(IN, 'select * from payslips')).length, 0)
})
test('급여명세서 알림은 팀원에게 바로 감', async () => {
  const f = async t => (await all("select private.notification_must_see('알람',$1,'/my',$2) v", [t, MEM]))[0].v
  assert.equal(await f('급여명세서 도착 · 1월'), true); assert.equal(await f('다른 안내'), false)
})
