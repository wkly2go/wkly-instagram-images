// 홈페이지 문의 답장 글 (lib/inquiryReply.ts) — 이름과 내용은 모두 지어낸 것
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { InquiryBrief } from '../src/lib/followApi.ts'
import { inquiryKind, inquiryMail, inquiryMissing, inquiryStage } from '../src/lib/inquiryReply.ts'
import { greet, hasRrn, mailProblem, missingFile, otherCompany, swapCompany, type MailDraft } from '../src/lib/mailRules.ts'

const NOW = Date.parse('2026-12-31T03:00:00Z'), DAY = 86_400_000, me = { name: '가온' }
const q = (more: Partial<InquiryBrief> = {}): InquiryBrief => ({
  id: 'q', site: 'TW', brand: '[시험] 새벽상점', email: 'hello@dawn.example', person: null, category: null, detail: null, fields: {}, submitted_at: null,
  project_id: null, project_name: null, state: '미응대', last_out_at: null, reply_mail: null, ...more,
})
const waited = (days: number, more: Partial<InquiryBrief> = {}) => q({ state: '회신 대기', last_out_at: new Date(NOW - days * DAY).toISOString(), ...more })
const write = (x: InquiryBrief) => inquiryMail(x, me, NOW)
const asks = (x: InquiryBrief) => write(x).body.split('\n').filter(l => /^\d\. /.test(l)).join('\n')

test('문의 종류: 고른 칸 → 적은 글 순서로 보고, 홍보는 글에서 맨 뒤에 봄', () => {
  const of = (category: string | null, detail: string | null = null, fields = {}) => inquiryKind(q({ category, detail, fields }))
  assert.deepEqual([of('공간 대관 문의'), of('팝업스토어 대행 문의'), of('전시 부스'), of('쇼룸'), of('인터뷰 광고 문의'), of('기타')], ['공간 대관', '팝업 대행', '전시·행사', '매장·쇼룸', '홍보·인터뷰', '기타'])
  assert.equal(of(null, null, { '공간 유형': '카페' }), '매장·쇼룸')
  assert.equal(of('기타', '신제품 홍보를 위한 팝업을 준비합니다.'), '팝업 대행')
  assert.equal(of(null, '릴스 광고를 하고 싶습니다.'), '홍보·인터뷰')
})

test('이미 적어 준 것은 묻지 않음: 이름표가 있는 줄 · 글 · 양식 칸', () => {
  assert.deepEqual(inquiryMissing(q()), ['일정', '장소', '예산'])
  assert.deepEqual(inquiryMissing(q({ detail: '이름: 김새벽\n기간·오픈: 3월 초 2주\n상권·면적: 성수 40평\n예산: 3,000만' })), [])
  assert.deepEqual(inquiryMissing(q({ detail: '4월 첫째 주에 성수에서 하려고 합니다.' })), ['예산'])
  assert.deepEqual(inquiryMissing(q({ detail: '예산은 50,000,000원 정도입니다.' })), ['일정', '장소'])
  assert.deepEqual(inquiryMissing(q({ fields: { '희망 시기': '2027년 상반기', 장소: '정해 둔 건물 1층' } })), ['예산'])
  // 미정은 적지 않은 것 · 사람 수는 예산이 아님 · 브랜드 이름에 든 지역은 장소가 아님
  assert.deepEqual(inquiryMissing(q({ detail: '기간·오픈: 미정\n브랜드·회사: 성수상회\n메모: 하루 3만 명이 옵니다', fields: { '희망 시기': '미정' } })), ['일정', '장소', '예산'])
  assert.deepEqual(inquiryMissing(q({ detail: '기간·오픈: 미정 (3월 희망)' })), ['장소', '예산'])
  // 홍보와 인터뷰는 장소를 묻지 않음
  assert.deepEqual(inquiryMissing(q({ category: '인터뷰 문의' })), ['일정', '예산'])
})

test('글로만 적은 것도 알아봄 · 전화번호와 구독자 수 · 매출을 일정이나 예산으로 읽지 않음', () => {
  const m = (detail: string) => inquiryMissing(q({ category: '팝업스토어 대행 문의', detail }))
  for (const t of ['더현대 서울 5월, 예산 1억', '코엑스 5월, 예산 1억', '다음 주 금토일 성수, 예산 500만', '3월에 홍대에서 하려 합니다. 예산은 삼천만원 정도입니다']) assert.deepEqual(m(t), [], t)
  assert.deepEqual(m('성수에서 팝업을 하고 싶습니다. 010-1234-5678로 연락 주세요'), ['일정', '예산'])
  assert.deepEqual(m('구독자 10만 채널입니다. 3월 성수'), ['예산'])
  assert.deepEqual(m('연 매출 30억 브랜드, 3월 성수'), ['예산'])
})

test('고객이 처음부터 물은 것: 답을 적을 자리가 생기고 적기 전에는 보내지지 않음 · 비용을 물으면 예산을 되묻지 않음', () => {
  for (const detail of ['대관료가 얼마인지 알고 싶습니다. 3월 성수', '브랜드 인터뷰를 하고 싶습니다. 비용이 얼마인가요?', '저희 팝업스토어 소개 가능할까요? 3월 5일부터 성수에서 합니다']) {
    const m = write(q({ detail }))
    assert.match(mailProblem(draft(m), rule)!, /비어 있는 줄표/, detail)
    if (/얼마/.test(detail)) assert.doesNotMatch(m.body, /예산/, detail)
  }
  assert.equal(mailProblem(draft(write(q({ detail: '3월에 성수에서 팝업을 하고 싶습니다.' }))), rule), null)
})

test('첫 답장: 빠진 것만 번호로 묻고, 다 적었으면 통화할 시간만 물음', () => {
  const part = q({ category: '팝업스토어 대행 문의', person: '김새벽', detail: '목적: 신제품 출시\n기간·오픈: 3월 초 2주\n메모: 성수 쪽을 보고 있습니다.' })
  assert.match(write(part).body, /^안녕하세요, 김새벽님\.\n더위클리 가온입니다\.\n\n문의해 주셔서 감사합니다\. 보내 주신 팝업 대행 문의를 잘 받았습니다\. 적어 주신 일정\(3월 초 2주\)을 확인했습니다\./)
  assert.equal(asks(part), '1. 예산 범위 (대략이어도 괜찮습니다)\n2. 맡기실 범위 (기획 · 설계 · 시공 · 운영)')
  const scoped = q({ ...part, detail: `${part.detail}\n진행 범위: 설계와 시공` })
  assert.equal(asks(scoped), '1. 예산 범위 (대략이어도 괜찮습니다)')
  const all = write(q({ ...part, detail: `${part.detail}\n예산: 30,000,000원` }))
  assert.equal(asks(q({ ...part, detail: `${part.detail}\n예산: 30,000,000원` })), '')
  assert.match(all.body, /통화하기 편하신 날짜와 시간을 알려 주세요/)
  assert.doesNotMatch(all.body, /30,000,000|예산/)
  assert.match(write(q()).body, /^안녕하세요, \[시험\] 새벽상점 담당자님\./)
  assert.match(write(q({ brand: null })).body, /^안녕하세요\.\n/)
})

test('고객이 다시 물은 것: 사람이 답을 적기 전에는 보내지지 않음', () => {
  const m = write(q({ state: '우리 답 필요', last_out_at: new Date(NOW - DAY).toISOString() }))
  assert.match(mailProblem(draft(m), rule)!, /비어 있는 줄표/)
})

const rule = { prefix: '', greeting: greet({ company: 'TW', me, prefix: '' }) }
const draft = (m: { subject: string; body: string }, company: 'TW' | 'AR' = 'TW'): MailDraft => ({ project_id: null, client_id: null, company, to_addrs: ['a@b.example'], cc_addrs: [], bcc_addrs: [], ...m, sign: '', files: [], reply_mail: null })
test('후속: 3 · 7 · 14일마다 다른 글, 사흘 전에는 인사말만', () => {
  const bodies = [3, 7, 14].map(n => write(waited(n)).body)
  assert.equal(new Set(bodies).size, 3)
  assert.match(bodies[0], /일정 · 장소 · 예산 가운데/)
  assert.doesNotMatch(write(waited(3, { detail: '3월, 성수, 예산 2,000만' })).body, /일정|장소|예산/)
  assert.deepEqual([0, 2, 3, 13, 30].map(n => inquiryStage(waited(n), NOW)), [null, null, 3, 7, 14])
  assert.equal(write(waited(1)).body, greet({ company: 'TW', me, prefix: '', who: '[시험] 새벽상점 담당자' }))
  assert.equal(inquiryStage(q(), NOW), null)
})

test('모든 글: 금액 · 되는지 여부 · 일정 약속 · 서명 줄이 없고 두 회사 이름이 맞으며 보내기 확인을 지나감', () => {
  for (const site of ['TW', 'AR'] as const)
    for (const category of ['공간 대관', '팝업 대행', '전시', '쇼룸', '인터뷰', null])
      for (const detail of [null, '기간: 3월\n장소: 성수 40평\n예산: 5,000만', '예산 3억, 5월 오픈'])
        for (const x of [q({ site, category, detail }), waited(3, { site, category, detail }), waited(8, { site, category, detail }), waited(20, { site, category, detail })]) {
          const m = write(x), d = draft(m, site)
          assert.equal(mailProblem(d, { ...rule, greeting: greet({ company: site, me, prefix: '' }) }), null)
          assert.equal(otherCompany(d), null)
          assert.equal(missingFile(d, ''), false, m.body)
          assert.equal(hasRrn(m.body), false)
          assert.doesNotMatch(`${m.subject}\n${m.body}`, /드림|\d\s*(원|만|억)|가능합니다|가능할 것|까지 (보내|답)|undefined|null/)
          assert.ok(m.body.endsWith('감사합니다.'))
          assert.equal(otherCompany({ ...d, ...swapCompany(d, site, site === 'TW' ? 'AR' : 'TW', me.name), company: site === 'TW' ? 'AR' : 'TW' }), null)
        }
})
