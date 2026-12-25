// 집행안의 광고: 승인 전에 '꺼 둔 채' 만들어 두고, 승인되면 서버가 켠다 (2026-12-25 대표 '너가 다하고 마지막 승인만 할 수 있게만들어')
// 순수 함수만 — 서버 함수(index.ts)와 시험(tests/ad-plan-ads.test.ts)이 그대로 씀. 표는 ad_plan_ads.
// 금액은 모두 부가세 전(매체에 넣는 값 그대로).
import { daysLeft, mediaOf, runDays, type TrialPlan } from './trial.ts'

export interface PlanAdCopy { name: string; headline: string; text: string; description?: string; cta?: string; image: string }
export interface MetaPlanSpec { name: string; budget: number; landing: string; age_min?: number; ads: PlanAdCopy[] }
export interface NaverPlanSpec { name: string; daily: number; site: string; landing: string; bid: number;
  /** landing = 이 묶음만 다른 페이지로 (없으면 위의 landing) */
  groups: { name: string; landing?: string; keywords: string[]; ads: { headline: string; description: string }[] }[]
  /** 새 소재로 바꾸면서 끌 예전 소재 번호 (지우지 않음) */
  off_ads?: string[]
  /** 모든 광고그룹이 나가는 요일(1 = 월 … 7 = 일)과 시간(from 시부터 to 시 전까지). 없으면 늘 */
  hours?: AdHours }
export interface AdHours { days: number[]; from: number; to: number }
export interface PlanAdRow { id: string; plan_id: string; platform: 'meta' | 'naver'; spec: MetaPlanSpec | NaverPlanSpec; status: '대기' | '준비' | '켜짐' | '실패'; ids: Record<string, string> }

/** 소재 그림은 우리 저장소의 정해진 폴더에서만 */
const IMAGE = /^https:\/\/raw\.githubusercontent\.com\/wkly2go\/wkly-instagram-images\/[0-9a-f]{40}\/images\/[\w\-/]+\.(jpg|png)$/
const LAND = /^https:\/\/www\.(thewklyn\.com|arteriors\.co\.kr)(\/|$)/
const slug = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60)

export function planLink(landing: string, source: 'meta' | 'naver', campaign: string, content: string): string {
  const u = new URL(landing)
  u.searchParams.set('utm_source', source)
  u.searchParams.set('utm_medium', source === 'meta' ? 'paid_social' : 'cpc')
  u.searchParams.set('utm_campaign', slug(campaign))
  u.searchParams.set('utm_content', slug(content))
  return u.toString()
}

/** 만들기 전에 막을 것 */
export function planAdProblems(platform: 'meta' | 'naver', spec: MetaPlanSpec | NaverPlanSpec): string[] {
  const out: string[] = []
  if (!spec.name?.trim()) out.push('캠페인 이름이 없습니다.')
  if (!LAND.test(spec.landing ?? '')) out.push('연결 주소는 우리 홈페이지여야 합니다.')
  if (platform === 'meta') {
    const s = spec as MetaPlanSpec
    if (!(s.budget >= 10_000)) out.push('총예산이 없습니다.')
    if (!s.ads?.length || s.ads.length > 6) out.push('소재는 1~6개여야 합니다.')
    for (const a of s.ads ?? []) if (!a.name || !a.headline || !a.text || !IMAGE.test(a.image ?? '')) out.push(`소재 '${a.name ?? ''}'의 글이나 그림 주소를 확인해 주세요.`)
  } else {
    const s = spec as NaverPlanSpec
    if (!(s.daily >= 1000)) out.push('하루 예산이 없습니다.')
    if (!(s.bid >= 70 && s.bid <= 5000)) out.push('입찰가는 70~5,000 사이여야 합니다.')
    if (s.hours && !(s.hours.days?.length && s.hours.days.every(d => Number.isInteger(d) && d >= 1 && d <= 7) && Number.isInteger(s.hours.from) && Number.isInteger(s.hours.to) && s.hours.from >= 0 && s.hours.to <= 24 && s.hours.from < s.hours.to)) out.push('나가는 요일과 시간을 확인해 주세요.')
    if (!s.groups?.length) out.push('광고그룹이 없습니다.')
    for (const g of s.groups ?? []) {
      if (g.landing !== undefined && !LAND.test(g.landing)) out.push(`광고그룹 '${g.name}'의 연결 주소는 우리 홈페이지여야 합니다.`)
      if (!g.keywords?.length || !g.ads?.length) out.push(`광고그룹 '${g.name}'에 키워드나 소재가 없습니다.`)
      for (const a of g.ads ?? []) if (a.headline.length > 15 || a.description.length < 20 || a.description.length > 45) out.push(`네이버 소재 글자 수(제목 15 · 설명 20~45)를 확인해 주세요: ${a.headline}`)
    }
  }
  return out
}

/** 집행안의 그 매체 몫을 넘지 않는지 (rows = 같은 집행안 · 같은 매체의 광고 모두). 네이버는 하루 예산 × 실제로 나가는 날 */
export function planBudgetProblem(plan: TrialPlan, platform: 'meta' | 'naver', rows: Pick<PlanAdRow, 'platform' | 'spec'>[], today: string): string | null {
  const days = (h?: AdHours) => (h ? runDays(plan, today, h.days) : daysLeft(plan, today))
  const want = rows.filter(r => r.platform === platform).reduce((n, r) => n + (platform === 'meta' ? (r.spec as MetaPlanSpec).budget : (r.spec as NaverPlanSpec).daily * days((r.spec as NaverPlanSpec).hours)), 0)
  return want > mediaOf(plan, platform) ? `광고 예산(${want.toLocaleString('ko-KR')})이 집행안의 몫(${mediaOf(plan, platform).toLocaleString('ko-KR')})을 넘습니다.` : null
}

/** 켜도 되는 때: 한도에 걸리지 않았고 8시~22시. 숫자가 늦은 매체는 몫을 다 쓴 것으로 셈했으니 켜는 것을 막지 않음 */
export const launchTime = (now: Date) => { const h = new Date(now.getTime() + 9 * 3600_000).getUTCHours(); return h >= 8 && h < 22 }

/** 메타: 캠페인만 멈춤으로, 그 아래는 켠 채로 만들어 승인 뒤 캠페인 하나만 켜면 되게 */
export function metaPlanSpec(spec: MetaPlanSpec, plan: Pick<TrialPlan, 'end_on'>, ids: { pageId: string; igUserId: string | null }) {
  return {
    campaign: { name: spec.name, objective: 'OUTCOME_TRAFFIC', status: 'PAUSED', buying_type: 'AUCTION', special_ad_categories: '[]', is_adset_budget_sharing_enabled: 'false' } as Record<string, string>,
    adset: {
      name: `${spec.name} · 한국 ${spec.age_min ?? 25}세 이상`, status: 'ACTIVE', billing_event: 'IMPRESSIONS', optimization_goal: 'LANDING_PAGE_VIEWS', bid_strategy: 'LOWEST_COST_WITHOUT_CAP', destination_type: 'WEBSITE',
      lifetime_budget: String(Math.round(spec.budget)), end_time: `${plan.end_on}T23:59:00+0900`,
      // 정치 · 뉴스 영상 사이에 끼지 않게 인스트림과 바깥 앱(Audience Network)은 뺌
      targeting: JSON.stringify({
        geo_locations: { countries: ['KR'] }, age_min: spec.age_min ?? 25, targeting_automation: { advantage_audience: 1 },
        publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['feed', 'story', 'facebook_reels'], instagram_positions: ['stream', 'story', 'reels', 'explore'],
      }),
    } as Record<string, string>,
    ads: spec.ads.map(a => ({
      name: a.name, image: a.image,
      creative: (hash: string): Record<string, string> => {
        const link = planLink(spec.landing, 'meta', spec.name, a.name)
        return {
          name: `${spec.name} · ${a.name}`.slice(0, 200),
          object_story_spec: JSON.stringify({
            page_id: ids.pageId, ...(ids.igUserId ? { instagram_user_id: ids.igUserId } : {}),
            link_data: { link, message: a.text, name: a.headline, description: a.description ?? '', image_hash: hash, call_to_action: { type: a.cta ?? 'LEARN_MORE', value: { link } } },
          }),
        }
      },
    })),
  }
}

export interface NaverChannel { nccBusinessChannelId: string; name?: string; channelTp?: string; channelKey?: string; status?: string; businessInfo?: { site?: string } }
const host = (s: string) => s.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '').toLowerCase()
/** 등록된 사이트 가운데 이 광고의 사이트 */
export const siteChannel = (list: NaverChannel[], site: string) => list.find(c => (c.channelTp ?? 'SITE') === 'SITE' && [c.channelKey, c.businessInfo?.site, c.name].some(v => v && host(v) === host(site))) ?? null

const WEEK = [['MON', '월'], ['TUE', '화'], ['WED', '수'], ['THU', '목'], ['FRI', '금'], ['SAT', '토'], ['SUN', '일']]
/** 네이버의 요일 · 시간 코드 가운데 이 광고가 나가는 것. 하나라도 못 찾으면 넣지 않고 오류로 — 빠진 채 넣으면 엉뚱한 시간에 나감 */
export function hourCodes(list: { dictionaryCode: string; name?: string; delFlag?: boolean }[], h: AdHours): string[] {
  const out: string[] = []
  for (const c of list) {
    if (c.delFlag) continue
    const m = [c.dictionaryCode, c.name ?? ''].map(t => t.match(/(MON|TUE|WED|THU|FRI|SAT|SUN|[월화수목금토일])\D*(\d{1,2})/i)).find(Boolean)
    if (!m) continue
    const day = WEEK.findIndex(w => w.includes(m[1].toUpperCase())) + 1, hour = Number(m[2])
    if (h.days.includes(day) && hour >= h.from && hour < h.to) out.push(c.dictionaryCode)
  }
  if (new Set(out).size !== h.days.length * (h.to - h.from) || new Set(out).size !== out.length)
    throw new Error(`네이버 요일 · 시간 코드를 알아보지 못했습니다(${out.length}개): ${list.slice(0, 3).map(c => `${c.dictionaryCode} ${c.name ?? ''}`).join(', ')} / 모두 ${list.length}개`)
  return out
}
