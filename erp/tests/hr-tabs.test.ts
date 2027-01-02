import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { HR_TABS, hrTab, monthMoved } from '../src/lib/hrTabs.ts'

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8')

test('인사관리 탭: 모르는 값이면 팀원 탭', () => {
  for (const [k] of HR_TABS) assert.equal(hrTab(k), k)
  assert.equal(hrTab(null), 'members')
  assert.equal(hrTab('없는탭'), 'members')
})

test('월간 근태 알림의 예전 주소는 인사관리로', () => {
  const q = (s: string) => monthMoved(new URLSearchParams(s))
  assert.equal(q('tab=attendance&month=2026-12'), '/hr?tab=attendance&month=2026-12')
  assert.equal(q('tab=attendance'), null)
  assert.equal(q('tab=leave&month=2026-12'), null)
  assert.equal(q('tab=attendance&month=//evil'), null)
})

test('메뉴는 관리자에게만, 화면도 관리자만', () => {
  assert.match(src('components/Shell.tsx'), /key: 'hr', label: '인사관리', path: '\/hr', admin: true/)
  assert.match(src('components/Shell.tsx'), /label: '관리자 전용'[^\n]*'hr'/)
  assert.match(src('pages/Hr.tsx'), /if \(!admin\) return/)
})
