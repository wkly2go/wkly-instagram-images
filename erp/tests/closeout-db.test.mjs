// 프로젝트 마감 DB (20261220120000 · 20261231239000 의 마감 · 준공 현장 부분) — 이름은 모두 지어낸 것
import { sameSite } from '../supabase/functions/portfolio-update/rules.ts'
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const [BOSS, ME, MATE, GONE, P1, P2] = Array.from({ length: 6 }, () => randomUUID())
const read = f => readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), 'utf8')
const q = async (sql, args) => (await db.query(sql, args)).rows
async function user(uid, sql, args = [], role = 'authenticated') {
  await db.exec(`select set_config('test.uid','${uid ?? ''}',false);set role ${role}`)
  try { return await q(sql, args) } finally { await db.exec(`reset role;select set_config('test.uid','',false)`) }
}
const put = async (t, r) => (await q(`insert into ${t}(${Object.keys(r)}) values(${Object.keys(r).map((_, i) => `$${i + 1}`)}) returning *`, Object.values(r)))[0]
let no = 0
const file = (path, name = `${++no}.jpg`, more = {}) => put('drive_index', { project_id: P1, path, name, mime_type: 'image/jpeg', parent_id: path, ...more })
const facts = async (uid = ME, p = P1) => (await user(uid, 'select project_closeout_facts($1) f', [p]))[0].f
const sites = async (uid = BOSS) => (await user(uid, 'select portfolio_done_sites() s'))[0].s
const notes = () => q('select user_id, title, read_at, read_by_system from notifications order by id')

before(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema private;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  grant usage on schema public,auth to anon,authenticated,service_role;
  alter default privileges in schema public grant all on functions to anon,authenticated,service_role;
  create table profiles(id uuid primary key,title text,role text,active boolean default true,is_agent boolean default false,created_at timestamptz default now());
  insert into profiles(id,title,role,active) values('${BOSS}','대표','admin',true),('${ME}',null,'member',true),('${MATE}',null,'member',true),('${GONE}',null,'admin',false);
  create function is_active_member()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active)$$;
  create function is_admin()returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.profiles where id=auth.uid() and active and role='admin')$$;
  create table projects(id uuid primary key,code text,name text,category text default '팝업',status text,owner_id uuid,description text,location text,start_date date,end_date date,contract_file_url text,lessons text);
  create table drive_index(id uuid primary key default gen_random_uuid(),project_id uuid,path text,name text,mime_type text,parent_id text);
  create table project_docs(project_id uuid,kind text);create table project_documents(project_id uuid,kind text,status text default '초안');
  create table portfolio_posts (idx bigint primary key, title text not null);
  create table drawing_pins(project_id uuid,status text);create table collab_rooms(id uuid primary key default gen_random_uuid(),project_id uuid,title text,closed_at timestamptz,created_at timestamptz default now());
  create table notifications(id bigint generated always as identity primary key,user_id uuid,kind text,title text,body text,link text,read_at timestamptz,read_by_system boolean default false);
  create function notify(uuid,text,text,text,text)returns void language sql security definer as $$insert into public.notifications(user_id,kind,title,body,link)values($1,$2,$3,$4,$5)$$;
  create table tasks(id uuid,created_by uuid);`)
  for (const t of ['projects', 'drive_index', 'project_docs', 'project_documents', 'drawing_pins', 'collab_rooms']) await db.exec(`alter table ${t} enable row level security;create policy a on ${t} for all to authenticated using((select public.is_active_member()));grant all on ${t} to authenticated`)
  await db.exec(await read('20261220120000_project_closeout.sql'))
  const sql = await read('20261231239000_quote_closeout.sql'), part = sql.slice(sql.indexOf('-- ── 마감 확인에 쓰는 사실'), sql.indexOf('-- 사람이 실제로 해 볼 것'))
  assert.match(part, /project_closeout_facts[\s\S]*closeout_notice_read[\s\S]*portfolio_site_skip/)
  await db.exec(part); await db.exec(part) // 두 번 적용해도 같아야 함
})
after(() => db.close())
beforeEach(async () => {
  await db.exec(`reset role;delete from private.portfolio_sites_off;${['projects', 'drive_index', 'project_docs', 'project_documents', 'drawing_pins', 'collab_rooms', 'notifications'].map(t => `delete from ${t}`).join(';')}`)
  await put('projects', { id: P1, code: 'AR2611-01', name: '[시험] 새벽상점 팝업', status: '진행', owner_id: ME, description: '팝업 시공', location: '서울 성동구', start_date: '2026-11-01', end_date: '2026-11-20' })
  await db.exec('delete from notifications')
})

test('사실: 풀어쓴 한글 경로도 세고, 참고 폴더 · 숨김 파일 · 문서 · 다른 프로젝트는 뺀다', async () => {
  assert.deepEqual(await facts(), { photos: 0, site: 0, contract: false, pins: 0, rooms: [] })
  await file('04.준공사진'); await file('04.준공사진/최종'.normalize('NFD'), 'a.mp4', { mime_type: 'video/mp4' })
  await file('04.준공사진/참고'.normalize('NFD')); await file('04.준공사진', '레퍼런스 1.jpg'); await file('04.준공사진', '._1.jpg'); await file('04.준공사진', '내역.xlsx', { mime_type: 'application/vnd.ms-excel' }); await file('04.준공사진', 'x.jpg', { project_id: P2 })
  await file('03.현장일보/01.현장사진'.normalize('NFD'))
  const f = await facts()
  assert.deepEqual([f.photos, f.site], [2, 1])
})

test('사실: 계약서는 네 곳 가운데 하나라도, 계약서 폴더의 견적서와 폐기한 것은 빼고 · 열린 핀과 방만', async () => {
  await file('01.협의자료/04.계약서', '견적서.pdf', { mime_type: 'application/pdf' }); await put('project_documents', { project_id: P1, kind: '계약서', status: '폐기' }); await put('project_docs', { project_id: P1, kind: '견적서' })
  assert.equal((await facts()).contract, false)
  await file('01.협의자료/04.계약서'.normalize('NFD'), '공사 계약서.pdf'.normalize('NFD'), { mime_type: 'application/pdf' }); assert.equal((await facts()).contract, true)
  await db.exec('delete from drive_index'); await put('project_docs', { project_id: P1, kind: '계약서' }); assert.equal((await facts()).contract, true)
  await put('drawing_pins', { project_id: P1, status: '열림' }); await put('drawing_pins', { project_id: P1, status: '해결' })
  const open = await put('collab_rooms', { project_id: P1, title: '[시험] 방' }); await put('collab_rooms', { project_id: P1, title: '[시험] 닫은 방', closed_at: new Date().toISOString() })
  const f = await facts()
  assert.deepEqual([f.pins, f.rooms], [1, [{ id: open.id, title: '[시험] 방' }]])
  await assert.rejects(user(null, 'select project_closeout_facts($1)', [P1], 'anon'), /permission denied/)
  assert.deepEqual(await facts(GONE), { photos: 0, site: 0, contract: false, pins: 0, rooms: [] })
})

test('완료와 마감을 한 번에 저장하면 알림이 나가지 않고, 완료만 저장하면 담당에게 한 통', async () => {
  await user(MATE, `update projects set status='완료',closeout_at=now(),closeout_by=$2 where id=$1`, [P1, MATE])
  assert.deepEqual(await notes(), [])
  assert.ok((await q('select closeout_at from projects where id=$1', [P1]))[0].closeout_at)
  // 되돌리면 마감 표시도 비워짐
  await user(MATE, `update projects set status='진행' where id=$1`, [P1]); assert.equal((await q('select closeout_at from projects where id=$1', [P1]))[0].closeout_at, null)
  await user(MATE, `update projects set status='완료' where id=$1`, [P1])
  assert.deepEqual((await notes()).map(n => [n.user_id, n.title]), [[ME, '마감 점검 · AR2611-01 [시험] 새벽상점 팝업']])
})

test('마감하면 그 프로젝트의 마감 점검 알림만 읽음이 된다', async () => {
  const link = `/projects?id=${P1}`
  for (const [title, l] of [['마감 점검 · 이 프로젝트', link], ['다른 알림', link], ['마감 점검 · 다른 프로젝트', `/projects?id=${P2}`]]) await put('notifications', { user_id: ME, title, link: l })
  await user(ME, `update projects set lessons='적음' where id=$1`, [P1]); assert.ok((await notes()).every(n => !n.read_at))
  await user(ME, `update projects set closeout_at=now() where id=$1`, [P1])
  assert.deepEqual((await notes()).map(n => [!!n.read_at, n.read_by_system]), [[true, true], [false, false], [false, false]])
})

test('준공 현장: 관리자만 · 완료이고 준공 사진 3개부터 · 금액과 거래처 없음 · 빼기와 되돌리기', async () => {
  for (let i = 0; i < 3; i++) await file('04.준공사진'.normalize('NFD'), undefined, { parent_id: 'f1' })
  await file('04.준공사진/참고', undefined, { parent_id: 'f2' })
  assert.deepEqual(await sites(), [], '아직 진행 중')
  await db.query(`update projects set status='완료' where id=$1`, [P1])
  assert.deepEqual(await sites(), [{ id: P1, name: '[시험] 새벽상점 팝업', category: '팝업', scope: '팝업 시공', start: '2026-11-01', end: '2026-11-20', place: '서울 성동구', photos: 3, folder: 'f1' }])
  for (const u of [ME, GONE, null]) { await assert.rejects(sites(u), /관리자만/); await assert.rejects(user(u, 'select portfolio_site_skip($1)', [P1]), /관리자만/) }
  await assert.rejects(user(null, 'select portfolio_done_sites()', [], 'anon'), /permission denied/)
  await assert.rejects(user(BOSS, 'select * from private.portfolio_sites_off'), /permission denied/)
  await user(BOSS, 'select portfolio_site_skip($1)', [P1]); await user(BOSS, 'select portfolio_site_skip($1)', [P1]); assert.deepEqual(await sites(), [])
  await user(BOSS, 'select portfolio_site_skip($1, false)', [P1]); assert.equal((await sites()).length, 1)
  // 이미 홈페이지에 있는 현장은 뺌 (rules.ts sameSite 와 같은 답)
  for (const [title, same] of [['시험새벽상점 팝업', true], ['[시공] 시험 새벽상점 팝업 성수', true], ['성수 팝업', false], ['[시험] 새벽상점 전시', false]]) {
    await db.query(`insert into portfolio_posts values (1,$1) on conflict (idx) do update set title=excluded.title`, [title.normalize('NFD')])
    assert.equal((await sites()).length, same ? 0 : 1, title); assert.equal(sameSite(title, '[시험] 새벽상점 팝업'), same, title)
  }
  await db.exec('delete from portfolio_posts')
  await db.query(`update projects set code='AR0000' where id=$1`, [P1]); assert.deepEqual(await sites(), [], '경영업무는 빼고')
})
