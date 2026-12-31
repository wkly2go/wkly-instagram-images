// 차수 기록 자동 등록 · 수신방에서 다음에 정리할 파일 (20261231100000 · 20261231110000) — 이름은 모두 지어낸 것
import { before, after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { docKey, parseDocName } from '../supabase/functions/drive-upload/docVersion.ts'
import { versionGroups } from '../src/lib/submitDocs.ts'

const db = new PGlite()
const [ME, OUT, P1, P2, C] = Array.from({ length: 5 }, () => randomUUID())
const read = (f, dir = 'migrations') => readFile(new URL(`../supabase/${dir}/${f}`, import.meta.url), 'utf8')
const all = async (sql, args) => (await db.query(sql, args)).rows
const docs = () => all("select title, version, status, amount_supply::int amount, amount_read::int read, source, drive_id drv, is_latest latest, client_id client, right(file_name, 4) ext from project_documents order by doc_date, version, created_at")
async function as(role, uid, sql, args = []) {
  await db.exec(`select set_config('test.uid','${uid ?? ''}',false),set_config('test.role','${role}',false);set role ${role}`)
  try { return await all(sql, args) } finally { await db.exec('reset role') }
}
const url = id => `https://drive.google.com/file/d/${id}/view`
const add = async (name, id, more = {}, who = ['service_role', null]) => {
  const v = parseDocName(name)
  const p = { project_id: P1, kind: '견적서', title: v.title, version: v.version, doc_date: v.day ?? '2026-12-20', url: url(id), drive_id: id, file_name: name, source: '드라이브', ...more }
  return (await as(...who, 'select project_document_add($1) id', [p]))[0].id
}
const outside = row => {
  const r = { project_id: P1, kind: '견적서', status: '초안', ...row }
  return db.query(`insert into project_documents(${Object.keys(r)}) values(${Object.keys(r).map((_, i) => `$${i + 1}`)})`, Object.values(r))
}

before(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  create function auth.role() returns text language sql stable as $$select current_setting('test.role',true)$$;
  grant usage on schema public,auth to anon,authenticated,service_role;
  create table profiles(id uuid primary key,active boolean);insert into profiles values('${ME}',true),('${OUT}',false);
  create function public.is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function public.is_admin()returns boolean language sql stable as $$select false$$;
  create function public.set_updated_at()returns trigger language plpgsql as $$begin new.updated_at=now();return new;end$$;
  create table clients(id uuid primary key);insert into clients values('${C}');
  create table projects(id uuid primary key,client_id uuid);insert into projects values('${P1}','${C}'),('${P2}',null);
  create table drive_index(id text primary key,project_id uuid,name text,mime_type text,path text,url text,size bigint,modified_at timestamptz,first_seen_at timestamptz default now());
  create table mail_files(id uuid primary key default gen_random_uuid(),source_file_id text unique);
  create table usage_checks(key text primary key,area text,device text,who text,title text,steps text,expect text,path text,since date,sort int);`)
  await db.exec(await read('20261202141900_project_documents_estimates_contracts.sql', 'migrations-prod-only'))
  await db.exec(await read('20261220130000_project_documents_guard.sql'))
  await db.exec('grant all on all tables in schema public to authenticated,service_role')
  for (const f of ['20261231100000_project_documents_auto.sql', '20261231110000_drive_inbox_next.sql']) {
    const sql = await read(f)
    await db.exec(sql)
    await db.exec(sql) // 두 번 적용해도 같아야 함
  }
})
after(() => db.close())
beforeEach(() => db.exec("reset role;delete from project_documents;delete from drive_index;delete from mail_files"))

test('열쇠 규칙은 화면과 DB 가 같음', async () => {
  for (const t of ['가온 본사 브랜드존 견적서 (공종별)', '아트리어 Sol-Bit 최종 견적서', '견적서', '가온_제안서'.normalize('NFD'), '더위클리', '일반 가견적 · B동', '!!'])
    assert.equal((await all('select private.project_doc_key($1) k', [t]))[0].k, docKey(t), t)
  assert.equal((await all('select private.project_doc_stem($1) k', ['솔빛 견적서_20261221_3.PDF'.normalize('NFD')]))[0].k, parseDocName('솔빛 견적서_20261221_3.pdf').stem)
})

test('차수가 쌓이면 같은 제목 · 최신은 하나 (번호는 숫자로 견줌) · 같은 파일은 한 줄', async () => {
  const a = await add('AR2612-91_솔빛_견적서_20261221_9.pdf', 'drive-file-09')
  await add('AR2612-91_솔빛_견적서_20261221_16.pdf', 'drive-file-16')
  await add('아트리어 솔빛 견적서_20261220.pdf', 'drive-file-00')
  assert.equal(await add('AR2612-91_솔빛_견적서_20261221_9.pdf', 'drive-file-09', { amount_read: 45000 }), a)
  const rows = await docs()
  assert.deepEqual(rows.map(r => [r.title, r.version, r.latest]), [['솔빛 견적서', '20261220', false], ['솔빛 견적서', '20261221_16', true], ['솔빛 견적서', '20261221_9', false]])
  assert.equal(rows[2].read, 45000, '나중에 읽은 합계를 채움')
  assert.ok(rows.every(r => r.status === '초안' && r.source === '드라이브' && r.client === C))
  await add('솔빛 견적서_20261221_1.pdf', 'other-project', { project_id: P2 })
  assert.equal((await docs()).length, 4)
})

test('PDF 와 PPT 를 함께 넣으면 한 줄 · PDF 를 엶', async () => {
  const id = await add('솔빛 견적서_20261221_3.pptx', 'drive-pptx-1')
  assert.equal(await add('솔빛 견적서_20261221_3.pdf', 'drive-pdf-01'), id)
  assert.deepEqual((await docs()).map(r => [r.drv, r.ext]), [['drive-pdf-01', '.pdf']])
  await add('솔빛 견적서_20261221_3.pptx', 'drive-pptx-1')
  assert.deepEqual((await docs()).map(r => r.drv), ['drive-pdf-01'], '다시 훑어도 PDF 그대로')
  await add('솔빛 견적서_20261221_3.pdf', 'drive-copy-1')
  assert.deepEqual((await docs()).map(r => r.drv), ['drive-pdf-01'], '드라이브 사본은 그대로 둠')
})

const UP = ['authenticated', ME]
const file = (id, size, at, name = '솔빛 견적서.pdf') => db.query('insert into drive_index(id,project_id,name,size,modified_at) values($1,$2,$3,$4,$5)', [id, P1, name, size, at])
test('같은 이름으로 고친 파일은 새 줄 — 앞 줄의 파일 · 상태 · 금액은 그대로 (초안이든 제출이든 섞이지 않음)', async () => {
  for (const status of ['초안', '제출']) {
    await db.exec('delete from project_documents')
    await add('솔빛 견적서.pdf', 'drive-same-a1', { source: '올림', amount_read: 10000 }, UP)
    await db.exec(`update project_documents set status='${status}', amount_supply=10000`)
    await add('솔빛 견적서.pdf', 'drive-same-a2', { source: '올림', amount_read: 20000, doc_date: '2026-12-30' }, UP)
    await add('솔빛 견적서.pdf', 'drive-same-a3', { source: '올림', amount_read: null, doc_date: '2026-12-30' }, UP)
    assert.deepEqual((await docs()).map(r => [r.drv, r.status, r.amount, r.read, r.latest]), [['drive-same-a1', status, 10000, 10000, false], ['drive-same-a2', '초안', null, 20000, false], ['drive-same-a3', '초안', null, null, true]], status)
  }
  assert.deepEqual([...new Set((await docs()).map(r => r.title))], ['솔빛 견적서'])
})

test('드라이브에 바로 넣은 같은 이름: 크기가 같으면 사본 · 다르면 새 줄 · 크기를 모르면 날짜로 · 앞뒤는 파일을 고친 때', async () => {
  await file('drive-same-b2', 22, '2026-12-22T05:00:00Z'); await file('drive-same-b1', 11, '2026-12-16T05:00:00Z'); await file('drive-same-b3', 22, '2026-12-23T05:00:00Z')
  await add('솔빛 견적서.pdf', 'drive-same-b2', { doc_date: '2026-12-22' })
  await add('솔빛 견적서.pdf', 'drive-same-b1', { doc_date: '2026-12-16' })
  await add('솔빛 견적서.pdf', 'drive-same-b3', { doc_date: '2026-12-23' })
  assert.deepEqual((await docs()).map(r => [r.drv, r.latest]), [['drive-same-b1', false], ['drive-same-b2', true]])
  await add('솔빛 견적서.pdf', 'drive-same-b4', { doc_date: '2026-12-28' })
  assert.equal((await docs()).length, 3)
  // 이름의 날짜까지 같으면 파일을 고친 때로: 예전 파일을 나중에 적어도 최신이 되지 않음
  const name = '가온 견적서_20261221.pdf'
  await file('drive-same-c2', 22, '2026-12-21T09:00:00Z', name); await file('drive-same-c1', 11, '2026-12-21T01:00:00Z', name)
  await add(name, 'drive-same-c2'); await add(name, 'drive-same-c1')
  assert.deepEqual((await docs()).filter(r => r.title === '가온 견적서').map(r => [r.drv, r.latest]), [['drive-same-c1', false], ['drive-same-c2', true]])
  // 바깥 자동화의 줄은 그 파일의 줄만 대신함
  await outside({ title: '가온 매대 견적서', version: '20261221', doc_date: '2026-12-21', url: url('drive-same-c2'), drive_id: 'drive-same-c2', file_name: name })
  assert.deepEqual((await docs()).filter(r => r.title.startsWith('가온')).map(r => [r.drv, r.source]).sort(), [['drive-same-c1', '드라이브'], ['drive-same-c2', null]])
})

test('형식이 다른 고친 파일: 날짜나 금액이 다르면 새 줄 — 확인한 금액과 상태가 다른 파일로 넘어가지 않음', async () => {
  for (const [a, b] of [['xlsx', 'pdf'], ['pdf', 'xlsx']]) for (const day of ['2026-12-20', '2026-12-30']) {
    await db.exec('delete from project_documents')
    await add(`솔빛 견적서.${a}`, 'drive-fmt-01', { source: '올림', amount_read: 10000 }, UP)
    await db.exec("update project_documents set status='제출', amount_supply=10000")
    await add(`솔빛 견적서.${b}`, 'drive-fmt-02', { source: '올림', amount_read: 20000, doc_date: day }, UP)
    assert.deepEqual((await docs()).map(r => [r.drv, r.status, r.amount, r.read, r.latest]), [['drive-fmt-01', '제출', 10000, 10000, false], ['drive-fmt-02', '초안', null, 20000, true]], `${a} → ${b} ${day}`)
    // 고친 파일의 다른 형식은 고친 줄에
    await add(`솔빛 견적서.${a}`, 'drive-fmt-03', { source: '올림', amount_read: 20000, doc_date: day }, UP)
    assert.deepEqual((await docs()).map(r => [r.drv, r.read]), [['drive-fmt-01', 10000], [a === 'pdf' ? 'drive-fmt-03' : 'drive-fmt-02', 20000]], `${a} → ${b} → ${a} ${day}`)
  }
  // 바깥 자동화의 줄도 날짜가 다른 다른 형식의 줄을 지우지 않음
  await db.exec('delete from project_documents')
  await add('솔빛 견적서.pdf', 'drive-fmt-01', { source: '올림', amount_read: 10000 }, UP)
  await db.exec("update project_documents set status='제출', amount_supply=10000")
  await outside({ title: '솔빛 견적서', doc_date: '2026-12-30', url: url('outside-0005'), drive_id: 'outside-0005', file_name: '솔빛 견적서.xlsx' })
  assert.deepEqual((await docs()).map(r => [r.drv, r.status, r.amount, r.latest]), [['drive-fmt-01', '제출', 10000, false], ['outside-0005', '초안', null, true]])
})

test('연번이 한쪽 이름에만 든 PDF 와 PPT 도 한 줄 · PDF 를 엶', async () => {
  const pair = [['솔빛 견적서_20261221.pdf', 'drive-code-1'], ['AR2612-91_솔빛_견적서_20261221.pptx', 'drive-code-2']]
  for (const list of [pair, [...pair].reverse()]) {
    await db.exec('delete from project_documents')
    for (const [n, id] of list) await add(n, id)
    assert.deepEqual((await docs()).map(r => [r.title, r.version, r.drv, r.latest]), [['솔빛 견적서', '20261221', 'drive-code-1', true]])
  }
})

const screen = async () => versionGroups((await db.query("select *, doc_date::text doc_date, to_char(created_at at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') created_at from project_documents")).rows, '견적서')
test('같은 날 뒤에 온 수정 · 2차 · 이름만 있는 파일이 최신 — 화면의 차수 번호와 맞음', async () => {
  for (const name of ['솔빛 견적서 2차.pdf', '솔빛 견적서 수정.pdf', '솔빛 견적서.pdf']) {
    await db.exec('delete from project_documents')
    await add('솔빛 견적서_20261221.pdf', 'drive-day-01', { source: '올림' }, UP)
    const id = await add(name, 'drive-day-02', { source: '올림', doc_date: '2026-12-21' }, UP)
    assert.deepEqual((await docs()).filter(r => r.latest).map(r => r.drv), ['drive-day-02'], name)
    const [g] = await screen()
    assert.deepEqual([g.latest.id, g.nth[id], g.older.map(r => g.nth[r.id])], [id, 2, [1]], name)
  }
})

test('최신 표시와 화면의 순서는 어떤 차례로 넣어도 같음', async () => {
  const names = ['20261221', '20261221_9', '20261221_16', '수정', '2차', '3차', '2차 수정', null, '20261221 2차', '최종', '20261220_3']
  let seed = 7
  const rnd = n => (seed = (seed * 48271) % 2147483647) % n
  for (let i = 0; i < 60; i++) {
    await db.exec('delete from project_documents')
    const n = 2 + rnd(5)
    for (let j = 0; j < n; j++) await db.query("insert into project_documents(project_id,kind,title,version,doc_date,status,url,source,created_at,is_latest) values($1,'견적서','솔빛 견적서',$2,$3,$4,$5,'올림',$6,false)",
      [P1, names[rnd(names.length)], rnd(5) ? '2026-12-21' : '2026-12-20', rnd(6) ? '초안' : '폐기', url('drive-rand-1'), `2026-12-21T0${rnd(5)}:00:00Z`])
    const before = (await screen())[0].latest.id
    await db.query("select private.project_doc_latest($1,'견적서','솔빛 견적서')", [P1])
    assert.deepEqual((await all('select id from project_documents where is_latest')).map(r => r.id), [before], `${i}번째`)
  }
})

test('날짜 뒤에 다른 말이 붙은 파일은 다른 문서 · 회사 이름뿐인 앞부분으로는 묶지 않음', async () => {
  await add('솔빛_견적서_20261221_가구.pdf', 'drive-split-1'); await add('솔빛_견적서_20261221_전기.pdf', 'drive-split-2')
  await add('아트리어 견적서_20261221_A동 철거.pdf', 'drive-split-3'); await add('아트리어 견적서_20261222_B동 전기.pdf', 'drive-split-4')
  assert.deepEqual((await docs()).map(r => [r.title, r.latest]).sort(), [['솔빛 견적서 가구', true], ['솔빛 견적서 전기', true], ['아트리어 견적서 A동 철거', true], ['아트리어 견적서 B동 전기', true]])
  const key = async n => (await all('select private.project_doc_name_key($1) k', [n]))[0].k
  for (const n of ['아트리어 견적서_20261221_2.pdf', '[아트리어] AR2612-91_견적서_20261221 최종.pdf', '견적서.pdf', '제안서_20261221_날인본.pdf']) assert.equal(await key(n), null, n)
  for (const n of ['AR2612-91_솔빛_견적서_20261221_가구.pdf', '솔빛 견적서_20261222_3_가구 수정.pdf', '솔빛 견적서_20261222 (2) 가구 2차 최종.pdf']) assert.equal(await key(n), '솔빛가구', n)
  // 바깥 자동화의 제목으로도 같은 말일 때만 이어짐
  await outside({ title: '솔빛 백화점 집기 견적서', version: '20261223', doc_date: '2026-12-23', url: url('outside-0002'), drive_id: 'outside-0002', file_name: '솔빛B_견적서_20261223_집기.pdf' })
  await add('솔빛B_견적서_20261224_집기 수정.pdf', 'drive-split-5'); await add('솔빛B_견적서_20261224_조명.pdf', 'drive-split-6')
  assert.deepEqual((await docs()).slice(-2).map(r => r.title).sort(), ['솔빛 백화점 집기 견적서', '솔빛B 견적서 조명'])
})

test('이름 고치기 · 합치기: 최신은 하나 · 폐기한 차수는 최신이 되지 않음 · 고친 이름으로 다음 차수가 이어짐', async () => {
  const a = await add('솔빛 견적서_20261220.pdf', 'drive-name-1'), b = await add('솔빛 견적서_20261222.pdf', 'drive-name-2'), c = await add('솔빛 매대 견적서_20261218.pdf', 'drive-name-3')
  await db.query("update project_documents set status='폐기' where id=$1", [b])
  const rename = (ids, title, who = UP) => as(...who, 'select project_document_rename($1,$2) t', [ids, title]).then(r => r[0].t)
  assert.equal(await rename([a, b], ' 솔빛매대 견적서'), '솔빛 매대 견적서', '이미 있는 문서의 제목으로')
  assert.deepEqual((await docs()).map(r => [r.title, r.drv, r.latest]), [['솔빛 매대 견적서', 'drive-name-3', false], ['솔빛 매대 견적서', 'drive-name-1', true], ['솔빛 매대 견적서', 'drive-name-2', false]])
  assert.equal(await rename([a, b, c], '솔빛 이동형 매대'), '솔빛 이동형 매대')
  await add('솔빛 견적서_20261225.pdf', 'drive-name-4')
  assert.deepEqual((await docs()).map(r => [r.title, r.latest]), [['솔빛 이동형 매대', false], ['솔빛 이동형 매대', false], ['솔빛 이동형 매대', false], ['솔빛 이동형 매대', true]])
  await assert.rejects(rename([a], 'x', ['authenticated', OUT]), e => e.code === '42501')
  await assert.rejects(rename([a], 'x', ['anon', null]), e => e.code === '42501')
  await assert.rejects(rename([a], ' '), e => e.code === '22023')
})

test('파일이 다른 프로젝트 폴더로 옮겨지면 줄도 옮김 · 바깥 자동화의 줄은 그대로 두고 빈 값', async () => {
  const one = await add('솔빛 견적서_20261220.pdf', 'drive-move-1'), two = await add('솔빛 견적서_20261221.pdf', 'drive-move-2')
  assert.equal(await add('솔빛 견적서_20261221.pdf', 'drive-move-2', { project_id: P2 }), two)
  assert.deepEqual((await all('select id, project_id p, is_latest l, client_id c from project_documents order by doc_date')), [{ id: one, p: P1, l: true, c: C }, { id: two, p: P2, l: true, c: null }])
  await outside({ title: '가온 견적서', version: '1', url: url('outside-0003'), drive_id: 'outside-0003' })
  assert.equal(await add('가온 견적서.pdf', 'outside-0003', { project_id: P2 }), null)
  assert.equal((await docs()).length, 3)
})

test('바깥 자동화가 다듬은 제목이 있으면 그 제목으로 이어짐', async () => {
  await outside({ title: '솔빛 백화점 이동형 매대 제작 견적서', version: '20261221_1', doc_date: '2026-12-21', url: url('outside-0001'), drive_id: 'outside-0001', file_name: 'AR2612-91_솔빛_매대_견적서_20261221_1.pdf' })
  await add('AR2612-91_솔빛_매대_견적서_20261222_2.pdf', 'drive-next-1')
  assert.deepEqual((await docs()).map(r => [r.title, r.latest]), [['솔빛 백화점 이동형 매대 제작 견적서', false], ['솔빛 백화점 이동형 매대 제작 견적서', true]])
})

test('바깥 자동화의 줄이 들어오면 저절로 만든 줄은 자리를 내줌 (상태 · 읽은 합계는 옮김)', async () => {
  await db.query("insert into drive_index(id,project_id,name) values('drive-file-16',$1,'솔빛 견적서_20261221_16.pdf')", [P1])
  await add('솔빛 견적서_20261221_16.pdf', 'drive-file-16', { amount_read: 45000 })
  await add('솔빛 견적서_20261221_9.pptx', 'drive-ppt-09')
  await db.exec("update project_documents set status='제출' where drive_id='drive-file-16'")
  await outside({ title: '솔빛 매대 견적서', version: '20261221_16', doc_date: '2026-12-21', amount_supply: 40909, url: url('drive-file-16'), drive_id: 'drive-file-16' })
  await outside({ title: '솔빛 매대 견적서', version: '20261221_9', doc_date: '2026-12-21', url: url('drive-pdf-09'), drive_id: 'drive-pdf-09', file_name: '솔빛 견적서_20261221_9.pdf' })
  const rows = await docs()
  assert.deepEqual(rows.map(r => [r.version, r.source, r.status, r.amount, r.read]), [['20261221_16', null, '제출', 40909, 45000], ['20261221_9', null, '초안', null, null]])
  assert.equal(await add('솔빛 견적서_20261221_16.pdf', 'drive-file-16').then(() => docs()).then(r => r.length), 2, '뒤에 다시 와도 늘지 않음')
})

test('사람이 정한 이름은 바깥 자동화의 줄이 들어와도 남고 한 문서로 이어짐 · 최신은 하나', async () => {
  const quote = (day, more = {}) => outside({ title: '솔빛 매대 견적서', version: `202612${day}`, doc_date: `2026-12-${day}`, url: url(`outside-10${day}`), drive_id: `outside-10${day}`, file_name: `솔빛 견적서_202612${day}.pdf`, ...more })
  const seen = async () => (await docs()).map(r => [r.title, r.version, r.source, r.latest])
  const a = await add('솔빛 견적서_20261221.pdf', 'drive-hand-1'), b = await add('솔빛 견적서_20261222.pdf', 'drive-hand-2')
  await as(...UP, 'select project_document_rename($1,$2)', [[a, b], '솔빛 큰 매대'])
  await quote(22, { url: url('drive-hand-2'), drive_id: 'drive-hand-2' })
  assert.deepEqual(await seen(), [['솔빛 큰 매대', '20261221', '드라이브', false], ['솔빛 큰 매대', '20261222', null, true]])
  await add('솔빛 견적서_20261223.pdf', 'drive-hand-3')
  await quote(24)
  assert.deepEqual((await seen()).map(r => [r[0], r[3]]), [['솔빛 큰 매대', false], ['솔빛 큰 매대', false], ['솔빛 큰 매대', false], ['솔빛 큰 매대', true]])
  // 이름을 고치지 않았으면 남은 차수가 바깥 제목을 따라감
  await db.exec('delete from project_documents')
  await add('솔빛 견적서_20261221.pdf', 'drive-hand-1'); await add('솔빛 견적서_20261222.pdf', 'drive-hand-2')
  await quote(22, { url: url('drive-hand-2'), drive_id: 'drive-hand-2' })
  assert.deepEqual(await seen(), [['솔빛 매대 견적서', '20261221', '드라이브', false], ['솔빛 매대 견적서', '20261222', null, true]])
})

test('팀원과 서버만 · 다른 종류와 바깥 주소는 거절', async () => {
  await assert.rejects(add('솔빛 견적서.pdf', 'drive-file-01', {}, ['authenticated', OUT]), e => e.code === '42501')
  await assert.rejects(add('솔빛 견적서.pdf', 'drive-file-01', {}, ['anon', null]), e => e.code === '42501')
  await assert.rejects(add('솔빛 견적서.pdf', 'drive-file-01', { kind: '시안' }), e => e.code === '23514')
  await assert.rejects(add('솔빛 견적서.pdf', 'drive-file-01', { url: 'https://example.com/a' }), e => e.code === '23514')
  await assert.rejects(add('솔빛 견적서.pdf', 'drive-file-01', { project_id: randomUUID() }), e => e.code === 'P0002')
  await add('솔빛 제안서.pdf', 'drive-file-02', { kind: '제안서', source: undefined }, ['authenticated', ME])
  assert.deepEqual((await docs()).map(r => r.source), ['올림'])
})

test('수신방: 최근 3일의 새 문서만 새것부터 · 빼기로 한 파일이 칸을 차지하지 않음', async () => {
  const pdf = 'application/pdf'
  const put = (id, name, path, ago, mime = pdf, project = P1, size = 10) => db.query("insert into drive_index(id,project_id,name,mime_type,path,size,first_seen_at) values($1,$2,$3,$4,$5,$6,now()-$7::interval)", [id, project, name, mime, path, size, ago])
  for (let i = 0; i < 60; i++) await put(`in${i}`, `받은 ${i}.pdf`, '01.협의자료/01.수신'.normalize(i % 2 ? 'NFD' : 'NFC'), '2 hours')
  await put('old', '예전.pdf', '03.자료', '4 days')
  await put('new1', '도면.pdf', '03.자료', '1 day'); await put('new2', '일정.pdf', null, '1 hour'); await put('nomime', '메모', '03.자료', '3 hours', null)
  await put('ref', '남의 견적.pdf', '05.견적서/견적서 참고'.normalize('NFD'), '1 hour')
  await put('photo', '현장.jpg', '03.자료', '1 hour', 'image/jpeg'); await put('film', '현장.mp4', '03.자료', '1 hour', 'video/mp4')
  await put('dir', '폴더', null, '1 hour', 'application/vnd.google-apps.folder'); await put('link', '바로가기', null, '1 hour', 'application/vnd.google-apps.shortcut')
  await put('origin', '사본.pdf'.normalize('NFC'), '03.자료', '30 days', pdf, P2); await put('copy', '사본.pdf'.normalize('NFD'), '03.자료', '1 hour')
  await put('done', '끝난 것.pdf', '03.자료', '1 hour'); await db.exec("insert into mail_files(source_file_id) values('done')")
  const next = n => as('service_role', null, 'select id from drive_inbox_next($1)', [n]).then(r => r.map(x => x.id))
  assert.deepEqual(await next(40), ['new2', 'nomime', 'new1'])
  assert.deepEqual(await next(1), ['new2'])
  await assert.rejects(as('authenticated', ME, 'select * from drive_inbox_next(1)'), e => e.code === '42501')
})
