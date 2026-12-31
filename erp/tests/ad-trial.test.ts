// 승인된 집행안의 한도 계산 (2026-12-25 · supabase/functions/ad-autopilot/trial.ts)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adCap, daysLeft, googleDays, judgeTrial, mediaOf, narrowPlan, resumable, runDays, startedAt, trialLimits, type TrialPlan } from '../supabase/functions/ad-autopilot/trial.ts'
import { planBudgetProblem } from '../supabase/functions/ad-autopilot/planAds.ts'
import { judge, type InsightDay } from '../supabase/functions/ad-autopilot/rules.ts'

const plan: TrialPlan = { id: 'p', total: 2_500_000, start_on: '2026-12-26', end_on: '2027-01-24', media: [
  { name: '더위클리 · 구글 검색', amount: 660_000 }, { name: '더위클리 · ChatGPT', amount: 440_000 }, { name: '더위클리 · 메타', amount: 550_000 },
  { name: '아트리어 · 구글 검색(팝업스토어)', amount: 330_000 }, { name: '아트리어 · 구글 검색(인테리어)', amount: 220_000 }, { name: '예비', amount: 300_000 }] }
const now = new Date('2027-01-05T03:00:00Z') // 한국 12시
const ago = (h: number) => new Date(now.getTime() - h * 3600_000).toISOString()
const s = (spent: number, today = 0, h = 0) => ({ spent, today, ok_at: ago(h) })
const go = (meta: ReturnType<typeof s>, google: ReturnType<typeof s>, at = now, p = plan) => judgeTrial(p, { meta, google }, ['meta', 'google'], ago(200), at)

test('상한: 부가세가 붙어도 총액 안 · 기간은 끝나는 날까지', () => {
  assert.equal(adCap(plan), 2_270_000)
  assert.deepEqual([mediaOf(plan, 'google'), mediaOf(plan, 'meta'), mediaOf(plan, 'chatgpt')], [1_100_000, 500_000, 400_000]) // 부가세 포함 금액을 부가세 전으로
  assert.ok(adCap(plan) * 1.1 <= plan.total)
  assert.equal(adCap({ ...plan, media: [{ name: '메타', amount: 550_000 }] }), 500_000)
  assert.equal(daysLeft(plan, '2026-12-26'), 30)
  assert.equal(daysLeft(plan, '2027-01-24'), 1)
})
test('총액: 비용을 못 받는 ChatGPT 는 맡긴 돈을 다 쓴 것으로', () => {
  assert.equal(go(s(700_000), s(1_139_999)).stop, false)
  const v = go(s(700_000), s(1_140_000))
  assert.deepEqual([v.reason, v.resume, v.freeze], ['총액', false, true])
  assert.equal(go(s(700_000), s(1_140_000), now, { ...plan, chatgpt: 0 }).stop, false)
})
test('하루: 두 매체를 더해 닿으면 멈추고 다음 날 8시부터 다시', () => {
  assert.equal(go(s(100_000, 30_000), s(100_000, 62_999)).stop, false)
  assert.equal(go(s(100_000, 30_000), s(100_000, 63_000)).reason, '하루')
  assert.equal(resumable('하루', '2027-01-05', '2027-01-05'), false)
  assert.equal(resumable('하루', '2027-01-04', '2027-01-05'), true)
  assert.equal(resumable('총액', '2027-01-04', '2027-01-05'), false)
  const at = (iso: string) => judgeTrial(plan, { meta: { spent: 0, today: 0, ok_at: iso }, google: { spent: 0, today: 0, ok_at: iso } }, ['meta', 'google'], iso, new Date(iso)).resume
  assert.equal(at('2027-01-04T22:59:00Z'), false) // 7:59
  assert.equal(at('2027-01-04T23:00:00Z'), true) // 8:00
  assert.equal(at('2027-01-05T13:00:00Z'), false) // 22:00
})
test('숫자가 늦으면 그 매체 몫을 다 쓴 것으로 세고, 늘리지도 다시 켜지도 않음', () => {
  const v = go(s(100_000), s(50_000, 0, 5))
  assert.deepEqual([v.stop, v.freeze, v.resume, v.spent], [false, true, false, 100_000 + 1_100_000 + 400_000])
  assert.equal(go(s(740_000), s(50_000, 0, 5)).reason, '누락')
  assert.equal(go(s(100_000), s(50_000, 0, 25)).reason, '누락')
  assert.equal(judgeTrial(plan, { meta: s(0) }, ['meta', 'google'], ago(1), now).stop, false) // 막 시작
  assert.equal(judgeTrial(plan, { meta: s(0), google: s(0) }, ['meta', 'google', 'naver'], ago(200), now).stop, false) // 몫 없는 네이버
})
test('매일 판단: 구글 · ChatGPT 몫을 뺀 안에서만 예산을 늘림', () => {
  const l = trialLimits(plan, s(100_000))
  assert.deepEqual(l, { monthly_cap: 2_270_000 - 30_000 - 1_100_000 - 400_000, daily_cap: 93_000 - 36_667 })
  const days: InsightDay[] = []
  for (let i = 1; i <= 7; i++) for (const [id, clicks] of [['a', 60], ['b', 20]] as const) days.push({ date: `2027-01-0${8 - i}`, campaign_id: id, campaign_name: id, impressions: 2000, clicks, spend: 6000, leads: 0 })
  const camps = ['a', 'b'].map(id => ({ id, name: id, status: 'ACTIVE', daily_budget: 10_000 }))
  const set = { mode: 'auto' as const, max_step_pct: 20, kill_switch: false, target_cpl: null, min_spend: 100_000, ...l }
  const up = (spent: number) => judge('2027-01-08', camps, days, set, spent, { name: '집행안 기간의', daysLeft: 17 }).filter(p => p.kind === 'scale_up').length
  assert.equal(up(200_000), 1)
  assert.equal(up(400_000), 0) // 400,000 + 22,000 × 17 > 740,000
})
test('구글 줄: 하나라도 틀리면 전부 거절', () => {
  const ok = { date: '2027-01-05', id: '123', name: '검색', impressions: 10, clicks: 2, cost: 1234.5, conversions: 0.5 }
  assert.equal(googleDays([ok])![0].cost, 1235)
  for (const bad of [{ ...ok, cost: 'x' }, { ...ok, cost: -1 }, { ...ok, date: '5일' }, null]) assert.equal(googleDays([ok, bad]), null)
  assert.equal(googleDays(undefined), null)
})

test('새로 승인한 범위는 좁히기만: 총액 · 기간 · 뺀 매체 · 쉬는 날', () => {
  const l = { plan_id: 'p', total: 2_300_000, start_on: '2026-12-28', end_on: '2027-01-22', off_days: ['2027-01-01'], drop: ['예비'] }
  const n = narrowPlan(plan, l)
  assert.deepEqual([n.total, n.start_on, n.end_on, n.media.length], [2_300_000, '2026-12-28', '2027-01-22', plan.media.length - 1])
  const wide = narrowPlan(plan, { plan_id: 'p', total: 9_000_000, start_on: '2026-01-01', end_on: '2028-01-01' })
  assert.deepEqual([wide.total, wide.start_on, wide.end_on], [plan.total, plan.start_on, plan.end_on])
  assert.equal(narrowPlan(plan, { ...l, plan_id: 'other' }).total, plan.total)
  assert.equal(narrowPlan(plan, undefined).total, plan.total)
  assert.equal(runDays(n, '2026-12-25', [1, 2, 3, 4, 5]), 19)
  assert.equal(startedAt(n, '2026-12-25T02:00:00.000Z'), '2026-12-27T15:00:00.000Z')
  assert.equal(go(s(0), s(0), new Date('2027-01-01T03:00:00Z'), n).reason, '휴일')
})

test('매체 사이에서 옮긴 돈: 총액과 상한은 그대로, 가진 것보다 많거나 이름이 다르면 옮기지 않음', () => {
  const p = { ...plan, media: [...plan.media.map(m => m.name === '예비' ? { ...m, amount: 0 } : m), { name: '더위클리 · 네이버 검색', amount: 300_000 }] }
  const go2 = (amount: number, to = '더위클리 · 네이버 검색') => narrowPlan(p, { plan_id: 'p', move: [{ from: '더위클리 · ChatGPT', to, amount }] })
  const n = go2(80_000), row = [{ platform: 'naver' as const, spec: { daily: 20_000, hours: { days: [1, 2, 3, 4, 5], from: 10, to: 20 } } as never }], days = { ...n, start_on: '2026-12-28', end_on: '2027-01-22', off_days: ['2027-01-01'] }
  assert.deepEqual([mediaOf(n, 'naver'), mediaOf(n, 'chatgpt'), adCap(n)], [345_454, 327_272, adCap(p)])
  assert.equal(p.media.find(m => /네이버/.test(m.name))!.amount, 300_000) // 원래 집행안은 그대로
  assert.equal(planBudgetProblem(days, 'naver', row, '2027-01-04'), null)
  assert.match(planBudgetProblem({ ...days, media: p.media }, 'naver', row, '2027-01-04')!, /넘습니다/)
  for (const same of [go2(440_001), go2(-1), go2(80_000, '없는 매체')]) assert.equal(mediaOf(same, 'naver'), mediaOf(p, 'naver'))
})
