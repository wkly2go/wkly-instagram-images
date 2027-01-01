// 보낸 견적 한 줄의 글 (lib/quoteFollow.ts) · 확인 메일 글 틀 — 이름은 지어낸 것
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as mail from '../src/lib/mailRules.ts'
import { REASONS, quoteLine, quoteOpen } from '../src/lib/quoteFollow.ts'
import { reason } from '../src/lib/waiting.ts'

const q = (more = {}) => ({ kind: '견적서' as const, sent_at: '2026-12-24T05:00:00Z', last_at: '2026-12-24T05:00:00Z', answered: false, ...more })

test('보낸 날과 답 없는 날수 · 다시 연락하면 그날부터 · 답이 오면 날수 없음', () => {
  assert.deepEqual(quoteLine(q(), '2026-12-31'), { sent: '견적서 보냄 12.24', again: null, state: '7일째 답 없음', hot: false })
  assert.deepEqual(quoteLine(q({ kind: '제안서', last_at: '2026-12-30T01:00:00Z' }), '2026-12-31'), { sent: '제안서 보냄 12.24', again: '다시 연락 12.30', state: '1일째 답 없음', hot: false })
  assert.deepEqual(quoteLine(q({ answered: true, last_at: '2026-12-30T01:00:00Z' }), '2026-12-31'), { sent: '견적서 보냄 12.24', again: null, state: '답 받음', hot: false })
  assert.equal(quoteLine(q(), '2026-12-24').state, '답 기다리는 중')
  // 한국 날짜로 (UTC 15시부터는 다음 날) · 해를 넘겨도
  assert.equal(quoteLine(q({ sent_at: '2026-12-24T16:00:00Z', last_at: '2026-12-24T16:00:00Z' }), '2027-01-04').sent, '견적서 보냄 12.25')
  assert.deepEqual([quoteLine(q(), '2027-01-02').hot, quoteLine(q(), '2027-01-03').hot], [false, true])
})

test("'나를 기다리는 것'과 같은 날수 · 같은 빨강", () => {
  for (const day of ['2026-12-30', '2027-01-02', '2027-01-03']) {
    const l = quoteLine(q(), day)
    assert.deepEqual(reason({ k: 'quote', at: q().last_at, due: null }, Date.parse(`${day}T10:00:00+09:00`)), { why: l.state, hot: l.hot }, day)
  }
})

test('이유는 40자 안(DB 한도) · 겹치지 않고 끝은 기타 · 기다리는 상태에 예전 이름도', () => {
  for (const list of Object.values(REASONS)) { assert.equal(new Set(list).size, list.length); assert.equal(list.at(-1), '기타'); assert.ok(list.every(r => r.length <= 40)) }
  assert.deepEqual(['문의', '제안 · 견적', '견적 제출', '진행', 'NIC', '완료', '보류'].map(quoteOpen), [true, true, true, false, false, false, false])
})

test('확인 메일 글 틀: 첨부 없이 보낼 수 있고, 금액과 대괄호 칸이 없음', () => {
  const t = mail.fillStarter('보낸 자료 확인', { company: 'TW', me: { name: '한가람' }, who: '김하늘', prefix: '[시험] ' })
  assert.equal(t.subject, '[시험] 보내드린 자료 확인 부탁드립니다')
  const d = { project_id: 'p', client_id: null, company: 'TW' as const, to_addrs: ['a@brand.example'], cc_addrs: [], bcc_addrs: [], ...t, sign: '', files: [], reply_mail: null }
  assert.equal(mail.missingFile(d, '[시험] '), false)
  assert.equal(mail.missingFile({ ...d, reply_mail: 'm1', subject: 'Re: 견적서 보내드립니다' }, ''), false)
  assert.equal(mail.mailProblem(d, { prefix: '[시험] ', greeting: mail.greet({ company: 'TW', me: { name: '한가람' }, who: '김하늘', prefix: '' }) }), null)
  assert.doesNotMatch(t.body, /\d|\{\{|\[/)
})
