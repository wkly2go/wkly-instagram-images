import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// 계약서 · 견적서 보관 · 발주처(매출) 기본 줄 (2026-12-02 대표 지시)
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
const sql = read('../supabase/migrations/20261202120000_project_docs.sql')
const sheet = read('../src/components/VendorSheet.tsx')
const goal = read('../src/components/FinancePanel.tsx')

test('보관 표는 로그인한 활성 팀원만 · 로그인 없는 권한 없음', () => {
  assert.ok(sql.includes('revoke all on public.project_docs from anon'))
  assert.ok(sql.includes("check (kind in ('계약서', '견적서'))"))
  assert.equal((sql.match(/is_active_member\(\)/g) ?? []).length, 3)
  assert.ok(!/\bdrop\b/i.test(sql))
})
test('매출 계약 줄에 보관 칸이 있고, 수금 결제가 없어도 발주처 줄이 기본으로 나온다', () => {
  assert.ok(goal.includes('<ProjectDocs projectId={project.id} />'))
  assert.ok(sheet.includes("key: 'default|수금'"))
  assert.ok(sheet.includes("!monthly && !out.some(v => v.dir === '수금')"))
})
