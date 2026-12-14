import test from 'node:test'
import assert from 'node:assert/strict'
import { cellAmount, cellDate, parsePurchaseRows, purchaseStore, PURCHASE_LIST_FILE } from '../src/lib/purchaseList.ts'

const TODAY = '2026-12-13'

test('날짜 칸: 여러 표기 · 엑셀 날짜 숫자', () => {
  assert.equal(cellDate('2026-12-10', TODAY), '2026-12-10')
  assert.equal(cellDate('2026.12.10 14:22', TODAY), '2026-12-10')
  assert.equal(cellDate('2026년 12월 3일', TODAY), '2026-12-03')
  assert.equal(cellDate('26/12/01', TODAY), '2026-12-01')
  assert.equal(cellDate('20261209', TODAY), '2026-12-09')
  assert.equal(cellDate(20261209, TODAY), '2026-12-09')
  assert.equal(cellDate(46366, TODAY), '2026-12-10')
  assert.equal(cellDate('12/05', TODAY), '2026-12-05')
  assert.equal(cellDate('12월 5일', TODAY), '2026-12-05')
  // 연도 없는 날짜가 한 달 넘게 앞이면 지난해
  assert.equal(cellDate('3/2', '2026-01-10'), '2025-03-02')
  assert.equal(cellDate('상품명', TODAY), null)
  assert.equal(cellDate(45000000, TODAY), null)
  assert.equal(cellDate('13/40', TODAY), null)
})

test('금액 칸: 콤마 · 원 · 숫자만', () => {
  assert.equal(cellAmount('45,000원'), 45000)
  assert.equal(cellAmount(' ₩ 12,900 '), 12900)
  assert.equal(cellAmount(8000), 8000)
  assert.equal(cellAmount('-3,000'), -3000)
  assert.equal(cellAmount('무료'), null)
  assert.equal(cellAmount(''), null)
})

test('쇼핑몰 주문 목록: 머리 줄을 찾아 읽고 취소 · 합계 줄은 뺌', () => {
  const rows = [
    ['주문 내역'],
    [],
    ['주문일', '주문번호', '상품명', '수량', '결제금액', '주문상태'],
    ['2026-12-01', 'A1', '케이블 타이 100개', 2, '12,900', '배송완료'],
    ['2026-12-02', 'A2', '양면 테이프', 1, 8000, '구매확정'],
    ['2026-12-03', 'A3', '취소한 물건', 1, 50000, '취소완료'],
    ['합계', '', '', '', 70900, ''],
  ]
  const got = parsePurchaseRows(rows, TODAY)
  assert.deepEqual(got, [
    { date: '2026-12-01', store: null, title: '케이블 타이 100개', amount: 12900 },
    { date: '2026-12-02', store: null, title: '양면 테이프', amount: 8000 },
  ])
})

test('결제금액이 있으면 할인 · 배송비 · 상품금액보다 먼저 씀', () => {
  const rows = [
    ['구매일', '구매처', '품명', '상품금액', '할인금액', '배송비', '결제금액'],
    ['2026.12.05', '네이버 스마트스토어', 'LED 전구', 20000, 2000, 3000, 21000],
  ]
  const got = parsePurchaseRows(rows, TODAY)
  assert.equal(got.length, 1)
  assert.equal(got[0].amount, 21000)
  assert.equal(got[0].store, '네이버 스마트스토어')
  assert.equal(purchaseStore(got[0], '구매목록.xlsx'), '네이버')
})

test('단가 × 수량 · 날짜가 첫 줄에만 있는 주문', () => {
  const rows = [
    ['일자', '품목', '수량', '단가'],
    ['12/07', '목장갑', 10, 500],
    ['', '마스킹 테이프', 3, 1200],
  ]
  assert.deepEqual(parsePurchaseRows(rows, TODAY), [
    { date: '2026-12-07', store: null, title: '목장갑', amount: 5000 },
    { date: '2026-12-07', store: null, title: '마스킹 테이프', amount: 3600 },
  ])
})

test('머리 줄 없는 목록 · 날짜나 금액이 없는 줄 · 미래 날짜는 넣지 않음', () => {
  const rows = [
    ['2026-12-08', '쿠팡 박스 테이프', '7,900'],
    ['메모만 있는 줄'],
    ['2026-12-09', '금액 없는 줄'],
    ['2027-01-05', '미래 날짜', 1000],
  ]
  assert.deepEqual(parsePurchaseRows(rows, TODAY), [{ date: '2026-12-08', store: null, title: '쿠팡 박스 테이프', amount: 7900 }])
})

test('구매처: 표의 쇼핑몰 → 파일 이름의 쇼핑몰 → 표에 적힌 이름', () => {
  const line = { date: '2026-12-01', title: 'x', amount: 1 }
  assert.equal(purchaseStore({ ...line, store: null }, '쿠팡 주문목록 12월.xlsx'), '쿠팡')
  assert.equal(purchaseStore({ ...line, store: '11번가' }, '쿠팡 주문목록.xlsx'), '11번가')
  assert.equal(purchaseStore({ ...line, store: '을지로 철물점' }, '구매.csv'), '을지로 철물점')
  assert.equal(purchaseStore({ ...line, store: null }, '구매.csv'), null)
  assert.ok(PURCHASE_LIST_FILE.test('a.XLSX') && PURCHASE_LIST_FILE.test('b.csv') && !PURCHASE_LIST_FILE.test('c.pdf'))
})
