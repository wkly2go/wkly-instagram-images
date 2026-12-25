// 구글 애즈 스크립트가 시트에 적은 하루 · 캠페인별 수치를 ad_daily 줄로 (순수 계산 · 시험 tests/ad-google-report.test.mjs)
export interface AdRow { date: string; platform: 'Google'; campaign: string; impressions: number; clicks: number; cost: number; conversions: number; note: string; updated_at: string }
/** 이 이름표로 화면이 회사를 나눔 (src/lib/adWorkspace.ts adCompany) */
export const LABEL = '[아트리어] '
/** 더위클리 계정 — 여기에 잘못 붙이면 더위클리 비용이 아트리어로 들어가니 거절 */
export const WKLY = '8200017292'

/** 계정 번호가 없거나 더위클리 것이면 null */
export function accountOf(raw: unknown): string | null {
  const id = String(raw ?? '').replace(/-/g, '')
  return /^\d{10}$/.test(id) && id !== WKLY ? id : null
}
/** 꼴이 하나라도 틀리면 null (반만 저장하지 않음). 같은 이름 캠페인이 둘이면 합침 */
export function rowsOf(raw: unknown, today: string, at: string): AdRow[] | null {
  if (!Array.isArray(raw) || raw.length > 5000) return null
  const out = new Map<string, AdRow>()
  for (const r of raw as Record<string, unknown>[]) {
    if (!r || typeof r.name !== 'string' || !r.name.trim() || !/^\d{1,20}$/.test(String(r.id)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.date)) || String(r.date) > today) return null
    const [imp, clk, cost, conv] = ['impressions', 'clicks', 'cost', 'conversions'].map(k => (typeof r[k] === 'number' ? r[k] as number : NaN))
    if ([imp, clk, cost, conv].some(n => !Number.isFinite(n) || n < 0)) return null
    const campaign = LABEL + r.name.trim().slice(0, 280), key = `${r.date}|${campaign}`
    const x = out.get(key) ?? { date: String(r.date), platform: 'Google' as const, campaign, impressions: 0, clicks: 0, cost: 0, conversions: 0, note: `google:${r.id} · 아트리어 계정 · 자동 받기`, updated_at: at }
    x.impressions += Math.round(imp); x.clicks += Math.round(clk); x.cost += Math.round(cost); x.conversions += conv
    out.set(key, x)
  }
  return [...out.values()]
}
/** 시트(TSV)를 풀기. 첫 줄 = 표식 · 계정 · 적은 때 · 줄 수. 줄 수가 모자라면(쓰는 중) null */
export function sheetOf(tsv: string): { account: string; at: string; days: Record<string, unknown>[] } | null {
  const [head, ...lines] = tsv.replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.split('\t'))
  const n = Number(head[3])
  if (head[0] !== 'wkly-ads-1' || !/^\d+$/.test(head[3] ?? '') || Number.isNaN(Date.parse(head[2])) || lines.length < n) return null
  const num = (v?: string) => (v?.trim() ? Number(v) : NaN)
  return { account: head[1], at: new Date(head[2]).toISOString(), days: lines.slice(0, n).map(([date, id, name, i, c, cost, conv]) => ({ date, id, name, impressions: num(i), clicks: num(c), cost: num(cost), conversions: num(conv) })) }
}
