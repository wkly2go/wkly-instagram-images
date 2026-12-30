import { strict as assert } from 'node:assert'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { BUDGET_GROUPS, budgetLine, budgetState, readLimit, type AiBudget } from '../src/lib/aiBudget.ts'
import { isLimitError, LIGHT_BAN, LIGHT_RULE, LIGHT_SKIP, lightBlocked, MODEL_LIGHT, readsOnly, modelFor, offlineReply, searchWords } from '../supabase/functions/agent-chat/saver.ts'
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
    assert.match(code, name === 'video-worker' ? /rpc\('ai_budget_state', \{ p_source: source\b[^}]*\}\)/ : new RegExp(`rpc\\('ai_budget_state', \\{ p_source: '${name}'[^}]*\\}\\)`), name)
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
  assert.match(budgetLine({ ...base, spent: 181 }), /2월 1일/)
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

test('다 쓰기 전에 낮추기: 절약 · 가벼운 답 · 멈춤이 화면에 구분되고, 언제 닿을지 미리 말한다', () => {
  assert.equal(budgetState({ ...base.groups[0], mode: 'saver' }, base), '절약')
  assert.equal(budgetState({ ...base.groups[0], ok: false, mode: 'light' }, { spent: 181, cap: 180.5 }), '가벼운 답')
  assert.match(budgetLine({ ...base, runs_out: '2027-01-20T03:00:00Z' }), /1월 20일쯤 한도에/)
  assert.match(budgetLine({ ...base, spent: 181, groups: [{ ...base.groups[0], ok: false, mode: 'light' }] }), /비서만 가벼운 모델로/)
  const quick = [{ ...base.groups[0], key: 'agents', mode: 'saver' as const }, { ...base.groups[0], ok: false, mode: 'light' as const }]
  assert.equal(budgetState(quick[0], base), '여유', '바꿀 모델이 없는 일은 절약이라고 하지 않는다')
  assert.match(budgetLine({ ...base, groups: quick }), /^비서 채팅은 몫을 다 써 가벼운 모델로/)
  assert.match(budgetLine({ ...base, blocked_until: '2027-01-20T03:00:00Z' }), /모든 AI가 쉬고/)
})

test('비서 모델: 여유면 그대로, 절약이면 Opus 만 한 단계 아래, 가벼운 답이면 가장 가볍게', () => {
  const chat = 'claude-sonnet-5-5'
  assert.equal(modelFor('normal', 'claude-opus-5-5', chat), 'claude-opus-5-5')
  assert.equal(modelFor('saver', 'claude-opus-5-5', chat), chat)
  assert.equal(modelFor('saver', chat, chat), chat)
  assert.equal(modelFor('light', 'claude-opus-5-5', chat), MODEL_LIGHT)
  for (const t of ['delete_record', 'save_payment', 'decide_approval', 'organize_drive']) assert.ok(LIGHT_BAN.has(t), t)
  // 뺀 도구는 이름만 대도 막고, 했다고 말하지 않게 적어 둔다
  const code = read('../supabase/functions/agent-chat/index.ts')
  for (const t of LIGHT_BAN) assert.ok(code.includes(`name: '${t}'`), t)
  assert.ok(lightBlocked('update_work_log', { id: '1', delete: true }) && !lightBlocked('update_work_log', { id: '1', content: '가' }))
  assert.ok(LIGHT_RULE.includes(LIGHT_SKIP))
  assert.ok(code.indexOf('let tools = pick(false)') > code.indexOf('const usable =') && !/\bown\b/.test(code.slice(code.indexOf('const pick = (all'), code.indexOf('let tools = pick(false)'))))
  for (const t of ['list_tasks', 'my_briefing', 'gov_read', 'board_read']) assert.ok(readsOnly(t), t)
  for (const t of ['create_task', 'board_edit', 'gov_suggest', 'request_approval', 'queue_mail_work']) assert.ok(!readsOnly(t), t)
  assert.ok(isLimitError(new Error('400 You have reached your specified API usage limits. You will regain access on 2027-01-01')))
  assert.ok(!isLimitError(new Error('overloaded')))
})

test('AI 없이 답하기: 물어본 낱말로 찾은 것을 보여 주고, 없으면 까닭만', () => {
  assert.deepEqual(searchWords('성수 팝업에서 견적서 찾아줘'), ['견적서', '성수', '팝업'])
  assert.deepEqual(searchWords('[화면] 홈 /my\n\n질문: 오늘 할일 알려줘'), ['할일'])
  const r = offlineReply('한도입니다.', { projects: [{ name: '[시험] 가', status: '진행', open: '/projects?id=1' }], files: '오류: x' })
  assert.match(r, /AI 없이 인트라넷에서/)
  assert.match(r, /· 프로젝트: \[시험\] 가 \(진행\) \/projects\?id=1/)
  assert.match(offlineReply('한도입니다.', {}), /담당자에게/)
})

test('쓰는 방법: AI 없이로 정한 일은 멈춤이 아니라 안 씀이고, 맨 위 줄에서도 빠진다', () => {
  const off = { ...base.groups[1], ok: false, mode: 'stop' as const, use: 'off' as const }
  assert.equal(budgetState(off, base), '안 씀')
  assert.match(budgetLine({ ...base, groups: [base.groups[0], off] }), /날짜에 맞게/)
  assert.equal(budgetState({ ...base.groups[0], use: 'ask' }, base), '여유')
})

test('한도에 닿으면 무료 AI 가 잇는 일과 쉬는 일이 구분된다', () => {
  const spare = { on: true, ok: true, used: 100, day: 9000, calls: 3 }
  const out = { ...base, spent: 181, spare, groups: ['chat', 'reels', 'agents', 'write', 'reply', 'etc'].map(key => ({ ...base.groups[0], key, ok: false, mode: 'stop' as const, use: 'ask' as const })) }
  assert.deepEqual(out.groups.map(g => budgetState(g, out)), ['무료 AI', '멈춤', '멈춤', '무료 AI', '멈춤', '무료 AI'])
  assert.match(budgetLine(out), /비서와 글쓰기는 무료 AI가 대신합니다. 2월 1일/)
  assert.match(budgetLine({ ...out, spare: { ...spare, ok: false } }), /모든 AI가 쉬고/)
  assert.equal(budgetState({ ...out.groups[0], use: 'off' }, out), '안 씀')
})
