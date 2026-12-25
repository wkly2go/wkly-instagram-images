// A/B 테스트 계산 (2026-12-25 대표 '광고 기획 제작 집행 배포 관리 테스트 분석 보고 … 모두 관장하게 만들어')
//  숫자는 이미 모으는 것(post_metrics · ad_daily)에서만 읽음. 결과는 사람이 정하고, 광고를 켜거나 돈을 바꾸지 않음
import type { PostMedia } from './contentReview'
import type { PerfDay, PostPerf } from './contentPerf'
import type { AdDaily } from './types'

export type AbKind = '게시물' | '광고'
export type AbMetric = '조회' | '저장률' | '공유율' | '시청 시간' | '클릭률' | '클릭당 비용'
export type AbWinner = 'A' | 'B' | '차이 없음'
export interface AbSide { label: string; refs: string[] }
export interface AbDraft { title: string; what: string; kind: AbKind; metric: AbMetric; a: AbSide; b: AbSide; start_on: string; end_on: string }
export interface AbTest extends AbDraft { id: string; status: '진행' | '끝' | '그만둠'; winner: AbWinner | null; learned: string; decided_at: string | null; decider: { name: string } | null }

export const AB_METRICS: Record<AbKind, AbMetric[]> = { 게시물: ['조회', '저장률', '공유율', '시청 시간'], 광고: ['클릭률', '클릭당 비용'] }
export const AB_REFS_MAX = 10
/** 결과를 말할 수 있는 최소 자료와 차이. 광고 기준은 대표가 승인한 집행안(검색 80번 · 메타 300번 · 30%)과 같음 */
export const AB_MIN = { posts: 3, search: 80, meta: 300, diff: 30 } as const

const DAY = 86400_000
export const adRef = (r: Pick<AdDaily, 'platform' | 'campaign'>) => `${r.platform}|${r.campaign}`
export const adRefName = (ref: string) => ref.slice(ref.indexOf('|') + 1)
const mid = (list: number[]) => { const s = [...list].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null }

const ages = (p: PostPerf) => (p.published_at ? p.days.map(d => ({ d, age: (Date.parse(d.at) - Date.parse(p.published_at!)) / DAY })).filter(x => x.age >= 0) : [])
function valueOf(d: PerfDay, metric: AbMetric): number | null {
  if (metric === '조회') return d.views
  if (metric === '시청 시간') return d.watch
  const n = metric === '저장률' ? d.saves : d.shares
  return n == null || !d.views ? null : (n / d.views) * 100
}

export interface AbScore { value: number | null; count: number }
export interface AbResult { a: AbScore; b: AbScore; /** 이긴 쪽이 몇 % 나은지 */ diff: number | null; lead: 'A' | 'B' | null; enough: boolean; note: string }

const compare = (a: AbScore, b: AbScore, lower: boolean): Pick<AbResult, 'diff' | 'lead'> => {
  if (a.value == null || b.value == null || a.value === b.value) return { diff: a.value != null && a.value === b.value ? 0 : null, lead: null }
  const lead = (a.value > b.value) !== lower ? 'A' : 'B', hi = Math.max(a.value, b.value), lo = Math.min(a.value, b.value)
  return { lead, diff: lo > 0 ? Math.round((hi / lo - 1) * 100) : null }
}

/** 게시물: 올린 지 같은 시간이 지났을 때의 값끼리(먼저 올린 글이 저절로 이기지 않게), 여러 편이면 가운데 값 */
function postResult(t: AbDraft, perf: PostPerf[]): AbResult {
  const pick = (s: AbSide) => s.refs.flatMap(r => perf.find(p => p.ref === r) ?? [])
  const A = pick(t.a), B = pick(t.b), usable = (p: PostPerf) => ages(p).filter(x => valueOf(x.d, t.metric) != null)
  const last = [...A, ...B].flatMap(p => { const u = usable(p); return u.length ? [Math.max(...u.map(x => x.age))] : [] })
  const at = last.length ? Math.min(...last) : null
  const score = (list: PostPerf[]): AbScore => {
    if (at == null) return { value: null, count: 0 }
    const got = list.flatMap(p => {
      const near = usable(p).sort((x, y) => Math.abs(x.age - at) - Math.abs(y.age - at))[0]
      return near && Math.abs(near.age - at) <= Math.max(0.5, at * 0.15) ? [valueOf(near.d, t.metric)!] : []
    })
    return { value: mid(got), count: got.length }
  }
  const a = score(A), b = score(B), c = compare(a, b, false)
  const enough = a.count >= AB_MIN.posts && b.count >= AB_MIN.posts
  const when = at == null ? '' : at < 1 ? '올린 지 하루가 안 된 때' : `올린 지 ${Math.round(at)}일째`
  const note = a.value == null || b.value == null ? '같은 날수로 견줄 숫자가 아직 없습니다.'
    : enough ? `${when}의 가운데 값끼리 견줬습니다.` : `${when}의 값입니다. 안마다 ${AB_MIN.posts}편이 모여야 결과로 봅니다.`
  return { a, b, ...c, enough, note }
}

/** 광고: 시험 기간 안의 노출 · 클릭 · 광고비 합 */
function adResult(t: AbDraft, daily: AdDaily[]): AbResult {
  const score = (s: AbSide): AbScore => {
    const rows = daily.filter(r => r.date >= t.start_on && r.date <= t.end_on && s.refs.includes(adRef(r)))
    const sum = (k: 'impressions' | 'clicks' | 'cost') => rows.reduce((n, r) => n + (r[k] ?? 0), 0), clicks = sum('clicks')
    // 광고비를 못 받은 날이 있으면 클릭당 비용을 싸게 셈하게 되므로 값을 내지 않음
    if (t.metric === '클릭당 비용') return { value: clicks && rows.every(r => r.cost != null) ? sum('cost') / clicks : null, count: clicks }
    return { value: sum('impressions') ? (clicks / sum('impressions')) * 100 : null, count: clicks }
  }
  const a = score(t.a), b = score(t.b), need = [...t.a.refs, ...t.b.refs].some(r => r.startsWith('Meta|')) ? AB_MIN.meta : AB_MIN.search
  const enough = a.value != null && b.value != null && a.count >= need && b.count >= need
  return { a, b, ...compare(a, b, t.metric === '클릭당 비용'), enough, note: enough ? '시험 기간의 합으로 견줬습니다.' : `안마다 클릭 ${need}번이 쌓여야 결과로 봅니다.` }
}
export const abResult = (t: AbDraft, perf: PostPerf[], daily: AdDaily[]) => (t.kind === '게시물' ? postResult(t, perf) : adResult(t, daily))

/** 지금 말할 수 있는 결과. 자료가 모자라면 앞선 쪽도 결과로 말하지 않음 */
export function abVerdict(r: AbResult): { winner: AbWinner | null; text: string } {
  if (!r.enough) return { winner: null, text: '아직 모으는 중' }
  if (r.lead && (r.diff == null || r.diff >= AB_MIN.diff)) return { winner: r.lead, text: `${r.lead}안이 ${r.diff == null ? '앞섭니다' : `${r.diff}% 낫습니다`}` }
  return { winner: '차이 없음', text: '차이가 작습니다' }
}
export function abValue(metric: AbMetric, v: number | null): string {
  if (v == null) return '확인 안 됨'
  if (metric === '조회' || metric === '클릭당 비용') return Math.round(v).toLocaleString('ko-KR')
  return metric === '시청 시간' ? `${v.toFixed(1)}초` : `${v.toFixed(2)}%`
}
/** 저장 전에 막을 것 (서버도 같은 기준) */
export function abProblem(t: AbDraft): string | null {
  if (!t.title.trim()) return '시험 이름을 적어 주세요.'
  if (!t.a.label.trim() || !t.b.label.trim()) return 'A안과 B안이 무엇인지 적어 주세요.'
  if (!t.a.refs.length || !t.b.refs.length) return `A안과 B안에 ${t.kind === '광고' ? '캠페인' : '게시물'}을 하나 넘게 골라 주세요.`
  if (t.a.refs.some(r => t.b.refs.includes(r))) return '같은 것을 두 안에 함께 넣을 수 없습니다.'
  if (!t.start_on || !t.end_on || t.end_on < t.start_on) return '시작하는 날과 끝나는 날을 확인해 주세요.'
  return null
}
/** 다음 기획과 문구 요청에 함께 넣는, 사람이 결과를 정한 시험에서 배운 것 */
export const lessonsOf = (tests: AbTest[]) => tests.filter(t => t.status === '끝' && t.learned.trim()).slice(0, 8).map(t => t.learned.trim())
export const mediaOfRef = (ref: string) => ref.split(':')[0] as PostMedia
