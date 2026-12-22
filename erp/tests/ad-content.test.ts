import test from 'node:test'
import { naverCounts, naverDaily, weeks } from '../supabase/functions/ad-autopilot/naver.ts'
import assert from 'node:assert/strict'
import { adQuote, campaignDaily, contentAdProblem, contentAdSpec, fitBudget, liveDaily, monthProblem, nightProblem, shortcode, targeting, type ContentAd } from '../supabase/functions/ad-autopilot/contentAd.ts'
import { judge, DEFAULT_SETTINGS } from '../supabase/functions/ad-autopilot/rules.ts'

const now = new Date('2026-12-22T03:00:00Z')
const ad = (p: Partial<ContentAd> = {}): ContentAd => ({
  id: 'a', review_id: 'r', source: '새 광고', goal: '트래픽', landing_url: 'https://example.com/space', headline: '제목', body: '문구', cta: '문의하기',
  area: '전국', gender: '모두', age_min: 20, age_max: 65, start_date: '2026-12-24', end_date: '2026-12-30', daily_budget: 20000, status: '승인 요청',
  meta_campaign_id: null, meta_adset_id: null, meta_ad_id: null, meta_video_id: null, ...p,
})
const ids = { pageId: '111', igUserId: '222' }
const jpg = { mime: 'image/jpeg' }, mp4 = { mime: 'video/mp4' }

test('모두 멈춤으로 만들고 끝나는 날과 하루 예산이 늘 들어감', () => {
  const s = contentAdSpec(ad(), '성수 팝업', ids, { hashes: ['h1', 'h2'] }, now)
  assert.deepEqual([s.campaign.status, s.adset.status, s.ad('x', 'y').status], ['PAUSED', 'PAUSED', 'PAUSED'])
  assert.equal(s.adset.lifetime_budget, '140000')
  assert.equal(s.adset.start_time, '2026-12-24T08:00:00+0900')
  assert.equal(s.adset.end_time, '2026-12-30T23:59:00+0900')
  const story = JSON.parse(s.creative.object_story_spec)
  assert.equal(story.link_data.child_attachments.length, 2)
  assert.equal(story.link_data.multi_share_optimized, false) // 넘기는 순서를 메타가 섞지 않게
  assert.match(story.link_data.link, /utm_source=meta/)
  assert.equal(contentAdSpec(ad({ start_date: '2026-12-22' }), 't', ids, { hashes: ['h'] }, now).adset.start_time, undefined)
})
test('올린 게시물은 그 게시물 그대로, 영상은 영상 소재로', () => {
  const p = contentAdSpec(ad({ source: '게시물', goal: '인지도' }), 't', ids, { post: '999' }, now)
  assert.equal(p.creative.source_instagram_media_id, '999')
  assert.equal(p.creative.object_story_spec, undefined)
  assert.equal(p.campaign.objective, 'OUTCOME_AWARENESS')
  const v = JSON.parse(contentAdSpec(ad(), 't', ids, { video: 'v1', thumb: 'https://x/t.jpg' }, now).creative.object_story_spec)
  assert.equal(v.video_data.video_id, 'v1')
  assert.equal(v.video_data.image_url, 'https://x/t.jpg')
})
test('대상: 정한 나이 · 성별 · 지역은 메타가 넓히지 않음', () => {
  assert.equal(targeting(ad()).targeting_automation.advantage_audience, 1)
  const t = targeting(ad({ area: '성수', gender: '여성', age_max: 39 }))
  assert.equal(t.targeting_automation.advantage_audience, 0)
  assert.deepEqual([t.age_max, t.genders], [39, [2]])
  assert.ok('custom_locations' in t.geo_locations && !('countries' in t.geo_locations))
})
test('만들기 전에 막을 것', () => {
  assert.equal(contentAdProblem(ad(), [jpg], ids, now), null)
  assert.ok(contentAdProblem(ad({ end_date: '2026-12-21' }), [jpg], ids, now))
  assert.ok(contentAdProblem(ad(), [], ids, now))
  assert.ok(contentAdProblem(ad(), [mp4, mp4], ids, now))
  assert.equal(contentAdProblem(ad(), [mp4, jpg], ids, now), null) // 릴스와 표지
  assert.ok(contentAdProblem(ad(), [{ mime: 'image/webp' }], ids, now))
  assert.ok(contentAdProblem(ad(), [jpg], {}, now))
  assert.equal(contentAdProblem(ad({ source: '게시물' }), [], ids, now), null)
})
test('게시물 주소', () => {
  assert.equal(shortcode('https://www.instagram.com/p/AbC-1_x/?img_index=2'), 'AbC-1_x')
  assert.equal(shortcode('https://www.instagram.com/theweekly_magazine/reel/XYZ/'), 'XYZ')
  assert.equal(shortcode('https://example.com/p/abc'), null)
})
test('하루 합계: 광고 세트 예산과 총예산도 셈', () => {
  const t = now.getTime(), end = new Date(t + 4 * 86400_000).toISOString()
  const c = [{ id: '1', status: 'ACTIVE' }, { id: '2', status: 'ACTIVE', daily_budget: '10000' }, { id: '3', status: 'PAUSED', daily_budget: '90000' }, { id: '4', status: 'ACTIVE', lifetime_budget: '100000', budget_remaining: '40000', stop_time: end }]
  const s = [
    { campaign_id: '1', status: 'ACTIVE', daily_budget: '15000' }, { campaign_id: '1', status: 'PAUSED', daily_budget: '50000' },
    { campaign_id: '1', status: 'ACTIVE', daily_budget: '7000', end_time: '2026-12-01T00:00:00+0900' },
    { campaign_id: '1', status: 'ACTIVE', lifetime_budget: '80000', budget_remaining: '20000', end_time: end },
    { campaign_id: '2', status: 'ACTIVE' }, { campaign_id: '3', status: 'ACTIVE', daily_budget: '5000' },
  ]
  assert.equal(campaignDaily(c[0], s.filter(x => x.campaign_id === '1'), t), 20000)
  assert.equal(liveDaily(c, s, t), 20000 + 10000 + 10000)
})
test('월 한도: 이미 닿았거나 월말까지 넘으면 막음', () => {
  const a = { daily: 20000, start: '2026-12-24', end: '2027-01-05' }
  assert.equal(monthProblem(0, 9e9, 0, a, '2026-12-22'), null)
  assert.ok(monthProblem(1000000, 1000000, 0, a, '2026-12-22'))
  assert.equal(monthProblem(260000, 0, 10000, a, '2026-12-22'), null) // 켜진 10일 100000 + 이 광고 8일 160000
  assert.match(monthProblem(259999, 0, 10000, a, '2026-12-22')!, /260,000/)
})
test('자동 운영 증액: 광고 세트에 예산이 있는 캠페인도 하루 한도에 포함', () => {
  const day = (id: string, i: number, leads: number) => ({ date: `2026-12-${15 + i}`, campaign_id: id, campaign_name: id, impressions: 1000, clicks: 40, spend: 10000, leads })
  const days = Array.from({ length: 7 }, (_, i) => day('a', i, 1))
  const s = { ...DEFAULT_SETTINGS, daily_cap: 60000, monthly_cap: 9_000_000, target_cpl: 25000 }
  const a = { id: 'a', name: 'a', status: 'ACTIVE', daily_budget: 20000 }
  assert.equal(judge('2026-12-22', [a], days, s, 0)[0].kind, 'scale_up')
  assert.equal(judge('2026-12-22', [a, { id: 'b', name: 'b', status: 'ACTIVE', daily_budget: null, other_daily: 39000 }], days, s, 0).length, 0)
})

test('네이버 하루치: 캠페인 예산 → 없으면 광고그룹 합 → 하나라도 끝이 없으면 null', () => {
  const c = { nccCampaignId: 'c', name: 'n' }
  assert.equal(naverDaily({ ...c, useDailyBudget: true, dailyBudget: 15000 }, []), 15000)
  assert.equal(naverDaily(c, [{ useDailyBudget: true, dailyBudget: 5000 }, { useDailyBudget: true, dailyBudget: 7000 }, { userLock: true }]), 12000)
  assert.equal(naverDaily(c, [{ useDailyBudget: true, dailyBudget: 5000 }, {}]), null)
  assert.equal(naverCounts({ ...c, status: 'PAUSED' }), true)
  assert.equal(naverCounts({ ...c, userLock: true }), false)
})
test('네이버 기간은 7일씩 빠짐없이', () => {
  assert.deepEqual(weeks('2026-12-01', '2026-12-16'), [{ since: '2026-12-01', until: '2026-12-07' }, { since: '2026-12-08', until: '2026-12-14' }, { since: '2026-12-15', until: '2026-12-16' }])
  assert.deepEqual(weeks('2026-12-01', '2026-12-01'), [{ since: '2026-12-01', until: '2026-12-01' }])
})

test('최종 승인 금액: 메타의 지금 예산과 기간으로, 끝이 없으면 승인할 수 없음', () => {
  const set = { status: 'PAUSED', daily_budget: '10000', start_time: '2026-12-20T00:00:00+0900', end_time: '2026-12-28T23:59:00+0900' }
  assert.deepEqual(adQuote({ status: 'PAUSED' }, set, now), { daily: 10000, start: '2026-12-22', end: '2026-12-28', total: 70000 })
  assert.equal(adQuote({ status: 'PAUSED' }, { ...set, start_time: '2026-12-27T00:00:00+0900' }, now)!.total, 20000)
  assert.equal(adQuote({ status: 'PAUSED', lifetime_budget: '50000', budget_remaining: '30000' }, { status: 'PAUSED', end_time: set.end_time }, now)!.total, 30000)
  assert.equal(adQuote({ status: 'PAUSED' }, { ...set, end_time: undefined }, now), null)
})

test('총액 예산: 승인한 총액이 메타의 상한이 되고, 늦게 켜면 남은 날만큼 줄어듦', () => {
  const now = new Date('2026-12-22T03:00:00Z')
  const s = contentAdSpec(ad({ start_date: '2026-12-22', end_date: '2026-12-28', daily_budget: 10000 }), 't', ids, { hashes: ['h'] }, now)
  assert.equal(s.adset.lifetime_budget, '70000')
  assert.equal(s.adset.daily_budget, undefined)
  const set = { status: 'PAUSED', lifetime_budget: '70000', budget_remaining: '70000', end_time: s.adset.end_time }
  assert.deepEqual(adQuote({ status: 'PAUSED' }, set, now), { daily: 10000, start: '2026-12-22', end: '2026-12-28', total: 70000 })
  assert.equal(fitBudget(set, 10000, now), null)
  assert.equal(fitBudget(set, 10000, new Date('2026-12-26T03:00:00Z')), 30000)
  assert.equal(fitBudget({ ...set, budget_remaining: '55000' }, 10000, new Date('2026-12-26T03:00:00Z')), 45000) // 이미 15,000 씀
  assert.equal(fitBudget({ ...set, lifetime_budget: undefined, daily_budget: '10000' }, 10000, now), null)
})
test('밤에는 켜지 않음 (시작하는 날이 내일이면 괜찮음)', () => {
  const night = new Date('2026-12-22T13:30:00Z') // 22:30
  assert.ok(nightProblem('2026-12-22', night))
  assert.equal(nightProblem('2026-12-23', night), null)
  assert.ok(nightProblem('2026-12-23', new Date('2026-12-22T21:59:00Z'))) // 06:59
  assert.equal(nightProblem('2026-12-23', new Date('2026-12-22T22:00:00Z')), null) // 07:00
})
