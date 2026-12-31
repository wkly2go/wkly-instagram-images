// 통합 검색의 드라이브 · 위클리 보드 찾기: 낱말마다 · 맥 한글 이름(NFD) · 순서 · 특수 글자 · 권한 (2026-12-31)
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [A, OUT, C, P1, P2, B1, B2, N1] = Array.from({ length: 8 }, () => randomUUID())
const FOLDER = 'application/vnd.google-apps.folder'
const mac = s => s.normalize('NFD')
let n = 0
const file = (id, name, path, project_id = P1, x = {}) => ({ id, project_id, name, path, mime_type: 'application/pdf', url: 'https://drive.google.com/x', modified_at: new Date(Date.UTC(2026, 11, 1) + ++n * 3600e3).toISOString(), ...x })
const rows = [
  file('a', '견적서 물결 오브제.pdf', '05.견적서'), file('mac', mac('물결 오브제 견적서.pdf'), mac('05.견적서')), file('bypath', mac('물결 최종.pdf'), mac('07.오브제/견적')),
  file('proj', '견적서 1차.pdf', '05.견적서', P2), file('projonly', '도면.pdf', '02.도면', P2), file('phrase', '오브제 견적.xlsx', null), file('mid', '최종 오브제 견적.xlsx', null),
  file('dir', '오브제 견적 폴더', null, P1, { mime_type: FOLDER }), file('hide', '._오브제 견적.pdf', null), file('nourl', '오브제 견적 a.pdf', null, P1, { url: null }),
  file('ref', mac('오브제 견적 비교.pdf'), mac('00.참고자료')), file('ref2', '오브제 견적 reference.pdf', null),
  file('pct', '할인 50%_표,1.PDF', null), file('nopct', '할인 500 표 1.pdf', null), file('slash', 'a\\b 메모.txt', null), file('quote', `it's "표".txt`, null),
]
before(async () => {
  await db.exec(`create role authenticated;create role anon;create schema auth;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function public.is_active_member() returns boolean language sql stable as $$select auth.uid()='${A}'$$;
  create table clients(id uuid primary key,name text);
  create table projects(id uuid primary key,name text,code text,client_id uuid);
  create table drive_index(id text primary key,project_id uuid,name text not null,mime_type text,parent_id text,path text,url text,icon_url text,size bigint,modified_at timestamptz,modified_by text);
  create table project_boards(id uuid primary key,title text,project_id uuid,is_template boolean,scene jsonb,updated_at timestamptz default now());
  create table board_notes(id uuid primary key,board_id uuid,title text,kind text,doc jsonb,updated_at timestamptz default now());
  alter table drive_index enable row level security;create policy r on drive_index for select to authenticated using((select public.is_active_member()));`)
  const sql = await readFile(new URL('../supabase/migrations/20261231140000_drive_search_words.sql', import.meta.url), 'utf8')
  await db.exec(sql)
  await db.exec(sql)
  await db.exec('grant usage on schema auth,public to authenticated,anon;grant select on all tables in schema public to authenticated')
  await db.query('insert into clients values($1,$2)', [C, '오브제상회'])
  await db.query('insert into projects values($1,$2,$3,null),($4,$5,$6,$7)', [P1, '물결 쇼룸', 'AA0001', P2, '하늘 팝업', 'AA0002', C])
  await db.query('insert into drive_index select * from jsonb_populate_recordset(null::drive_index,$1)', [JSON.stringify(rows)])
  const scene = t => JSON.stringify({ elements: t.map(text => ({ type: 'text', text })) })
  await db.query('insert into project_boards values($1,$2,null,false,$3),($4,$5,null,false,$6)', [B1, '물결 회의', scene(['입구 오브제', mac('견적 확인')]), B2, '다른 보드', scene(['견적 확인'])])
  await db.query('insert into board_notes values($1,$2,$3,$4,$5)', [N1, B2, '견적 노트', '회의', JSON.stringify([{ content: [{ text: '지난번 오브제 이야기' }] }])])
})
after(() => db.close())
async function as(user, sql, params, role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user])
  await db.exec(`set role ${role}`)
  try { return (await db.query(sql, params)).rows } finally { await db.exec('reset role') }
}
const find = async (q, limit = 20, user = A) => (await as(user, 'select public.drive_search($1,$2) r', [q, limit]))[0].r.map(x => x.id)

test('두 낱말: 순서 · 띄어쓰기와 상관없이, 맥 이름도, 폴더 · 거래처 이름까지 · 이름이 그 글인 것 먼저 · 최근 먼저', async () => {
  assert.deepEqual(await find('오브제 견적'), ['phrase', 'mid', 'mac', 'a', 'proj', 'bypath'])
  assert.deepEqual(new Set(await find(mac('견적  오브제'))), new Set(['phrase', 'mid', 'mac', 'a', 'proj', 'bypath']))
  assert.deepEqual(await find('하늘 도면'), ['projonly'])
  assert.deepEqual(await find('하늘 오브제상회'), [], '프로젝트 · 거래처 이름만으로는 고르지 않음')
  assert.deepEqual(await find('오브제 견적', 2), ['phrase', 'mid'])
})
test('한 낱말은 지금까지처럼 파일 이름에서만', async () => {
  assert.deepEqual(await find('오브제'), ['phrase', 'mid', 'mac', 'a'])
  assert.deepEqual(await find('물결'), ['bypath', 'mac', 'a'])
  assert.deepEqual(await find('견'), [])
  assert.deepEqual(await find('  '), [])
})
test('% _ 쉼표 · 따옴표 · 역슬래시는 글자 그대로', async () => {
  assert.deepEqual(await find('50%_'), ['pct'])
  assert.deepEqual(await find('표,1 pdf'), ['pct'])
  assert.deepEqual(await find('a\\b'), ['slash'])
  assert.deepEqual(await find(`it's "표"`), ['quote'])
  assert.deepEqual(await find(`') or true --`), [])
})
test('구성원이 아니면 비어 있고 로그인하지 않으면 부르지 못한다', async () => {
  assert.deepEqual(await find('오브제', 20, OUT), [])
  await assert.rejects(as(A, 'select public.drive_search($1)', ['오브제'], 'anon'), /permission denied/)
  await assert.rejects(as(A, 'select * from public.board_search($1)', ['오브제'], 'anon'), /permission denied/)
})
test('보드 · 노트도 낱말마다', async () => {
  const boards = async q => (await as(A, 'select id, snippet from public.board_search($1)', [q]))
  assert.deepEqual(new Set((await boards('오브제 견적')).map(x => x.id)), new Set([B1, N1]))
  assert.deepEqual((await boards('물결 견적')).map(x => x.id), [B1])
  assert.match((await boards('물결 견적'))[0].snippet.normalize('NFC'), /견적 확인/)
  assert.equal((await boards('견적')).length, 3)
  assert.match((await boards('이야기'))[0].snippet, /오브제 이야기/)
  assert.equal((await boards('%')).length, 0)
  assert.equal((await boards('')).length, 0)
})
