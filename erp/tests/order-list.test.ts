import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asVendorRows, num, orderRowsFromLines, orderRowsFromSheets, orderSums } from '../src/lib/orderList.ts'

test('reads the company execution sheet layout and carries the section down', () => {
  const rows = orderRowsFromSheets([[
    ['AR2610-11 포켓몬 화석박물관 스토어 — 실행집행 내역서'],
    ['No', '구분', '코드', '견적 품명', '규격 · 사양 [견적서 기준]', '단위', '수량', '견적 단가', '견적 금액', '실행 단가', '실행 금액', '이익', '마진율', '원가 출처', '발주처', '근거 · 확인'],
    [8, 'B. 특수미장', 'B-01', 'MD존 크랙월 [미장]', '34m² · EPS 커팅', 'm²', 34, 308000, 10472000, 227647, 7740000, 2732000, 0.261, '업체견적', '머드웍스', '머드웍스 11/27 Section A'],
    [9, '', 'B-02', 'MD존 크랙월 [개미굴 텍스처]', '10m²', 'm²', 10, 325000, 3250000, 240000, 2400000, 850000, 0.262, '업체견적', '머드웍스', ''],
    [null, '소계 — B. 특수미장', null, null, null, null, null, null, 13722000, null, 10140000],
    [15, 'C. 간판', 'C-01', '입구 [조명형 간판]', '1,400 × 220', '개', 1, 1210000, 1210000, 894000, 894000, 316000, 0.261, '가정', '간판특별시', '견적 대기'],
  ]])
  assert.equal(rows.length, 3)
  assert.deepEqual(rows.map(r => r.section), ['B. 특수미장', 'B. 특수미장', 'C. 간판'])
  assert.deepEqual([rows[0].code, rows[0].unit, rows[0].qty, rows[0].est_price, rows[0].est_amount, rows[0].cost_price, rows[0].cost_source, rows[0].vendor_name], ['B-01', 'm²', 34, 308000, 10472000, 227647, '업체견적', '머드웍스'])
  const s = orderSums(rows)
  assert.equal(s.est, 14932000)
  assert.equal(s.cost, 7739998 + 2400000 + 894000)
})

test('reads a plain estimate: text numbers, heading rows as sections, totals skipped', () => {
  const rows = orderRowsFromSheets([
    [['표지']],
    [
      ['견 적 서'],
      ['품명', '규격', '단위', '수량', '단가', '금액', '비고'],
      ['1. 목공사'],
      ['가벽 제작', 'W4,840 × H2,440', '식', '1', '3,382,000', '3,382,000', '도장 포함'],
      ['포디움', '600×600', '개', '3', '406,000', '', ''],
      ['소계', '', '', '', '', '4,600,000', ''],
      ['2. 전기공사'],
      ['조명 설치', '', '식', 1, null, 900000, null],
      ['합계', '', '', '', '', '5,500,000'],
      ['부가세', '', '', '', '', '550,000'],
    ],
  ])
  assert.deepEqual(rows.map(r => [r.section, r.item, r.qty, r.est_price, r.est_amount]), [
    ['1. 목공사', '가벽 제작', 1, 3382000, 3382000],
    ['1. 목공사', '포디움', 3, 406000, 1218000],
    ['2. 전기공사', '조명 설치', 1, 900000, 900000],
  ])
  assert.equal(rows[0].note, '도장 포함')
})

test('two-row heading uses the last 단가 · 금액 pair (합계)', () => {
  const rows = orderRowsFromSheets([[
    ['품명', '규격', '단위', '수량', '재료비', null, '노무비', null, '합계', null, '비고'],
    [null, null, null, null, '단가', '금액', '단가', '금액', '단가', '금액', null],
    ['석고보드', '9.5T', 'm²', 20, 5000, 100000, 3000, 60000, 8000, 160000, ''],
  ]])
  assert.deepEqual([rows[0].item, rows[0].est_price, rows[0].est_amount], ['석고보드', 8000, 160000])
})

test('pdf lines: keeps only lines where qty × price = amount', () => {
  const rows = orderRowsFromLines([
    ['견 적 서'], ['공급자', '더위클리'],
    ['A. 가구'],
    ['1', '인포데스크', 'W1800 상판 MMA', '개', '1', '1,626,000', '1,626,000', '설치 포함'],
    ['2', '쇼케이스', '개', '7', '440,000', '3,080,000'],
    ['합계', '4,706,000'],
  ])
  assert.deepEqual(rows.map(r => [r.section, r.item, r.spec, r.unit, r.qty, r.est_amount, r.note]), [
    ['A. 가구', '인포데스크', 'W1800 상판 MMA', '개', 1, 1626000, '설치 포함'],
    ['A. 가구', '쇼케이스', null, '개', 7, 3080000, null],
  ])
})

test('a vendor estimate keeps its quote with that vendor (no 실행 칸 — 2026-12-17)', () => {
  const [r] = asVendorRows(orderRowsFromLines([['가벽', '식', '2', '500,000', '1,000,000']]), '남영공사')
  assert.deepEqual([r.est_price, r.est_amount, r.cost_price, r.cost_source, r.vendor_name], [500000, 1000000, null, '업체견적', '남영공사'])
  // 실행 단가만 적힌 줄도 견적으로
  const [c] = asVendorRows([{ ...r, est_price: null, est_amount: null, cost_price: 30000, qty: 3 }], '남영공사')
  assert.deepEqual([c.est_price, c.est_amount, c.cost_price], [30000, 90000, null])
})

test('num and margin', () => {
  assert.equal(num('₩1,210,000'), 1210000)
  assert.equal(num('B-01'), null)
  const s = orderSums([{ qty: 2, est_amount: 1000, cost_price: 400 }, { qty: 1, est_amount: 500, cost_price: null }])
  assert.deepEqual([s.est, s.cost, s.profit, s.margin], [1500, 800, 200, 0.2])
})

test('ocr words become cells by position and numbers are repaired', async () => {
  const { wordsToLines, fixOcrNumber } = await import('../src/lib/ocrLines.ts')
  assert.equal(fixOcrNumber('1.210.000'), '1,210,000')
  assert.equal(fixOcrNumber('1,210, 000원'), '1,210,000')
  assert.equal(fixOcrNumber('W4,840 × H2,440'), 'W4,840 × H2,440')
  assert.equal(fixOcrNumber('3'), '3')
  const w = (text: string, x0: number, y0: number, x1 = x0 + text.length * 14) => ({ text, x0, y0, x1, y1: y0 + 24 })
  const lines = wordsToLines([
    w('가벽', 100, 200), w('제작', 136, 201), w('|', 300, 200), w('식', 400, 202), w('2', 520, 199), w('500.000', 640, 200), w('1,000,', 860, 201), w('000', 950, 201),
    w('쇼케이스', 100, 250), w('개', 400, 251), w('7', 520, 250), w('440,000', 640, 250), w('3,080,000', 860, 250),
  ])
  assert.deepEqual(lines, [['가벽 제작', '식', '2', '500,000', '1,000,000'], ['쇼케이스', '개', '7', '440,000', '3,080,000']])
  assert.deepEqual(orderRowsFromLines(lines, true).map(r => [r.item, r.unit, r.qty, r.est_amount]), [['가벽 제작', '식', 2, 1000000], ['쇼케이스', '개', 7, 3080000]])
})

test('loose mode keeps a line with one misread digit but not phone numbers or totals', () => {
  const rows = orderRowsFromLines([
    ['전화', '02', '1234', '5678'],
    ['1', '인포데스크', '개', '1', '1,626,000', '1,626,000'],
    ['2', '포디움', '개', '3', '408,000', '1,218,000'],
    ['3', '출장 설치', '품', '16', '4,480,000'],
    ['합계', '7,324,000', '7,324,000'],
  ], true)
  assert.deepEqual(rows.map(r => [r.item, r.qty, r.est_price, r.est_amount]), [['인포데스크', 1, 1626000, 1626000], ['포디움', 3, 408000, 1218000], ['출장 설치', 16, 280000, 4480000]])
  assert.match(rows[1].note ?? '', /금액 확인 필요/)
  assert.equal(rows[0].note, null)
})

test('ocr leftovers: bracketed numbers and a stray token before the item name', async () => {
  const { fixOcrNumber } = await import('../src/lib/ocrLines.ts')
  assert.equal(fixOcrNumber('1]'), '1')
  assert.equal(fixOcrNumber('|1.200.000'), '1,200,000')
  const [r] = orderRowsFromLines([['5 스테인 도장', '목재 전체', '식', '1', '1,200,000', '1,200,000']], true)
  assert.deepEqual([r.item, r.qty, r.est_amount, r.note], ['스테인 도장', 1, 1200000, null])
  assert.equal(orderRowsFromLines([['공급자: 남영공사'], ['가벽', '식', '2', '500,000', '1,000,000']])[0].section, null)
})
