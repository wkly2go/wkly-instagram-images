import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BASE_LISTS, LIST_STAGE, MATERIAL_CATEGORY, NET_LIST, NET_STAGE, NET_STORE_NAMES, lineDraft, listForStore, listOf, netStoreName, sameLine, splitLists } from '../src/lib/vendorList.ts'
import { parseReceipt } from '../src/lib/receiptRead.ts'
import type { Payment } from '../src/lib/types.ts'

const pay = (o: Partial<Payment>): Payment => ({
  id: Math.random().toString(36).slice(2), direction: '지급', project_id: 'p1', client_id: null, budget_line_id: null, approval_id: null, category: null, title: '항목', payee: null,
  contract_type: null, stage: null, amount: 10000, vat: 0, tax_invoice: '해당 없음', tax_invoice_date: null, status: '예정', is_estimate: false, requested_date: '2026-12-01', due_date: null,
  paid_date: null, advance_by: null, bank_name: null, account_no: null, account_holder: null, memo: null, created_by: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', ...o,
} as Payment)

// 2026-12-13 대표 지시 '쿠팡의 구매내역은 업체 하나에 리스트 누적 · 공사 부분은 자재 구매 · 노무비도 동일한 구조'
test('internet purchases (쿠팡 · 네이버 …) pile up under one fixed row as 자재 구매', () => {
  const a = pay({ payee: '쿠팡', category: '구매', amount: 12900, requested_date: '2026-12-03' })
  const b = pay({ payee: '쿠팡 및 네이버페이', category: '구매', stage: '선금', amount: 30000, requested_date: '2026-12-01', status: '완료', paid_date: '2026-12-01' })
  const c = pay({ payee: 'Coupang', amount: 5000, requested_date: '2026-12-05', proof_url: 'https://drive.google.com/file/d/x/view' })
  const other = pay({ payee: '그린테이블', category: '설치·집기', stage: '선금' })
  const d = pay({ payee: '네이버쇼핑', category: '전기공사', amount: 100, requested_date: '2026-12-06' })
  const ad = pay({ payee: '네이버 검색광고', category: '광고비', amount: 7 })
  const { staged, groups } = splitLists([a, b, c, d, ad, other])
  assert.deepEqual(staged, [ad, other])
  assert.equal(groups.length, 1)
  const g = groups[0]
  assert.deepEqual([g.key, g.kind, g.name, g.category], ['net', 'net', '인터넷 구매', MATERIAL_CATEGORY])
  assert.deepEqual(g.lines.map(p => p.amount), [30000, 12900, 5000, 100]) // 날짜 순 — 새 줄이 아래에 쌓임
  assert.equal(g.total, 48000)
  assert.equal(g.paid, 30000)
  assert.equal(g.proofs, 1)
  assert.equal(g.last, '2026-12-06')
  // 줄마다 구매처 이름은 그대로 남음 · 고르기 목록
  assert.deepEqual(g.lines.map(p => netStoreName(p.payee)), ['쿠팡', '쿠팡', '쿠팡', '네이버'])
  assert.deepEqual(NET_STORE_NAMES.slice(0, 2), ['쿠팡', '네이버'])
  assert.equal(NET_STORE_NAMES[NET_STORE_NAMES.length - 1], '기타')
  assert.equal(netStoreName('네이버 광고'), null)
  // 인터넷 구매는 줄이 없어도 늘 있는 기본 줄 (표가 NET_LIST 를 늘 넘김) · 맨 앞
  assert.deepEqual(splitLists([other, pay({ payee: '김목수', category: '노무비' })], [NET_LIST]).groups.map(x => [x.name, x.lines.length]), [['인터넷 구매', 0], ['노무비', 1]])
})

test('labor and running costs are one row each, whoever was paid', () => {
  const rows = [
    pay({ payee: '오태민', category: '노무비', contract_type: '사업소득(3.3%)', amount: 300000 }),
    pay({ payee: '정우진', category: '노무비', contract_type: '일용근로', amount: 450000, status: '완료', paid_date: '2026-12-10' }),
    pay({ payee: '퀵다방', category: '운영비', amount: 33000 }),
    pay({ payee: '철거반', category: '철거', amount: 900000 }),
    pay({ payee: '취소된 사람', category: '노무비', status: '취소', amount: 1 }),
    pay({ payee: '발주처', direction: '수금', category: '노무비', amount: 5 }),
  ]
  const { staged, groups } = splitLists(rows)
  assert.deepEqual(staged.map(p => p.payee), ['철거반', '발주처'])
  assert.deepEqual(groups.map(g => [g.name, g.kind, g.lines.length, g.total, g.paid]), [['노무비', 'category', 2, 750000, 450000], ['운영비', 'category', 1, 33000, 0]])
})

test('a list can be opened before it has any line, and estimates are never listed', () => {
  const { groups } = splitLists([pay({ payee: '쿠팡', is_estimate: true })], BASE_LISTS)
  assert.deepEqual(groups.map(g => [g.name, g.lines.length, g.total, g.last]), [['인터넷 구매', 0, 0, null], ['노무비', 0, 0, null], ['운영비', 0, 0, null]])
  assert.equal(listOf(pay({ payee: '쿠팡', is_estimate: true })), null)
  // 자재 구매로 적은 다른 가게도 가게마다 한 줄
  assert.equal(listOf(pay({ payee: '다이소', category: MATERIAL_CATEGORY }))?.key, 'store:다이소')
  assert.equal(listOf(pay({ payee: '동네철물', stage: LIST_STAGE }))?.name, '동네철물')
  assert.equal(listOf(pay({ payee: '그린테이블', stage: '잔금' })), null)
})

test('a new line is saved as one payment', () => {
  const coupang = lineDraft(BASE_LISTS[0], { date: '2026-12-13', title: '케이블 타이', amount: 12900.4 }, 'p9')
  assert.deepEqual([coupang.payee, coupang.category, coupang.stage, coupang.amount, coupang.status, coupang.paid_date, coupang.contract_type, coupang.project_id, coupang.direction],
    ['쿠팡', '자재 구매', NET_STAGE, 12900, '완료', '2026-12-13', '카드', 'p9', '지급'])
  // 구매처를 고르면 그 이름으로 · 목록에 없는 이름(기타)도 단계 글로 인터넷 구매에 남음
  const naver = lineDraft(NET_LIST, { date: '2026-12-13', payee: '네이버', title: '', amount: 5000 }, 'p9')
  assert.deepEqual([naver.payee, naver.title, naver.stage], ['네이버', '네이버 구매', NET_STAGE])
  assert.equal(listOf(pay({ ...lineDraft(NET_LIST, { date: '2026-12-13', payee: '기타', title: '아이디어스 소품', amount: 1 }, 'p9') } as Partial<Payment>))?.key, 'net')
  // 가게 하나짜리 묶음(자재 구매로 적은 다른 가게)은 예전처럼 묶음 이름
  const shop = lineDraft({ key: 'store:다이소', kind: 'store', name: '다이소', category: MATERIAL_CATEGORY }, { date: '2026-12-13', title: '', amount: 3000, payee: '무시됨' }, 'p9')
  assert.deepEqual([shop.payee, shop.title, shop.stage], ['다이소', '다이소 구매', LIST_STAGE])
  const labor = lineDraft(BASE_LISTS[1], { date: '2026-12-13', payee: ' 김목수 ', title: '', amount: 250000 }, 'p9')
  assert.deepEqual([labor.payee, labor.category, labor.title, labor.status, labor.paid_date, labor.contract_type], ['김목수', '노무비', '노무비', '예정', null, '일용근로'])
  const ops = lineDraft(BASE_LISTS[2], { date: '2026-12-13', title: '점심', amount: 54000, vat: 4909 }, 'p9')
  assert.deepEqual([ops.payee, ops.vat, ops.status], ['운영비', 4909, '완료'])
})

test('the same receipt is not entered twice · receipts go to 인터넷 구매 or 운영비', () => {
  const lines = [pay({ payee: '쿠팡', amount: 12900, paid_date: '2026-12-10', status: '완료' }), pay({ payee: '다이소', category: '운영비', amount: 5000, requested_date: '2026-12-10' })]
  assert.ok(sameLine(lines, { date: '2026-12-10', amount: 12900 }))
  assert.ok(sameLine(lines, { date: '2026-12-10', amount: 5000, payee: '다이소' }))
  assert.equal(sameLine(lines, { date: '2026-12-10', amount: 5000, payee: '이마트' }), undefined)
  assert.equal(sameLine(lines, { date: '2026-12-11', amount: 12900 }), undefined)
  assert.equal(listForStore('쿠팡(주)').key, 'net')
  assert.equal(listForStore('네이버페이').key, 'net')
  assert.equal(listForStore('동네철물').key, 'cat:운영비')
  assert.equal(listForStore(null).key, 'cat:운영비')
})

// 지어낸 영수증 글 (실제 영수증 아님)
const L = (s: string) => s.split('\n').map(l => l.split(/\s{2,}/))
test('a card slip is read: date, store, total, vat, item', () => {
  const r = parseReceipt(L(`카드영수증 (구매영수증)
주문번호  1234567890123
상품명  케이블 타이 200mm 100개입 외 2건
거래일시  2026/12/10 14:22:31
카드번호  1234-56**-****-7890
승인번호  30012345
판매자 상호  쿠팡(주)
사업자등록번호  120-88-00767
과세금액  11,727
부가세  1,173
합계금액  12,900원`), '2026-12-13')
  assert.deepEqual(r, { date: '2026-12-10', store: '쿠팡', total: 12900, vat: 1173, title: '케이블 타이 200mm 100개입 외 2건', sure: true })
})

test('a shop receipt without labels on the same line still gives the total', () => {
  const r = parseReceipt(L(`동네철물
서울 마포구 양화로 00  TEL 02-333-0000
사업자 123-45-67890
2026-12-12 09:41
목장갑 10켤레  8,000
실리콘 2개  9,000
합   계
17,000
받은금액  20,000
거스름돈  3,000`), '2026-12-13')
  assert.equal(r?.date, '2026-12-12')
  assert.equal(r?.store, '동네철물')
  assert.equal(r?.total, 17000)
  assert.equal(r?.sure, true)
})

test('nothing is made up: no amount → no line, future or missing dates stay empty', () => {
  assert.equal(parseReceipt(L('감사합니다\n또 오세요'), '2026-12-13'), null)
  assert.equal(parseReceipt([], '2026-12-13'), null)
  const r = parseReceipt(L(`현장 식대\n결제금액  54,000\n2027.01.05`), '2026-12-13')
  assert.equal(r?.total, 54000)
  assert.equal(r?.date, null) // 오늘보다 뒤 날짜는 잘못 읽은 것으로 봄
  const guess = parseReceipt(L(`퀵다방\n25.12.11\n퀵 배송 33,000`), '2026-12-13')
  assert.deepEqual([guess?.total, guess?.sure, guess?.date], [33000, false, '2025-12-11'])
})
