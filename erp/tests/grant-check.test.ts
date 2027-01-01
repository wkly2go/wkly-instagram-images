// 크레딧 확인 화면의 계산 (2027-01-02)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compare, dollars, dollarValue, fixable, openUntil, staleTick, type Check } from '../src/lib/grantCheck.ts'

const check = (more: Partial<Check> = {}): Check => ({ at: '2027-01-02T00:00:00Z', until: '2027-01-03T00:00:00Z', by: '관리자', balance: 50, used: 1.5, open: 0, ...more })
test('금액 칸: 숫자와 콤마만, 소수는 둘째 자리까지', () => {
  for (const [raw, out] of [['1234.567', '1,234.56'], ['$ 74.8', '74.8'], ['74.', '74.'], ['.5', '0.5'], ['007', '7'], ['1.2.3', '1.23'], ['원', ''], ['', '']]) assert.equal(dollars(raw), out, raw)
  assert.deepEqual(['1,234.56', '74.', '0', ''].map(dollarValue), [1234.56, 74, 0, null])
})
test('지난 기록과 견주기: 늘었는지, 기록보다 더 줄었는지', () => {
  const none = { more: false, same: false, gap: 0 }
  assert.deepEqual(compare(50.01, check()), { ...none, more: true }); assert.deepEqual(compare(48.5, check()), none); assert.deepEqual(compare(40, check()), { ...none, gap: 8.5 })
  assert.deepEqual(compare(45, check({ used: 20 })), { ...none, more: true }, '20을 썼는데 5만 줄었으면 결제한 돈이 섞였을 수 있음')
  assert.deepEqual(compare(32, check({ used: 20 })), none, '공급사 집계가 늦은 만큼은 봐줌'); assert.deepEqual(compare(50, check({ used: 0.5 })), { ...none, same: true })
  assert.deepEqual(compare(null, check()), none); assert.deepEqual(compare(9, undefined), none)
})
test('누른 지 10분이 지났거나 누르지 않았으면 다시 보게 한다 · 다시 적어 풀리는 까닭에만 단추를 보인다', () => {
  assert.equal(staleTick(0, 1e6), true); assert.equal(staleTick(1e6, 1e6 + 599000), false); assert.equal(staleTick(1e6, 1e6 + 601000), true)
  for (const s of ['무료 지급 잔액과 결제 차단 상태를 다시 확인해야 합니다.', 'GPT 요청이 처리 중이거나 사용량 확인이 필요합니다.']) assert.equal(fixable(s), true)
  for (const s of ['사용 한도를 확인해 주세요.', '공동 사용 한도에 도달해 중단했습니다.', 'GPT 사용 기간이나 지급 한도를 확인해 주세요.']) assert.equal(fixable(s), false)
})
test('열린 시각: 서버가 멈추는 때와 같고, 세 시간 전부터 곧 끝난다고 알린다', () => {
  const end = Date.parse('2027-01-03T00:00:00Z')
  assert.deepEqual(openUntil(check(), end - 5 * 3600000), { at: end - 120000, soon: false }); assert.equal(openUntil(check(), end - 3600000)?.soon, true)
  assert.equal(openUntil(check(), end - 60000), null); assert.equal(openUntil(check({ until: null })), null)
})
test('화면은 금액을 미리 채우지 않고, 확인을 부르는 곳은 이 화면 하나다', () => {
  const src = readFileSync(new URL('../src/components/GrantCheck.tsx', import.meta.url), 'utf8')
  assert.match(src, /useState\(''\)/); assert.match(src, /\[off, setOff\] = useState\(0\)/); assert.doesNotMatch(src, /setText\((?!''|dollars)|setFresh\(true\)/)
  assert.match(src, /!edit && check\.balance/, '적는 동안에는 지난 금액을 보이지 않음')
})
