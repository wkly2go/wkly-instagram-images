// 인트라넷은 AI 없이도 일할 수 있어야 한다 (2027-01-02 대표 '인트라넷을 ai 없이도 최고의 성능으로 사용가능하게 만들어')
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const root = new URL('../supabase/functions/', import.meta.url)
const list = (JSON.parse(readFileSync(new URL('ai-free.json', root), 'utf8')) as { functions: Record<string, { off: string; without: string }> }).functions
const source = (name: string) => readdirSync(new URL(`${name}/`, root)).filter(f => f.endsWith('.ts')).map(f => readFileSync(new URL(`${name}/${f}`, root), 'utf8')).join('\n')
const names = readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name)
const AI = /ANTHROPIC_API_KEY|WKLY_OPENAI_PILOT_KEY|npm:@anthropic-ai\/sdk|api\.openai\.com/

test('every server function that calls an AI says how the work is done without it', () => {
  assert.deepEqual(names.filter(n => AI.test(source(n))).sort(), Object.keys(list).sort())
  for (const [n, v] of Object.entries(list)) { assert.ok(v.without.trim().length > 5, n); assert.ok(['budget', 'gate', 'own'].includes(v.off), n) }
})
test('the off switch is really asked, and the ones that do not follow it only shrink', () => {
  for (const [n, v] of Object.entries(list)) {
    if (v.off === 'budget' && n !== '_spare') assert.match(source(n), /ai_budget_state/, n)
    if (v.off === 'gate') assert.match(source(n), /wkly_grant_hold/, n)
  }
  const own = Object.keys(list).filter(n => list[n].off === 'own')
  assert.ok(own.length <= 6, `끄기를 따르지 않는 함수가 늘었음: ${own.join(', ')}`)
})
test('the rule files the list promises are there', () => {
  for (const f of ['agent-chat/quick.ts', 'auto-writer/template.ts', 'video-worker/manual.ts', 'comment-reply/rules.ts', 'outreach/rules.ts', 'legal-check/rules.ts']) assert.ok(existsSync(new URL(f, root)), f)
})
