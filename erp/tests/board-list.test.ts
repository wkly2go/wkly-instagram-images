// 위클리 보드 목록 (2027-01-01) — 이름은 모두 지어낸 것
import test from 'node:test'
import assert from 'node:assert/strict'
import { boardsOf, findBoards, groupByProject, nextBoardTitle } from '../src/lib/boardList.ts'
import { previewDue } from '../src/lib/board.ts'
import type { ProjectBoard } from '../src/lib/boardApi.ts'

const B = (id: string, title: string, project_id: string | null, updated_at: string, is_template = false): ProjectBoard => ({ id, title, project_id, is_template, version: 1, created_by: null, updated_by: null, created_at: updated_at, updated_at })
const list = [B('1', '공통 보드 1', null, '2027-01-01'), B('2', '동선 스케치', 'p1', '2027-01-03'), B('3', '회의 틀', null, '2027-01-04', true), B('4', '전기 배선', 'p2', '2027-01-02'), B('5', '없어진 프로젝트 보드', 'gone', '2026-12-01')]

test('전체는 템플릿을 빼고 최근 것부터', () => {
  assert.deepEqual(boardsOf('전체', list).map(b => b.id), ['2', '4', '1', '5'])
  assert.deepEqual(boardsOf('공통', list).map(b => b.id), ['1'])
  assert.deepEqual(boardsOf('템플릿', list).map(b => b.id), ['3'])
  assert.deepEqual(boardsOf('프로젝트', list).map(b => b.id), ['2', '4', '5'])
})

test('프로젝트 이름으로도 찾고, 낱말은 모두 들어 있어야 함 · 풀어쓴 한글도 같은 글자', () => {
  const label = (id: string) => (id === 'p1' ? 'TEST-01 예시 매장' : 'TEST-02 샘플 전시')
  assert.deepEqual(findBoards(list, '예시', label).map(b => b.id), ['2'])
  assert.deepEqual(findBoards(list, 'test-02 배선', label).map(b => b.id), ['4'])
  assert.deepEqual(findBoards(list, '동선'.normalize('NFD'), label).map(b => b.id), ['2'])
  assert.equal(findBoards(list, '예시 배선', label).length, 0)
  assert.equal(findBoards(list, '  ', label).length, list.length)
})

test('프로젝트를 볼 수 없어도 보드를 빠뜨리지 않음', () => {
  const g = groupByProject(list, [{ id: 'p1', label: '가' }, { id: 'p2', label: '나' }])
  assert.deepEqual(g.map(x => [x.label, x.boards.length]), [['가', 1], ['나', 1], ['프로젝트를 찾을 수 없음', 1]])
})

test('새 보드 이름은 이미 있는 번호를 피함', () => {
  assert.equal(nextBoardTitle('공통 보드', []), '공통 보드 1')
  assert.equal(nextBoardTitle('공통 보드', [{ title: '공통 보드 2' }]), '공통 보드 3')
})

test('미리보기는 연 뒤 한 번, 그다음은 고치고 20초 조용할 때만', () => {
  const now = 1_000_000
  assert.equal(previewDue({ version: 3, previewVersion: 3 }, false, now, now), false)
  assert.equal(previewDue({ version: 4, previewVersion: 3 }, false, now, now), true)
  assert.equal(previewDue({ version: 5, previewVersion: 4 }, true, now - 5_000, now), false)
  assert.equal(previewDue({ version: 5, previewVersion: 4 }, true, now - 20_000, now), true)
  assert.equal(previewDue({ version: 5, previewVersion: 4 }, true, 0, now), false) // 이미 해 본 판은 되풀이하지 않음
})
