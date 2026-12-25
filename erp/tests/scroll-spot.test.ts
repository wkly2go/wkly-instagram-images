import { test } from 'node:test'
import assert from 'node:assert/strict'
import { closing, screenKey } from '../src/lib/scrollSpot.ts'

const q = (s: string) => new URLSearchParams(s)
test('상세를 닫을 때만 보던 자리로', () => {
  assert.equal(closing('/projects?id=1', '/projects'), true)
  assert.equal(closing('/projects?id=1&q=a', '/projects?q=a'), true)
  assert.equal(closing('/projects', '/projects?id=1'), false)
  assert.equal(closing('/projects?id=1', '/projects?id=2'), false)
  assert.equal(closing('/projects?id=1', '/my'), false)
})
test('화면 · 탭이 바뀔 때만 맨 위 — 검색 · 거르기는 그대로, 상세는 좁은 화면만', () => {
  assert.notEqual(screenKey('/projects', q('view=payments'), true), screenKey('/projects', q(''), true))
  assert.equal(screenKey('/projects', q('q=a'), false), screenKey('/projects', q('q=b&status=x'), false))
  assert.equal(screenKey('/projects', q('id=1'), true), screenKey('/projects', q(''), true))
  assert.notEqual(screenKey('/projects', q('id=1'), false), screenKey('/projects', q(''), false))
})
