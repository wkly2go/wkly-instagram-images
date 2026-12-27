// 일일 보고의 핵심 숫자 (2026-12-27 대표 '일일보고 최대한 간단하게 만들고 대시보드 형대로 만들어') — 계산만, 화면은 components/studio/DailyBoard.tsx
//  보고 날짜의 바로 앞날(어제) 하루 값을 보인다. 못 받은 값은 0 이 아니라 null, 매체끼리 · 두 회사끼리는 더하지 않는다.
import { adCompany, type AdCompany } from './adWorkspace.ts'
import type { PostPerf } from './contentPerf.ts'
import type { TrafficRow, TrafficSource } from './traffic.ts'
import { sentences } from './summaryLines.ts'

export interface DailyTile { key: string; label: string; /** 이 값의 날 (자료마다 나오는 날이 다름) */ day: string | null; value: number | null; prev: number | null; bars: { d: string; v: number | null }[]; note?: string }
export interface DailyInput {
  posts: PostPerf[]
  traffic: TrafficRow[]
  ads: { date: string; platform: string; campaign: string; cost: number | null }[]
  /** 못 불러왔으면 null (0건과 구분) */
  inquiries: { site: string; kind: string | null; submitted_at: string | null }[] | null
}

const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
const kst = (at: string) => new Date(Date.parse(at) + 9 * 3600_000).toISOString().slice(0, 10)
const PLATFORM: Record<string, string> = { Google: '구글', Meta: '메타', Naver: '네이버' }

/** 그날 하루에 늘어난 조회. 전날 값이 없는 예전 게시물은 하루치를 알 수 없어 뺌. 전날 잰 것이 하나도 없으면 null */
export function viewsGained(posts: PostPerf[], media: PostPerf['media'], day: string): number | null {
  const mine = posts.filter(p => p.media === media), at = (p: PostPerf, d: string) => p.days.find(x => x.d === d)?.views ?? null
  if (!mine.some(p => at(p, shift(day, -1)) != null)) return null
  let sum = 0, seen = false
  for (const p of mine) {
    const now = at(p, day), before = at(p, shift(day, -1)) ?? (p.published_at && kst(p.published_at) === day ? 0 : null)
    if (now == null || before == null) continue
    sum += Math.max(0, now - before)
    seen = true
  }
  return seen ? sum : null
}

/** lag = 늦게 나오는 자료를 며칠 앞까지 찾아볼지 (구글 검색은 이틀쯤 늦음) */
function tile(key: string, label: string, base: string, at: (d: string) => number | null, lag = 0): DailyTile {
  let day: string | null = null
  for (let n = 0; n <= lag && !day; n++) if (at(shift(base, -n)) != null) day = shift(base, -n)
  const end = day ?? base
  return { key, label, day, value: day ? at(day) : null, prev: day ? at(shift(day, -1)) : null, bars: Array.from({ length: 7 }, (_, i) => { const d = shift(end, i - 6); return { d, v: at(d) } }) }
}

export function dailyTiles(reportDay: string, x: DailyInput): { company: AdCompany; tiles: DailyTile[] }[] {
  const base = shift(reportDay, -1)
  const total = (source: TrafficSource, metric: string) => (d: string) => x.traffic.find(r => r.source === source && r.dim === 'total' && r.day === d)?.metrics[metric] ?? null
  const inquiry = (site: string) => (d: string) => x.inquiries && x.inquiries.filter(q => q.site === site && q.kind === '문의' && q.submitted_at && kst(q.submitted_at) === d).length
  const ad = (company: AdCompany): DailyTile => {
    const rows = x.ads.filter(r => r.cost != null && adCompany(r.campaign) === company)
    const t = tile('ad', '광고비', base, d => { const day = rows.filter(r => r.date === d); return day.length ? day.reduce((n, r) => n + r.cost!, 0) : null })
    // 어느 매체 값까지 들어왔는지 — 빠진 매체가 있으면 합계가 작아 보이므로 늘 함께 적음
    const got = [...new Set(rows.filter(r => r.date === t.day).map(r => PLATFORM[r.platform] ?? r.platform))]
    return got.length ? { ...t, note: `${got.join(', ')} 값` } : t
  }
  return [
    { company: '더위클리', tiles: [
      tile('instagram', '인스타 늘어난 조회', base, d => viewsGained(x.posts, 'instagram', d)),
      tile('youtube', '유튜브 늘어난 조회', base, d => viewsGained(x.posts, 'youtube', d)),
      tile('visitors', '홈페이지 방문자', base, total('ga4', 'visitors'), 2),
      tile('search', '구글 검색 클릭', base, total('gsc', 'clicks'), 4),
      ad('더위클리'),
      tile('inquiry', '홈페이지 문의', base, inquiry('TW')),
    ] },
    { company: '아트리어', tiles: [
      tile('search', '구글 검색 클릭', base, total('gsc_art', 'clicks'), 4),
      ad('아트리어'),
      tile('inquiry', '홈페이지 문의', base, inquiry('AR')),
    ] },
  ]
}

/** 보고 글의 첫 문장만. 나머지는 '자세히'에서 */
export const firstSentence = (text: string) => sentences(text.trim())[0] ?? ''

/** 예전 광고 점검 요약에서 계정 번호 · 메일 주소 · 작업 메모가 든 줄을 뺌 (화면에서만, 저장된 글은 그대로) */
export function publicSummary(text: string): string {
  const hidden = /\d{9,}|\d{3}-\d{3}-\d{4}|[\w.+-]+@[\w-]+\.\w|사용자 지시|^\s*접속\s*[:：]/
  return text.split('\n').flatMap(line => (hidden.test(line) ? sentences(line).filter(s => !hidden.test(s)) : [line])).join('\n').trim()
}
