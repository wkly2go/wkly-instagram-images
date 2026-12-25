// 대시보드의 유입 · 검색 숫자 (2026-12-25 대표 '모든 포탈에 유입량을 포함한 분석데이타를 일일보고해' · '한페이지에서 모두 파악 가능하도록 대시보드 형태로') — 계산만
//  표 traffic_metrics 는 매일 09:25 에 서버(traffic-sync)가 쌓는다. 자료마다 나오는 날이 달라(검색은 이틀쯤 늦음) 늘 그 값의 날짜를 함께 돌려준다.
import { adCompany, type AdCompany } from './adWorkspace.ts'

export type TrafficSource = 'home' | 'ga4' | 'gsc' | 'ga4_art' | 'gsc_art' | 'bing' | 'meta_ad' | 'youtube'
export interface TrafficRow { day: string; source: TrafficSource; dim: string; name: string; metrics: Record<string, number | null> }
export interface TrafficLine { name: string; value: number | null; up: number | null; week: number }

const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
const pick = (list: TrafficRow[], source: TrafficSource, dim: string) => list.filter(x => x.source === source && x.dim === dim)
const lastDay = (rows: TrafficRow[]) => rows.reduce((m, x) => (x.day > m ? x.day : m), '')

/** 이름마다 마지막 날 값 · 바로 앞날과의 차이 · 7일 합. 많은 것부터 */
export function trafficLines(list: TrafficRow[], source: TrafficSource, dim: string, key: string, limit = 8): { day: string; lines: TrafficLine[] } {
  const rows = pick(list, source, dim), day = lastDay(rows)
  if (!day) return { day, lines: [] }
  const from = shift(day, -6), before = shift(day, -1), names = new Map<string, TrafficLine & { prev: number | null }>()
  for (const x of rows) {
    const v = x.metrics[key]
    if (x.day < from || v == null) continue
    const line = names.get(x.name) ?? { name: x.name, value: null, up: null, week: 0, prev: null }
    line.week += v
    if (x.day === day) line.value = v
    if (x.day === before) line.prev = v
    names.set(x.name, line)
  }
  const lines = [...names.values()].map(({ prev, ...x }) => ({ ...x, up: x.value != null && prev != null ? x.value - prev : null }))
  return { day, lines: lines.sort((a, b) => b.week - a.week || a.name.localeCompare(b.name, 'ko')).slice(0, limit) }
}

/** 한 자료의 전체 숫자: 마지막 날과 그 앞날 */
export function trafficTotal(list: TrafficRow[], source: TrafficSource): { day: string; now: Record<string, number | null>; before: Record<string, number | null> | null } | null {
  const rows = pick(list, source, 'total'), day = lastDay(rows)
  if (!day) return null
  return { day, now: rows.find(x => x.day === day)!.metrics, before: rows.find(x => x.day === shift(day, -1))?.metrics ?? null }
}

/** 광고: 회사 · 매체마다 마지막으로 받은 날의 값과 그날까지 7일 합. 두 회사의 값은 더하지 않음 */
export function adLines(rows: { date: string; platform: string; campaign: string; cost: number | null; clicks: number | null }[]) {
  const out = new Map<string, { company: AdCompany; platform: string; day: string; cost: number; clicks: number; weekCost: number; weekClicks: number }>()
  const key = (r: { platform: string; campaign: string }) => `${adCompany(r.campaign)}|${r.platform}`
  for (const r of rows) if (r.date > (out.get(key(r))?.day ?? '')) out.set(key(r), { company: adCompany(r.campaign), platform: r.platform, day: r.date, cost: 0, clicks: 0, weekCost: 0, weekClicks: 0 })
  for (const r of rows) {
    const a = out.get(key(r))!
    if (r.date === a.day) { a.cost += r.cost ?? 0; a.clicks += r.clicks ?? 0 }
    if (r.date >= shift(a.day, -6)) { a.weekCost += r.cost ?? 0; a.weekClicks += r.clicks ?? 0 }
  }
  return [...out.values()].sort((a, b) => b.weekCost - a.weekCost)
}
