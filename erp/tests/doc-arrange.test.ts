import { test } from 'node:test'
import assert from 'node:assert/strict'
import { docsGrouped, defaultGroups, type CompanyDoc, type DocGroupRow } from '../src/lib/companyRules.ts'
import { addGroup, draftOf, draftProblem, draftSave, dropGroup, moveDoc, placeGroup, renameGroup, stepDoc, stepGroup, undoSave, type ArrangeSave } from '../src/lib/docArrange.ts'

const doc = (id: string, file_name: string, o: Partial<CompanyDoc> = {}) => ({ id, title: id, file_name, category: '기획서', kind: '자료', mime: '', created_at: '2026-12-30T01:00:00Z', ...o }) as CompanyDoc
const docs = [doc('a', 'a.web.zip'), doc('b', 'b.pdf'), doc('c', 'c.pdf'), doc('d', 'd.pdf')]
const start = (list = docs, groups: DocGroupRow[] = defaultGroups('docs')) => draftOf(docsGrouped(list, undefined, groups, true))
const at = (d: ReturnType<typeof start>) => d.groups.filter(g => g.docs.length).map(g => `${g.name}:${g.docs.join('')}`).join(' ')

test('아무것도 안 바꾸면 보낼 것이 없고, 되돌려 놓아도 없다', () => {
  const f = start()
  assert.equal(draftSave(f, f, docs), null)
  assert.equal(draftSave(f, stepDoc(stepDoc(f, 'b', 1), 'b', -1), docs), null)
  assert.equal(draftSave(f, dropGroup(addGroup(f, 'n'), 'n', docs), docs), null)
})
test('새 묶음으로 옮기기: 옮긴 묶음만 적고 빠진 묶음의 차례는 적지 않는다', () => {
  const f = start(), d = moveDoc(moveDoc(renameGroup(addGroup(f, 'n'), 'n', ' 기획 '), 'c', 'n'), 'a', 'n', 'c')
  assert.equal(at(d), ' 기획 :ac PDF:bd')
  const s = draftSave(f, d, docs)!
  assert.deepEqual(s.docs, [{ id: 'a', group_id: 'n', group_sort: 1 }, { id: 'c', group_id: 'n', group_sort: 2 }])
  assert.deepEqual(s.groups[0], { id: 'n', name: '기획', sort: 1 })
})
test('묶음을 지우면 자료는 형식대로 돌아간다 · 기본 묶음은 지우지 못한다', () => {
  const groups: DocGroupRow[] = [{ id: 'n', tab: 'docs', auto: null, name: '기획', sort: 0 }, ...defaultGroups('docs')]
  const list = docs.map(x => (x.id < 'c' ? { ...x, group_id: 'n' } : x)), f = start(list, groups), d = dropGroup(f, 'n', list)
  assert.equal(at(f), '기획:ab PDF:cd'); assert.equal(at(d), '움직이는 효과 버전:a PDF:cdb')
  const s = draftSave(f, d, list)!
  assert.deepEqual(s.removed, ['n']); assert.ok(s.docs.every(x => x.group_id === null))
  assert.equal(dropGroup(f, 'PDF', list), f)
})
test('이름만 바꾸면 묶음과 차례는 그대로 보낸다', () => {
  const f = start(), s = draftSave(f, { ...f, titles: { b: ' 새 이름 ', c: 'c' } }, docs)!
  assert.deepEqual(s.docs, [{ id: 'b', group_id: null, group_sort: null, title: '새 이름' }])
})
test('빈 이름 · 같은 이름은 저장하지 않는다', () => {
  const f = start()
  assert.match(draftProblem(addGroup(f, 'n'))!, /이름을 적어/); assert.match(draftProblem(renameGroup(f, 'PDF', '문서 파일'))!, /둘입니다/)
  assert.match(draftProblem({ ...f, titles: { a: ' ' } })!, /자료 이름/); assert.equal(draftProblem(stepGroup(f, 'PDF', -1)), null)
})
test('보이는 차례: 정하지 않은 새 자료가 앞 · 모르는 묶음은 형식대로 · 빈 묶음은 숨김', () => {
  const list = [doc('x', 'x.pdf', { group_sort: 2 }), doc('y', 'y.pdf', { group_sort: 1 }), doc('new', 'n.pdf', { group_id: 'gone' })]
  assert.deepEqual(docsGrouped(list).map(g => [g.group.name, g.docs.map(d => d.id)]), [['PDF', ['new', 'y', 'x']]])
})
test('폴더를 다른 폴더의 앞 · 뒤로 옮긴다', () => {
  const f = start(), ids = (d: typeof f) => d.groups.map(g => g.id), [w, pdf, file, plan] = ids(f)
  assert.deepEqual(ids(placeGroup(f, plan, w, false)), [plan, w, pdf, file])
  assert.deepEqual(ids(placeGroup(f, w, pdf, true)), [pdf, w, file, plan])
  assert.equal(placeGroup(f, 'PDF', 'PDF', true), f); assert.equal(placeGroup(f, '없음', 'PDF', true), f)
})
test('되돌리기는 저장 앞의 폴더 · 차례 · 이름으로 정확히 돌아간다', () => {
  const groups: DocGroupRow[] = [{ id: 'n', tab: 'docs', auto: null, name: '기획', sort: 1 }, ...defaultGroups('docs').map(g => ({ ...g, sort: g.sort + 1 }))]
  const list = docs.map(x => (x.id < 'c' ? { ...x, group_id: 'n', group_sort: x.id === 'a' ? 2 : 1 } : x))
  const run = (g: DocGroupRow[], l: CompanyDoc[], s: ArrangeSave) => [
    [...g.filter(x => !s.removed.includes(x.id) && !s.groups.some(y => y.id === x.id)), ...s.groups.map(y => ({ tab: 'docs' as const, auto: g.find(x => x.id === y.id)?.auto ?? null, ...y }))],
    l.map(d => { const x = s.docs.find(y => y.id === d.id); return x ? { ...d, group_id: x.group_id, group_sort: x.group_sort, title: x.title ?? d.title } : d })] as [DocGroupRow[], CompanyDoc[]]
  const look = (g: DocGroupRow[], l: CompanyDoc[]) => JSON.stringify(docsGrouped(l, undefined, g, true).map(b => [b.group.id, b.group.name, b.docs.map(d => d.id + d.title)]))
  const f = start(list, groups)
  for (const next of [dropGroup(f, 'n', list), moveDoc(f, 'c', 'n', 'b'), moveDoc(renameGroup(addGroup(f, 'x'), 'x', '새것'), 'a', 'x'), placeGroup(f, 'n', 'PDF', true), { ...f, titles: { b: '딴 이름' } }]) {
    const s = draftSave(f, next, list)!, [g2, l2] = run(groups, list, s)
    assert.notEqual(look(g2, l2), look(groups, list))
    assert.equal(look(...run(g2, l2, undoSave(s, groups, list))), look(groups, list))
  }
})
