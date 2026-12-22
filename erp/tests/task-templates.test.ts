import assert from 'node:assert/strict'
import test from 'node:test'
import { TASK_TEMPLATES, defaultStart, planFrom, savedMessage, suggestTemplate, templateRef, templateTask } from '../src/lib/taskTemplates.ts'

const dow = (k: string) => new Date(`${k}T00:00:00Z`).getUTCDay()
const tpl = (k: string) => TASK_TEMPLATES.find(t => t.key === k)!

test('기본 템플릿 3개 · 단계 순서', () => {
  assert.deepEqual(TASK_TEMPLATES.map(t => t.key), ['popup', 'interior', 'festival'])
  assert.deepEqual(tpl('popup').steps.map(s => s.title), ['기획', '디자인', '제작 발주', '설치', '운영', '철수'])
  assert.deepEqual(tpl('interior').steps.map(s => s.title), ['실측', '설계', '견적', '발주', '시공', '준공 점검'])
  assert.deepEqual(tpl('festival').steps.map(s => s.title), ['기획', '섭외', '제작', '리허설', '본행사', '정산'])
  for (const t of TASK_TEMPLATES) {
    for (let i = 1; i < t.steps.length; i++) assert.ok(t.steps[i].offset >= t.steps[i - 1].offset, `${t.key} 순서`)
    for (const s of t.steps) assert.ok(s.days >= 1 && s.offset >= 0 && s.phase)
  }
})

test('시작일에서 날짜 계산', () => {
  // 2027-01-04 = 월요일
  const lines = planFrom(tpl('popup'), '2027-01-04')
  assert.equal(lines.length, 6)
  assert.deepEqual(lines[0], { key: 'popup:0', title: '기획', phase: '기획', start_date: '2027-01-04', due_date: '2027-01-08' })
  assert.deepEqual([lines[1].start_date, lines[1].due_date], ['2027-01-09', '2027-01-15'])
  assert.deepEqual([lines[5].start_date, lines[5].due_date], ['2027-02-10', '2027-02-10'])
})

test('시작이 일요일이면 월요일로 · 마감은 그대로(시작보다 앞서면 시작일)', () => {
  // 2027-01-03 = 일요일
  const lines = planFrom(tpl('interior'), '2027-01-03')
  assert.deepEqual([lines[0].start_date, lines[0].due_date], ['2027-01-04', '2027-01-04']) // 하루짜리: 마감도 월요일
  assert.deepEqual([lines[1].start_date, lines[1].due_date], ['2027-01-04', '2027-01-13']) // 계산한 그대로
  // 어느 요일에 시작해도 일요일 시작은 없음 · 마감은 시작보다 앞서지 않음
  for (const t of TASK_TEMPLATES) for (let d = 1; d <= 14; d++) {
    for (const l of planFrom(t, `2027-03-${String(d).padStart(2, '0')}`)) {
      assert.notEqual(dow(l.start_date), 0, `${t.key} ${l.title}`)
      assert.ok(l.due_date >= l.start_date)
    }
  }
})

test('달 · 해 넘김 · 잘못된 날짜', () => {
  const lines = planFrom(tpl('festival'), '2026-12-22')
  assert.equal(lines[5].due_date, '2027-01-25')
  assert.deepEqual(planFrom(tpl('popup'), ''), [])
  assert.deepEqual(planFrom(tpl('popup'), '2027-02-31'), [])
  assert.deepEqual(planFrom(tpl('popup'), '27.01.04'), [])
})

test('먼저 골라 둘 템플릿 · 출처', () => {
  assert.equal(suggestTemplate({ category: '팝업', name: '성수 팝업' }), 'popup')
  assert.equal(suggestTemplate({ category: '설계', name: '사옥' }), 'interior')
  assert.equal(suggestTemplate({ category: '캠페인', name: '가을 페스티벌' }), 'festival')
  assert.equal(suggestTemplate({ category: '기타', name: '' }), 'popup')
  assert.equal(templateRef('popup'), 'template:popup')
})

test('처음 시작일은 프로젝트 시작일과 오늘 중 늦은 날', () => {
  assert.equal(defaultStart('2026-10-01', '2026-12-22'), '2026-12-22') // 지난 시작일 → 오늘
  assert.equal(defaultStart('2027-02-01', '2026-12-22'), '2027-02-01')
  assert.equal(defaultStart(null, '2026-12-22'), '2026-12-22')
  assert.equal(defaultStart('', '2026-12-22'), '2026-12-22')
  assert.equal(defaultStart('27.02.01', '2026-12-22'), '2026-12-22')
})

test('저장하는 할 일은 담당을 비움 (출근 계획 · 배정 알림이 저절로 생기지 않게)', () => {
  for (const t of TASK_TEMPLATES) for (const l of planFrom(t, '2027-01-04')) {
    const row = templateTask('p1', t.key, l)
    assert.equal(row.assignee_id, null, `${t.key} ${l.title}`)
    assert.equal(row.project_id, 'p1')
    assert.equal(row.origin_ref, `template:${t.key}`)
    assert.equal(row.status, '할 일')
    assert.deepEqual([row.title, row.phase, row.start_date, row.due_date], [l.title, l.phase, l.start_date, l.due_date])
    assert.ok(!('origin' in row))
  }
})

test('만든 뒤 알림: 모두 · 중간에 멈춤', () => {
  const titles = tpl('popup').steps.map(s => s.title)
  assert.equal(savedMessage(titles, 6), '할 일 6건을 만들었습니다. 프로젝트 일정에서 보입니다.')
  assert.equal(savedMessage(titles, 3), '6건 중 3건을 만들었습니다(기획 · 디자인 · 제작 발주). 나머지(설치 · 운영 · 철수)는 직접 추가해 주세요.')
})
