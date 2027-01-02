import test from 'node:test'
import assert from 'node:assert/strict'
import { canAddIn } from '../src/lib/driveAdd.ts'
import { groupYears } from '../supabase/functions/gdrive/folders.ts'
import { cameFilled, folderMoved, followMoves, type FolderSpot, type ScanFile } from '../supabase/functions/gdrive/scan.ts'

test('새 폴더 · 올리기: 올해와 다음 해 묶음 안에서만, 보관 폴더와 지난 해는 읽기만', () => {
  for (const p of [['#PROJECT_2027'], ['#PROJECT_2027', 'PJ2701-01 견본', '02.성과물'], ['#WKLY_2027', '01. 취재 자료'], ['#RESEARCH_2028']]) assert.ok(canAddIn(p, 2027), p.join('/'))
  for (const p of [[], ['공용 자료'], ['#2026_보관', '#ARTERIOR_2026', 'AR2611-07 견본'], ['#2027_보관', '#PROJECT_2027'], ['#ARTERIOR_2026', '견본'], ['#2027'], ['#PROJECT_2027 사본'], ['#2026_보관'.normalize('NFD'), '#PROJECT_2027']]) assert.ok(!canAddIn(p, 2027), p.join('/'))
})
test('살필 연도: 올해 · 지난해 · 다음 해 연번이 있거나 11월부터 다음 해까지', () => {
  const at = (d: string) => Date.parse(`${d}T12:00:00+09:00`)
  assert.deepEqual(groupYears(['PJ2701-01', null], at('2027-03-01')), [2027, 2026])
  assert.deepEqual(groupYears(['PJ2801-01'], at('2027-03-01')), [2027, 2026, 2028])
  assert.deepEqual(groupYears([], at('2027-11-01')), [2027, 2026, 2028])
  assert.deepEqual(groupYears(['PJ2801-01'], at('2028-01-01')), [2028, 2027])
})
test('옮긴 폴더 · 밖에서 채워져 들어온 폴더 알아보기', () => {
  const a = { project_id: 'p', path: null, name: '도면' }
  assert.ok(!folderMoved(a, { ...a, path: '' }))
  for (const b of [{ ...a, name: '도면2' }, { ...a, path: '02.성과물' }, { ...a, project_id: 'q' }]) assert.ok(folderMoved(a, b))
  assert.ok(cameFilled('2027-01-01T00:00:00Z', '2027-01-02T00:00:00Z'))
  assert.ok(!cameFilled('2027-01-01T23:30:00Z', '2027-01-02T00:00:00Z'))
  assert.ok(!cameFilled(undefined, '2027-01-02T00:00:00Z'))
})

test('옮긴 폴더 맞추기: 위쪽부터 옮기고 빼는 것은 맨 뒤 · 그대로인 폴더는 건드리지 않음 · 밖에서 온 폴더만 훑기', async () => {
  const old = '2026-01-01T00:00:00Z', now = '2027-01-02T00:00:00Z'
  const f = (id: string, name: string, parent: string, createdTime = old): [string, ScanFile] => [id, { id, name, parents: [parent], createdTime }]
  const fresh = new Map([f('in', '안', 'up'), f('up', '위', 'root'), f('same', '그대로', 'root'), f('out', '나감', 'else'), f('new', '들어옴', 'root'), f('kid', '들어온 것의 안', 'new'), f('made', '방금 만듦', 'root', '2027-01-01T23:59:00Z'), f('saved', '꺼낸 것', 'root')])
  const was = new Map<string, FolderSpot>(Object.entries({ in: { project_id: 'p', path: '예전 위', name: '안' }, up: { project_id: 'p', path: null, name: '예전 위' }, same: { project_id: 'p', path: null, name: '그대로' }, out: { project_id: 'p', path: null, name: '나감' }, trash: { project_id: 'p', path: null, name: '버림' }, saved: { project_id: 'p', path: '버림', name: '꺼낸 것' } }))
  const at: Record<string, string> = { root: '', up: '위', new: '들어옴' }, log: string[] = []
  const go = (late = () => false) => followMoves({ ids: ['in', 'trash', 'out', 'up', 'same', 'new', 'kid', 'made', 'saved'], fresh, was, now, late,
    locate: async p => (p! in at ? { project: 'p', path: at[p!] } : null), move: async (x, _, path) => { log.push(`${x.id}>${path}`) }, drop: async id => { log.push(`-${id}`) } })
  assert.deepEqual(await go(), { came: ['new'], done: true })
  assert.deepEqual(log, ['up>위', 'in>위/안', 'saved>꺼낸 것', '-trash', '-out'])
  assert.equal((await go(() => true)).done, false)
})
