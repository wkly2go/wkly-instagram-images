import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// 알림을 누르면 그 건의 화면으로 바로 간다 (2026-12-02 대표 지시)
const src = readFileSync(new URL('../src/components/Notifications.tsx', import.meta.url), 'utf8')
const sql = readFileSync(new URL('../supabase/migrations/20261202090000_notification_exact_links.sql', import.meta.url), 'utf8')

test('알림 누르기는 notifPath 로 간다', () => {
  assert.ok(!src.includes('navigate(normalizePath(n.link))'))
  assert.ok(src.includes("'/payments?st=late'"))
  assert.ok(src.includes("if (l === '/tasks') return '/my'"))
})
test('결재 알림 주소는 그 한 건 · 결제 알림은 날짜 지남', () => {
  assert.ok(sql.includes("'/approvals?id=' || new.id"))
  assert.ok(sql.includes("'/approvals?view=mine&id=' || new.id"))
  assert.ok(sql.includes("'/payments?st=late'"))
  assert.ok(!/\bdrop\b|\bdelete\b/i.test(sql))
})
