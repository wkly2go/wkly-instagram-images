// 제작실 광고 준비 규칙 (2026-12-22) — 화면에서 먼저 막는 것. 서버(content_ad_request · ad-autopilot)도 같은 기준으로 다시 봄
export type AdStatus = '준비' | '승인 요청' | '만드는 중' | '멈춤' | '켜짐' | '실패' | '내림'
export const AD_CTAS = ['더 알아보기', '문의하기', '예약하기', '신청하기', '구매하기'] as const
export const AD_AREAS = ['전국', '서울', '성수', '홍대', '여의도'] as const
export interface ContentAdDraft {
  source: '새 광고' | '게시물'; goal: '트래픽' | '인지도'
  landing_url: string; headline: string; body: string; cta: string
  area: string; gender: '모두' | '여성' | '남성'; age_min: number; age_max: number
  start_date: string | null; end_date: string | null; daily_budget: number | null
}
export interface AdStats { impressions: number; reach: number; clicks: number; spend: number; leads: number }
export interface ContentAd extends ContentAdDraft {
  id: string; review_id: string; status: AdStatus; note: string; error: string | null
  meta_campaign_id: string | null; meta_ad_id: string | null; stats: AdStats | null; stats_at: string | null
  created_by: string | null; updated_at: string
}
export const draftOf = (a: ContentAdDraft): ContentAdDraft => ({
  source: a.source, goal: a.goal, landing_url: a.landing_url, headline: a.headline, body: a.body, cta: a.cta, area: a.area, gender: a.gender,
  age_min: a.age_min, age_max: a.age_max, start_date: a.start_date, end_date: a.end_date, daily_budget: a.daily_budget,
})
const plus = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
export const isInstagram = (url: string | null) => /^https:\/\/(www\.)?instagram\.com\//.test(url ?? '')
/** 승인한 콘텐츠에서 채워 주는 첫 값. 예산은 사람이 정함 */
export function newDraft(r: { title: string; caption: string; posted_url: string | null }, today: string): ContentAdDraft {
  return {
    source: isInstagram(r.posted_url) ? '게시물' : '새 광고', goal: '트래픽', landing_url: '', headline: r.title.slice(0, 40),
    body: r.caption.split(/\n\s*\n/).slice(0, 2).join('\n\n').slice(0, 1000), cta: '더 알아보기', area: '전국', gender: '모두', age_min: 20, age_max: 65,
    start_date: today, end_date: plus(today, 6), daily_budget: null,
  }
}
export const adDays = (d: Pick<ContentAdDraft, 'start_date' | 'end_date'>) => (d.start_date && d.end_date && d.end_date >= d.start_date ? Math.round((Date.parse(d.end_date) - Date.parse(d.start_date)) / 86400_000) + 1 : 0)
/** 승인 요청 전에 막을 것 (없으면 null) */
export function draftProblem(d: ContentAdDraft, posted: string | null, today: string): string | null {
  if (d.source === '게시물' && !isInstagram(posted)) return '게시 탭에서 인스타그램 게시물 주소를 먼저 적어 주세요.'
  if (!/^https:\/\/[^\s]+\.[^\s]+/.test(d.landing_url.trim())) return '눌렀을 때 열 주소를 https:// 로 적어 주세요.'
  if (d.source === '새 광고' && (!d.headline.trim() || !d.body.trim())) return '광고 제목과 문구를 적어 주세요.'
  if (!d.start_date || !d.end_date || !adDays(d)) return '시작하는 날과 끝나는 날을 확인해 주세요.'
  if (d.end_date < today) return '끝나는 날이 이미 지났습니다.'
  if (d.age_min > d.age_max) return '나이 범위를 확인해 주세요.'
  if (!d.daily_budget || d.daily_budget < 1000) return '하루 예산을 1,000 이상으로 정해 주세요.'
  return null
}
export const adManagerUrl = (campaign: string) => `https://adsmanager.facebook.com/adsmanager/manage/campaigns?selected_campaign_ids=${encodeURIComponent(campaign)}`
