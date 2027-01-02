import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { categoryOf, folderYear, followFolder, gatherReady, holdingName, holdingStatus, importable, isYearGroup, moveCompany, movePlace, renumbered, groupName, groupWas, parseProjectFolder, rollsOver } from '../supabase/functions/gdrive/folders.ts'

test('프로젝트 폴더 이름 → 연번 · 이름', () => {
  assert.deepEqual(parseProjectFolder('AR2611-15 성수 향수 팝업 - 케이월드미디어', 'AR'), { code: 'AR2611-15', division: 'AR', name: '성수 향수 팝업 - 케이월드미디어' })
  assert.deepEqual(parseProjectFolder('AR2611-01_로레알 게릴라 이벤트', 'AR')?.name, '로레알 게릴라 이벤트')
  assert.equal(parseProjectFolder('TW2610-4 광고 운영', 'TW')?.code, 'TW2610-04')
})

test('함께 쓰는 연번 PJ: 회사는 들어 있는 묶음으로 (2027-01-02)', () => {
  assert.deepEqual(parseProjectFolder('PJ2701-02 예시 팝업', 'AR'), { code: 'PJ2701-02', division: 'AR', name: '예시 팝업' })
  assert.equal(parseProjectFolder('PJ2701-02 예시 인터뷰', 'TW')?.division, 'TW')
  assert.equal(parseProjectFolder('PJ2701-02 예시', 'RS'), null)
  assert.equal(parseProjectFolder('AR2611-07 PJ2701-02 예시 팝업', 'AR'), null)
  assert.ok(importable('PJ2701-02', 2027, { year: 2027, month: 1 }))
  assert.equal(folderYear('PJ2801-01', Date.parse('2027-12-20T00:00:00Z')), 2028)
  const p = { code: 'PJ2701-02', name: '예시 팝업', status: '문의' }
  assert.deepEqual(followFolder({ n: 'PJ2701-02 예시 팝업', s: '' }, { n: 'PJ2701-02 예시 팝업 2차', s: '' }, p), { name: '예시 팝업 2차' })
})

test('연번을 새로 매기면 폴더 이름의 번호만 바꾼다', () => {
  assert.equal(renumbered('AR2612-11 예시 팝업', 'PJ2701-09', 'AR2612-11'), 'PJ2701-09 예시 팝업')
  assert.equal(renumbered('-대기- AR2407-01 예시', 'PJ2701-01', 'AR2407-01'), '-대기- PJ2701-01 예시')
  assert.equal(renumbered('PJ2701-09 예시 팝업', 'PJ2701-09', 'AR2612-11'), null)
  assert.equal(renumbered('AR2612-110 예시', 'PJ2701-09', 'AR2612-11'), null)
  assert.equal(renumbered('예시 팝업', 'PJ2701-09', 'AR2612-11'), null)
  assert.equal(renumbered('AR2612-11 예시', 'AR2612-11', null), null)
})

test('아트리어 묶음은 2027년부터 PROJECT, 예전 이름의 폴더가 있으면 그것을 바꿔 쓴다', () => {
  assert.deepEqual([groupName('AR', 2027), groupName('AR', 2026), groupName('TW', 2027), groupName('RS', 2027)], ['#PROJECT_2027', '#ARTERIOR_2026', '#WKLY_2027', '#RESEARCH_2027'])
  assert.deepEqual([groupWas('AR', 2027), groupWas('AR', 2026), groupWas('TW', 2027)], ['#ARTERIOR_2027', null, null])
  assert.match(readFileSync(new URL('../supabase/functions/gdrive/index.ts', import.meta.url), 'utf8'), /const was = groupWas\(division, year\)/)
})

test('인트라넷에서 회사를 바꾸면 폴더를 그 회사 묶음으로 (처음 본 폴더와 사람이 드라이브에서 둔 자리는 그대로)', () => {
  const was = { n: 'TW2612-08 예시', s: '', t: '문의', d: 'TW' }
  assert.ok(moveCompany(was, 'AR', 'TW'))
  assert.ok(!moveCompany(was, 'TW', 'TW') && !moveCompany(was, 'TW', 'AR') && !moveCompany(was, 'AR', 'AR'))
  assert.ok(!moveCompany(undefined, 'AR', 'TW') && !moveCompany({ n: 'x', s: '' }, 'AR', 'TW'))
  const body = readFileSync(new URL('../supabase/functions/gdrive/index.ts', import.meta.url), 'utf8')
  assert.match(body, /to !== null \|\| roll \|\| other/)
  assert.match(body, /placeFolder\(company, roll \? year : y, to \?\? place\)/)
})

test('가져오지 않는 폴더', () => {
  assert.equal(parseProjectFolder('AR0000 NIC', 'AR'), null)
  assert.equal(parseProjectFolder('AR0000 샘플 폴더', 'AR'), null)
  assert.equal(parseProjectFolder('AR2611-07 AR2611-12 포켓몬 킨텍스 팝업', 'AR'), null)
  assert.equal(parseProjectFolder('TW2611-01 더위클리 일', 'AR'), null)
  assert.equal(parseProjectFolder('AR2613-01 잘못된 달', 'AR'), null)
  assert.equal(parseProjectFolder('AR2611-03', 'AR'), null)
  assert.equal(parseProjectFolder('자료정리', 'AR'), null)
})

test('보관 폴더 상태 · 분류', () => {
  assert.equal(holdingStatus('AR0000 NIC'), 'NIC')
  assert.equal(holdingStatus('AR0000 완료대기 프로젝트'), '완료')
  assert.equal(holdingStatus('AR0000 샘플 폴더'), null)
  assert.equal(holdingStatus('AR2611-11 우리카드'), null)
  assert.equal(categoryOf('롯데백화점 영등포점 팝업'), '팝업')
  assert.equal(categoryOf('LX지인 입찰'), '기타')
})

test('보관 폴더 이름의 다른 표기 · 앞에 붙인 표시', () => {
  assert.equal(holdingStatus('AR0000 프로젝트-진행대기'), '보류')
  assert.equal(holdingStatus('TW0000 N.I.C'), 'NIC')
  assert.equal(holdingStatus('AR0000 프로젝트-진행대기'.normalize('NFD')), '보류')
  assert.equal(parseProjectFolder('-완료- AR2610-07 예시 매장', 'AR')?.name, '예시 매장')
  assert.equal(parseProjectFolder('-대기- AR2610-07 예시 매장', 'AR')?.code, 'AR2610-07')
})

test('지난해 묶음은 지난달부터의 연번만', () => {
  assert.equal(importable('AR2612-15', 2026, { year: 2027, month: 1 }), true)
  assert.equal(importable('AR2611-15', 2026, { year: 2027, month: 1 }), false)
  assert.equal(importable('AR2612-15', 2026, { year: 2027, month: 2 }), false)
  assert.equal(importable('AR2601-15', 2026, { year: 2026, month: 12 }), true)
})

test('드라이브에서 옮긴 폴더를 인트라넷이 따라감', () => {
  const p = { code: 'AR2611-15', name: '예시 팝업', status: '문의' }
  const at = (s: string, n = 'AR2611-15 예시 팝업') => ({ n, s })
  assert.deepEqual(followFolder(undefined, at('NIC'), p), {}, '처음 본 폴더는 적어 두기만')
  assert.deepEqual(followFolder(at('NIC'), at('NIC'), p), {}, '인트라넷에서 바꾼 상태를 되돌리지 않음')
  assert.deepEqual(followFolder(at(''), at('NIC'), p), { status: 'NIC' })
  assert.deepEqual(followFolder(at(''), at('NIC'), { ...p, status: 'NIC' }), {})
  assert.deepEqual(followFolder(at('보류'), at(''), { ...p, status: '보류' }), { ask: true })
  assert.deepEqual(followFolder(at('보류'), at(''), { ...p, status: '진행' }), {})
})

test('드라이브에서 바꾼 이름을 따라감 — 사람이 따로 지은 이름은 둠', () => {
  const p = { code: 'AR2611-15', name: '예시 팝업', status: '문의' }
  const was = { n: 'AR2611-15 예시 팝업', s: '' }
  assert.deepEqual(followFolder(was, { n: 'AR2611-15 예시 팝업 2차', s: '' }, p), { name: '예시 팝업 2차' })
  assert.deepEqual(followFolder(was, { n: 'AR2611-15 예시 팝업 2차', s: '' }, { ...p, name: '따로 지은 이름' }), {})
  assert.deepEqual(followFolder(was, { n: 'AR2611-16 예시 팝업 2차', s: '' }, p), {}, '연번이 바뀐 폴더는 이름을 옮기지 않음')
  assert.deepEqual(followFolder(was, { n: '-완료- AR2611-15 예시 팝업', s: '완료' }, p), { status: '완료' })
})

test('지운 프로젝트의 폴더는 DB 가 거절하기 전에 건너뛴다', () => {
  const code = readFileSync(new URL('../supabase/functions/gdrive/index.ts', import.meta.url), 'utf8')
  const body = code.slice(code.indexOf('async function importFolders'))
  assert.match(body, /drive_folder_ignore/)
  assert.ok(body.indexOf('if (ignored.has(f.id)) continue') < body.indexOf("from('projects').insert("))
  // 이미 연결된 폴더의 상태 · 이름 따라가기는 이 목록과 상관없이 먼저
  assert.ok(body.indexOf('followFolder(prev, now, p)') < body.indexOf('if (ignored.has(f.id)) continue'))
})

test('새 폴더의 연도 묶음은 한국 시간 올해 · 연번이 내년이면 그 해', () => {
  const newYear = Date.parse('2027-01-01T00:30:00+09:00') // 세계 시간으로는 아직 2026-12-31
  assert.equal(folderYear('AR2701-01', newYear), 2027)
  assert.equal(folderYear(null, newYear), 2027)
  assert.equal(folderYear('AR2612-01', newYear), 2027, '끝나지 않은 일은 올해 묶음')
  assert.equal(folderYear('AR2701-01', Date.parse('2026-12-30T10:00:00+09:00')), 2027)
})

test('새해 묶음은 맨 위 정리가 옮기지 않는다', () => {
  for (const n of ['#PROJECT_2027', '#ARTERIOR_2027', '#WKLY_2028', '#RESEARCH_2027', '#2026_보관']) assert.ok(isYearGroup(n))
  for (const n of ['#2027', '#2026_보관 사본', '#WKLY_2027 사본', 'WKLY_2027', '#PORTFOLIO']) assert.ok(!isYearGroup(n))
  const tidy = readFileSync(new URL('../supabase/functions/drive-tidy/index.ts', import.meta.url), 'utf8')
  assert.match(tidy, /whereTo\(f, rule\)/)
})

test('인트라넷에서 상태를 바꾸면 폴더를 그 자리로', () => {
  const at = (s: string, t?: string) => ({ n: 'AR2611-15 예시', s, ...(t ? { t } : {}) })
  assert.equal(movePlace(undefined, at(''), 'NIC'), null, '처음 본 폴더는 적어 두기만')
  assert.equal(movePlace(at(''), at(''), 'NIC'), null, '상태를 적어 두기 전의 기록도 적어 두기만')
  assert.equal(movePlace(at('', '문의'), at(''), 'NIC'), 'NIC')
  assert.equal(movePlace(at('', '진행'), at(''), '완료'), '완료')
  assert.equal(movePlace(at('보류', '보류'), at('보류'), '진행'), '', '다시 시작하면 묶음 바로 아래로')
  assert.equal(movePlace(at('', '문의'), at(''), '진행'), null, '자리가 같으면 그대로')
  assert.equal(movePlace(at('NIC', 'NIC'), at(''), '문의'), null, '사람이 드라이브에서 옮긴 것이 먼저')
  assert.equal(movePlace(at('', 'NIC'), at(''), 'NIC'), null, '상태가 그대로면 어긋나 있어도 옮기지 않음')
  for (const st of ['NIC', '완료', '보류']) assert.equal(holdingStatus(holdingName('AR', st)), st)
})

test('해가 바뀌면 끝나지 않은 것만 새 묶음으로', () => {
  assert.ok(rollsOver('진행', '') && rollsOver('문의', '') && rollsOver('제안 · 견적', '') && rollsOver('보류', '보류'))
  assert.ok(!rollsOver('완료', '완료') && !rollsOver('NIC', 'NIC') && !rollsOver('완료', '') && !rollsOver('NIC', ''))
})

test('지난 해 묶음은 보관 폴더 안에서도 찾아 상태를 따라간다', () => {
  const gdrive = readFileSync(new URL('../supabase/functions/gdrive/index.ts', import.meta.url), 'utf8')
  assert.match(gdrive, /find\(archiveName\(year\), 'root'\)/)
  assert.match(gdrive, /findGroup\(division, y\)/)
})

test('지난 해 묶음 모으기: 게시가 끝난 뒤 한 번만, 모르면 기다린다', () => {
  const g = { year: 2026, after: '2027-01-01T12:40:00Z', slots: ['a'] }
  const now = Date.parse('2027-01-01T12:45:00Z'), idle = { slots: 0, posts: 0, jobs: 0 }
  assert.ok(gatherReady(g, now, idle))
  assert.ok(!gatherReady(g, Date.parse('2027-01-01T12:00:00Z'), idle))
  for (const k of ['slots', 'posts', 'jobs'] as const) for (const v of [1, null]) assert.ok(!gatherReady(g, now, { ...idle, [k]: v }))
  assert.ok(!gatherReady({ ...g, done: 'x' }, now, idle) && !gatherReady(null, now, idle))
  assert.ok(!gatherReady({ ...g, year: 2027 }, now, idle) && !gatherReady({ year: 2026 }, now, idle))
})
