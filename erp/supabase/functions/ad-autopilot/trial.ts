// 승인된 광고 집행안의 총액 · 하루 한도 지키기 (2026-12-25 대표 '한달 광고비 200만원으로 완전 자동화로 광고를 집행해봐')
// 순수 함수만 — 서버 함수(index.ts)와 시험(tests/ad-trial.test.ts)이 그대로 씀.
// 원칙: ① 못 받은 숫자는 0 이 아니라 '그 매체 몫을 다 쓴 것'으로 셈 ② 다시 켜는 것은 하루 한도 · 숫자 누락으로 멈춘 것뿐 ③ 켜는 시간은 8시~22시

/** amount 와 total 은 부가세 포함(카드로 나가는 돈 · 12/25 10:19 대표 '카드로 결제하니깐 부가세 포함으로 계획'). 매체가 알려 주는 비용은 부가세 전이라 여기서 1.1 로 나눠 견줌 */
export interface TrialMedia { name: string; amount: number }
export interface TrialPlan { id: string; total: number; start_on: string; end_on: string; media: TrialMedia[]
  /** ChatGPT 에 실제로 맡긴 돈 · 부가세 전(가입이 안 되면 0). 없으면 집행안의 금액 */
  chatgpt?: number | null
  /** 광고를 내지 않는 날 (공휴일) */
  off_days?: string[] }
/** 승인한 집행안보다 좁은 범위 (app_settings 'ad_trial_limits' · 2026-12-25 대표가 고친 기획서 전체 승인). 총액과 기간은 줄이기만 하고, 매체 몫은 총액 안에서 옮기기만 함 */
export interface TrialLimits { plan_id?: string; total?: number; start_on?: string; end_on?: string; off_days?: string[]; drop?: string[]
  /** 총액은 그대로 두고 매체 사이에서 옮긴 돈(부가세 포함) — 대표가 금액을 보고 승인한 것만 */
  move?: { from: string; to: string; amount: number }[] }
/** 승인된 옮기기: 준 매체에서 뺀 만큼만 받는 매체에 더함. 이름이 없거나 가진 돈보다 많으면 옮기지 않음(총액이 늘지 않게) */
function moved(media: TrialMedia[], moves: TrialLimits['move']): TrialMedia[] {
  const out = media.map(m => ({ ...m }))
  for (const { from, to, amount } of moves ?? []) {
    const a = out.find(m => m.name === from), b = out.find(m => m.name === to), n = Math.round(Number(amount))
    if (!a || !b || a === b || !(n > 0) || n > a.amount) continue
    a.amount -= n; b.amount += n
  }
  return out
}
const DAY = /^\d{4}-\d{2}-\d{2}$/
export function narrowPlan(p: TrialPlan, l: TrialLimits | null | undefined): TrialPlan {
  if (!l || l.plan_id !== p.id) return p
  return {
    ...p,
    total: Number(l.total) > 0 ? Math.min(p.total, Number(l.total)) : p.total,
    start_on: DAY.test(l.start_on ?? '') && l.start_on! > p.start_on ? l.start_on! : p.start_on,
    end_on: DAY.test(l.end_on ?? '') && l.end_on! < p.end_on ? l.end_on! : p.end_on,
    media: moved((p.media ?? []).filter(m => !(l.drop ?? []).includes(m.name)), l.move),
    off_days: (l.off_days ?? []).filter(d => DAY.test(d)),
  }
}
export type TrialPlatform = 'meta' | 'naver' | 'google'
/** 기간 안에서 쓴 돈. ok_at = 마지막으로 제대로 받은 때 */
export interface PlatformSpend { spent: number; today: number; ok_at: string | null }
export type StopReason = '총액' | '하루' | '누락' | '멈춤' | '휴일'
export interface Verdict { stop: boolean; reason: StopReason | null; resume: boolean; freeze: boolean; spent: number; cap: number; note: string }

/** 끄는 데 걸리는 틈(한 시간에 한 번 점검 · 구글 비용은 늦게 들어옴)에 쓸 돈을 남겨 둠 */
export const MARGIN = 30_000
/** 하루 한도 130,000(부가세 포함)의 부가세 전 금액 */
export const DAY_CAP = 118_000
/** 서버가 비용을 받지 못하는 매체(ChatGPT)가 하루에 쓰는 돈 */
const CHATGPT_DAY = 25_000
const STALE_MS = 3 * 3600_000
const MISSING_MS = 24 * 3600_000

const has = (re: RegExp) => (m: TrialMedia) => re.test(m.name)
/** 매체별 금액의 합 (부가세 전) */
const sum = (m: TrialMedia[]) => Math.floor(m.reduce((n, x) => n + Math.max(0, Math.round(Number(x.amount) || 0)), 0) / 1.1 + 1e-6)
const RE = { google: /구글|google/i, meta: /메타|meta|인스타/i, naver: /네이버|naver/i, chatgpt: /chat\s*gpt|챗/i }
export const mediaOf = (p: TrialPlan, k: keyof typeof RE) => (k === 'chatgpt' && p.chatgpt != null ? p.chatgpt : sum((p.media ?? []).filter(has(RE[k]))))

/** 광고비 상한(부가세 전): 부가세 10% 가 붙어도 승인한 총액을 넘지 않게. 매체별 금액의 합이 더 작으면 그 합 */
export function adCap(p: TrialPlan): number {
  const net = Math.floor(p.total / 1.1 / 10_000) * 10_000
  const m = sum(p.media ?? [])
  return m > 0 ? Math.min(net, m) : net
}
export function daysLeft(p: TrialPlan, today: string): number {
  return Math.max(0, Math.round((Date.parse(p.end_on) - Date.parse(today < p.start_on ? p.start_on : today)) / 86400_000) + 1)
}
/** 오늘부터 끝까지 실제로 나가는 날 (요일 1 = 월 … 7 = 일 · 쉬는 날은 뺌) */
export function runDays(p: TrialPlan, today: string, days: number[]): number {
  let n = 0
  for (let t = Date.parse(today < p.start_on ? p.start_on : today); t <= Date.parse(p.end_on); t += 86400_000) {
    const d = new Date(t)
    if (days.includes(d.getUTCDay() || 7) && !p.off_days?.includes(d.toISOString().slice(0, 10))) n++
  }
  return n
}
const age = (at: string | null, now: number) => (at ? now - Date.parse(at) : Infinity)

/** 지금 멈출지 · 다시 켜도 되는지 · 예산을 늘리지 말아야 하는지. use = 이 안에서 서버가 비용을 받아야 하는 매체 */
export function judgeTrial(p: TrialPlan, seen: Partial<Record<TrialPlatform, PlatformSpend>>, use: TrialPlatform[], since: string, now: Date): Verdict {
  const cap = adCap(p), t = now.getTime()
  const chatgpt = mediaOf(p, 'chatgpt')
  let spent = chatgpt, today = 0, freeze = false, missing = false
  for (const k of use) {
    const s = seen[k]
    const stale = age(s?.ok_at ?? null, t) > STALE_MS
    // 숫자가 늦으면 그 매체 몫을 다 쓴 것으로 (이미 더 썼으면 그 값)
    spent += stale ? Math.max(s?.spent ?? 0, mediaOf(p, k)) : s!.spent
    if (stale) freeze = true; else today += s!.today
    // 몫이 없는 매체(네이버)는 못 받아도 다른 광고를 끄지 않음 — 마지막 값으로 셈
    if (mediaOf(p, k) > 0 && age(s?.ok_at ?? since, t) > MISSING_MS) missing = true
  }
  const dayCap = DAY_CAP - (chatgpt ? CHATGPT_DAY : 0)
  const out = (reason: StopReason | null, note: string): Verdict => {
    const hour = new Date(t + 9 * 3600_000).getUTCHours()
    return { stop: !!reason, reason, resume: !reason && !freeze && hour >= 8 && hour < 22, freeze: freeze || !!reason, spent, cap, note }
  }
  if (spent >= cap - MARGIN) return out(freeze ? '누락' : '총액', freeze ? '광고비 숫자가 늦어 다 쓴 것으로 셈하니 상한에 닿습니다.' : '쓴 광고비가 승인한 총액에 거의 닿았습니다.')
  if (p.off_days?.includes(new Date(t + 9 * 3600_000).toISOString().slice(0, 10))) return out('휴일', '오늘은 광고를 쉬는 날입니다. 다음 날 다시 켭니다.')
  if (today >= dayCap) return out('하루', '오늘 쓴 광고비가 하루 한도에 닿았습니다. 내일 아침에 다시 켭니다.')
  if (missing) return out('누락', '광고비 숫자를 하루 넘게 받지 못했습니다. 숫자가 돌아오면 다시 켭니다.')
  return out(null, '')
}
/** 다시 켤 수 있는 이유인지: 하루 한도로 멈춘 것은 날짜가 바뀐 뒤에만 */
export const resumable = (reason: string, pausedDay: string, today: string) => reason === '누락' || (reason === '하루' && pausedDay < today)

/** 매일 판단(rules.ts)에 넘길 한도: 메타 · 네이버가 쓸 수 있는 몫 = 상한 − 구글 − ChatGPT. 월 한도 자리에 기간 한도를 넣음 */
export function trialLimits(p: TrialPlan, google: PlatformSpend | undefined): { monthly_cap: number; daily_cap: number } {
  const g = Math.max(mediaOf(p, 'google'), google?.spent ?? 0), c = mediaOf(p, 'chatgpt')
  const days = Math.max(1, daysLeft(p, p.start_on))
  return { monthly_cap: Math.max(1, adCap(p) - MARGIN - g - c), daily_cap: Math.max(1, DAY_CAP - (c ? CHATGPT_DAY : 0) - Math.ceil(mediaOf(p, 'google') / days)) }
}

export interface GoogleDay { date: string; id: string; name: string; impressions: number; clicks: number; cost: number; conversions: number }
/** 구글 애즈 스크립트가 적은 줄: 꼴이 틀린 줄이 하나라도 있으면 전부 거절(일부만 세면 실제보다 적어짐) */
export function googleDays(raw: unknown): GoogleDay[] | null {
  if (!Array.isArray(raw) || raw.length > 5000) return null
  const out: GoogleDay[] = []
  for (const r of raw as Record<string, unknown>[]) {
    const n = (k: string) => Number(r?.[k])
    if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.date)) || !/^\d{1,20}$/.test(String(r.id)) || typeof r.name !== 'string') return null
    if (['impressions', 'clicks', 'cost', 'conversions'].some(k => !Number.isFinite(n(k)) || n(k) < 0)) return null
    out.push({ date: String(r.date), id: String(r.id), name: r.name.slice(0, 300), impressions: Math.round(n('impressions')), clicks: Math.round(n('clicks')), cost: Math.round(n('cost')), conversions: n('conversions') })
  }
  return out
}
/** 숫자를 기다리기 시작하는 때: 집행을 시작하는 날 0시(한국)보다 이르지 않게 */
export const startedAt = (p: TrialPlan, at: string) => { const first = new Date(Date.parse(`${p.start_on}T00:00:00+09:00`)).toISOString(); return at > first ? at : first }
