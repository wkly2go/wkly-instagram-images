import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { dedupe, dedupeKey, firstDate, firstMoney, htmlToText, parseMail, receiptOnly, type Mail } from '../supabase/functions/subs-sync/parse.ts'

const mail = (o: Partial<Mail>): Mail => ({ id: 'm1', from: 'A <a@example.com>', subject: '', text: '', day: '2026-12-12', trusted: true, ...o })
const one = (o: Partial<Mail>) => { const r = parseMail(mail(o)); assert.equal(r.length, 1, JSON.stringify(r)); return r[0] }

test('날짜와 금액은 적힌 그대로만 읽음', () => {
  assert.equal(firstDate('Paid on Dec 12, 2026'), '2026-12-12'); assert.equal(firstDate('2026년 12월 05일 12시'), '2026-12-05')
  assert.equal(firstDate('구독 결제 영수증 11월 29, 2026'), '2026-11-29'); assert.equal(firstDate('곧 갱신'), null); assert.equal(firstDate('2026년 13월 40일'), null)
  assert.deepEqual(firstMoney('$1197.00USD'), { amount: 1197, currency: 'USD' }); assert.deepEqual(firstMoney('72,270 원'), { amount: 72270, currency: 'KRW' })
  assert.deepEqual(firstMoney('₩643,200 that'), { amount: 643200, currency: 'KRW' }); assert.equal(firstMoney('영수증이 도착했습니다'), null)
  assert.equal(htmlToText('<style>a{}</style><p>&#8361;8,000&nbsp;<b>원</b></p>'), '₩8,000 원')
})
test('아는 곳의 결제 메일', () => {
  const s = one({ from: 'Supabase <invoice+statements@supabase.com>', subject: 'Payment received for Supabase invoice', text: 'Your invoice has been paid. $35.13 has been charged. Invoice No. X $35.13 Paid on Dec 12, 2026 View' })
  assert.deepEqual([s.key, s.kind, s.amount, s.currency, s.cycle, s.happened_on, s.known], ['supabase', '결제', 35.13, 'USD', '월', '2026-12-12', true])
  assert.equal(parseMail(mail({ from: 'x@supabase.com', subject: 'New invoice from Supabase', text: '$25.00 due' })).length, 0)
  const o = one({ from: 'OpenAI <noreply@tm.openai.com>', subject: 'ChatGPT - 새로 이용하시는 플랜', text: 'ChatGPT Business 워크스페이스가 연간 청구됩니다: 프리미엄 시트 1개(시트당 월 $100) 주문 날짜: Dec 13, 2026 플랜 금액 ChatGPT Business Premium Subscription $1200.00 세금: $0.00 총 금액: $1200.00', day: '2026-12-14' })
  assert.deepEqual([o.key, o.service, o.kind, o.amount, o.cycle, o.happened_on], ['chatgpt-business', 'ChatGPT Business', '새 구독', 1200, '연', '2026-12-13'])
  const c = one({ from: 'noreply@tm.openai.com', subject: 'ChatGPT - 플랜이 갱신되지 않습니다', text: 'ChatGPT Pro 100 구독은 취소될 예정이지만 2026년 12월 13일까지는' })
  assert.deepEqual([c.key, c.kind, c.next_on], ['chatgpt', '해지 예정', '2026-12-13'])
  assert.equal(one({ from: 'no-reply@chaos.com', subject: 'Your payment was successfully processed', text: 'your payment of ₩643,200 that was processed on 11/28/2026.' }).happened_on, '2026-11-28')
  assert.equal(one({ from: 'no-reply@email.trimble.com', subject: 'Trimble 결제 확인', text: '주문 281126115035-4F65에 대한 $1197.00USD 결제가 처리' }).amount, 1197)
})
test('구글 인보이스 PDF 는 줄마다 나눔 · PDF 를 못 읽으면 금액은 비움', () => {
  const base = { from: 'Google Payments <payments-noreply@google.com>', subject: 'Google Workspace: x 인보이스가 발행되었습니다', day: '2026-12-02' }
  const r = parseMail(mail({ ...base, pdf: '합계(USD) US$34.00 구독 설명 기간 수량 금액(US$) Google Workspace Business Plus 약정 11월 1일 - 11월 30일 1 22.00 도메인 등록 약정 갱신 11월 24일 1 12.00 인보이스' }))
  assert.deepEqual(r.map(e => [e.key, e.amount, e.currency, e.cycle]), [['google-workspace', 22, 'USD', '월'], ['google-domain', 12, 'USD', '연']])
  assert.deepEqual(parseMail(mail(base)).map(e => [e.amount, e.currency]), [[null, null]])
})
test('쇼핑 결제 · 뉴스레터 · 광고비는 구독으로 보지 않음', () => {
  const kcp = (shop: string, item: string) => mail({ from: 'pgadmcust@kcp.co.kr', subject: '결제 내역입니다', text: `결제일시 | 2026년 12월 05일 12시 17분 | 결제금액 | 72,270 원 | 구매상점명 | ${shop} | | 주문상품명 | ${item} | | 사이트주소 | x` })
  assert.equal(parseMail(kcp('레드프린팅', '공 LP판 외 1건')).length, 0)
  const g = parseMail(kcp('가비아', '도메인 서비스 연장 외 1건'))[0]
  assert.deepEqual([g.key, g.amount, g.happened_on, g.plan], ['shop:가비아', 72270, '2026-12-05', '도메인 서비스 연장 외 1건'])
  assert.equal(parseMail(mail({ subject: '새 뉴스레터 구독자: a' })).length, 0)
  assert.equal(parseMail(mail({ subject: 'Slack Pro 무료 평가판 구독 안내 결제' })).length, 0)
  assert.equal(parseMail(mail({ from: 'x@openai.com', subject: 'OpenAI 광고 청구서', text: '결제 완료 25,000원' })).length, 0)
})
test('구글 클라우드 결제 메일은 태그 자리의 빈칸이 있어도 읽음', () => {
  const g = one({ from: 'Google Payments <payments-noreply@google.com>', subject: 'Google Cloud Platform & APIs: 결제 완료', text: htmlToText('<span>2026년 12월 1일</span>에 <span>₩8,000</span>의 결제 금액이 Google Cloud Platform &amp; APIs에 적용되었습니다.') })
  assert.deepEqual([g.key, g.kind, g.amount, g.currency, g.happened_on], ['google-cloud', '결제', 8000, 'KRW', '2026-12-01'])
})
test('처음 보는 곳은 후보로만 · 이름이 비슷한 주소는 아는 곳이 아님', () => {
  const u = one({ from: '"새 도구" <billing@tool.io>', subject: 'Your subscription payment receipt', text: 'Total $12.00 monthly' })
  assert.deepEqual([u.key, u.service, u.kind, u.amount, u.known], ['mail:tool.io', '새 도구', '결제', 12, false])
  assert.equal(one({ from: 'x@notsupabase.com', subject: 'subscription payment received', text: '$9.00' }).key, 'mail:notsupabase.com')
  assert.equal(one({ from: 'x@supabase.com', subject: 'Payment received', text: '$9.00', trusted: false }).known, false)
})
test('피그마 월간 정산 영수증은 아래 안내 글의 연간에 속지 않음', () => {
  const figma = (subject: string, text: string) => one({ from: 'support+notifications@figma.com', subject, text })
  const ko = figma('구독 결제 영수증 12월 29, 2026', 'Figma의 정기 프로페셔널 팀 (월간) 구독 정기 결제가 처리되었습니다. 총액: $384.00 USD 연간 요금제를 보유하고 있는 경우, 연간 요금제가 갱신되기 30일 전에 알림을 받게 됩니다.')
  assert.deepEqual([ko.cycle, ko.amount, ko.happened_on], ['월', 384, '2026-12-29'])
  const en = figma('Subscription receipt Dec 29, 2026', 'your recurring Professional team (monthly) subscription Total: $384.00 USD If you have an annual plan, your annual plan is set to renew')
  assert.deepEqual([en.cycle, en.amount], ['월', 384])
  assert.equal(figma('Subscription receipt Nov 29, 2026', 'recurring Professional team (annual) subscription Total: $192.00 USD').cycle, '연')
})
test('같은 영수증이 여러 주소로 와도 한 번 · 클로드 영수증은 제목과 날짜만', () => {
  const f = (id: string) => parseMail(mail({ id, from: 'support+notifications@figma.com', subject: '구독 결제 영수증 11월 29, 2026', text: '프로페셔널 팀(연간) 총액 $192.00 USD' }))
  const d = dedupe([...f('a'), ...f('b')]); assert.equal(d.length, 1); assert.deepEqual([d[0].amount, d[0].cycle, dedupeKey(d[0])], [192, '연', 'figma|결제|2026-11-29|192|-'])
  const r = receiptOnly({ id: 'c', from: 'x@mail.anthropic.com', subject: 'Your receipt', day: '2026-12-17', trusted: true })
  assert.deepEqual([r[0].kind, r[0].amount], ['영수증', null])
})
