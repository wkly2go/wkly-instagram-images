import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
// @ts-expect-error 스킬의 계산 파일(mjs)
import { MIN_WAGE, wage } from '../../.claude/skills/staff-admin/scripts/wage.mjs'

test('한 주 40시간이면 고시의 월 환산액과 같음', () => {
  const r = wage({ hourly: MIN_WAGE[2027], hoursPerWeek: 40 })
  assert.equal(r.한달시간, 209)
  assert.equal(r.한달급여, '2,236,300')
})

test('주휴수당은 한 주 15시간부터', () => {
  assert.match(wage({ hourly: 10700, hoursPerWeek: 14.9 }).주휴수당, /없음/)
  assert.equal(wage({ hourly: 10700, hoursPerWeek: 15 }).주휴수당, '한 주 32,100')
})

test('최저임금보다 적으면 알리고, 40시간 넘거나 빈 값이면 멈춤', () => {
  assert.match(wage({ hourly: 10699, hoursPerWeek: 20 }).최저임금, /모자람/)
  assert.throws(() => wage({ hourly: 10700, hoursPerWeek: 41 }), /연장근로/)
  assert.throws(() => wage({}), /시급/)
  assert.throws(() => wage({ year: 2028, hourly: 11000, hoursPerWeek: 20 }), /최저임금/)
})

test('기준표의 최저임금과 계산 파일이 같음', () => {
  const facts = readFileSync(new URL('../../.claude/skills/staff-admin/references/hiring-facts.md', import.meta.url), 'utf8')
  assert.ok(facts.includes(`시급 ${MIN_WAGE[2027].toLocaleString('ko-KR')}`))
})
