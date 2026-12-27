import { strict as assert } from 'node:assert'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { BUDGET_GROUPS, budgetLine, budgetState, readLimit, type AiBudget } from '../src/lib/aiBudget.ts'
import { researchKey } from '../supabase/functions/video-worker/reel.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
const sql = read('../supabase/migrations/20261227150000_ai_month_budget.sql')
const FN = new URL('../supabase/functions/', import.meta.url)
const base: AiBudget = { since: '2027-01-01T00:00:00Z', until: '2027-02-01T00:00:00Z', limit: 190, cap: 180.5, spent: 40, pace: 60, groups: [{ key: 'chat', share: 63, spent: 20, calls: 3, ok: true }, { key: 'reels', share: 43, spent: 44, calls: 3, ok: true }] }

test('몫을 더하면 100% 이고 화면이 모든 몫의 이름을 안다', () => {
  const shares = JSON.parse(sql.match(/"shares": (\{[^}]+\})/)![1]) as Record<string, number>
  assert.equal(Object.values(shares).reduce((a, n) => a + n, 0), 100)
  assert.deepEqual(Object.keys(BUDGET_GROUPS), Object.keys(shares))
})

test('AI 를 부르는 서버 함수는 모두 부르기 전에 자기 이름으로 한도를 묻는다', () => {
  for (const name of readdirSync(FN)) {
    let code = ''
    try { code = readFileSync(new URL(`${name}/index.ts`, FN), 'utf8') } catch { continue }
    if (!code.includes("rpc('ai_usage_record'")) continue
    assert.ok(!code.includes("rpc('ai_month_state')"), name)
    assert.match(code, name === 'video-worker' ? /rpc\('ai_budget_state', \{ p_source: source \}\)/ : new RegExp(`rpc\\('ai_budget_state', \\{ p_source: '${name}' \\}\\)`), name)
  }
})

test('웹 검색을 쓰는 호출에는 캐시 표시가 있다', () => {
  for (const name of ['video-worker', 'auto-writer', 'comment-reply', 'outreach', 'plan-writer', 'agent-chat', 'api-agents']) assert.match(readFileSync(new URL(`${name}/index.ts`, FN), 'utf8'), /cache_control: \{ type: 'ephemeral'/, name)
})

test('상태와 맨 위 한 줄: 여유 · 몫 넘음 · 멈춤 · 한도 도달', () => {
  assert.equal(budgetState(base.groups[0], base), '여유')
  assert.equal(budgetState(base.groups[1], base), '몫 넘음')
  assert.equal(budgetState({ ...base.groups[1], ok: false }, base), '멈춤')
  assert.equal(budgetState(base.groups[0], { spent: 181, cap: 180.5 }), '멈춤')
  assert.match(budgetLine(base), /날짜에 맞게/)
  assert.match(budgetLine({ ...base, spent: 90 }), /빨리 쓰고/)
  assert.match(budgetLine({ ...base, spent: 90, groups: [base.groups[0], { ...base.groups[1], ok: false }] }), /^릴스 몫을 다 써/)
  assert.match(budgetLine({ ...base, spent: 181 }), /2월? ?1|2\. 1/)
})

test('한도 적기: 숫자만, 10에서 1,000 사이', () => {
  assert.equal(readLimit('1,000'), 1000)
  assert.equal(readLimit(' 190.5 '), 190.5)
  for (const v of ['', '5', '2000', '백구십']) assert.equal(readLimit(v), null, v)
})

test('릴스 자료 다시 쓰기: 폴더 · 제목 · 적어 준 것이 모두 같을 때만', async () => {
  const job = { title: '팝업 가', template: '릴스', instructions: '12월 31일까지', target_seconds: 45 } as never
  const key = await researchKey(job, '취재/가')
  assert.match(key, /^[0-9a-f]{64}$/)
  assert.equal(await researchKey({ ...(job as object), instructions: ' 12월  31일까지 ' } as never, '취재/가'), key)
  assert.notEqual(await researchKey({ ...(job as object), instructions: '1월 3일까지' } as never, '취재/가'), key)
  assert.notEqual(await researchKey(job, '취재/나'), key)
  assert.equal(await researchKey(job, ' '), '')
  assert.equal(await researchKey(job, null), '')
})
