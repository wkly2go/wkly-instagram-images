import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { API_CATALOG, apiState, monthTotal, unlistedSecrets, usedPct } from '../src/lib/adminConsole.ts'

test('api state comes only from secret names', () => {
  const yt = API_CATALOG.find(e => e.name.startsWith('YouTube'))!
  assert.equal(apiState(yt, ['YOUTUBE_API_KEY']), '연결됨')
  assert.equal(apiState(yt, ['\tYOUTUBE_API_KEY ']), '연결됨')
  assert.equal(apiState(yt, []), '열쇠 없음')
  const naver = API_CATALOG.find(e => e.name === '네이버 검색광고')!
  assert.equal(apiState(naver, ['NAVER_SEARCHAD_KEY']), '열쇠 없음')
  assert.equal(apiState(API_CATALOG[0], ['x']), '확인 불가')
})
test('unlisted secret names are surfaced, internal ones are not', () => {
  assert.deepEqual(unlistedSecrets(['YOUTUBE_API_KEY', 'GDRIVE_SYNC_KEY', 'ANDROID_KEYSTORE_B64', 'NEW_THING']), ['NEW_THING'])
})
test('totals and percent', () => {
  assert.equal(monthTotal({ usage: { agents_usd: 6.94, other_usd: 3.7 } } as never), 10.64)
  assert.equal(usedPct(95, 190), 50)
  assert.equal(usedPct(500, 190), 100)
  assert.equal(usedPct(5, null), 0)
})
test('server function is admin-only, read-only and never returns secret values', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261129040000_admin_console_overview.sql', import.meta.url), 'utf8')
  assert.match(sql, /if not public\.is_admin\(\) then raise exception/)
  assert.match(sql, /revoke all on function public\.admin_console_overview\(\) from public, anon/)
  assert.ok(!/decrypted_secret|vault\.decrypted/.test(sql))
  assert.ok(!/\b(insert|update|delete)\s/i.test(sql.replace(/--.*$/gm, '')))
})

test('관리자용 열쇠 모양 · 어림 잔액', async () => {
  const { isAdminKey, estimatedBalance } = await import('../src/lib/adminConsole.ts')
  assert.equal(isAdminKey('sk-ant-admin01-' + 'a'.repeat(40)), true)
  assert.equal(isAdminKey('sk-ant-api03-' + 'a'.repeat(40)), false)
  assert.equal(isAdminKey(''), false)
  const cost = { ok: true, days: [{ day: '2026-11-27', usd: 5 }, { day: '2026-11-28', usd: 2.5 }, { day: '2026-11-29', usd: 1 }] }
  assert.equal(estimatedBalance(100, '2026-11-27T03:00:00Z', cost, new Date('2026-11-29T05:00:00Z')), 96.5)
  assert.equal(estimatedBalance(100, '2026-10-27T03:00:00Z', cost, new Date('2026-11-29T05:00:00Z')), null)   // 달이 바뀌면 어림 안 함
  assert.equal(estimatedBalance(100, '2026-11-27T03:00:00Z', { ok: false }, new Date('2026-11-29T05:00:00Z')), null)
})
