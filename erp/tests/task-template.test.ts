import assert from 'node:assert/strict'
import test from 'node:test'
import { reusable, similarProjects, templateFrom, withoutExisting, type TplProject, type TplTask } from '../src/lib/taskTemplate.ts'

const P = (id: string, o: Partial<TplProject> = {}): TplProject => ({ id, code: `AR2610-0${id}`, name: `프로젝트 ${id}`, category: '팝업', division: 'AR', status: '완료', start_date: '2026-10-01', end_date: '2026-10-30', client_id: null, ...o })
let n = 0
const T = (project_id: string, title: string, o: Partial<TplTask> = {}): TplTask => ({ id: `t${++n}`, project_id, title, due_date: null, created_at: `2026-10-01T00:00:${String(n).padStart(2, '0')}Z`, ...o })

test('틀에 넣을 수 있는 할 일', () => {
  assert.equal(reusable(T('1', '현장 실측')), true)
  assert.equal(reusable(T('1', '[공정] 목공 · 벽체')), false)
  assert.equal(reusable(T('1', '[문의 답장] 브랜드 — 24시간 안')), false)
  assert.equal(reusable(T('1', '메일에서 온 일정', { origin: '메일' })), false)
  assert.equal(reusable(T('1', '회의록에서', { origin_ref: 'meeting:x:y' })), false)
  assert.equal(reusable(T('1', ' ')), false)
})

test('비슷한 프로젝트 고르기', () => {
  const target = P('9', { name: '더현대 대구 포켓몬 팝업', status: '문의', client_id: 'c1' })
  const projects = [P('1', { name: '더현대 서울 포켓몬 팝업' }), P('2', { name: '성수 캠페인', category: '캠페인' }), P('3', { name: '연남 팝업', client_id: 'c1', status: '진행' }), P('4', { name: '할 일이 적은 팝업' }), P('5', { name: '경영업무', code: 'AR0000' }), target]
  const tasks = [...['일 a', '일 b', '일 c', '일 d'].map(x => T('1', x)), ...['일 a', '일 b', '일 c'].map(x => T('2', x)), ...['일 a', '일 b', '일 c'].map(x => T('3', x)), T('4', '일 a'), ...['일 a', '일 b', '일 c'].map(x => T('5', x)), ...['일 a', '일 b', '일 c'].map(x => T('9', x))]
  const r = similarProjects(target, projects, tasks)
  assert.deepEqual(r.map(x => x.project.id), ['1', '3', '2'], '자기 자신 · 할 일 3건 미만 · 경영업무는 빠짐')
  assert.equal(r[0].count, 4)
  assert.ok(r[0].score > r[1].score && r[1].score > r[2].score)
})

test('날짜를 새 프로젝트에 맞춰 옮김', () => {
  const src = P('1', { start_date: '2026-10-01' })
  const tasks = [
    T('1', '현장 실측', { start_date: '2026-10-03', due_date: '2026-10-05', phase: '기획' }),
    T('1', '시안 보내기', { due_date: '2026-10-12' }),
    T('1', '현장  실측'),
    T('1', '날짜 없는 일'),
    T('1', '[공정] 목공', { origin_ref: 'design:1' }),
    T('2', '다른 프로젝트 일', { due_date: '2026-10-02' }),
  ]
  const r = templateFrom(src, tasks, '2027-01-10')
  assert.deepEqual(r.map(x => [x.title, x.phase, x.start_date, x.due_date]), [
    ['현장 실측', '기획', '2027-01-12', '2027-01-14'],
    ['시안 보내기', null, null, '2027-01-21'],
    ['날짜 없는 일', null, null, null],
  ])
  assert.deepEqual(templateFrom(src, tasks, null).map(x => x.due_date), [null, null, null], '새 프로젝트에 시작일이 없으면 날짜 없이')
  // 원래 프로젝트 시작일이 할 일보다 늦게 적혀 있으면 가장 이른 할 일 날짜가 기준
  assert.equal(templateFrom(P('1', { start_date: '2026-10-20' }), tasks, '2027-01-10')[0].start_date, '2027-01-10')
  assert.deepEqual(withoutExisting(r, [{ title: ' 현장 실측 ' }]).map(x => x.title), ['시안 보내기', '날짜 없는 일'])
})
