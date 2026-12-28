// 현장 사진 폴더별 장수(DB 함수)가 화면 규칙과 같은 셈인지 · 숨김 · 참고 · 기록에 있는 파일을 빼는지 · 못 볼 사람은 못 보는지
import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { indexFolderRows, siteFolders, dayGroups } from '../src/lib/fieldPhotos.ts'
import { build } from 'esbuild'

const { outputFiles } = await build({ entryPoints: [new URL('../src/lib/gdrive.ts', import.meta.url).pathname], bundle: true, write: false, platform: 'node', format: 'esm', packages: 'external', define: { 'import.meta.env': '{}' }, logLevel: 'silent' })
const { isHiddenName, isReferencePath } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`)

const db = new PGlite()
const [A, OUT, P, P2, BIG] = Array.from({ length: 5 }, () => randomUUID())
const SITE = '03.현장일보/01.현장사진'
let n = 0
const file = (parent_id, path, name, mime_type = 'image/jpeg', project_id = P) => ({ id: `f${++n}`, project_id, parent_id, path, name, mime_type, size: 10 + n, synced_at: '2026-12-01T00:00:00+00:00', modified_at: `2026-12-${String(1 + (n % 27)).padStart(2, '0')}T00:00:00+00:00` })
const rows = [
  file('nfd', `${SITE}/20260430`.normalize('NFD'), 'b.jpg'), file('nfd', `${SITE}/20260430`.normalize('NFD'), 'a.mov', 'video/quicktime'),
  file('done', '04.준공사진', '사진.jpg'.normalize('NFD')), file('done', '04.준공사진', '._x.jpg'), file('done', '04.준공사진', '참고 이미지.jpg'), file('done', '04.준공사진', 'memo.pdf', 'application/pdf'),
  file('ref', '00.참고자료/현장', 'r.jpg'), file('refnfd', '00.참고자료/현장'.normalize('NFD'), 'r.jpg'), file('plan', '02.도면', 'p.jpg'), file('nopath', null, 'q.jpg'),
  file('day', `${SITE}/261213_현장사진`, '2.jpg'), file('day', `${SITE}/261213_현장사진`, '1.jpg'), file('day', `${SITE}/261213_현장사진`, '.hide.jpg'),
  file('rec', '05.실측', 'only.jpg'), file('mix', '06.시공', 'x.jpg'), file('mix', '06.시공', 'y.jpg'),
  file('other', SITE, 'z.jpg', 'image/jpeg', P2),
]
const RECORDED = rows.filter(r => r.parent_id === 'rec' || (r.parent_id === 'mix' && r.name === 'x.jpg') || (r.parent_id === 'day' && r.name === '1.jpg'))
const put = async list => {
  for (let i = 0; i < list.length; i += 500) await db.query('insert into drive_index select * from jsonb_populate_recordset(null::drive_index,$1)', [JSON.stringify(list.slice(i, i + 500))])
}
before(async () => {
  await db.exec(`create role authenticated;create role anon;create schema auth;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create table drive_index(id text primary key,project_id uuid,parent_id text,path text,name text,mime_type text,size bigint,modified_at timestamptz,synced_at timestamptz default now());
  create table field_uploads(id uuid primary key default gen_random_uuid(),project_id uuid,files jsonb,created_at timestamptz default now());
  alter table drive_index enable row level security;create policy r on drive_index for select to authenticated using(auth.uid()='${A}');
  alter table field_uploads enable row level security;create policy r on field_uploads for select to authenticated using(auth.uid()='${A}');`)
  const sql = await readFile(new URL('../supabase/migrations/20261228120000_site_photo_folders.sql', import.meta.url), 'utf8')
  await db.exec(sql)
  await db.exec(sql)
  await db.exec('grant usage on schema auth,public to authenticated,anon;grant select on all tables in schema public to authenticated')
  await put(rows)
  await db.query('insert into field_uploads(project_id,files) values($1,$2),($1,$3)', [P, JSON.stringify(RECORDED.map(r => ({ id: r.id, name: r.name }))), '{}'])
  await put(Array.from({ length: 1500 }, (_, i) => file(`big${i}`, `현장/${i}`, 'a.jpg', 'image/jpeg', BIG)))
})
after(() => db.close())
async function folders(user, project = P, role = 'authenticated') {
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user])
  await db.exec(`set role ${role}`)
  try { return (await db.query('select public.site_photo_folders($1) r', [project])).rows[0].r } finally { await db.exec('reset role') }
}
const tidy = list => list.map(f => ({ ...f, latest: f.latest && new Date(f.latest).toISOString(), files: f.files && [...f.files].sort((a, b) => a.id.localeCompare(b.id)) })).sort((a, b) => a.id.localeCompare(b.id))

test('폴더별 장수가 화면 규칙과 같다 (맥 한글 이름 · 숨김 · 참고 자료 · 기록에 있는 파일)', async () => {
  const got = await folders(A)
  const seen = new Set(RECORDED.map(r => r.id))
  // 화면 쪽 셈: 보이는 파일에서 기록에 있는 것을 뺌 (그날 폴더의 파일 목록은 화면이 합치므로 그대로 옴)
  const visible = rows.filter(r => r.project_id === P && !isHiddenName(r.name) && !isReferencePath(r.name, r.path?.normalize('NFC')))
  const want = indexFolderRows(visible.filter(r => !seen.has(r.id)))
  const whole = indexFolderRows(visible)
  for (const w of want) if (w.files) w.files = whole.find(x => x.id === w.id).files
  assert.deepEqual(tidy(got), tidy(want))
  assert.deepEqual(got.map(f => f.id).sort(), ['day', 'done', 'mix', 'nfd'])
})
test('그날 폴더는 기록과 합쳐 한 번씩만 · 나머지 폴더는 장수만', async () => {
  const up = [{ shot_on: '2026-12-13', uploaded_by: 'kim', files: [{ id: RECORDED.find(r => r.parent_id === 'day').id, name: '1.jpg', mime: 'image/jpeg', size: 1 }] }]
  const g = dayGroups(up, siteFolders(await folders(A)))
  assert.deepEqual(g.days.map(d => [d.day, d.files.map(f => f.name)]), [['2026-12-13', ['1.jpg', '2.jpg']]])
  assert.ok(g.rest.every(f => f.files === null))
  assert.equal(g.rest.find(f => f.id === 'mix').images, 1)
})
test('드라이브에서 폴더 이름을 바꿔 경로가 섞여도 한 폴더는 한 줄 (새 이름으로)', async () => {
  const pid = randomUUID()
  await put([file('ren', '현장/준공', 'a.jpg', 'image/jpeg', pid), file('ren', '현장/준공', 'b.jpg', 'image/jpeg', pid), { ...file('ren', '현장/준공 완료', 'c.jpg', 'image/jpeg', pid), synced_at: '2026-12-02T00:00:00+00:00' }])
  const got = await folders(A, pid)
  assert.deepEqual(got.map(f => [f.id, f.path, f.images]), [['ren', '현장/준공 완료', 3]])
})
test('폴더가 1,000개를 넘어도 잘리지 않는다 · 없으면 빈 목록', async () => {
  assert.equal((await folders(A, BIG)).length, 1500)
  assert.deepEqual(await folders(A, randomUUID()), [])
})
test('볼 권한이 없으면 비어 있고, 로그인하지 않으면 부를 수 없다', async () => {
  assert.deepEqual(await folders(OUT), [])
  await assert.rejects(folders(A, P, 'anon'), /permission denied/)
})
