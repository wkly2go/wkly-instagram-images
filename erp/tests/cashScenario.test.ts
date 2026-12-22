// 자금 계획 '가정해 보기' — 받을 돈 미루기 · 한 번 나갈 돈
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cashBuckets, type Flow } from '../src/lib/acctCash.ts'
import { cashScenario, scenarioFlows, shiftable } from '../src/lib/cashScenario.ts'

const TODAY = '2026-12-01'
const F = (over: Partial<Flow>): Flow => ({ kind: '받을 돈', label: '잔금', who: '고객사', amount: 10_000_000, date: '2026-12-20', low: '2027-01-19', exp: '2026-12-20', high: '2026-12-20', source: '결제 대장', overdue: false, note: null, ...over })
const flows: Flow[] = [
  F({}),
  F({ kind: '낼 돈', label: '목공', who: '업체', amount: 4_000_000, date: '2026-12-10', low: '2026-12-10', exp: '2026-12-10', high: '2026-12-10' }),
  F({ label: '중도금', amount: 3_000_000, date: '2027-02-10', low: '2027-03-12', exp: '2027-02-10', high: '2027-02-10' }),
]
const base = { today: TODAY, opening: 5_000_000, flows }

test('가정이 없으면 기준과 같고 차이는 0', () => {
  const r = cashScenario({ ...base, scenario: {} })
  assert.equal(r.changed, false)
  assert.deepEqual(r.rows.map(x => x.label), ['30일', '60일', '90일'])
  assert.deepEqual(r.rows.map(x => x.baseExp), [11_000_000, 11_000_000, 14_000_000])
  for (const x of r.rows) {
    assert.equal(x.scenExp, x.baseExp)
    assert.equal(x.diffExp, 0)
    assert.equal(x.diffLow, 0)
  }
  // 기준은 자금 계획 계산 그대로
  assert.deepEqual(r.rows.map(x => x.baseLow), cashBuckets(base).map(b => b.endLow))
})

test('받을 돈을 20일 미루면 30일 구간에서 빠지고 60일 구간에 들어옴', () => {
  const r = cashScenario({ ...base, scenario: { shift: { index: 0, days: 20 } } })
  assert.equal(r.shiftApplied, true)
  assert.deepEqual(r.rows.map(x => x.scenExp), [1_000_000, 11_000_000, 14_000_000])
  assert.deepEqual(r.rows.map(x => x.diffExp), [-10_000_000, 0, 0])
  // 늦으면: 원래 01-19(60일 안) → 02-08(90일 안)
  assert.deepEqual(r.rows.map(x => x.diffLow), [0, -10_000_000, 0])
  // 원래 목록은 그대로
  assert.equal(flows[0].exp, '2026-12-20')
})

test('90일 밖으로 미루면 끝까지 안 들어옴', () => {
  const r = cashScenario({ ...base, scenario: { shift: { index: 0, days: 120 } } })
  assert.deepEqual(r.rows.map(x => x.diffExp), [-10_000_000, -10_000_000, -10_000_000])
})

test('낼 돈 · 없는 줄 · 0일은 미루지 않음', () => {
  assert.equal(cashScenario({ ...base, scenario: { shift: { index: 1, days: 10 } } }).shiftApplied, false)
  assert.equal(cashScenario({ ...base, scenario: { shift: { index: 9, days: 10 } } }).shiftApplied, false)
  const zero = cashScenario({ ...base, scenario: { shift: { index: 0, days: 0 } } })
  assert.equal(zero.shiftApplied, false)
  assert.deepEqual(zero.notes, [])
})

test('한 번 나갈 돈은 그 날짜부터 뒤 구간에서 모두 빠짐', () => {
  const r = cashScenario({ ...base, scenario: { extra: { date: '2027-01-15', amount: 2_500_000 } } })
  assert.equal(r.extraApplied, true)
  assert.deepEqual(r.rows.map(x => x.diffExp), [0, -2_500_000, -2_500_000])
  assert.deepEqual(r.rows.map(x => x.diffLow), [0, -2_500_000, -2_500_000])
})

test('나갈 날짜가 오늘 이전 · 90일 밖 · 빈 값이면 넣지 않고 까닭을 알려 줌', () => {
  for (const date of ['2026-12-01', '2026-11-01', '2027-06-01', '']) {
    const r = cashScenario({ ...base, scenario: { extra: { date, amount: 1_000_000 } } })
    assert.equal(r.extraApplied, false, date)
    assert.equal(r.notes.length, 1, date)
    assert.deepEqual(r.rows.map(x => x.diffExp), [0, 0, 0])
  }
  // 금액이 없으면 아무 말도 하지 않음
  assert.deepEqual(cashScenario({ ...base, scenario: { extra: { date: '', amount: 0 } } }).notes, [])
})

test('둘을 함께 넣으면 차이가 더해짐', () => {
  const r = cashScenario({ ...base, scenario: { shift: { index: 0, days: 20 }, extra: { date: '2026-12-05', amount: 1_000_000, label: '집기' } } })
  assert.equal(r.changed, true)
  assert.deepEqual(r.rows.map(x => x.diffExp), [-11_000_000, -1_000_000, -1_000_000])
  const sf = scenarioFlows(flows, { extra: { date: '2026-12-05', amount: 1_000_000, label: '집기' } }, TODAY)
  assert.equal(sf.flows.length, flows.length + 1)
  assert.equal(sf.flows.at(-1)?.label, '집기')
})

test('부가세 많이 낼 때 값은 기준 · 가정에 똑같이 들어감', () => {
  const withVat = [...flows, F({ kind: '낼 돈', label: '부가세', who: '세무서', amount: 1_000_000, date: '2027-01-25', low: '2027-01-25', exp: '2027-01-25', high: '2027-01-25', source: '부가세' })]
  const r = cashScenario({ today: TODAY, opening: 5_000_000, flows: withVat, vat: { expected: 1_000_000, high: 1_600_000 }, scenario: { extra: { date: '2026-12-05', amount: 500_000 } } })
  assert.equal(r.rows[1].baseExp - r.rows[1].baseLow, 600_000)
  assert.deepEqual(r.rows.map(x => x.diffLow), [-500_000, -500_000, -500_000])
})

test('미룰 수 있는 것은 날짜가 있는 받을 돈뿐', () => {
  const list = shiftable([...flows, F({ label: '오래된 미수', low: null, exp: null, high: null })])
  assert.deepEqual(list.map(x => x.index), [0, 2])
})

test('표가 쓰는 날짜(기대 · 늦으면)가 없는 받을 돈은 미룰 목록에서 뺌 — 60일 넘게 밀린 미수는 빠른 날짜만 있음', () => {
  const stale = F({ label: '60일 넘게 밀린 미수', overdue: true, low: null, exp: null, high: '2026-12-08' })
  const lowOnly = F({ label: '늦은 날짜만', low: '2027-01-10', exp: null, high: null })
  const all = [...flows, stale, lowOnly]
  assert.deepEqual(shiftable(all).map(x => x.index), [0, 2, 4])
  // 그 줄을 억지로 미뤄도 표는 그대로 (고르게 두면 안 되는 까닭)
  const r = cashScenario({ today: TODAY, opening: 5_000_000, flows: all, scenario: { shift: { index: 3, days: 30 } } })
  assert.equal(r.moved, false)
})

test('가정을 넣었어도 차이가 모두 0이면 moved 는 false', () => {
  // 하루 미뤄도 같은 구간 안
  const same = cashScenario({ ...base, scenario: { shift: { index: 0, days: 1 } } })
  assert.equal(same.changed, true)
  assert.equal(same.moved, false)
  assert.equal(cashScenario({ ...base, scenario: { shift: { index: 0, days: 20 } } }).moved, true)
  assert.equal(cashScenario({ ...base, scenario: { extra: { date: '2027-01-15', amount: 2_500_000 } } }).moved, true)
  assert.equal(cashScenario({ ...base, scenario: {} }).moved, false)
})
