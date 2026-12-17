import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// 결재 알림(휴가 · 근무 신청 · 휴대폰 출근)은 그 신청 한 건으로 바로 (2026-12-17 대표 지시)
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
const sql = read('../supabase/migrations/20261217040000_approval_notify_direct_links.sql')
const leave = read('../src/components/Leave.tsx')
const team = read('../src/pages/Team.tsx')
const notif = read('../src/components/Notifications.tsx')
const checkin = read('../src/components/CheckIn.tsx')

test('알림 링크는 휴가 탭 + 그 신청 id', () => {
  assert.equal(sql.split("'/team?tab=leave&leave=' || new.id").length - 1, 2)
  assert.ok(!sql.includes("'/team?view=leave'"))
  assert.ok(!/'\/team\?tab=attendance'\)/.test(sql))
  assert.equal(sql.split("'/team?tab=attendance&plan=' || ").length - 1, 2)
  assert.ok(sql.includes("'/team?tab=attendance&checkin=' || v.id"))
  assert.ok(!/\bdrop\b|\bdelete\b|update public\.notifications|alter table/i.test(sql))
})
test('휴가 탭이 leave 값으로 열리고 그 줄을 표시', () => {
  assert.ok(team.includes("query.get('view') === 'leave' || query.get('leave') ? 'leave'"))
  assert.ok(leave.includes("query.get('leave')"))
  assert.ok(leave.includes('data-focus={`leave:${l.id}`}'))
  assert.ok(leave.includes("' leave-focus'"))
})
test('예전 알림 주소도 휴가 탭으로', () => {
  assert.ok(notif.includes("l.replace('/team?view=leave', '/team?tab=leave')"))
})
test('근무 신청 · 휴대폰 출근은 근태 탭의 그 줄', () => {
  assert.ok(team.includes("query.get('plan') || query.get('checkin') ? 'attendance'"))
  assert.ok(checkin.includes('data-focus={`plan:${p.id}`}'))
  assert.ok(checkin.includes('data-focus={`checkin:${c.id}`}'))
  assert.ok(checkin.includes("scrollToFocus('plan', planId)"))
})
