// 연번 하나로 · 문의 내용으로 회사 나누기 (20270102070000_one_project_code) — 이름은 모두 지어낸 것
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { companyOfProject } from '../src/lib/company.ts'
import { docKey, isOtherProject, parseDocName } from '../supabase/functions/drive-upload/docVersion.ts'

const db = new PGlite(), dir = new URL('../supabase/migrations/', import.meta.url), FILE = '20270102070000_one_project_code.sql'
const read = f => readFile(new URL(f, dir), 'utf8')
const one = async (sql, args) => (await db.query(sql, args)).rows[0]
/** 이 파일 앞에서 마지막으로 그 함수를 만든 글 */
async function last(name) {
  let hit = null
  for (const f of (await readdir(dir)).sort()) if (f < FILE) hit = [...(await read(f)).matchAll(new RegExp(`create or replace function (?:private|public)\\.${name}\\s*\\([\\s\\S]*?\\bas\\s+(\\$\\w*\\$)[\\s\\S]*?\\1[^;]*;`, 'gi'))].at(-1)?.[0] ?? hit
  return hit
}
const NAMES = ['project_code_next', 'project_code_assign', 'project_doc_name_key', 'inquiry_to_project', 'inquiry_people_link', 'acct_paid_count', 'mail_in_time', 'mail_one_open', 'mail_decide', 'match_projects', 'chat_message_auto_tag', 'task_guess_project', 'drive_search', 'business_plan_context']
const add = async (division, more = {}) => one(`insert into projects(name,division,code,start_date,created_at) values('새 일',$1,$2,$3,$4) returning id,code,division`, [division, more.code ?? null, more.start ?? null, '2027-01-02T00:00:00Z'])

before(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema private;create schema auth;set check_function_bodies=off;
  create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
  create table projects(id uuid primary key default gen_random_uuid(),name text,division text not null default 'AR',code text,start_date date,status text,category text,owner_id uuid,created_by uuid,client_id uuid,description text,created_at timestamptz default now());
  create unique index on projects(code) where code is not null;
  create table app_settings(key text primary key,value jsonb);create table chat_rooms(id uuid,name text,project_id uuid);create table chat_messages(id uuid default gen_random_uuid(),room_id uuid,user_id uuid,content text);create table chat_message_projects(message_id uuid,project_id uuid,tagged_by uuid,auto boolean);
  create function match_projects_loose(t text) returns uuid[] language sql as $$select '{}'::uuid[]$$;
  create table usage_checks(key text primary key,area text,device text,who text,title text check(char_length(title)<=120),steps text,expect text check(char_length(expect)<=400),path text,since date,sort int);`)
  for (const n of ['project_doc_stem', ...NAMES]) { const sql = await last(n); assert.ok(sql, n); await db.exec(sql) }
  await db.exec('create trigger projects_code_assign before insert or update of code, division on projects for each row execute function private.project_code_assign()')
  await db.exec(`create function private.wkly_metrics() returns text language sql as $f$ select upper(coalesce(nullif(left(p.code,2),''),p.division)) as unit from public.projects p limit 1 $f$`)
  const sql = await read(FILE)
  await db.exec('create trigger tag after insert on chat_messages for each row execute function private.chat_message_auto_tag()')
  await db.exec(sql)
  await db.exec(sql) // 두 번 적용해도 같음
})
after(() => db.close())

test('두 회사가 한 번호를 이어서 쓰고, 예전 연번 다음부터 센다 · 공통은 RS 그대로', async () => {
  await add('AR', { code: 'AR2701-01' }); await add('RS', { code: 'RS2701-07' }); await add('TW', { code: 'TW2612-08' })
  assert.equal((await add('TW', { start: '2027-01-05' })).code, 'PJ2701-02')
  assert.equal((await add('AR', { start: '2027-01-20' })).code, 'PJ2701-03')
  assert.equal((await add('RS', { start: '2027-01-20' })).code, 'RS2701-08')
  assert.equal((await add('AR', { start: '2026-12-20' })).code, 'PJ2612-09')
  assert.equal((await add('AR', { start: '2027-02-01' })).code, 'PJ2702-01')
  assert.equal((await add('AR', { code: 'AR0000' })).code, 'AR0000')
})

test('회사를 바꿔도 연번은 그대로', async () => {
  for (const code of ['TW2612-08', 'PJ2701-02']) assert.equal((await one(`update projects set division='AR' where code=$1 returning code`, [code])).code, code)
})

test('번호를 새로 매기면 처음 번호가 남고, 그 번호로도 계속 찾는다', async () => {
  const p = await add('AR', { code: 'AR2612-31' })
  const set = code => one('update projects set code=$2 where id=$1 returning code,old_code', [p.id, code])
  assert.deepEqual(await set('PJ2701-31'), { code: 'PJ2701-31', old_code: 'AR2612-31' })
  assert.deepEqual(await set('PJ2701-32'), { code: 'PJ2701-32', old_code: 'AR2612-31' })
  for (const t of ['AR2612-31 견적 문의', 'PJ2701-32 견적 문의']) {
    assert.deepEqual((await one('select match_projects($1) m', [t])).m, [p.id], t)
    assert.equal((await one('select private.task_guess_project($1,null) g', [t])).g, p.id, t)
    await db.query(`insert into chat_messages(content) values($1)`, [t])
  }
  assert.equal((await one('select count(*)::int n from chat_message_projects where project_id=$1', [p.id])).n, 2)
  // 12월 메일이 '시작 전'으로 빠지지 않음
  const at = d => one('select private.mail_one_open(array[$1]::uuid[], null, $2::timestamptz) o', [p.id, d])
  await db.query(`update projects set status='진행' where id=$1`, [p.id])
  assert.equal((await at('2026-11-10T00:00:00Z')).o, p.id)
  assert.equal((await at('2026-08-10T00:00:00Z')).o, null)
})

test('문의 내용으로 회사: 광고 · 인터뷰는 더위클리, 실행은 어느 홈페이지로 왔든 아트리어', async () => {
  const of = async (k, s) => (await one('select private.inquiry_division($1,$2) d', [k, s])).d
  for (const k of ['인터뷰 광고 문의', '광고 문의', '인터뷰', '팝업스토어 홍보 문의', '콘텐츠 제휴', '팝업 스케줄 협업 신청']) assert.equal(await of(k, 'AR'), 'TW', k)
  for (const k of ['팝업스토어 대행 문의', '팝업공간 대관', '팝업 프로젝트 문의', '매장·쇼룸', '전시·행사', '홍보관', '기타']) assert.equal(await of(k, 'TW'), 'AR', k)
  for (const k of [null, ' ']) { assert.equal(await of(k, 'TW'), 'TW'); assert.equal(await of(k, 'AR'), 'AR') }
})

test('고친 함수: 문서 이름에서 새 연번을 빼고, 회사는 구분 칸으로 읽는다', async () => {
  const key = async s => (await one('select private.project_doc_name_key($1) k', [s])).k
  assert.equal(await key('PJ2701-02 예시 매장 견적서_20270102.pdf'), await key('예시 매장 견적서_20270105.pdf'))
  const src = async n => (await one('select prosrc s from pg_proc where proname=$1', [n])).s
  assert.match(await src('inquiry_to_project'), /private\.inquiry_division\(v_kind, q\.site\)/)
  assert.doesNotMatch(await src('wkly_metrics'), /left\(p\.code/)
  assert.doesNotMatch(await src('inquiry_people_link'), /q\.site/)
  assert.doesNotMatch(await src('acct_paid_count'), /pr\.code/)
  for (const n of ['mail_decide', 'drive_search', 'business_plan_context']) assert.match(await src(n), /old_code/, n)
})

test('화면과 서버: 새 연번으로는 회사를 짐작하지 않고, 문서의 연번은 알아본다', () => {
  assert.equal(companyOfProject({ code: 'PJ2701-02', division: 'AR' }), 'AR')
  assert.equal(companyOfProject({ code: 'TW2612-08', division: 'AR' }), 'AR')
  assert.equal(companyOfProject({ code: 'PJ2701-02', division: 'RS' }), 'TW')
  assert.equal(companyOfProject({ code: 'TW2612-08' }), 'TW')
  assert.equal(companyOfProject({ code: 'PJ2701-02' }), null)
  assert.equal(docKey(parseDocName('PJ2701-02 예시 매장 견적서_20270102.pdf').title), docKey('예시 매장'))
  assert.ok(isOtherProject('PJ2701-03 견적서.pdf', 'PJ2701-02') && !isOtherProject('PJ2701-02 견적서.pdf', 'PJ2701-02'))
  assert.ok(!isOtherProject('AR2612-11 견적서.pdf', 'PJ2701-02', 'AR2612-11') && isOtherProject('AR2612-12 견적서.pdf', 'PJ2701-02', 'AR2612-11'))
})
