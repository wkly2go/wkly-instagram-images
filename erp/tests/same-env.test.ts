import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BOARD_KEYS, KEYS, MAX, pending, reconcile, syncOnce, takeOver } from '../src/lib/sameEnv.ts'
const K = ['a', 'b', 'c'], RAIL = 'wkly-side-rail', PINS = 'wkly-chat-pins', SORT = 'wkly-vendor-sort'
/** PC 한 대의 저장소 · 계정별 서버 */
const pc = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } }
const cloud = () => { const db: Record<string, Record<string, string>> = {}; return { db, of: (u: string) => async (put?: Record<string, string>) => ({ ...(db[u] = { ...db[u], ...put }) }) } }
const login = async (st: ReturnType<typeof pc>, c: ReturnType<typeof cloud>, u: string) => { takeOver(st, u); return syncOnce(st, u, c.of(u)) }

test('처음 쓰는 PC: 계정 것이 먼저, 계정에 없는 것만 올림', () => {
  assert.deepEqual(reconcile({ a: '1', b: '1' }, null, { a: '0', c: '2' }, K), { apply: { a: '0', c: '2' }, push: { b: '1' } })
})
test('여기서 바꾼 것은 올리고, 다른 PC 에서 바꾼 것은 받음', () => {
  assert.deepEqual(reconcile({ a: '2', b: '1' }, { a: '1', b: '1' }, { a: '1', b: '9' }, K), { apply: { b: '9' }, push: { a: '2' } })
})
test('너무 긴 값은 올리지도 덮지도 않음', () => {
  const long = 'x'.repeat(MAX + 1)
  assert.deepEqual(reconcile({ a: long }, { a: 'x' }, { a: 'x' }, K), { apply: {}, push: {} })
  assert.deepEqual(reconcile({ a: long }, null, {}, K), { apply: {}, push: {} })
})
test('PC 두 대: 바꾼 것 · 기본으로 되돌린 것이 모두 따라감', async () => {
  const c = cloud(), A = pc(), B = pc()
  A.setItem(RAIL, '1'); A.setItem(SORT, '{"k":1}'); await login(A, c, 'u')
  await login(B, c, 'u'); assert.equal(B.getItem(RAIL), '1')
  B.setItem(RAIL, '0'); assert.ok(pending(B, 'u')); await syncOnce(B, 'u', c.of('u')); assert.ok(!pending(B, 'u'))
  A.removeItem(SORT); await syncOnce(A, 'u', c.of('u')); assert.equal(A.getItem(RAIL), '0'); assert.equal(A.getItem(SORT), null)
  await syncOnce(B, 'u', c.of('u')); assert.equal(B.getItem(SORT), null)
})
test('한 PC 를 A → B → A 가 써도 서로의 모양이 섞이지 않음', async () => {
  const c = cloud(), P = pc()
  P.setItem(RAIL, '0'); P.setItem(PINS, '["roomA"]'); await login(P, c, 'A')
  await login(P, c, 'B'); assert.deepEqual(c.db.B, {}); assert.equal(P.getItem(PINS), null)
  P.setItem(RAIL, '1'); P.setItem(PINS, '["roomB"]'); await syncOnce(P, 'B', c.of('B'))
  await login(P, c, 'A')
  assert.equal(c.db.A[RAIL], '0'); assert.equal(c.db.A[PINS], '["roomA"]'); assert.equal(P.getItem(RAIL), '0'); assert.equal(c.db.B[PINS], '["roomB"]')
})
test('받는 동안 사람이 바뀌면 아무것도 쓰지 않음', async () => {
  const c = cloud(), P = pc(); takeOver(P, 'A'); P.setItem(RAIL, '1'); await syncOnce(P, 'A', c.of('A'))
  await syncOnce(P, 'A', async put => { takeOver(P, 'B'); return c.of('A')(put) }); assert.equal(P.getItem(RAIL), null)
})
test('보드가 기억하는 설정은 모두 맞추는 이름에 있음 (사진 캐시는 제외)', () => {
  const src = ['BoardEditorCore', 'BoardEditor', 'BoardDesign'].map(f => readFileSync(new URL(`../src/components/${f}.tsx`, import.meta.url), 'utf8')).join('\n')
  const used = [...new Set([...src.matchAll(/'(wkly-board-[a-z0-9-]+)'/g)].map(m => m[1]))].filter(k => k !== 'wkly-board-files').sort()
  assert.deepEqual(used, [...BOARD_KEYS].sort())
  assert.ok(KEYS.every(k => /^wkly-[a-z0-9-]{1,40}$/.test(k)) && KEYS.length <= 80 && new Set(KEYS).size === KEYS.length)
  assert.ok(!KEYS.some(k => /token|login|locked|session|theme|sound|push|vat/.test(k)))
})
