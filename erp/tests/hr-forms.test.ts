import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { formMissing, HR_FORMS, hrFormHtml, workedFor } from '../src/lib/hrForms.ts'

const p = { name: '홍길동', company: '아트리어', dept: '디자인팀', rank: '주임', joined_on: '2025-03-01', birthday: '2000-02-03', address: '서울시 어딘가 1', phone: '010-0000-0000' }
const on = '2027-01-02'

test('일한 기간은 끝나는 날까지 셈', () => {
  assert.equal(workedFor('2025-03-01', '2027-02-28'), '2년')
  assert.equal(workedFor('2025-03-01', '2027-01-02'), '1년 10개월')
  assert.equal(workedFor('2026-12-01', '2026-12-31'), '1개월')
  assert.equal(workedFor('2026-12-10', '2027-01-02'), '1개월 미만')
})

test('모든 서류가 이름과 회사를 채우고, 빠진 것은 알려 줌', () => {
  for (const k of HR_FORMS) {
    const h = hrFormHtml(k, p, { on, ended_on: '2026-12-31' })
    assert.match(h, /홍길동/); assert.match(h, /주식회사 아트리어디자인스튜디오/); assert.match(h, /2027년 1월 2일/)
    assert.doesNotMatch(h, /undefined|null|NaN/)
    assert.deepEqual(formMissing(k, p, { on, ended_on: '2026-12-31' }), [])
    assert.doesNotMatch(hrFormHtml(k, { name: '홍길동' }, { on }), /undefined|null|NaN/)
  }
  assert.deepEqual(formMissing('경력증명서', { ...p, address: null }, { on }), ['주소', '퇴사일'])
  assert.match(hrFormHtml('재직증명서', { ...p, company: '더위클리' }, { on }), /더위클리컴퍼니 주식회사/)
})

test('사람이 적은 글은 그대로 글자로만 들어감', () => {
  const h = hrFormHtml('재직증명서', { ...p, name: '<img src=x>' }, { on, purpose: '"><script>1</script>' })
  assert.doesNotMatch(h, /<img|<script/)
})

test('서류는 만들기와 인쇄까지만 — 저장 · 발송으로 잇지 않고, 미리보기는 갇힌 틀에서', () => {
  const s = readFileSync(new URL('../src/components/HrForms.tsx', import.meta.url), 'utf8')
  assert.match(s, /sandbox=""/); assert.doesNotMatch(s, /addDoc|mail|notify/i)
})
