import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dueSlots, priceUsd, skillRefs, useStop } from '../supabase/functions/api-agents/rules.ts'

// 2026-11-23(월) 05:40 KST = 2026-11-22 20:40 UTC
const mon0540 = new Date('2026-11-22T20:40:00Z')

test('정한 시각이 지나고 30분 안이면 실행 회차', () => {
  assert.deepEqual(dueSlots(['05:33'], null, mon0540), ['2026-11-23 05:33'])
  assert.deepEqual(dueSlots(['05:09'], null, mon0540), [])        // 31분 지남
  assert.deepEqual(dueSlots(['06:00'], null, mon0540), [])        // 아직
})

test('요일 · 형식', () => {
  assert.deepEqual(dueSlots(['05:33'], [1, 2, 3, 4, 5], mon0540), ['2026-11-23 05:33'])
  assert.deepEqual(dueSlots(['05:33'], [6, 7], mon0540), [])
  assert.deepEqual(dueSlots(['5:33', 'x'], null, mon0540), [])
})

test('비용 계산', () => {
  assert.equal(priceUsd('claude-sonnet-5-5', { input: 1_000_000, output: 100_000, cacheRead: 0, cacheWrite: 0, web: 5 }), 3.05)
  assert.equal(priceUsd('claude-haiku-5-5', { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0, web: 0 }), 0.1)
  assert.equal(priceUsd('모름', { input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0, web: 0 }), 2)
})

test('스킬 목록: 올라간 것만 · 같은 것은 한 번', () => {
  const rows = [{ name: 'a', console_skill_id: 'skill_1' }, { name: 'b', console_skill_id: null }, { name: 'c', console_skill_id: 'skill_1' }]
  assert.deepEqual(skillRefs(['a', 'b', 'c', '없음'], rows), [{ type: 'custom', skill_id: 'skill_1', version: 'latest' }])
  assert.deepEqual(skillRefs([], rows), [])
})

test("'완료' 검증: 저장을 시도했는데 한 번도 못 했으면 실패, 안 불렀으면 표시만", async () => {
  const { isSaveRpc, savedOk, saveVerdict } = await import('../supabase/functions/api-agents/rules.ts')
  assert.ok(isSaveRpc('agent_client_report_save'))
  assert.ok(isSaveRpc('agent_seo_save'))
  assert.ok(isSaveRpc('ai_usage_record'))
  assert.ok(!isSaveRpc('agent_client_report_targets'))
  assert.ok(!isSaveRpc('agent_snapshot'))
  assert.equal(savedOk({ ok: false }), false)
  assert.equal(savedOk({ error: 'x' }), false)
  assert.equal(savedOk({ ok: true, id: 1 }), true)
  assert.equal(savedOk(null), true)
  const rpcs = ['agent_client_report_targets', 'agent_client_report_save']
  assert.match(saveVerdict(rpcs, { ok: 0, failed: ['agent_client_report_save: violates foreign key'] }).fail ?? '', /저장 1번 모두 실패/)
  assert.deepEqual(saveVerdict(rpcs, { ok: 1, failed: ['x'] }), { fail: null, note: null })
  assert.deepEqual(saveVerdict(rpcs, { ok: 0, failed: [] }), { fail: null, note: '[저장 없음] ' })
  assert.deepEqual(saveVerdict(['agent_snapshot'], { ok: 0, failed: [] }), { fail: null, note: null })
})

test('쓰는 방법: 필요할 때만이면 정해진 회차는 쉬고, 사람이 맡긴 실행은 된다', () => {
  const ask = { why: 'ask', say: '필요할 때만' }, off = { why: 'off', say: 'AI 없이' }
  assert.equal(useStop(ask, false), '필요할 때만')
  assert.equal(useStop({ why: '', say: '' }, true), null)
  assert.equal(useStop(off, true), 'AI 없이')
  // 몫 · 한도는 예전대로 api_agent_budget 이 판단하고 기록한다
  assert.equal(useStop({ why: 'share', say: '몫' }, false), null)
  // 확인이 안 되면 저절로 도는 것만 쉰다
  assert.ok(useStop(null, false))
  assert.equal(useStop(null, true), null)
  const code = readFileSync(new URL('../supabase/functions/api-agents/index.ts', import.meta.url), 'utf8')
  const part = (from: string, to: string) => code.slice(code.indexOf(from), code.indexOf(to))
  for (const [from, to, asked] of [["action === 'tick'", "action === 'assist_run'", 'false'], ["action === 'assist_run'", '// 관리자 수동 실행', 'true'], ["action === 'run'", '알 수 없는 요청입니다', 'true']]) {
    const block = part(from, to)
    assert.ok(block.indexOf(`stopNow(${asked})`) > 0 && block.indexOf(`stopNow(${asked})`) < block.indexOf('await start('), from)
  }
})
