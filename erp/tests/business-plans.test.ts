// 사업계획서: 담당 AI 수정안을 제목으로 맞추기 · 줄 비교 · 안전 규칙
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { TOOL, resolveEdits, sections, systemPrompt, type Context, type RawEdit } from '../supabase/functions/plan-writer/plan.ts'
import { isRunning, lineDiff, nearChanges } from '../src/lib/plans.ts'

const BODY = '첫 문장이다.\n\n## 목표\n\n- 월 30건\n### 안쪽 제목\n글\n\n## 할 일\n\n1. 하나'
const raw = (o: Partial<RawEdit>): RawEdit => ({ op: 'replace', heading: '', new_text: '', before_heading: '', reason: '', ...o })

test('## 제목마다 한 묶음 · ### 는 나누지 않는다', () => {
  assert.deepEqual(sections(BODY).map(s => s.heading), ['머리글', '목표', '할 일'])
  assert.match(sections(BODY)[1].text, /안쪽 제목\n글$/)
})
test('AI 가 적은 제목을 본문 글로 바꾸고, 없는 제목 · 같은 글 · 겹친 것은 뺀다', () => {
  const { edits, dropped } = resolveEdits(BODY, [
    raw({ heading: '## 목표', new_text: '- 월 40건' }), raw({ heading: '목표', new_text: '또' }), raw({ heading: '없음', new_text: 'x' }),
    raw({ heading: '할 일', new_text: '## 할 일\n\n1. 하나' }), raw({ op: 'add', heading: '위험', new_text: '- 소재 부족', before_heading: '할 일' }), raw({ op: 'delete', heading: '머리글' }),
  ])
  assert.deepEqual(edits.map(e => [e.op, e.heading]), [['replace', '목표'], ['add', '위험'], ['delete', '머리글']])
  assert.equal(edits[0].after, '## 목표\n\n- 월 40건')
  assert.equal(edits[1].before, '## 할 일')
  assert.ok(BODY.includes(edits[0].before))
  assert.equal(dropped.length, 3)
})
test('줄 비교: 바뀐 줄과 바로 옆만 보이고 나머지는 접는다', () => {
  const rows = lineDiff('a\nb\nc\nd\ne', 'a\nb\nc\nD\ne')
  assert.deepEqual(rows.filter(r => r.kind !== 'same').map(r => r.kind + r.text), ['deld', 'addD'])
  assert.deepEqual(nearChanges(rows)[0], { kind: 'gap', n: 2 })
  assert.equal(isRunning({ status: '작성 중', created_at: new Date(Date.now() - 700_000).toISOString() }), false)
})
test('팀 문서에는 금액을 쓰지 말라고 하고, 도구는 수정안과 웹 검색뿐', () => {
  const ctx = (admin_only: boolean) => ({ request: { instruction: 'x', status: '작성 중' }, plan: { key: 'a', title: 'A', team: '', company: '', body: BODY, admin_only, agent_name: 'AI', model: 'm' }, agent: null, today: '2026-12-25', others: [], facts: {}, admin_docs: null }) as Context
  assert.match(systemPrompt(ctx(false)), /금액을 쓰지 않는다/)
  assert.doesNotMatch(systemPrompt(ctx(true)), /금액을 쓰지 않는다/)
  const fn = readFileSync(new URL('../supabase/functions/plan-writer/index.ts', import.meta.url), 'utf8')
  assert.match(fn, /tools: \[\{ type: 'web_search_20260209', name: 'web_search', max_uses: 3 \}, TOOL\]/)
  assert.doesNotMatch(fn, /from\('business_plans'\)\.(update|insert|upsert)/)
  assert.equal(TOOL.strict, true)
})
