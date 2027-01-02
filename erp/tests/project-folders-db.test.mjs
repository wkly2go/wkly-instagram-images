// 프로젝트 폴더 칸의 건수 · 목록(DB 함수) — 숨김 · 참고 자료를 빼는지 · 수신방에 있는 것을 두 번 세지 않는지 · 못 볼 사람은 못 보는지
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { sumSlots } from '../supabase/functions/drive-upload/projectFolders.ts'

const db = new PGlite(), [A, OUT, P, P2] = Array.from({ length: 4 }, () => randomUUID())
const DIR = 'application/vnd.google-apps.folder', LINK = 'application/vnd.google-apps.shortcut'
let n = 0
const f = (path, name, mime_type = 'application/pdf', project_id = P, id = `f${++n}`) => ({ id, project_id, path, name, mime_type, url: 'u', modified_at: `2026-12-${String(1 + (++n % 27)).padStart(2, '0')}T00:00:00Z` })
const rows = [
  f(null, '02. 성과물'.normalize('NFD'), DIR, P, 'd1'), f('02. 성과물'.normalize('NFD'), '03.투시도', DIR, P, 'd2'), f('02.성과물/03.투시도', 'OLD', DIR),
  f('02. 성과물'.normalize('NFD'), 'a.ai'), f('02.성과물/03.투시도', 'b.png', 'image/png'), f('02.성과물/03.투시도/OLD', 'c.pdf'), f('02.성과물/03.투시도', '.hide'), f('02.성과물/03.투시도', 'Thumbs.db'),
  f('02.성과물/00.참고자료'.normalize('NFD'), 'r.pdf'), f('02.성과물/01.도면', 'Reference.pdf'), f(null, 'root.pdf'), f(null, '빈 폴더', DIR),
  f('01.협의자료/01.수신', '링크', LINK), f('01.협의자료/01.수신', '원본.pdf', 'application/pdf', P, 'mailed'), f('01.협의자료/01.수신/업체', '직접 넣음.pdf'),
  f('02.성과물/01.도면', 'other.pdf', 'application/pdf', P2),
]
const as = async (who, fn) => { await db.exec(`set role authenticated;set request.jwt.claim.sub='${who}'`); try { return await fn() } finally { await db.exec('reset role') } }
const counts = async (who = A) => (await as(who, () => db.query('select project_folder_counts($1) r', [P]))).rows[0].r
const files = async (keys, only = 'all') => (await as(A, () => db.query('select project_folder_files($1,$2,$3) r', [P, keys, only]))).rows[0].r.map(x => x.name)
before(async () => {
  await db.exec(`create role authenticated;create role anon;create schema auth;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table drive_index(id text primary key,project_id uuid,parent_id text,path text,name text not null,mime_type text,url text,icon_url text,size bigint,modified_at timestamptz,modified_by text);
  create table mail_files(id uuid default gen_random_uuid(),drive_file_id text,project_ids uuid[]);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);
  alter table drive_index enable row level security;create policy r on drive_index for select to authenticated using(auth.uid()='${A}');
  alter table mail_files enable row level security;create policy r on mail_files for select to authenticated using(auth.uid()='${A}');`)
  const sql = await readFile(new URL('../supabase/migrations/20270102080000_project_folders.sql', import.meta.url), 'utf8')
  await db.exec(sql)
  await db.exec(sql)
  await db.exec('grant usage on schema auth,public to authenticated,anon;grant select on all tables in schema public to authenticated')
  await db.query('insert into drive_index select * from jsonb_populate_recordset(null::drive_index,$1)', [JSON.stringify(rows)])
  await db.query("insert into mail_files(drive_file_id,project_ids) values('mailed',array[$1]::uuid[]),('elsewhere',array[$1]::uuid[]),(null,array[$1]::uuid[]),('x',array[$2]::uuid[])", [P, P2])
})
after(() => db.close())

test('자리마다 센 수: 하위 폴더까지 · 숨김과 참고 자료는 빼고 · 다른 프로젝트는 섞이지 않음', async () => {
  const r = await counts(), s = sumSlots(r.rows)
  assert.equal(s.get('성과물/투시도').files, 2)
  assert.equal(s.get('성과물/투시도').docs, 1)
  assert.equal(s.get('성과물/투시도').folder, 'd2')
  assert.equal(s.get('성과물/그 밖').files, 1)
  assert.equal(s.get('성과물/도면'), undefined)
  assert.equal(s.get('그 밖').files, 1)
})
test('수신: 바로가기와 수신방에 있는 원본은 own 에서 뺌 · 수신방 수는 따로', async () => {
  const r = await counts(), s = sumSlots(r.rows).get('협의자료/수신')
  assert.equal(r.mail, 3)
  assert.equal(s.files, 3)
  assert.equal(s.own, 1)
  assert.deepEqual(await files(s.keys, 'own'), ['직접 넣음.pdf'])
})
test('목록은 센 수와 같음 (풀어쓴 한글 · 빈칸이 다른 폴더도)', async () => {
  for (const [key, s] of sumSlots((await counts()).rows)) {
    assert.equal((await files(s.keys)).length, s.files, key)
    assert.equal((await files(s.keys, 'docs')).length, s.docs, key)
    assert.equal((await files(s.keys, 'own')).length, s.own, key)
  }
})
test('팀원이 아니면 아무것도 못 봄', async () => {
  assert.deepEqual(await counts(OUT), { mail: 0, rows: [] })
  await db.exec('set role anon')
  await assert.rejects(db.query('select project_folder_counts($1)', [P]))
  await assert.rejects(db.query('select project_folder_files($1,$2)', [P, ['/']]))
  await db.exec('reset role')
})
