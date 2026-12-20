import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cleanFolded, splitFolded, unusedMenus } from '../src/lib/menuFold.ts'
import { weeklyEdited } from '../src/lib/weeklyAuto.ts'

// 메뉴 접기 · 주간 보고 자동 취합 (2026-12-20 · 관리자 보고서 '인트라넷 제안 (12/20)' 5번)

test("접어 둔 메뉴 값은 메뉴 열쇠만 받고 '관리'는 접지 않는다", () => {
  assert.deepEqual(cleanFolded(['ilwi', 'designLearn', 'ilwi', 'admin', '', 3, null, 'a b', '../x', 'x'.repeat(31)]), ['ilwi', 'designLearn'])
  assert.deepEqual(cleanFolded('ilwi'), [])
  assert.deepEqual(cleanFolded(null), [])
  assert.equal(cleanFolded(Array.from({ length: 60 }, (_, i) => `menu${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`)).length, 40)
})

test('접어 둔 메뉴는 제 묶음에서 빠져 맨 아래 묶음으로 (원래 순서 그대로) · 없어지지 않는다', () => {
  const groups = [{ label: '업무', tabs: ['my', 'approvals', 'projects'] }, { label: '설계·견적', tabs: ['site', 'design', 'ilwi'] }, { label: '관리자 전용', tabs: ['agents', 'ledger', 'admin'] }]
  const s = splitFolded(groups, ['ilwi', 'ledger', 'design', 'nope'])
  assert.deepEqual(s.groups.map(g => g.tabs), [['my', 'approvals', 'projects'], ['site'], ['agents', 'admin']])
  assert.deepEqual(s.folded, ['design', 'ilwi', 'ledger'])
  const all = groups.flatMap(g => g.tabs).sort()
  assert.deepEqual([...s.groups.flatMap(g => g.tabs), ...s.folded].sort(), all, '모든 메뉴가 어딘가에 남음')
  assert.deepEqual(splitFolded(groups, []).folded, [])
})

test("'30일 기록 없음' 표시는 메뉴와 꼭 맞는 기능만 (광고 · 영업처럼 섞인 메뉴는 표시하지 않음)", () => {
  const items = [{ name: '회계 장부', n: 0 }, { name: '설계 · 견적', n: 0 }, { name: '일위대가', n: 4 }, { name: '스펙북', n: 0 }, { name: '영업 발송', n: 0 }, { name: '콘텐츠 게시', n: 0 }, { name: '프로젝트', n: 120 }, { name: '정부지원 검토' }]
  assert.deepEqual(unusedMenus(items).sort(), ['design', 'designCards', 'designMaterials', 'designOrders', 'gov', 'ledger'])
  assert.deepEqual(unusedMenus([]), [])
})

test("주간 보고의 '덧붙임' 표시: 자동으로 채워진 뒤 사람이 고쳤을 때만", () => {
  const base = { summary: '이번 주 기록 3건', next_plan: null }
  assert.equal(weeklyEdited({ ...base, auto_draft_at: '2026-12-18T07:30:00Z', updated_at: '2026-12-18T07:30:00Z' }), false)
  assert.equal(weeklyEdited({ ...base, auto_draft_at: '2026-12-18T07:30:00Z', updated_at: '2026-12-18T07:30:40Z' }), false, '같은 순간의 저장은 자동 채움')
  assert.equal(weeklyEdited({ ...base, auto_draft_at: '2026-12-18T07:30:00Z', updated_at: '2026-12-19T01:00:00Z' }), true)
  assert.equal(weeklyEdited({ ...base, auto_draft_at: null, updated_at: '2026-12-19T01:00:00Z' }), true, '자동 채움 없이 글이 있으면 사람이 쓴 것')
  assert.equal(weeklyEdited({ summary: ' ', next_plan: null, auto_draft_at: null, updated_at: '2026-12-19T01:00:00Z' }), false)
})

test('주간 보고에는 제출 단추가 없고, 서버는 팀원에게 초안 알림을 보내지 않는다', () => {
  const ui = readFileSync(new URL('../src/components/WeeklyReport.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(ui, /주간 보고 제출|제출 취소|submit/)
  assert.match(ui, /자동 취합 · 제출 없음/)
  const sql = readFileSync(new URL('../supabase/migrations/20261220140000_weekly_auto_menu_fold.sql', import.meta.url), 'utf8')
  assert.doesNotMatch(sql, /notify\([^;]*주간 보고 초안/, '팀원에게 초안 알림을 보내는 줄이 다시 들어오면 안 됨')
  assert.equal((sql.match(/public\.notify\(/g) ?? []).length, 1, '알림은 월요일 대표 취합본 한 곳뿐')
  assert.match(sql, /지난주 주간 보고 취합 · /)
  assert.match(sql, /p\.title = '대표'/, '취합본은 대표에게만')
  // 메뉴 접기 함수는 관리자만 · 로그인 없는 권한은 거둠
  assert.match(sql, /if not public\.is_admin\(\) then/)
  assert.match(sql, /revoke all on function public\.menu_fold_set\(text\[\]\) from public, anon/)
})
