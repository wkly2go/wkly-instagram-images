// 인사 백업: 이름 · 문서 · 대기 줄 · 권한 (이름과 금액은 모두 지어낸 것)
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { fileName, html, rootName, sharedAccount, type Row } from '../supabase/functions/hr-backup/rules.ts'

const row = (kind: Row['kind'], data: Row['data']): Row => ({ key: 'x', kind, company: '아트리어', year: '2027', at: '2027-02-04T16:00:00Z', tries: 0, data })
test('폴더와 파일 이름', () => {
  assert.equal(rootName('아트리어', '2027'), '#A2027 인사 백업 (인트라넷)'); assert.equal(rootName('더위클리', '2028'), '#W2028 인사 백업 (인트라넷)')
  assert.equal(fileName(row('doc', { kind: '근로계약서', person: '나래', title: '새/계약.pdf', file: 'a.pdf' })), '근로계약서 - 나래 - 새 계약.pdf')
  assert.equal(fileName(row('doc', { kind: '기타', person: '', title: '서약', file: 'b.PDF' })), '기타 - 서약.PDF')
  assert.equal(fileName(row('pay', { month: '2027-01', name: '나래' })), '2027-01 급여명세서 - 나래 (2027-02-05 보냄)')
  assert.equal(fileName(row('edu', { done_on: '2027-03-02', duty: 'harassment' })), '2027-03-02 직장 내 성희롱 예방 교육')
})
test('명세서 문서: 금액 · 계산 방법이 들어가고 글자는 코드로 읽히지 않음', () => {
  const h = html(row('pay', { company: '아트리어', month: '2027-01', name: '<b>나래', pays: [{ name: '기본급', amount: 2300000, how: '209시간' }], cuts: [], gross: 2300000, cut: 0, net: 2300000 }))
  assert.match(h, /2,300,000/); assert.match(h, /209시간/); assert.match(h, /&lt;b&gt;나래/)
})
test('함께 쓰는 회사 계정은 받지 않음', () => { assert.equal(sharedAccount('Any@TheWklyn.com'), true); assert.equal(sharedAccount('boss@example.com'), false) })

const db = new PGlite(), all = async (q: string, a: unknown[] = []) => (await db.query<Record<string, any>>(q, a)).rows
const D = randomUUID(), P = randomUUID(), E = randomUUID()
before(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema private;create schema vault;create schema cron;create schema net;
  create table vault.secrets(id uuid primary key default gen_random_uuid(),name text,secret text);create view vault.decrypted_secrets as select id,name,secret decrypted_secret from vault.secrets;
  create function vault.create_secret(a text,b text,c text) returns uuid language sql as $$insert into vault.secrets(secret,name) values(a,b) returning id$$;
  create function vault.update_secret(a uuid,b text) returns void language sql as $$update vault.secrets set secret=b where id=a$$;
  create function cron.schedule(a text,b text,c text) returns bigint language sql as $$select 1::bigint$$;
  create table net.calls(u text);create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns bigint language sql as $$insert into net.calls values(url);select 1::bigint$$;
  create table hr_docs(id uuid,company text,person text,kind text,title text,starts_on date,file_path text,file_name text,file_size bigint,mime text,created_at timestamptz default now());
  create table payslips(id uuid,company text,month text,sent jsonb,sent_at timestamptz);
  create table hr_trainings(id uuid,company text,duty text,done_on date,how text,people text,created_at timestamptz default now());
  insert into vault.secrets(name,secret) values('GDRIVE_SYNC_KEY','k'),('OTHER','x');`)
  const sql = await readFile(new URL('../supabase/migrations/20270102200000_hr_backup.sql', import.meta.url), 'utf8')
  await db.exec(sql); await db.exec(sql)
  await db.query("insert into hr_docs values($1,'아트리어','나래','근로계약서','계약','2027-01-05','p','a.pdf',10,'application/pdf')", [D])
  await db.query("insert into payslips values($1,'더위클리','2027-01','{\"name\":\"나래\"}','2027-02-05'),($2,'더위클리','2027-01',null,null)", [P, randomUUID()])
  await db.query("insert into hr_trainings values($1,'아트리어','harassment','2026-12-01','영상','모두')", [E])
})
after(() => db.close())
const queue = async () => (await all('select hr_backup_queue(10) v'))[0].v as Row[]
test('대기 줄: 보낸 명세서만, 연도는 자료의 날짜로, 다시 보낸 판은 새로 백업', async () => {
  const q = await queue()
  assert.deepEqual(q.map(r => `${r.kind}${r.year}`).sort(), ['doc2027', 'edu2026', 'pay2027'])
  for (const r of q) await db.query("insert into hr_backups(key,file_id) values($1,'f')", [r.key])
  assert.equal((await queue()).length, 0)
  await db.query("update payslips set sent_at='2027-02-06' where id=$1", [P])
  assert.deepEqual((await queue()).map(r => r.kind), ['pay'])
})
test('실패는 다섯 번 뒤 하루 쉬고 다시', async () => {
  const [r] = await queue(); await db.query('insert into hr_backups(key,tries) values($1,5)', [r.key])
  assert.equal((await queue()).length, 0)
  await db.query("update hr_backups set updated_at=now()-interval '25 hours' where key=$1", [r.key]); assert.equal((await queue()).length, 1)
})
test('연결하기 전에는 부르지 않음', async () => {
  await db.query('select private.hr_backup_tick()'); assert.equal((await all('select * from net.calls')).length, 0)
  await db.query("update hr_backup_link set connected_at=now()"); await db.query('select private.hr_backup_tick()'); assert.equal((await all('select * from net.calls')).length, 1)
})
test('팀원과 로그인한 화면은 표 · 열쇠 · 대기 줄을 못 읽고, 서버도 정해진 열쇠만', async () => {
  for (const role of ['anon', 'authenticated']) for (const q of ['select * from hr_backup_link', 'select * from hr_backups', 'select hr_backup_queue(1)', "select hr_backup_secret_get('HR_BACKUP_REFRESH_TOKEN')", "select hr_backup_secret_set('HR_BACKUP_REFRESH_TOKEN','x')"]) {
    await db.exec(`set role ${role}`); try { await assert.rejects(db.query(q), /permission denied/) } finally { await db.exec('reset role') }
  }
  assert.equal((await all("select hr_backup_secret_get('OTHER') v"))[0].v, null)
  await assert.rejects(db.query("select hr_backup_secret_set('GDRIVE_SYNC_KEY','x')"), /not allowed/)
})
