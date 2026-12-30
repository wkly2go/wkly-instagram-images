import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { byRecord, CHECK_AREAS, CHECK_DEVICES, checkCounts, defaultDue, deviceCounts, deviceHere, failNoteOk, filterChecks, groupChecks, splitFirst, stepsOf, type UsageCheck } from '../src/lib/usageChecks.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
const c = (id: string, over: Partial<UsageCheck> = {}): UsageCheck => ({
  id, key: id, area: '드라이브 · 문서', title: id, device: 'PC', who: '누구나', steps: '하나\n둘', expect: '됨', path: null, since: null,
  status: '대기', note: null, checked_by: null, checked_at: null, assignee_id: null, task_id: null, sort: 0, priority: null, ...over,
})

test('counts split waiting, done, failed and what is assigned to me', () => {
  const list = [c('a'), c('b', { status: '됨' }), c('c', { status: '안 됨' }), c('d', { status: '해당 없음' }), c('e', { assignee_id: 'me' }), c('f', { assignee_id: 'me', status: '됨' })]
  assert.deepEqual(checkCounts(list, 'me'), { all: 6, left: 2, ok: 2, fail: 1, na: 1, mine: 1 })
})

test('views and the device chip narrow the list', () => {
  const list = [c('a', { device: '휴대폰' }), c('b', { device: '휴대폰', status: '됨' }), c('c', { status: '안 됨' }), c('d', { assignee_id: 'me' }), c('e', { status: '해당 없음' })]
  assert.deepEqual(filterChecks(list, { view: 'left' }).map(x => x.id), ['a', 'd'])
  assert.deepEqual(filterChecks(list, { view: 'left', device: '휴대폰' }).map(x => x.id), ['a'])
  assert.deepEqual(filterChecks(list, { view: 'mine', me: 'me' }).map(x => x.id), ['d'])
  assert.deepEqual(filterChecks(list, { view: 'mine' }).map(x => x.id), [])
  assert.deepEqual(filterChecks(list, { view: 'fail' }).map(x => x.id), ['c'])
  assert.deepEqual(filterChecks(list, { view: 'done' }).map(x => x.id), ['b', 'e'])
  assert.equal(filterChecks(list, { view: 'all' }).length, 5)
  assert.deepEqual(deviceCounts(list), [{ device: 'PC', left: 1 }, { device: '휴대폰', left: 1 }])
})

test('groups follow the fixed area order; failed first, finished last', () => {
  const list = [
    c('z', { area: '내 비서', sort: 1 }),
    c('new', { area: '새 묶음' }),
    c('p2', { area: '휴대폰 촬영 · 현장 사진', sort: 20 }),
    c('p1', { area: '휴대폰 촬영 · 현장 사진', sort: 10, status: '됨' }),
    c('p3', { area: '휴대폰 촬영 · 현장 사진', sort: 30, status: '안 됨' }),
  ]
  const g = groupChecks(list)
  assert.deepEqual(g.map(x => x.area), ['휴대폰 촬영 · 현장 사진', '내 비서', '새 묶음'])
  assert.deepEqual(g[0].items.map(x => x.id), ['p3', 'p2', 'p1'])
  assert.equal(g[0].left, 1)
})

test('steps are split by line and a failure needs a real note', () => {
  assert.deepEqual(stepsOf('1. 하나\n\n- 둘\n  3) 셋 '), ['하나', '둘', '셋'])
  assert.deepEqual(stepsOf(null), [])
  assert.equal(failNoteOk('  안 '), false)
  assert.equal(failNoteOk('사진이 안 보임'), true)
})

test('this device is preselected on touch devices; due date skips the weekend', () => {
  assert.equal(deviceHere('iphone', false), '휴대폰')
  assert.equal(deviceHere('android', false), '휴대폰')
  assert.equal(deviceHere('ipad', false), '아이패드')
  assert.equal(deviceHere('pc', true), 'PC 프로그램')
  assert.equal(deviceHere('pc', false), null)
  assert.equal(defaultDue('2026-12-21'), '2026-12-24') // 월 → 목
  assert.equal(defaultDue('2026-12-23'), '2026-12-28') // 수 → 토 → 다음 월
  assert.equal(defaultDue('2026-12-24'), '2026-12-28') // 목 → 일 → 다음 월
})

test('migration: members read, results go through the two functions, nothing is deleted', () => {
  const sql = read('../supabase/migrations/20261220150000_usage_checks.sql')
  assert.doesNotMatch(sql, /\bdrop\s+(table|function|view|index|trigger|schema|policy)|\bdelete\s+from\b|cron\.unschedule/i)
  assert.match(sql, /enable row level security/)
  assert.match(sql, /revoke all on table public\.usage_checks from anon/)
  assert.match(sql, /for select to authenticated using \(\(select public\.is_active_member\(\)\)\)/)
  assert.doesNotMatch(sql, /for delete/)
  for (const fn of ['usage_check_mark(uuid, text, text)', 'usage_check_assign(uuid, uuid, date)']) {
    assert.ok(sql.includes(`revoke all on function public.${fn} from public, anon`), fn)
    assert.ok(sql.includes(`grant execute on function public.${fn} to authenticated`), fn)
  }
  assert.equal((sql.match(/security definer set search_path = ''/g) ?? []).length, 2)
  // 안 됨은 한 줄이 있어야 하고(화면 failNoteOk 와 같은 4자), 남에게 맡기는 것은 관리자만
  assert.match(sql, /p_status = '안 됨' and char_length\(coalesce\(v_note, ''\)\) < 4/)
  assert.match(sql, /p_user is distinct from v_me and not public\.is_admin\(\)/)
  // 결과를 적으면 맡긴 할 일이 끝난다 · 알림 제목에 금액 없음
  assert.match(sql, /update public\.tasks set status = '완료' where id = r\.task_id and status <> '완료'/)
  assert.match(sql, /'실사용 확인 · 안 됨 — ' \|\| r\.title/)
  // 다시 돌려도 결과(상태 · 메모 · 담당)는 건드리지 않는다
  const upsert = sql.slice(sql.indexOf('on conflict (key) do update set'))
  assert.doesNotMatch(upsert, /status|note|assignee_id|task_id|checked_/)
})

test('seed rows: unique keys, known areas and devices, short steps', () => {
  const sql = read('../supabase/migrations/20261220150000_usage_checks.sql')
  const rows = [...sql.matchAll(/^  \('([a-z0-9-]+)', '([^']+)', '([^']+)', '([^']+)', '((?:[^']|'')+)', E'((?:[^']|'')+)', '((?:[^']|'')+)', (null|'[^']*'), '(\d{4}-\d\d-\d\d)', (\d+)\)[,]?$/gm)]
  assert.ok(rows.length >= 50, `rows ${rows.length}`)
  const keys = rows.map(r => r[1])
  assert.equal(new Set(keys).size, keys.length)
  for (const r of rows) {
    // 2026-12-26 화이트보드 → 위클리 보드 (20261226120000 이 운영 줄을 바꿈)
    const area = r[2].replace('화이트보드', '위클리 보드')
    assert.ok((CHECK_AREAS as readonly string[]).includes(area), `${r[1]} area ${area}`)
    assert.ok((CHECK_DEVICES as readonly string[]).includes(r[3]), `${r[1]} device ${r[3]}`)
    assert.ok(['누구나', '대표', '두 사람'].includes(r[4]), `${r[1]} who ${r[4]}`)
    const steps = r[6].split('\\n')
    assert.ok(steps.length >= 1 && steps.length <= 4, `${r[1]} steps ${steps.length}`)
    if (r[8] !== 'null') assert.match(r[8], /^'\/[a-z-]*(\?tab=[a-z]+)?'$/, `${r[1]} path ${r[8]}`)
    // 금액 · 비밀 값 꼴이 섞이지 않게
    assert.doesNotMatch(r[5] + r[6] + r[7], /\d{1,3}(,\d{3})+원?|sk-|eyJ/)
  }
  // 줄 수가 맞는지 (정규식이 놓친 줄이 없게)
  assert.equal(rows.length, (sql.match(/^  \('/gm) ?? []).length)
})

test('the screen is a page of its own, linked from admin, and results use the api', () => {
  const app = read('../src/App.tsx')
  assert.match(app, /'\/checks': UsageChecks/)
  assert.match(app, /const UsageChecks = lazy\(/)
  const page = read('../src/pages/UsageChecks.tsx')
  assert.match(page, /api\.markUsageCheck\(c\.id, status/)
  assert.match(page, /api\.assignUsageCheck\(c\.id, userId/)
  assert.match(page, /failNoteOk\(note\)/)
  assert.match(read('../src/pages/Admin.tsx'), /<UsageChecksCard \/>/)
  const css = read('../src/pages/UsageChecks.css')
  assert.doesNotMatch(css, /overflow-wrap:\s*anywhere|word-break:\s*break-(all|word)|overflow-x:\s*auto|#[0-9a-f]{3,6}\b|box-shadow/i)
})

test('the must-check items come first, mine on top and finished at the bottom; everything else folds', () => {
  const list = [c('x'), c('p3', { priority: 3, assignee_id: 'me' }), c('p1', { priority: 1, status: '됨' }), c('p2', { priority: 2 }), c('p4', { priority: 4, status: '안 됨' })]
  const s = splitFirst(list, 'me')
  assert.deepEqual(s.first.map(x => x.id), ['p3', 'p2', 'p4', 'p1'])
  assert.deepEqual(s.rest.map(x => x.id), ['x'])
})

test('a result written from records is told apart from one a person pressed', () => {
  assert.equal(byRecord({ status: '됨', checked_by: null, note: '기록으로 확인: 3편' }), true)
  assert.equal(byRecord({ status: '됨', checked_by: 'u', note: '기록으로 확인: 3편' }), false)
  assert.equal(byRecord({ status: '대기', checked_by: null, note: null }), false)
})
