import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BASE_LISTS, LIST_STAGE, MATERIAL_CATEGORY, NET_LIST, NET_STAGE, NET_STORE_NAMES, QUICK_TITLE, accountView, isQuickFee, lineDraft, listForStore, listOf, netStoreName, quickCategory, sameLine, splitLists } from '../src/lib/vendorList.ts'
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

// 2026-12-17 대표 지시 '퀵비는 운영비 항목에 포함시켜' — 운영 자료의 퀵 결제 그대로 (하이브 · 포켓몬 프로젝트)
test('quick-delivery fees (퀵비) go into 운영비, whatever 공사구분 was typed', () => {
  const rows = [
    pay({ payee: '퀵서비스다', category: '운송비', title: '퀵서비스', stage: '선금', amount: 62600 }),
    pay({ payee: '운송비', category: '퀵', title: '집진기 운송비 (편도)', stage: '선금', amount: 154000 }),
    pay({ payee: '퀵비', category: '현장', title: '지류 퀵비', stage: '선금', amount: 16500 }),
    pay({ payee: '빅터웍스', category: '목공', title: '현장 퀵배송비', amount: 33000 }),
    pay({ payee: '송기식', category: '운영비', title: '재단측 티셔츠 퀵 착불비', amount: 30000 }),
    pay({ payee: '번개퀵', title: '도면 출력물 전달', amount: 22000 }),
    pay({ payee: '인쇄소', category: '출력', title: '샘플 퀵', amount: 15000 }),
  ]
  const { staged, groups } = splitLists(rows)
  assert.deepEqual(staged, [])
  assert.deepEqual(groups.map(g => [g.key, g.lines.length, g.total]), [['cat:운영비', 7, 333100]])
  // 퀵이 아닌 것은 그대로: 상표 퀵실버 · '(퀵 포함)' 처럼 덧붙인 말 · 노무비로 적은 퀵 기사 · 매출
  assert.equal(listOf(pay({ payee: '퀵실버', category: '그래픽', title: '매장 그래픽 출력', stage: '선금' })), null)
  assert.equal(listOf(pay({ payee: '원단나라', category: '목공', title: '원단 구매 (퀵 포함)', stage: '선금' })), null)
  assert.equal(listOf(pay({ payee: '퀵 기사 홍길동', category: '노무비' }))?.key, 'cat:노무비')
  assert.equal(listOf(pay({ payee: '퀵서비스다', direction: '수금' })), null)
  // 경영업무(월별 칸)는 운영비처럼 — 월 칸에 적은 것은 월 칸, '내역'으로 넣은 줄만 묶음
  assert.equal(listOf(pay({ payee: '퀵서비스다', stage: '2026년 12월' }), true), null)
  assert.equal(listOf(pay({ payee: '퀵서비스다', stage: LIST_STAGE }), true)?.key, 'cat:운영비')
  // 저장할 공사구분
  assert.equal(quickCategory('지급', { payee: '퀵비', title: '지류 퀵비', category: '현장' }), '운영비')
  assert.equal(quickCategory('지급', { payee: '퀵 기사', title: '일당', category: '노무비' }), '노무비')
  assert.equal(quickCategory('지급', { payee: '그린테이블', title: '테이블', category: ' 설치·집기 ' }), '설치·집기')
  assert.equal(quickCategory('지급', { payee: '그린테이블', title: '테이블', category: '' }), null)
  assert.equal(quickCategory('수금', { payee: '퀵서비스다', title: '매출', category: '광고주' }), '광고주')
  assert.equal(isQuickFee({ payee: null, title: '  퀵 비용 정산 ', category: null }), true)
  // DB 트리거(private.is_quick_fee)가 항목에 쓰는 글이 화면 규칙과 같아야 함
  const sql = readFileSync(new URL('../supabase/migrations/20261217120000_payments_quick_fee.sql', import.meta.url), 'utf8')
  assert.ok(sql.includes(`~ '${QUICK_TITLE}'`), 'SQL 의 퀵 항목 규칙이 QUICK_TITLE 과 다릅니다')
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

// 2026-12-18 대표 '계좌번호 외부에서 확인가능하게' — 누적 내역 줄마다 '자세히'를 열지 않아도 계좌가 보임
test('list lines show their account: number · bank · holder only when it is someone else', () => {
  // 운송비처럼 줄 이름(사용처)과 예금주가 다르면 예금주를 보임
  const a = accountView(pay({ payee: '운송비', bank_name: '우리은행', account_no: ' 1002-123-456789 ', account_holder: '문희산' }))
  assert.deepEqual(a, { no: '1002-123-456789', line: '우리은행 (문희산)', copy: '1002-123-456789', title: '우리은행 · 1002-123-456789 · 예금주 문희산' })
  // 예금주가 업체 이름과 같으면 ((주) · ㈜ · 주식회사 · 띄어쓰기 무시) 은행만
  assert.equal(accountView(pay({ payee: '모던인력(주)', bank_name: '국민', account_no: '000000-00-000007', account_holder: '주식회사 모던 인력' }))?.line, '국민')
  assert.equal(accountView(pay({ payee: '덕수렌탈', bank_name: '농협', account_no: '351-0000-0000-23', account_holder: '덕수렌탈 곽동호' }))?.line, '농협')
  // 복사는 숫자와 '-' 만 (은행 앱 계좌 칸에 바로) · 숫자가 없으면 적힌 그대로
  assert.equal(accountView(pay({ account_no: '농협 301 0123 4567 21' }))?.copy, '3010123456721')
  assert.equal(accountView(pay({ account_no: '가상계좌 발급 예정' }))?.copy, '가상계좌 발급 예정')
  // 은행 · 예금주가 없어도 번호는 보임 · 번호가 없으면 null (화면은 '카드' 또는 '넣기')
  assert.deepEqual(accountView(pay({ payee: null, account_no: '110-123-456789' })), { no: '110-123-456789', line: '', copy: '110-123-456789', title: '110-123-456789' })
  assert.equal(accountView(pay({ bank_name: '국민', account_no: '  ' })), null)
  assert.equal(accountView(pay({})), null)
})

test('the list panel keeps the account visible at every width (column · folded under the name · phone card)', () => {
  const tsx = readFileSync(new URL('../src/components/VendorListPanel.tsx', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../src/components/VendorListPanel.css', import.meta.url), 'utf8')
  // 열 · 접힌 사본 · 새 줄 · 합계 줄이 같은 칸 수 (계좌 열을 숨겨도 합계 금액이 제자리)
  assert.match(tsx, /<th className="vl-c-acc">계좌<\/th>/)
  assert.equal((tsx.match(/<td className="vl-c-acc"/g) ?? []).length, 3)
  assert.match(tsx, /colSpan=\{cols - 5\}/)
  assert.match(tsx, /\{fold\(p\)\}/)
  // 번호는 끊거나 자르지 않음 · 접는 칸 폭은 번호 17자가 들어가는 168px
  assert.match(css, /\.vl-acc \{[^}]*white-space: nowrap/)
  assert.match(css, /\.vl-c-who \{ width: 168px; \}/)
  assert.doesNotMatch(css, /overflow-wrap: anywhere|word-break: break-all|word-break: break-word/)
  // 휴대폰에서 목록이 0 으로 눌리지 않게
  assert.match(css, /\.vs-edit\) > td > \.vl \{ flex: 1 1 100%/)
})
