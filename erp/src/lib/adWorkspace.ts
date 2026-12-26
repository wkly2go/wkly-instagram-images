export type AdRange = 7 | 14 | 30 | 'month'

/** URL에서 지원하는 기간만 사용하며, 비어 있거나 잘못된 값은 14일로 돌아갑니다. */
export function parseAdRange(value: string | null): AdRange {
  if (value === 'month') return 'month'
  if (value === '7') return 7
  if (value === '30') return 30
  return 14
}

// todayKey()가 전달한 한국 날짜를 시간대 변환 없이 달력 날짜로 계산합니다.
function shiftDay(key: string, offset: number): string {
  const date = new Date(`${key}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

/** 오늘의 미완성 수치는 제외하고, 바로 앞의 같은 일수와 비교합니다. */
export function adPeriod(today: string, range: AdRange): { from: string; to: string; previousFrom: string; days: string[] } {
  const to = shiftDay(today, -1)
  const from = range === 'month' ? `${today.slice(0, 7)}-01` : shiftDay(to, 1 - range)
  const days: string[] = []
  for (let day = from; day <= to; day = shiftDay(day, 1)) days.push(day)
  return { from, to, previousFrom: shiftDay(from, -days.length), days }
}

/** YYYY-MM-DD 양끝을 포함합니다. 0원·0건 기록과 원본 순서는 그대로 유지합니다. */
export function selectAdRows<T extends { date: string; platform: string }>(rows: T[], from: string, to: string, platform: string | null): T[] {
  return rows.filter(row => row.date >= from && row.date <= to && (platform === null || row.platform === platform))
}

export const AD_COMPANIES = ['더위클리', '아트리어'] as const
export type AdCompany = (typeof AD_COMPANIES)[number]
/** 광고 수치의 회사: 아트리어 계정에서 받은 것은 '[아트리어] ', 더위클리 계정 안의 아트리어 캠페인은 'AR_' 로 시작함.
 *  캠페인 목록에는 계정 이름표 없이 'ARTERIOR_' 로 적힌 것도 있음 (2026-12-26 더위클리로 잡히던 것) */
export function adCompany(campaign: string): AdCompany {
  return /^(\[아트리어\]|AR_|ARTERIOR_)/.test(campaign) ? '아트리어' : '더위클리'
}
/** 회사별로 나눠 보이는 곳의 캠페인 이름: 회사 이름표를 뗌 (수치와 캠페인 목록의 이름도 이것으로 맞춤) */
export const campaignLabel = (campaign: string) => campaign.replace(/^\[아트리어\]\s*/, '')
/** 광고 보고서의 회사. 두 회사를 함께 적은 예전 보고서는 null */
export function reportCompany(title: string): AdCompany | null {
  const ar = /아트리어|ARTERIOR/i.test(title), tw = /더위클리|WKLY/i.test(title)
  return ar && tw ? null : ar ? '아트리어' : '더위클리'
}

/** 매체가 '전환' 칸에 넣는 값의 이름. Google 은 전환(페이지 조회 포함), 그 밖(메타 · 네이버 자동 수집)은 문의 건수입니다. */
export function resultLabel(platform: string): '전환' | '문의' {
  return platform === 'Google' ? '전환' : '문의'
}

/** 문의 합계와 문의당 비용. 전환 기준이 다른 Google 은 섞지 않습니다. 문의가 없으면 비용은 null. */
export function inquiryTotals<T extends { platform: string; cost: number | null; conversions: number | string | null }>(rows: T[]): { inquiries: number; cost: number; costPer: number | null; googleConversions: number } {
  let inquiries = 0, cost = 0, googleConversions = 0
  for (const row of rows) {
    const n = Number(row.conversions ?? 0) || 0
    if (row.platform === 'Google') { googleConversions += n; continue }
    inquiries += n
    cost += row.cost ?? 0
  }
  return { inquiries, cost, costPer: inquiries > 0 ? cost / inquiries : null, googleConversions }
}

export type AdFreshness = { state: 'none' } | { state: 'fresh'; last: string } | { state: 'stale'; last: string; gapDays: number }

/** 마지막 기록 날짜가 어제에서 며칠 떨어졌는지. 하루 늦는 것까지는 정상으로 봅니다(매체 집계 지연). */
export function adFreshness(last: string | null, today: string): AdFreshness {
  if (!last) return { state: 'none' }
  const yesterday = shiftDay(today, -1)
  const gapDays = Math.round((Date.parse(`${yesterday}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / 86400000)
  return gapDays <= 1 ? { state: 'fresh', last } : { state: 'stale', last, gapDays }
}

/** 상태 글을 짧은 상태와 설명으로 나눔: '운영 가능(학습 중) — 12/21 입찰…' → 배지 '운영 가능(학습 중)' + 설명. 금액 앞 '₩'는 뺌(금액은 숫자와 콤마만) */
export function splitStatus(status: string): { state: string; note: string } {
  const text = status.replace(/₩\s*/g, '').trim()
  const m = text.match(/^(.+?)\s+[—–·-]\s+(.+)$/s)
  return m ? { state: m[1], note: m[2] } : { state: text, note: '' }
}
