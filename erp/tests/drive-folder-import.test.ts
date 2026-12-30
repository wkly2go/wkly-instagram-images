import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { categoryOf, followFolder, holdingStatus, importable, parseProjectFolder } from '../supabase/functions/gdrive/folders.ts'

test('프로젝트 폴더 이름 → 연번 · 이름', () => {
  assert.deepEqual(parseProjectFolder('AR2611-15 성수 향수 팝업 - 케이월드미디어', 'AR'), { code: 'AR2611-15', division: 'AR', name: '성수 향수 팝업 - 케이월드미디어' })
  assert.deepEqual(parseProjectFolder('AR2611-01_로레알 게릴라 이벤트', 'AR')?.name, '로레알 게릴라 이벤트')
  assert.equal(parseProjectFolder('TW2610-4 광고 운영', 'TW')?.code, 'TW2610-04')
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
