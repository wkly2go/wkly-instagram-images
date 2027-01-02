import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BOARD_KEYS, KEYS, reconcile } from '../src/lib/sameEnv.ts'
const K = ['a', 'b', 'c']
test('처음 쓰는 PC: 계정 것이 먼저, 계정에 없는 것만 올림', () => {
  assert.deepEqual(reconcile({ a: '1', b: '1' }, null, { a: '0', c: '2' }, K), { apply: { a: '0', c: '2' }, push: { b: '1' } })
})
test('여기서 바꾼 것은 올리고, 다른 PC 에서 바꾼 것은 받음', () => {
  assert.deepEqual(reconcile({ a: '2', b: '1' }, { a: '1', b: '1' }, { a: '1', b: '9' }, K), { apply: { b: '9' }, push: { a: '2' } })
})
test('같으면 아무것도 안 함 · 너무 긴 값은 올리지 않음', () => {
  assert.deepEqual(reconcile({ a: '1' }, { a: '1' }, { a: '1' }, K), { apply: {}, push: {} })
  assert.deepEqual(reconcile({ a: 'x'.repeat(4001) }, null, {}, K), { apply: {}, push: {} })
})
test('보드가 기억하는 설정은 모두 맞추는 이름에 있음 (사진 캐시는 제외)', () => {
  const src = ['BoardEditorCore', 'BoardEditor', 'BoardDesign'].map(f => readFileSync(new URL(`../src/components/${f}.tsx`, import.meta.url), 'utf8')).join('\n')
  const used = [...new Set([...src.matchAll(/'(wkly-board-[a-z0-9-]+)'/g)].map(m => m[1]))].filter(k => !['wkly-board-files', 'wkly-board-slide-snap-tip'].includes(k)).sort()
  assert.deepEqual(used, [...BOARD_KEYS].sort())
  assert.ok(KEYS.every(k => /^wkly-[a-z0-9-]{1,40}$/.test(k)) && KEYS.length <= 80 && new Set(KEYS).size === KEYS.length)
  assert.ok(!KEYS.some(k => /token|login|locked|session|theme|sound|push/.test(k)))
})
