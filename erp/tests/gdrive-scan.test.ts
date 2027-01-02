import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SCAN_MAX_FILES, missedBefore, tooBig, walkFolders, type ScanFile } from '../supabase/functions/gdrive/scan.ts'

const F = 'folder'
/** 부모 → 자식 목록으로 만든 가짜 드라이브 (한 쪽에 page 개씩) */
function fake(files: ScanFile[], page = 1000) {
  let calls = 0
  return {
    calls: () => calls,
    list: async (parents: string[], token?: string) => {
      calls++
      const all = files.filter(f => f.parents?.some(p => parents.includes(p)))
      const at = Number(token ?? 0)
      return { files: all.slice(at, at + page), nextPageToken: at + page < all.length ? String(at + page) : undefined }
    },
  }
}
const folder = (id: string, parent: string): ScanFile => ({ id, name: id, mimeType: F, parents: [parent] })
const file = (id: string, parent: string): ScanFile => ({ id, name: id, mimeType: 'x', parents: [parent] })

test('다섯 단계보다 깊은 폴더의 파일도 자리와 함께 찾는다', async () => {
  const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
  const files = [...names.map((n, i) => folder(n, i ? names[i - 1] : 'root')), file('deep', 'h')]
  const r = await walkFolders('root', F, fake(files).list)
  assert.equal(r.complete, true)
  assert.equal(r.found.find(x => x.file.id === 'deep')!.path, 'a/b/c/d/e/f/g/h')
})
test('파일 5,000개 · 폴더 300개도 빠짐없이, 적게 물어서', async () => {
  const files = Array.from({ length: 300 }, (_, i) => folder(`d${i}`, 'root'))
  for (let i = 0; i < 5000; i++) files.push(file(`f${i}`, `d${i % 300}`))
  const d = fake(files)
  const r = await walkFolders('root', F, d.list)
  assert.equal(r.found.length, 5300)
  assert.ok(d.calls() < 20, String(d.calls()))
  assert.equal(r.found.find(x => x.file.id === 'f301')!.path, 'd1')
})
test('쪽이 나뉘어도 이어서 받는다', async () => {
  const r = await walkFolders('root', F, fake(Array.from({ length: 25 }, (_, i) => file(`f${i}`, 'root')), 10).list)
  assert.equal(r.found.length, 25)
})
test('시간 · 개수 · 깊이에 걸리면 다 봤다고 하지 않는다', async () => {
  const files = [folder('a', 'root'), folder('b', 'a'), file('x', 'b')]
  let n = 0
  assert.deepEqual(await walkFolders('root', F, fake(files).list, { late: () => ++n > 1 }).then(r => [r.complete, r.timedOut]), [false, true])
  assert.equal((await walkFolders('root', F, fake(files).list, { maxDepth: 2 })).complete, false)
  assert.equal((await walkFolders('root', F, fake(files).list, { maxFiles: 1 })).complete, false)
})
test('오류는 삼키지 않는다(반만 본 목록으로 지우지 않게)', async () => {
  await assert.rejects(walkFolders('root', F, async () => { throw new Error('500') }), /500/)
})
test('폴더가 서로를 품어도 끝난다', async () => {
  const r = await walkFolders('root', F, fake([folder('a', 'root'), { ...folder('b', 'a'), parents: ['a'] }, { ...folder('a', 'b') }]).list)
  assert.equal(r.found.length, 2)
})
test('이틀 넘게 전에 만든 파일만 예전에 놓친 것', () => {
  const now = '2026-12-27T00:00:00Z'
  assert.equal(missedBefore('2026-12-20T00:00:00Z', now), true)
  assert.equal(missedBefore('2026-12-26T00:00:00Z', now), false)
  assert.equal(missedBefore(undefined, now), false)
})

test('아주 큰 폴더 하나가 5분 맞추기를 통째로 멈추지 않는다', () => {
  assert.equal(tooBig(61_531), true)
  assert.equal(tooBig(50_127), false)
  assert.equal(tooBig(null), false)
  assert.ok(52_000 < SCAN_MAX_FILES)
  // 훑기 전에 횟수를 먼저 저장해야 함수가 도중에 죽어도 세 번 뒤에 넘어감
  const code = readFileSync(new URL('../supabase/functions/gdrive/index.ts', import.meta.url), 'utf8')
  const wrote = code.indexOf('await save({ scan: [head, ...rest] })'), walked = code.indexOf('const n = await scanProject(')
  assert.ok(wrote > 0 && wrote < walked)
})

test('프로젝트 이름은 드라이브 폴더 이름으로 덮지 않는다(폴더 이름이 바뀐 때만 followFolder 가)', () => {
  const code = readFileSync(new URL('../supabase/functions/gdrive/index.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(code, /pullName/)
  // 사람이 다른 묶음에 둔 폴더는 상태를 바꿔도 그 묶음 안에서
  assert.match(code, /const dest = other \? company : division/)
})
