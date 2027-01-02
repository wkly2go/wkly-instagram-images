// 하위 폴더를 통째로 옮기거나 빼면 그 안의 색인도 함께 — 드라이브는 폴더 하나만 알려 주므로 DB 함수가 안을 고침
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite(), [P, Q] = [randomUUID(), randomUUID()], DIR = 'application/vnd.google-apps.folder'
const all = async () => Object.fromEntries((await db.query('select id, project_id, path from drive_index order by id')).rows.map(r => [r.id, `${r.project_id === P ? 'P' : 'Q'}:${r.path ?? ''}`]))
const under = async (...a) => (await db.query('select drive_index_under($1,$2,$3) n', [a[0], a[1] ?? null, a[2] ?? null])).rows[0].n
before(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role;
  create table drive_index(id text primary key,project_id uuid,parent_id text,path text,name text not null,mime_type text);
  create index on drive_index(parent_id);`)
  const sql = await readFile(new URL('../supabase/migrations/20270102170000_drive_index_under.sql', import.meta.url), 'utf8')
  await db.exec(sql); await db.exec(sql)
})
const reset = async () => {
  await db.exec('truncate drive_index')
  for (const r of [['d', null, 'root', '도면', DIR], ['d1', '도면', 'd', '1차', DIR], ['f', '도면/1차', 'd1', 'a.dwg', 'x'], ['g', '도면', 'd', 'b.pdf', 'x'], ['s', '도면 사본', 'e', '같은 이름으로 시작.pdf', 'x'], ['z', null, 'root', 'z.pdf', 'x']])
    await db.query('insert into drive_index(id,path,parent_id,name,mime_type,project_id) values($1,$2,$3,$4,$5,$6)', [...r, P])
}
test('이름을 바꾸거나 옮기면 안의 줄만 새 경로로 · 이름이 비슷한 다른 폴더는 그대로', async () => {
  await reset()
  assert.equal(await under('d', P, '02.성과물/도면'), 3)
  assert.deepEqual(await all(), { d: 'P:', d1: 'P:02.성과물/도면', f: 'P:02.성과물/도면/1차', g: 'P:02.성과물/도면', s: 'P:도면 사본', z: 'P:' })
  assert.equal(await under('d', P, '02.성과물/도면'), 0, '다시 불러도 같음')
})
test('다른 프로젝트로 옮기면 안의 줄도 그 프로젝트로', async () => {
  await reset()
  await under('d1', Q, '받은 것/1차')
  assert.deepEqual(await all(), { d: 'P:', d1: 'P:도면', f: 'Q:받은 것/1차', g: 'P:도면', s: 'P:도면 사본', z: 'P:' })
})
test('밖으로 나가거나 지운 폴더는 안의 줄만 빠짐', async () => {
  await reset()
  assert.equal(await under('d'), 3)
  assert.deepEqual(Object.keys(await all()), ['d', 's', 'z'])
})
test('서로 물린 폴더가 있어도 끝남 · 화면에서는 부르지 못함', async () => {
  await reset()
  await db.query(`insert into drive_index values('x1','${P}','x2','a','x1','${DIR}'),('x2','${P}','x1','a','x2','${DIR}')`)
  assert.ok((await under('x1', P, 'n')) >= 1)
  assert.ok((await under('x1')) >= 1)
  await db.exec('set role authenticated')
  await assert.rejects(under('d'))
  await db.exec('reset role')
})
