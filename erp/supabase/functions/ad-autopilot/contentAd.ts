// 콘텐츠 제작실 광고(content_ads) → 메타 광고 만들기 값 · 켜기 전 한도 (2026-12-22 대표 '컨텐츠 제작실에서 광고 집행까지 가능하도록 만들어')
//  - 순수 함수만 (네트워크 없음 · 시험 tests/ad-content.test.ts) · 만든 광고는 늘 '멈춤'으로 시작
import { adLink, metaCta, type MetaIds } from './metaCreate.ts'
import { daysLeftInMonth } from './rules.ts'

export interface ContentAd {
  id: string; review_id: string; source: '새 광고' | '게시물'; goal: '트래픽' | '인지도'
  landing_url: string; headline: string; body: string; cta: string
  area: string; gender: '모두' | '여성' | '남성'; age_min: number; age_max: number
  start_date: string; end_date: string; daily_budget: number; status: string
  meta_campaign_id: string | null; meta_adset_id: string | null; meta_ad_id: string | null; meta_video_id: string | null
}
export type AdMedia = { hashes: string[] } | { video: string; thumb: string } | { post: string }

/** 가운데 자리와 반경(km) — 메타 지역 번호를 따로 찾지 않아도 되는 방식 */
export const AREAS: Record<string, { latitude: number; longitude: number; radius: number }> = {
  서울: { latitude: 37.5512, longitude: 126.9882, radius: 17 },
  성수: { latitude: 37.5446, longitude: 127.0559, radius: 2 },
  홍대: { latitude: 37.5563, longitude: 126.9236, radius: 2 },
  여의도: { latitude: 37.5259, longitude: 126.9284, radius: 2 },
}
export function targeting(a: Pick<ContentAd, 'area' | 'gender' | 'age_min' | 'age_max'>) {
  const at = AREAS[a.area]
  // 메타가 대상을 넓히는 기능은 나이 · 성별 · 지역을 정하지 않았을 때만 (정했으면 그대로 지킴)
  const open = !at && a.gender === '모두' && a.age_max === 65 && a.age_min <= 25
  return {
    geo_locations: at ? { custom_locations: [{ ...at, distance_unit: 'kilometer' }] } : { countries: ['KR'] },
    age_min: a.age_min,
    ...(open ? {} : { age_max: a.age_max }),
    ...(a.gender === '모두' ? {} : { genders: [a.gender === '남성' ? 1 : 2] }),
    targeting_automation: { advantage_audience: open ? 1 : 0 },
  }
}

const kst = (now: Date) => new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)

/** 만들기 전에 막을 것 (승인 요청 때 DB 도 같은 것을 봄 — 그 뒤 날짜가 지났을 수 있음) */
export function contentAdProblem(a: ContentAd, files: { mime: string }[], ids: Partial<MetaIds>, now = new Date()): string | null {
  if (!a.start_date || !a.end_date || !a.daily_budget) return '기간과 하루 예산을 정해 주세요.'
  if (a.end_date < kst(now)) return '끝나는 날이 이미 지났습니다.'
  if (!ids.pageId) return '메타 광고에 쓸 페이스북 페이지 번호가 없습니다. 광고 › 자동 운영 › 연결에서 넣어 주세요.'
  if (a.source === '게시물') return ids.igUserId ? null : '인스타그램 번호가 없습니다. 광고 › 자동 운영 › 연결에서 넣어 주세요.'
  if (!files.length) return '광고에 쓸 파일이 없습니다.'
  const videos = files.filter(f => f.mime.startsWith('video/')).length
  if (videos > 1) return '영상 광고는 영상 하나만 쓸 수 있습니다.'
  if (videos) return null // 함께 올린 사진은 릴스 표지라 광고에는 쓰지 않음
  if (files.length > 10) return '사진 광고는 10장까지 쓸 수 있습니다.'
  if (files.some(f => f.mime === 'image/webp')) return '메타 광고에는 JPG나 PNG 사진만 쓸 수 있습니다.'
  return null
}

export function contentAdSpec(a: ContentAd, title: string, ids: MetaIds, media: AdMedia, now = new Date()) {
  const name = `[제작실] ${title}`.slice(0, 180)
  const aware = a.goal === '인지도'
  const link = adLink({ landingUrl: a.landing_url, title })
  const cta = { type: metaCta(a.cta), value: { link } }
  const adset: Record<string, string> = {
    name, status: 'PAUSED', billing_event: 'IMPRESSIONS', optimization_goal: aware ? 'REACH' : 'LINK_CLICKS',
    bid_strategy: 'LOWEST_COST_WITHOUT_CAP', targeting: JSON.stringify(targeting(a)),
    daily_budget: String(a.daily_budget), end_time: `${a.end_date}T23:59:00+0900`,
  }
  if (!aware) adset.destination_type = 'WEBSITE'
  if (a.start_date > kst(now)) adset.start_time = `${a.start_date}T00:00:00+0900`
  const creative: Record<string, string> = { name }
  if ('post' in media) {
    // 이미 올린 게시물 그대로 (좋아요 · 댓글이 이어짐)
    Object.assign(creative, { object_id: ids.pageId, instagram_user_id: ids.igUserId ?? '', source_instagram_media_id: media.post, call_to_action: JSON.stringify(cta) })
  } else {
    const who = { page_id: ids.pageId, ...(ids.igUserId ? { instagram_user_id: ids.igUserId } : {}) }
    const story = 'video' in media
      ? { video_data: { video_id: media.video, image_url: media.thumb, title: a.headline, message: a.body, call_to_action: cta } }
      : { link_data: media.hashes.length > 1
          ? { link, message: a.body, multi_share_end_card: false, multi_share_optimized: false, child_attachments: media.hashes.map(h => ({ link, image_hash: h, name: a.headline, call_to_action: cta })) }
          : { link, message: a.body, name: a.headline, image_hash: media.hashes[0], call_to_action: cta } }
    creative.object_story_spec = JSON.stringify({ ...who, ...story })
  }
  return {
    campaign: { name, objective: aware ? 'OUTCOME_AWARENESS' : 'OUTCOME_TRAFFIC', status: 'PAUSED', buying_type: 'AUCTION', special_ad_categories: '[]', is_adset_budget_sharing_enabled: 'false' } as Record<string, string>,
    adset, creative,
    ad: (adsetId: string, creativeId: string): Record<string, string> => ({ name, adset_id: adsetId, creative: JSON.stringify({ creative_id: creativeId }), status: 'PAUSED' }),
  }
}

/** 게시물 주소 → 짧은 이름 (/p/… · /reel/… · 뒤에 붙은 ? 는 버림) */
export const shortcode = (url: string | null | undefined): string | null => /instagram\.com\/(?:[\w.]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/.exec(url ?? '')?.[1] ?? null

// ── 하루 한도: 예산이 캠페인이 아니라 광고 세트에 있거나 총예산으로 잡힌 광고까지 셈 (2026-12-22 · 전에는 0 으로 셌음)
export interface RawBudget { status: string; daily_budget?: string; lifetime_budget?: string; budget_remaining?: string; end_time?: string; stop_time?: string }
export interface RawAdset extends RawBudget { campaign_id: string }
/** 한 줄의 하루치. 총예산은 남은 돈 ÷ 남은 날 */
function perDay(b: RawBudget, now: number): number {
  const end = Date.parse(b.end_time ?? b.stop_time ?? '')
  if (end && end <= now) return 0
  const daily = Number(b.daily_budget ?? 0)
  if (daily > 0) return Math.round(daily)
  const whole = Number(b.lifetime_budget ?? 0)
  if (!(whole > 0)) return 0
  const left = Math.min(whole, Number(b.budget_remaining ?? whole))
  return Math.round(left / (end ? Math.max(1, Math.ceil((end - now) / 86400_000)) : 1))
}
/** 캠페인 하나의 하루치: 캠페인에 예산이 있으면 그것, 없으면 켜진 광고 세트의 합 */
export function campaignDaily(c: RawBudget, adsets: RawAdset[], now = Date.now()): number {
  if (Number(c.daily_budget ?? 0) > 0 || Number(c.lifetime_budget ?? 0) > 0) return perDay(c, now)
  return adsets.filter(s => s.status === 'ACTIVE').reduce((n, s) => n + perDay(s, now), 0)
}
export function liveDaily(campaigns: (RawBudget & { id: string })[], adsets: RawAdset[], now = Date.now()): number {
  return campaigns.filter(c => c.status === 'ACTIVE').reduce((n, c) => n + campaignDaily(c, adsets.filter(s => s.campaign_id === c.id), now), 0)
}

/** 켜기 전에 승인할 금액: 지금 메타에 있는 예산 · 기간 그대로. 끝나는 날이 없으면 null */
export interface Quote { daily: number; start: string; end: string; total: number }
export function adQuote(c: RawBudget, set: RawBudget & { start_time?: string }, now: Date): Quote | null {
  const end = set.end_time ?? c.stop_time
  if (!end || !Date.parse(end)) return null
  const today = kst(now), last = kst(new Date(end)), first = set.start_time && Date.parse(set.start_time) ? kst(new Date(set.start_time)) : today
  const start = first > today ? first : today
  const daily = campaignDaily({ ...c, status: 'ACTIVE' }, [{ ...set, status: 'ACTIVE', campaign_id: '' }], now.getTime())
  const whole = [c, set].find(x => Number(x.lifetime_budget ?? 0) > 0)
  const days = last < start ? 0 : Math.round((Date.parse(last) - Date.parse(start)) / 86400_000) + 1
  return { daily, start, end: last, total: whole ? Math.round(Number(whole.budget_remaining ?? whole.lifetime_budget)) : daily * days }
}

/** 켜면 이번 달 한도를 넘는지 (한도 0 = 확인 안 함) — 켜진 광고를 월말까지, 이 광고는 이번 달 안의 날만 */
export function monthProblem(cap: number, spent: number, activeDaily: number, ad: { daily: number; start: string; end: string }, today: string): string | null {
  if (!(cap > 0)) return null
  if (spent >= cap) return '이번 달 광고비가 월 한도에 닿아 켤 수 없습니다.'
  const left = daysLeftInMonth(today)
  const last = `${today.slice(0, 8)}${String(new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')}`
  const from = ad.start > today ? ad.start : today, to = ad.end < last ? ad.end : last
  const days = from > to ? 0 : Math.round((Date.parse(to) - Date.parse(from)) / 86400_000) + 1
  const total = spent + activeDaily * left + ad.daily * days
  return total > cap ? `켜진 광고와 이 광고를 이번 달 끝까지 돌리면 ${total.toLocaleString('ko-KR')}으로, 월 한도 ${cap.toLocaleString('ko-KR')}을 넘습니다. 기간이나 하루 예산을 줄여 주세요.` : null
}
