/**
 * 광고 이상 신호 (2026-12-22 · 광고 리서치 12번: Triple Whale · Northbeam 의 이상 감지)
 * 캠페인마다 '최근 3일'과 '그 앞 7일'의 클릭률(CTR) · 클릭당 비용(CPC)을 견줘 40% 넘게 움직인 것만.
 * 화면을 열 때 계산 — 예약 감시 · 알림은 만들지 않음(규칙).
 */
import type { AdDaily } from './types.ts'

export interface AdShift {
  platform: string
  campaign: string
  metric: 'CTR' | 'CPC'
  before: number
  now: number
  /** 변화율 (+0.5 = 50% 올라감) */
  change: number
  /** CTR 이 떨어지거나 CPC 가 오르면 나쁨 */
  bad: boolean
}

const sum = (rows: AdDaily[], k: 'impressions' | 'clicks' | 'cost') => rows.reduce((n, r) => n + (r[k] ?? 0), 0)

export function adShifts(rows: AdDaily[], limit = 0.4, minClicks = 20): AdShift[] {
  const days = [...new Set(rows.map(r => r.date))].sort()
  if (days.length < 6) return []
  const recent = new Set(days.slice(-3))
  const base = new Set(days.slice(-10, -3))
  const out: AdShift[] = []
  const keys = [...new Set(rows.map(r => `${r.platform}\u0000${r.campaign}`))]
  for (const key of keys) {
    const [platform, campaign] = key.split('\u0000')
    const mine = rows.filter(r => r.platform === platform && r.campaign === campaign)
    const a = mine.filter(r => base.has(r.date))
    const b = mine.filter(r => recent.has(r.date))
    const [ia, ca, sa] = [sum(a, 'impressions'), sum(a, 'clicks'), sum(a, 'cost')]
    const [ib, cb, sb] = [sum(b, 'impressions'), sum(b, 'clicks'), sum(b, 'cost')]
    // 클릭이 너무 적으면 비율이 흔들리기만 하므로 보지 않음
    if (ca < minClicks || cb < minClicks / 2) continue
    const pairs: [AdShift['metric'], number, number][] = []
    if (ia > 0 && ib > 0) pairs.push(['CTR', (ca / ia) * 100, (cb / ib) * 100])
    if (sa > 0 && sb > 0) pairs.push(['CPC', sa / ca, sb / cb])
    for (const [metric, before, now] of pairs) {
      const change = (now - before) / before
      if (Math.abs(change) < limit) continue
      out.push({ platform, campaign, metric, before, now, change, bad: metric === 'CTR' ? change < 0 : change > 0 })
    }
  }
  return out.sort((x, y) => Number(y.bad) - Number(x.bad) || Math.abs(y.change) - Math.abs(x.change))
}
