import assert from 'node:assert/strict'
import test from 'node:test'
import { buildArchive, searchArchive, topVendors, type ArcProject } from '../src/lib/projectArchive.ts'

const P = (id: string, o: Partial<ArcProject> = {}): ArcProject => ({ id, code: `AR2610-0${id}`, name: `팝업 ${id}`, client_id: 'c1', category: '팝업', status: '완료', start_date: '2026-10-01', end_date: '2026-10-10', location: '성수', description: null, ...o })
const pay = (project_id: string, payee: string, category: string, o: Record<string, string> = {}) => ({ project_id, direction: '지급', payee, category, status: '완료', ...o })

test('끝난 프로젝트만 · 업체는 공사구분별 · 금액 없음', () => {
  const projects = [P('1', { end_date: '2026-10-10', lessons: '목공은 현장 실측 뒤 발주' }), P('2', { end_date: '2026-11-20', name: '더현대 팝업' }), P('3', { status: '진행' }), P('4', { code: 'AR0000', name: '경영업무' })]
  const payments = [pay('1', '남영공사', '목공'), pay('1', '남영공사', '목공'), pay('1', '가나목공', '목공'), pay('1', '신명기획', '실사출력'), pay('1', '쿠팡', '자재 구매'), pay('1', '홍길동', '노무비'), pay('1', '광고주사', '광고주', { direction: '수금' }), pay('1', '취소업체', '전기', { status: '취소' }), pay('2', '남영공사', '목공'), pay('3', '남영공사', '목공')]
  const tasks = [{ project_id: '1', status: '완료', phase: '시공' }, { project_id: '1', status: '할 일', phase: '시공' }, { project_id: '1', status: '완료', phase: '철거' }]
  const cards = buildArchive(projects, [{ id: 'c1', name: '오브제랩' }], tasks, payments)
  assert.deepEqual(cards.map(c => c.project.id), ['2', '1'], '최근에 끝난 것부터 · 진행 중 · 경영업무 제외')
  const c1 = cards[1]
  assert.deepEqual(c1.vendors, [{ category: '목공', names: ['남영공사', '가나목공'] }, { category: '실사출력', names: ['신명기획'] }])
  assert.equal(c1.vendorCount, 3)
  assert.equal(c1.days, 10)
  assert.deepEqual([c1.tasksDone, c1.tasksAll, c1.phases], [2, 3, ['시공', '철거']])
  assert.equal(c1.client, '오브제랩')
  assert.ok(!/\d{4,}원|amount/.test(JSON.stringify(c1)), '금액은 카드에 없음')
  assert.deepEqual(searchArchive(cards, '남영공사').map(c => c.project.id), ['2', '1'])
  assert.deepEqual(searchArchive(cards, '실측 목공').map(c => c.project.id), ['1'], '낱말을 모두 담은 것만 · 참고할 점도 찾음')
  assert.deepEqual(searchArchive(cards, '더현대').map(c => c.project.id), ['2'])
  assert.equal(searchArchive(cards, '  ').length, 2)
  assert.deepEqual(topVendors(cards), [{ name: '남영공사', projects: 2 }])
})
