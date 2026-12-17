import test from 'node:test'
import assert from 'node:assert/strict'
import { nextSort, settledLast, softBreaks, sortVendors, type VendorSortRow } from '../src/lib/vendorSort.ts'

const row = (p: Partial<VendorSortRow> & { payee: string }): VendorSortRow => ({ dir: '지급', category: '', title: '', ctype: '', bank: '', est: 0, taxMissing: 0, taxTotal: 0, contract: null, remain: null, stage: {}, ...p })
const names = (rows: VendorSortRow[]) => rows.map(r => r.payee).join(',')

test('칸 머리를 누르면 순서 → 거꾸로 → 기본', () => {
  assert.deepEqual(nextSort(null, 'payee'), { key: 'payee', desc: false })
  assert.deepEqual(nextSort({ key: 'payee', desc: false }, 'payee'), { key: 'payee', desc: true })
  assert.equal(nextSort({ key: 'payee', desc: true }, 'payee'), null)
  // 금액 · 계산서는 큰 것 · 빠진 것이 먼저
  assert.deepEqual(nextSort(null, 'remain'), { key: 'remain', desc: true })
  assert.deepEqual(nextSort({ key: 'remain', desc: true }, 'remain'), { key: 'remain', desc: false })
  assert.equal(nextSort({ key: 'remain', desc: false }, 'remain'), null)
  assert.deepEqual(nextSort({ key: 'remain', desc: true }, 'tax'), { key: 'tax', desc: true })
})

test('매출 줄은 맨 위 · 빈 값은 늘 맨 뒤 · 같은 값은 기본 순서', () => {
  const rows = [
    row({ payee: '발주처', dir: '수금', category: '광고주', contract: 100 }),
    row({ payee: '가', category: '조형물', contract: 30, remain: 15 }),
    row({ payee: '나', category: '', contract: null }),
    row({ payee: '다', category: '가구공사', contract: 70, remain: 0 }),
    row({ payee: '라', category: '가구공사', contract: 5, remain: 5 }),
  ]
  assert.equal(names(sortVendors(rows, r => r, null)), '발주처,가,나,다,라')
  assert.equal(names(sortVendors(rows, r => r, { key: 'category', desc: false })), '발주처,다,라,가,나')
  assert.equal(names(sortVendors(rows, r => r, { key: 'category', desc: true })), '발주처,가,다,라,나')
  assert.equal(names(sortVendors(rows, r => r, { key: 'contract', desc: true })), '발주처,다,가,라,나')
  assert.equal(names(sortVendors(rows, r => r, { key: 'remain', desc: true })), '발주처,가,라,다,나')
  // 구분으로 분류할 때만 매입이 위로 올 수 있음
  assert.equal(names(sortVendors(rows, r => r, { key: 'dir', desc: true })), '가,나,다,라,발주처')
})

test('견적서 없는 곳 · 계산서 빠진 곳 · 단계는 연체 먼저', () => {
  const rows = [
    row({ payee: '가', est: 2, taxTotal: 1, taxMissing: 0, stage: { pre: { rank: 3, date: '2026-12-02' } } }),
    row({ payee: '나', est: 0, taxTotal: 3, taxMissing: 2, stage: { pre: { rank: 2, date: '2026-12-18' } } }),
    row({ payee: '다', est: 1, taxTotal: 0, taxMissing: 0, stage: {} }),
    row({ payee: '라', est: 0, taxTotal: 2, taxMissing: 1, stage: { pre: { rank: 0, date: '2026-12-11' } } }),
  ]
  assert.equal(names(sortVendors(rows, r => r, { key: 'est', desc: false })), '나,라,다,가')
  assert.equal(names(sortVendors(rows, r => r, { key: 'tax', desc: true })), '나,라,가,다')
  assert.equal(names(sortVendors(rows, r => r, { key: 'stage:pre', desc: false })), '라,나,가,다')
  assert.equal(names(sortVendors(rows, r => r, { key: 'stage:pre', desc: true })), '가,나,라,다')
})

test('긴 구분 글은 기호 뒤에서만 줄 바꿈', () => {
  assert.equal(softBreaks('사인물공사&조경&VMD 연출'), '사인물공사&​조경&​VMD 연출')
  assert.equal(softBreaks('사업소득(3.3%)'), '사업소득​(3.3%)')
})

test('잔금까지 끝난 업체 · 묶음은 아래로 (각자 순서는 그대로)', () => {
  const vs = [{ n: 'a', done: true }, { n: 'b', done: false }, { n: 'c', done: true }, { n: 'd', done: false }]
  const gs = [{ n: 'net', done: true }, { n: 'labor', done: false }]
  const out = settledLast(vs, gs, v => v.done, g => g.done).map(x => (x.v ?? x.g)!.n)
  assert.deepEqual(out, ['b', 'd', 'labor', 'a', 'c', 'net'])
})
