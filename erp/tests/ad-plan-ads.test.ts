// 집행안의 광고 만들기 (supabase/functions/ad-autopilot/planAds.ts)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { hourCodes, launchTime, metaPlanSpec, planAdProblems, planBudgetProblem, planLink, siteChannel, type MetaPlanSpec, type NaverPlanSpec } from '../supabase/functions/ad-autopilot/planAds.ts'

const image = `https://raw.githubusercontent.com/wkly2go/wkly-instagram-images/${'a'.repeat(40)}/images/2026-12-ads/1.jpg`
const M: MetaPlanSpec = { name: 'WKLY_유입_메타', budget: 418_000, landing: 'https://www.thewklyn.com/space', ads: [{ name: '질문형', headline: '제목', text: '본문', image }, { name: '답형', headline: '제목', text: '본문', image }] }
const N: NaverPlanSpec = { name: 'WKLY_문의_네이버', daily: 9000, site: 'https://www.thewklyn.com', landing: 'https://www.thewklyn.com/space', bid: 1000, groups: [{ name: '대관', keywords: ['성수팝업대관'], ads: [{ headline: '성수 팝업 대관', description: '층수와 면적, 사진을 비교하고 일정부터 상담하세요.' }] }] }
const plan = { id: 'p', total: 2_500_000, start_on: '2026-12-25', end_on: '2027-01-23', media: [{ name: '더위클리 메타', amount: 460_000 }, { name: '더위클리 네이버', amount: 300_000 }] }

test('캠페인만 멈춤이고 총예산 · 끝나는 날이 있으며 인스트림과 바깥 앱에는 나가지 않음', () => {
  const m = metaPlanSpec(M, plan, { pageId: '1', igUserId: null })
  assert.equal(m.campaign.status, 'PAUSED')
  assert.equal(m.adset.lifetime_budget, '418000')
  assert.equal(m.adset.end_time, '2027-01-23T23:59:00+0900')
  assert.equal(m.adset.daily_budget, undefined)
  const t = JSON.parse(m.adset.targeting)
  assert.deepEqual(t.publisher_platforms, ['facebook', 'instagram'])
  assert.ok(![...t.facebook_positions, ...t.instagram_positions].some((x: string) => /instream|network/.test(x)))
  assert.equal(m.ads.length, 2)
  assert.match(m.ads[1].creative('h').object_story_spec, /utm_content/)
})
test('우리 홈페이지와 우리 저장소 그림만 · 네이버 글자 수', () => {
  assert.deepEqual(planAdProblems('meta', M), [])
  assert.deepEqual(planAdProblems('naver', N), [])
  assert.ok(planAdProblems('meta', { ...M, landing: 'https://www.thewklyn.com.evil.com/' }).length)
  assert.ok(planAdProblems('meta', { ...M, ads: [{ ...M.ads[0], image: 'https://example.com/a.jpg' }] }).length)
  assert.ok(planAdProblems('naver', { ...N, bid: 9000 }).length)
  assert.ok(planAdProblems('naver', { ...N, groups: [{ ...N.groups[0], ads: [{ headline: '제목', description: '짧음' }] }] }).length)
})
test('네이버 묶음마다 다른 페이지로 열 수 있고, 그 주소도 우리 홈페이지여야 함', () => {
  const g = N.groups[0]
  assert.deepEqual(planAdProblems('naver', { ...N, groups: [g, { ...g, name: '대행', landing: 'https://www.thewklyn.com/inquiry' }] }), [])
  assert.match(planAdProblems('naver', { ...N, groups: [{ ...g, landing: 'https://example.com/inquiry' }] }).join(), /대관/)
})
test('매체 몫(부가세 전)을 넘으면 막음 — 여러 개면 합쳐서', () => {
  const m = { platform: 'meta' as const, spec: M }, n = { platform: 'naver' as const, spec: N }
  assert.equal(planBudgetProblem(plan, 'meta', [m, n], '2026-12-25'), null)
  assert.equal(planBudgetProblem(plan, 'naver', [m, n], '2026-12-25'), null)
  assert.match(planBudgetProblem(plan, 'meta', [m, { ...m, spec: { ...M, budget: 10_000 } }], '2026-12-25') ?? '', /몫/)
  assert.match(planBudgetProblem(plan, 'naver', [{ ...n, spec: { ...N, daily: 10_000 } }], '2026-12-25') ?? '', /몫/)
})
test('8시~22시에만 켬 · 주소에 꼬리표 · 사이트 찾기', () => {
  assert.equal(launchTime(new Date('2026-12-25T22:59:00Z')), false)
  assert.equal(launchTime(new Date('2026-12-25T23:00:00Z')), true)
  assert.equal(launchTime(new Date('2026-12-25T13:00:00Z')), false)
  const u = new URL(planLink('https://www.thewklyn.com/space?a=1', 'naver', 'WKLY_문의', '대관-1'))
  assert.equal(u.searchParams.get('a'), '1')
  assert.equal(u.searchParams.get('utm_medium'), 'cpc')
  assert.equal(siteChannel([{ nccBusinessChannelId: 'x', channelTp: 'SITE', channelKey: 'http://arteriors.co.kr' }], N.site), null)
  assert.equal(siteChannel([{ nccBusinessChannelId: 'y', channelTp: 'SITE', channelKey: 'http://thewklyn.com/' }], N.site)?.nccBusinessChannelId, 'y')
})
test('켜기는 승인된 집행안을 본 뒤 guard 에서만 부름', async () => {
  const src = await readFile(new URL('../supabase/functions/ad-autopilot/index.ts', import.meta.url), 'utf8')
  assert.equal(src.match(/launchPlanAds\(/g)?.length, 2)
  const guard = src.slice(src.indexOf('async function guard('), src.indexOf('// ── 집행안의 광고'))
  assert.match(guard, /if \(!verdict\.stop && today >= plan\.start_on && launchTime\(new Date\(\)\)\) errors\.push\(\.\.\.await launchPlanAds/)
  const prepare = src.slice(src.indexOf('async function preparePlanAds'), src.indexOf('/** 승인된 집행안의 준비된 광고를 켬'))
  assert.ok(!/resume\(|status: 'ACTIVE' }, 'POST'\)\s*\n\s*else/.test(prepare))
})

test('네이버는 평일 08~20시만: 쉬는 날을 뺀 날수로 예산을 세고, 코드를 못 알아보면 넣지 않음', () => {
  const hours = { days: [1, 2, 3, 4, 5], from: 8, to: 20 }
  const p = { ...plan, start_on: '2026-12-28', end_on: '2027-01-22', off_days: ['2027-01-01'] }
  assert.equal(planBudgetProblem(p, 'naver', [{ platform: 'naver', spec: { ...N, daily: 14_350, hours } }], '2026-12-25'), null) // 19일
  assert.match(planBudgetProblem(p, 'naver', [{ platform: 'naver', spec: { ...N, daily: 14_400, hours } }], '2026-12-25') ?? '', /몫/)
  assert.ok(planAdProblems('naver', { ...N, hours: { ...hours, to: 8 } }).length)
  const list = [['MON', '월'], ['TUE', '화'], ['WED', '수'], ['THU', '목'], ['FRI', '금']].flatMap(([en, ko]) => [['08', '19'], ['08', '20'], ['09', '20']].map(([a, b]) => ({ dictionaryCode: `SD${en}${a}${b}`, name: `${ko}요일 ${a}시부터 ${b}시까지` })))
  assert.deepEqual(hourCodes(list, hours), ['SDMON0820', 'SDTUE0820', 'SDWED0820', 'SDTHU0820', 'SDFRI0820'])
  assert.throws(() => hourCodes(list, { ...hours, days: [1, 6] }), /코드/)
  assert.throws(() => hourCodes(list.map(c => ({ ...c, name: '다른 이름' })), hours), /코드/)
})
