// 외부 네트워크 없이 기존 회사 자료실·발신 대기 SQL에 수신 마이그레이션을 얹는다.
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const sql = name => readFile(new URL('../supabase/migrations/' + name + '.sql', import.meta.url), 'utf8')
const query = async (q, args = []) => (await db.query(q, args)).rows[0]
async function call(expr, args = [], role = 'service_role') {
  await db.exec('set role ' + role)
  try { return (await query('select ' + expr + ' as result', args)).result }
  finally { await db.exec('reset role') }
}
const root = 'example-root-01', file = 'example-file-00', hash = '1'.repeat(64)
const objectPath = 'team/wkly-plan/' + file + '-' + hash + '.pdf'
const register = (path, size = null, id = file) => call('public.wkly_plan_register($1,$2,$3,$4)', [root, id, path, size])

before(async () => {
  await db.exec(`
    create role service_role bypassrls; create role authenticated; create role anon;
    create schema auth; create schema storage; create schema private; create schema vault; create schema net;
    create table profiles (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create function public.is_active_member() returns boolean language sql stable as $$select true$$;
    create function public.is_admin() returns boolean language sql stable as $$select false$$;
    create table app_settings (key text primary key,value jsonb not null,updated_at timestamptz default now());
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
    create table storage.objects (bucket_id text, name text, metadata jsonb, owner_id text);
    create table vault.decrypted_secrets(name text, decrypted_secret text);
    insert into vault.decrypted_secrets values ('GDRIVE_SYNC_KEY','dummy');
    create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int)
      returns bigint language sql as $$select case when headers->>'x-sync-key' = 'dummy' and url like '%/drive-auto-save' then 7 end$$;
    create function public.interview_files_drive_queue(int) returns jsonb language sql as $$ select '[]'::jsonb $$;
    create function public.mail_files_drive_queue(int) returns jsonb language sql as $$
      select case when exists(select from public.app_settings where key='mail-test') then '[{}]'::jsonb else '[]'::jsonb end $$;
    create function public.board_images_drive_queue(int) returns jsonb language sql as $$ select '[]'::jsonb $$;
  `)
  await db.exec((await sql('20261129020000_company_library')).split('-- 갱신일 관리')[0])
  await db.exec(await sql('20261213140000_company_docs_drive'))
  await db.exec((await sql('20261229100000_drive_match')).split('update public.field_uploads')[0])
  await db.exec(await sql('20261231000100_wkly_plan'))
})
beforeEach(async () => {
  await db.exec('truncate public.app_settings, public.company_docs, storage.objects; update storage.buckets set public = false')
  await db.query("insert into app_settings(key,value) values ('company_drive_folder',to_jsonb($1::text))", [root])
  await db.query(`insert into storage.objects (bucket_id, name, metadata) values
    ('company-files',$1,'{"mimetype":"application/pdf","size":321}'::jsonb)`, [objectPath])
})
after(() => db.close())

test('기존 발신 큐가 비면 하루에 한 번만 수신하고 발신 대기는 계속 처리한다', async () => {
  const tick = async () => (await query('select private.drive_auto_save_tick()::int as job')).job
  assert.equal(await tick(), 7)
  assert.equal(await call('public.wkly_plan_claim()'), root)
  assert.equal(await call('public.wkly_plan_claim()'), null)
  assert.equal(await tick(), null)
  // 다른 큐가 비어 있고 오늘 기획서를 이미 확인해도 메일만 있으면 실행한다.
  await db.exec(`insert into app_settings(key,value) values ('mail-test','true')`)
  assert.equal(await tick(), 7)
  await db.exec(`delete from app_settings where key='mail-test'`)
  assert.equal(await tick(), null)
  await db.exec(`insert into company_docs (title,file_name,file_path,file_size,created_at,updated_at)
    values ('기존 자료','legacy.pdf','team/legacy.pdf',1200,now()-interval '1 day',now()-interval '1 day')`)
  assert.equal(await tick(), 7)
  await db.exec(`update app_settings set updated_at = now()-interval '25 hours' where key='wkly_plan_poll'`)
  assert.equal(await call('public.wkly_plan_claim()'), root)
})

test('업무 계정·비공개 버킷·설정된 루트·저장한 크기를 확인하고 공개 RPC를 허용하지 않는다', async () => {
  for (const role of ['authenticated', 'anon']) {
    await assert.rejects(call('public.wkly_plan_claim()', [], role), { code: '42501' })
    await assert.rejects(call('public.wkly_plan_register($1,$2)', [root, file], role), { code: '42501' })
  }
  await assert.rejects(call('public.wkly_plan_register($1,$2)', ['another-root-id', file]))
  await assert.rejects(register(hash, 322))
  await assert.rejects(register('0'.repeat(64), 321))
  await db.exec('update storage.buckets set public = true')
  assert.equal(await call('public.wkly_plan_claim()'), null)
  await assert.rejects(register(hash, 321))
  assert.equal((await query('select count(*)::int as n from company_docs')).n, 0)
})

test('원본 하나를 한 번만 등록하고 발신 재처리 및 삭제한 자료의 재생성을 차단한다', async () => {
  assert.equal(await register(null), 'ready')
  assert.equal(await register(hash, 321), 'imported')
  assert.equal(await register(hash, 321), 'present')
  assert.deepEqual(await query(`select company,kind,category,title,file_name,file_path,admin_only,drive_file_id from company_docs`), {
    company: '더위클리', kind: '자료', category: '기획서', title: '더위클리 90일 편집 계획',
    file_name: 'WKLY-90Days.pdf', file_path: objectPath, admin_only: false, drive_file_id: file,
  })
  await db.exec("update company_docs set created_at=now()-interval '1 day',updated_at=now()-interval '1 day'")
  assert.deepEqual(await call('public.company_docs_drive_queue(2)'), [])
  assert.equal((await query('select count(*)::int as n from company_docs')).n, 1)
  await db.exec('delete from company_docs; delete from storage.objects')
  assert.equal(await register(null), 'present')
  assert.equal(await register(hash, 321), 'present')
  assert.equal((await query('select count(*)::int as n from company_docs')).n, 0)
})

test('같은 원본의 기존 자료실 기록을 덮어쓰지 않으며 이후 삭제도 존중한다', async () => {
  await db.query(`insert into company_docs (title,file_name,file_path,drive_file_id)
    values ('기존 자료','legacy.pdf','team/legacy.pdf',$1)`, [file])
  assert.equal(await register(null), 'present')
  assert.equal((await query('select title from company_docs')).title, '기존 자료')
  await db.exec('delete from company_docs')
  assert.equal(await register(null), 'present')
})

test('새 ID의 다음 판은 별도 행으로 남아 기존 파일·자료 기록을 보존한다', async () => {
  assert.equal(await register(hash, 321), 'imported')
  const previous = await query('select * from company_docs where drive_file_id=$1', [file])
  const next = 'example-file-01', nextHash = '2'.repeat(64)
  const path = 'team/wkly-plan/' + next + '-' + nextHash + '.pdf'
  await db.query(`insert into storage.objects(bucket_id, name, metadata) values ('company-files',$1,
    '{"mimetype":"application/pdf","size":654}'::jsonb)`, [path])
  assert.equal(await register(nextHash, 654, next), 'imported')
  assert.equal(await register(nextHash, 654, next), 'present')
  assert.equal((await query('select count(*)::int as n from company_docs')).n, 2)
  assert.equal((await query('select count(*)::int as n from storage.objects')).n, 2)
  assert.deepEqual(await query('select * from company_docs where drive_file_id=$1', [file]), previous)
})
