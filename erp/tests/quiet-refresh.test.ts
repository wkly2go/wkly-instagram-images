import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { quietRefresh } from '../src/lib/quietRefresh.ts'

// 다른 사람이 결재를 고쳐 전역 version 만 올라갔을 때는 화면을 비우지 않고 조용히 다시 읽는다 (2026-12-16 점검)
test('version 칸만 바뀌면 조용히', () => {
  assert.equal(quietRefresh({ deps: ['p1', 3], version: 3, tick: 0 }, ['p1', 4], 4, 0), true)
})
test('사람이 바꾼 거르기 · 기간이 함께 바뀌면 불러오는 중을 보임', () => {
  assert.equal(quietRefresh({ deps: ['p1', 3], version: 3, tick: 0 }, ['p2', 4], 4, 0), false)
  assert.equal(quietRefresh({ deps: ['p1', 3], version: 3, tick: 0 }, ['p2', 3], 3, 0), false)
})
test('다시 불러오기(reload) · 처음 읽기 · version 이 deps 에 없으면 조용히 아님', () => {
  assert.equal(quietRefresh({ deps: ['p1', 3], version: 3, tick: 0 }, ['p1', 4], 4, 1), false)
  assert.equal(quietRefresh(null, ['p1', 4], 4, 0), false)
  assert.equal(quietRefresh({ deps: ['p1'], version: 3, tick: 0 }, ['p1'], 4, 0), false)
})
test('useAsync 가 조용히 다시 읽을 때 불러오는 중으로 바꾸지 않음', () => {
  const src = readFileSync(new URL('../src/lib/app.tsx', import.meta.url), 'utf8')
  assert.ok(src.includes('if (!quiet) setLoading(true)'))
  const ads = readFileSync(new URL('../src/components/studio/AdsWork.tsx', import.meta.url), 'utf8')
  assert.ok(!ads.includes('{loading ? <LoadState /> :'))
})
