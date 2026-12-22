import { test } from 'node:test'
import assert from 'node:assert/strict'
import { attachedEntry, canAttach, duplicateReceipts, matchWindows, memoTags, memoWithTag, proposeMatches, receiptTag, vendorHit, vendorKey, type EntryIn, type ReceiptIn } from '../src/lib/receiptMatch.ts'

const rc = (id: string, date: string, amount: number, vendor: string | null = null): ReceiptIn => ({ id, date, amount, vendor })
let n = 0
const en = (o: Partial<EntryIn>): EntryIn => ({ id: ++n, entry_date: '2026-12-10', direction: '출금', method: '카드', amount: 10000, counterparty: null, memo: null, ...o })

test('금액이 같고 날짜가 ±3일 안인 출금 줄만 짝으로 제안', () => {
  const r = rc('aaaa1111-x', '2026-12-10', 33000, '다이소')
  const far = en({ entry_date: '2026-12-14', amount: 33000 })
  const edge = en({ entry_date: '2026-12-13', amount: 33000 })
  const other = en({ entry_date: '2026-12-10', amount: 33001 })
  const got = proposeMatches([r], [far, edge, other])
  assert.equal(got.proposals.length, 1)
  assert.equal(got.proposals[0].entry.id, edge.id)
  assert.equal(got.proposals[0].gap, 3)
  assert.deepEqual(proposeMatches([r], [far, other]).unmatched, [r])
})

test('입금 · 현금 · 내 통장끼리 이체 줄은 짝이 아님', () => {
  const r = rc('r1', '2026-12-10', 5000)
  const rows = [en({ amount: 5000, direction: '입금' }), en({ amount: 5000, method: '현금' }), en({ amount: 5000, method: '계좌', is_transfer: true })]
  assert.equal(proposeMatches([r], rows).proposals.length, 0)
  const bank = en({ amount: 5000, method: '계좌' })
  assert.equal(proposeMatches([r], [...rows, bank]).proposals[0].entry.id, bank.id)
})

test('가게 이름이 맞는 줄이 먼저, 그다음 가까운 날짜', () => {
  const r = rc('r1', '2026-12-10', 12000, '(주)스타벅스 성수점')
  const near = en({ entry_date: '2026-12-10', amount: 12000, counterparty: '이마트' })
  const named = en({ entry_date: '2026-12-12', amount: 12000, counterparty: '스타벅스코리아' })
  const got = proposeMatches([r], [near, named])
  assert.equal(got.proposals[0].entry.id, named.id)
  assert.equal(got.proposals[0].sameVendor, true)
  const r2 = rc('r2', '2026-12-10', 7000, null)
  const a = en({ entry_date: '2026-12-08', amount: 7000 })
  const b = en({ entry_date: '2026-12-11', amount: 7000 })
  assert.equal(proposeMatches([r2], [a, b]).proposals[0].entry.id, b.id)
})

test('장부 한 줄에는 영수증 한 장만 — 남은 영수증은 짝 없음', () => {
  const a = rc('a', '2026-12-10', 9000, '쿠팡')
  const b = rc('b', '2026-12-10', 9000, '쿠팡')
  const e = en({ amount: 9000, counterparty: '쿠팡' })
  const got = proposeMatches([a, b], [e])
  assert.equal(got.proposals.length, 1)
  assert.equal(got.unmatched.length, 1)
  const e2 = en({ entry_date: '2026-12-11', amount: 9000, counterparty: '쿠팡' })
  const both = proposeMatches([a, b], [e, e2])
  assert.equal(both.proposals.length, 2)
  assert.equal(new Set(both.proposals.map(p => p.entry.id)).size, 2)
})

test('확인한 줄(메모 표시)은 다시 제안하지 않음', () => {
  const r = rc('1234abcd-ffff', '2026-12-10', 4500, '편의점')
  const memo = memoWithTag('GS25 결제', r.id)
  assert.equal(memo, 'GS25 결제 · 영수증#1234abcd')
  assert.deepEqual(memoTags(memo), [receiptTag(r.id)])
  assert.equal(memoWithTag(memo, r.id), memo) // 두 번 붙지 않음
  assert.equal(memoWithTag(null, r.id), '영수증#1234abcd')
  const long = memoWithTag('가'.repeat(600), r.id)
  assert.equal(long.length, 500)
  assert.ok(long.endsWith('영수증#1234abcd'))
  const tagged = en({ amount: 4500, memo })
  const free = en({ amount: 4500 })
  const got = proposeMatches([r], [tagged, free])
  assert.equal(got.proposals.length, 0)
  assert.equal(got.done[0].entry.id, tagged.id)
  assert.equal(got.unmatched.length, 0)
  // 다른 영수증은 이미 붙은 줄에 다시 붙지 않음
  const r2 = rc('zzzz9999', '2026-12-10', 4500)
  assert.equal(proposeMatches([r2], [tagged]).proposals.length, 0)
})

test('중복 의심: 금액 · 날짜 · 가게가 모두 같은 영수증', () => {
  const a = rc('a', '2026-12-10', 9000, '쿠팡')
  const b = rc('b', '2026-12-10', 9000, ' 쿠팡 ')
  const c = rc('c', '2026-12-11', 9000, '쿠팡')
  const d = rc('d', '2026-12-10', 9000, '다이소')
  const e = rc('e', '2026-12-10', 9100, '쿠팡')
  assert.deepEqual(duplicateReceipts([a, b, c, d, e]), [[a, b]])
  assert.deepEqual(duplicateReceipts([a, c, d, e]), [])
})

test('가게 이름 비교', () => {
  assert.equal(vendorKey('(주) 스타벅스-성수점'), '스타벅스성수점')
  assert.equal(vendorKey('주식회사 Daiso'), 'daiso')
  assert.equal(vendorHit('다이소 성수', { counterparty: '아성다이소', memo: null }), true)
  assert.equal(vendorHit('A', { counterparty: 'A마트', memo: null }), false) // 한 글자는 보지 않음
  assert.equal(vendorHit(null, { counterparty: '쿠팡', memo: null }), false)
})

test('달 끝 영수증이 사흘 더 앞의 줄에 이미 붙어 있으면 다음 달 화면이 다시 제안하지 않음', () => {
  // 영수증 11-30 은 11-27 카드 줄에 붙어 있음 · 12월 화면에는 같은 금액의 12-02 줄이 있음
  const r = rc('aaaa1111-x', '2026-11-30', 33000, '다이소')
  const tagged = en({ entry_date: '2026-11-27', amount: 33000, memo: '영수증#aaaa1111' })
  const free = en({ entry_date: '2026-12-02', amount: 33000 })
  const all = [tagged, free, en({ entry_date: '2026-12-10', amount: 7000 })]
  assert.equal(proposeMatches([r], all).proposals.length, 0)
  assert.equal(proposeMatches([r], all).done[0].entry.id, tagged.id)

  // 화면이 받는 범위: 영수증은 그 달 ±3일, 장부 줄은 ±6일 — 12월 화면이 11-27 줄까지 받아야 위와 같아짐
  const w = matchWindows('2026-12-01', '2026-12-31')
  assert.deepEqual(w, { from: '2026-11-28', to: '2027-01-03', ledgerFrom: '2026-11-25', ledgerTo: '2027-01-06' })
  assert.ok(r.date >= w.from && r.date <= w.to)
  const fetched = all.filter(e => e.entry_date >= w.ledgerFrom && e.entry_date <= w.ledgerTo)
  assert.equal(fetched.includes(tagged), true)
  assert.equal(proposeMatches([r], fetched).proposals.length, 0)
  // 예전 범위(장부도 ±3일)로 받으면 11-27 줄이 빠져 12-02 줄에 또 제안됨 — 그래서 넓힘
  const narrow = all.filter(e => e.entry_date >= w.from && e.entry_date <= w.to)
  assert.equal(proposeMatches([r], narrow).proposals.length, 1)
  // 달 끝 쪽도 같음: 영수증 01-03 ↔ 붙은 줄 01-06
  assert.ok('2027-01-06' <= w.ledgerTo)
})

test("'확인'을 누를 때: 이미 붙은 영수증 · 이미 영수증이 붙은 줄은 거절", () => {
  const tagged = en({ entry_date: '2026-11-27', amount: 33000, memo: '다이소 · 영수증#aaaa1111' })
  const free = en({ entry_date: '2026-12-02', amount: 33000 })
  assert.equal(attachedEntry([tagged, free], 'aaaa1111-x')?.id, tagged.id)
  assert.equal(attachedEntry([free], 'aaaa1111-x'), undefined)
  assert.equal(canAttach([tagged, free], 'aaaa1111-x', free.id), false) // 영수증이 다른 줄에 이미 붙음
  assert.equal(canAttach([tagged, free], 'bbbb2222-y', tagged.id), false) // 그 줄에 다른 영수증이 붙어 있음
  assert.equal(canAttach([tagged], 'bbbb2222-y', free.id), false) // 붙일 줄이 사라짐
  assert.equal(canAttach([tagged, free], 'bbbb2222-y', free.id), true)
})
