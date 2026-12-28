// 네이버 검색광고 API (2026-11-21 · 광고 자동 운영 4단계)
// 서명: X-Signature = base64(HMAC-SHA256(비밀키, `${timestamp}.${METHOD}.${경로}`)) · 머리말 X-Timestamp · X-API-KEY(엑세스라이선스) · X-Customer(고객 번호)
// 읽기: 캠페인 목록 /ncc/campaigns · 일별 수치 /stats (노출 impCnt · 클릭 clkCnt · 비용 salesAmt · 전환 ccnt = 문의로 셈)
// 쓰기: 캠페인 멈춤 · 켜기 PUT /ncc/campaigns/{id}?fields=userLock · 하루 예산 PUT ...?fields=budget · 집행안 광고 만들기 POST(늘 꺼 둔 채)
// 순수 함수(서명 · 변환)는 시험 tests/ad-autopilot.test.ts 가 확인. 읽기는 2026-12-25 실제 계정으로 확인, 쓰기는 아직.
import type { InsightDay, MetaCampaign } from './rules.ts'

export const NAVER_BASE = 'https://api.searchad.naver.com'

export async function naverSignature(timestamp: string, method: string, uri: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${method.toUpperCase()}.${uri}`))
  let bin = ''
  for (const b of new Uint8Array(sig)) bin += String.fromCharCode(b)
  return btoa(bin)
}

export interface NaverCampaignRaw { nccCampaignId: string; name: string; userLock?: boolean; status?: string; dailyBudget?: number; useDailyBudget?: boolean; campaignTp?: string }
export interface NaverStatRow { id?: string; dateStart?: string; date?: string; impCnt?: number | string; clkCnt?: number | string; salesAmt?: number | string; ccnt?: number | string }

/** 네이버 캠페인 → 규칙이 읽는 꼴 (사용자가 끈 것 · 삭제 · 일시 중지는 ACTIVE 가 아님 · 예산 미사용이면 하루 예산 없음) */
export function naverCampaign(c: NaverCampaignRaw): MetaCampaign {
  const off = c.userLock === true || /DELETED|PAUSED|STOPPED|LOCKED/i.test(c.status ?? '')
  return { id: c.nccCampaignId, name: c.name, status: off ? 'PAUSED' : 'ACTIVE', daily_budget: c.useDailyBudget && c.dailyBudget ? Math.round(c.dailyBudget) : null }
}

/** /stats 일별 줄 → 규칙이 읽는 일별 수치 (날짜 칸 이름이 dateStart · date 어느 쪽이든) */
export function naverDays(rows: NaverStatRow[], names: Map<string, string>): InsightDay[] {
  const out: InsightDay[] = []
  for (const r of rows) {
    const date = (r.dateStart ?? r.date ?? '').slice(0, 10)
    if (!r.id || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    out.push({ date, campaign_id: r.id, campaign_name: names.get(r.id) ?? r.id, impressions: Number(r.impCnt ?? 0) || 0, clicks: Number(r.clkCnt ?? 0) || 0, spend: Math.round(Number(r.salesAmt ?? 0) || 0), leads: Number(r.ccnt ?? 0) || 0 })
  }
  return out
}

export interface NaverGroupRaw { userLock?: boolean; status?: string; dailyBudget?: number; useDailyBudget?: boolean }
const gone = (x: { userLock?: boolean; status?: string }) => x.userLock === true || /DELETED/i.test(x.status ?? '')
/** 하루 한도에 셀 캠페인: 사람이 끄지 않은 것 모두 (오늘 예산을 다 써 잠시 멈춘 것도 내일 다시 나가므로 셈) */
export const naverCounts = (c: NaverCampaignRaw) => !gone(c)
/** 캠페인 하나의 하루치. 캠페인에 하루 예산이 없으면 켜진 광고그룹의 합, 하나라도 예산이 없으면 null(끝을 모름) */
export function naverDaily(c: NaverCampaignRaw, groups: NaverGroupRaw[]): number | null {
  if (c.useDailyBudget && c.dailyBudget) return Math.round(c.dailyBudget)
  const on = groups.filter(g => !gone(g))
  if (on.some(g => !g.useDailyBudget || !g.dailyBudget)) return null
  return on.reduce((n, g) => n + Math.round(g.dailyBudget!), 0)
}
/** 기간을 7일씩 나눔 — /stats 가 긴 기간을 거절해도 받을 수 있게 */
export function weeks(since: string, until: string): { since: string; until: string }[] {
  const out: { since: string; until: string }[] = []
  const day = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
  for (let a = since; a <= until; a = day(a, 7)) { const b = day(a, 6); out.push({ since: a, until: b < until ? b : until }) }
  return out
}

export class NaverError extends Error {
  status: number
  constructor(msg: string, status = 502) { super(msg); this.status = status }
}

export interface NaverCode { dictionaryCode: string; name?: string; value?: string; delFlag?: boolean }
export interface NaverCriterion extends NaverCode { enable?: boolean; negative?: boolean }
/** 매체 타기팅: 네이버 검색 화면만 */
export const NAVER_SEARCH_ONLY = { type: 2, search: ['naver'], contents: [], black: { media: [], mediaGroup: [] }, white: { media: null, mediaGroup: null } }

export function naverClient(apiKey: string, secret: string, customer: string) {
  const call = async <T>(method: 'GET' | 'PUT' | 'POST', path: string, query: Record<string, string> = {}, body?: unknown): Promise<T> => {
    const ts = String(Date.now())
    const sig = await naverSignature(ts, method, path, secret)
    const qs = new URLSearchParams(query).toString()
    const r = await fetch(`${NAVER_BASE}${path}${qs ? `?${qs}` : ''}`, {
      method,
      headers: { 'X-Timestamp': ts, 'X-API-KEY': apiKey, 'X-Customer': customer, 'X-Signature': sig, 'Content-Type': 'application/json; charset=UTF-8' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await r.text()
    let j: unknown = null
    try { j = text ? JSON.parse(text) : null } catch { /* 글 그대로 */ }
    if (!r.ok) {
      const m = (j as { title?: string; detail?: string; message?: string } | null)
      const msg = m?.detail ?? m?.title ?? m?.message ?? text.slice(0, 200)
      if (r.status === 401 || r.status === 403) throw new NaverError(`네이버 열쇠 · 고객 번호가 맞지 않습니다: ${msg}`, 401)
      if (r.status === 429) throw new NaverError(`네이버 요청 한도에 걸렸습니다: ${msg}`, 429)
      throw new NaverError(`네이버 응답 오류 (${r.status}): ${msg}`)
    }
    return j as T
  }
  return {
    campaigns: () => call<NaverCampaignRaw[]>('GET', '/ncc/campaigns'),
    campaign: (id: string) => call<NaverCampaignRaw>('GET', `/ncc/campaigns/${id}`),
    groups: (id: string) => call<NaverGroupRaw[]>('GET', '/ncc/adgroups', { nccCampaignId: id }),
    /** 일별 수치. 날짜별로 나눠 받기(timeIncrement=1)는 캠페인 하나씩만 됨 — ids 로 묶으면 네이버가 400 '지원하지 않는 기능'(2026-12-25 실제 계정 확인). 답에 캠페인 번호가 없어 붙여 돌려줌 */
    async stats(ids: string[], since: string, until: string): Promise<NaverStatRow[]> {
      const out: NaverStatRow[] = []
      for (const id of ids) for (const w of weeks(since, until)) {
        const r = await call<{ data?: NaverStatRow[] }>('GET', '/stats', {
          id, fields: JSON.stringify(['impCnt', 'clkCnt', 'salesAmt', 'ccnt']), timeRange: JSON.stringify(w), timeIncrement: '1',
        })
        out.push(...(r?.data ?? []).map(x => ({ ...x, id })))
      }
      return out
    },
    /** 기간 합계 비용 (이번 달 쓴 돈) */
    async spend(ids: string[], since: string, until: string): Promise<number> {
      let sum = 0
      for (const w of weeks(since, until)) for (let i = 0; i < ids.length; i += 100) {
        const r = await call<{ data?: NaverStatRow[] }>('GET', '/stats', { ids: ids.slice(i, i + 100).join(','), fields: JSON.stringify(['salesAmt']), timeRange: JSON.stringify(w) })
        for (const row of r?.data ?? []) sum += Number(row.salesAmt ?? 0) || 0
      }
      return Math.round(sum)
    },
    pause: (id: string) => call('PUT', `/ncc/campaigns/${id}`, { fields: 'userLock' }, { nccCampaignId: id, userLock: true }),
    /** 켜기: 승인된 집행안의 광고(planAds.ts)와, 하루 한도로 멈춘 것을 다시 켤 때만 (trial.ts) */
    resume: (id: string) => call('PUT', `/ncc/campaigns/${id}`, { fields: 'userLock' }, { nccCampaignId: id, userLock: false }),
    channels: () => call<Record<string, unknown>[]>('GET', '/ncc/channels'),
    /** 만들기는 집행안의 광고만 · 캠페인은 늘 꺼 둔 채(userLock)로 */
    addCampaign: (b: Record<string, unknown>) => call<NaverCampaignRaw>('POST', '/ncc/campaigns', {}, { ...b, customerId: Number(customer), campaignTp: 'WEB_SITE', userLock: true }),
    addGroup: (b: Record<string, unknown>) => call<{ nccAdgroupId: string } & Record<string, unknown>>('POST', '/ncc/adgroups', {}, { ...b, customerId: Number(customer) }),
    /** 노출 매체를 네이버 검색으로만 (블로그 · 카페 같은 콘텐츠 매체와 제휴 사이트는 뺌) */
    async searchOnly(group: string): Promise<void> {
      const t = (await call<{ nccTargetId: string; ownerId: string; targetTp: string }[]>('GET', '/ncc/targets', { ownerId: group })).find(x => x.targetTp === 'MEDIA_TARGET')
      if (!t) throw new NaverError('광고그룹의 노출 매체 설정을 찾지 못했습니다.')
      await call('PUT', `/ncc/targets/${t.nccTargetId}`, {}, { nccTargetId: t.nccTargetId, ownerId: group, targetTp: t.targetTp, target: NAVER_SEARCH_ONLY })
    },
    /** 요일 · 시간 코드 목록 (SD) */
    hourCodes: () => call<NaverCode[]>('GET', '/ncc/criterion-dictionary/SD'),
    schedule: async (group: string) => ((await call<NaverCriterion[]>('GET', `/ncc/criterion/${group}`, { type: 'SD' })) ?? []).filter(c => c.enable !== false && !c.delFlag),
    /** 광고그룹이 나가는 요일 · 시간. 보내지 않은 시간은 네이버가 '사용 안 함'으로 바꿈. 넣은 뒤 다시 읽어 맞는지 확인 */
    async setHours(group: string, codes: string[]): Promise<void> {
      await call('PUT', `/ncc/criterion/${group}/SD`, {}, codes.map(dictionaryCode => ({ customerId: Number(customer), ownerId: group, type: 'SD', dictionaryCode, enable: true, negative: false, bidWeight: 100 })))
      const got = (await this.schedule(group)).map(c => c.dictionaryCode).sort().join()
      if (got !== [...codes].sort().join()) throw new NaverError('네이버에 넣은 요일과 시간이 다르게 저장됐습니다.')
    },
    /** 소재 하나 끄기 (지우지 않음) */
    pauseAd: (id: string) => call('PUT', `/ncc/ads/${id}`, { fields: 'userLock' }, { nccAdId: id, userLock: true }),
    /** 네이버가 검색어를 받지 않고도 200 을 줄 수 있어, 번호가 돌아온 것만 들어간 것으로 봄 */
    async addKeywords(group: string, list: string[]): Promise<void> {
      const r = await call<{ nccKeywordId?: string }[]>('POST', '/ncc/keywords', { nccAdgroupId: group }, list.map(keyword => ({ nccAdgroupId: group, keyword, useGroupBidAmt: true })))
      const ok = Array.isArray(r) ? r.filter(k => k?.nccKeywordId).length : 0
      if (ok !== list.length) throw new NaverError(`네이버 검색어 ${list.length}개 가운데 ${ok}개만 들어갔습니다.`)
    },
    addAd: (group: string, ad: Record<string, unknown>) => call<{ nccAdId: string }>('POST', '/ncc/ads', {}, { nccAdgroupId: group, customerId: Number(customer), type: 'TEXT_45', ad }),
    setBudget: (id: string, budget: number) => call('PUT', `/ncc/campaigns/${id}`, { fields: 'budget' }, { nccCampaignId: id, dailyBudget: budget, useDailyBudget: true }),
  }
}
