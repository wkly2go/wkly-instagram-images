import { AdTeamPlan } from '../AdTeamPlan'
import { AdAutopilot } from '../AdAutopilot'
import { MarketingFlow } from '../MarketingFlow'
import { AdCompetitors } from '../AdCompetitors'
import { PostBoard } from '../PostBoard'
import { AdPlanCard } from '../AdPlanCard'
import { AdBatchCard } from './AdBatchCard'
import { AbTests } from './AbTests'
import { STAGE_TABS, stageOfTab, stagePath, type AdsStage, type AdsTab } from '../../lib/adsMoved'
import { Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, BarChart3, ChevronDown, ExternalLink, Loader2, RefreshCw, Search, TriangleAlert } from 'lucide-react'
import { useApp, useAsync } from '../../lib/app'
import { addDays, dateTimeLabel, manwon, shortDate, toDateKey, todayKey } from '../../lib/date'
import { Link, useRouter, withQuery } from '../../lib/router'
import { AD_PLATFORMS, type AdCampaign, type AdCreative, type AdDaily, type AdPlatform, type AdReport, type AdReportKind, type SeoCheck } from '../../lib/types'
import { Badge, Chip, Empty, SectionHead, ViewTabs } from '../ui'
import { ReportBody } from '../Reports'
import { CompareBars, DayChart, Spark, type Series } from '../AdCharts'
import { SeoPanel } from '../SeoPanel'
import { SearchIndex } from '../SearchIndex'
import { AD_COMPANIES, adCompany, adFreshness, campaignLabel, reportCompany, adPeriod, inquiryTotals, parseAdRange, resultLabel, selectAdRows, splitStatus, type AdCompany, type AdRange } from '../../lib/adWorkspace'
import './AdsWork.css'
import { SummaryLines } from '../SummaryLines'
import { adShifts, type AdShift } from '../../lib/adShift'

const Plan = lazy(() => import('../MarketingDesk').then(m => ({ default: m.MarketingDesk })))

// 매체 색 (2026-12-26 대표 '그래프 색으로 표시해'): 그래프 · 범례의 점에만 쓰고 글자 · 버튼은 먹색 그대로. 값은 AdsWork.css 의 --ch-*
const P_COLOR: Record<AdPlatform, string> = { Google: 'var(--ch-google)', Meta: 'var(--ch-meta)', Naver: 'var(--ch-naver)', ChatGPT: 'var(--ch-chatgpt)', 기타: 'var(--ch-etc)' }
/** 제목 속 날짜(12-21)가 줄 끝에서 끊기지 않게 */
const keepDate = (t: string) => t.replace(/(\d)-(?=\d)/g, '$1\u2011')
const won = (n: number) => Math.round(n).toLocaleString('ko-KR') // 금액은 숫자와 콤마만
const num = (n: number) => Math.round(n).toLocaleString('ko-KR')
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(2)}%` : '–')
const shortNum = (n: number) => (n >= 10000 ? `${(n / 10000).toFixed(n >= 100000 ? 0 : 1)}만` : num(n))

type Tab = AdsTab
const NUMBER_TABS: Tab[] = ['summary', 'platform', 'charts', 'daily-table']
type Period = ReturnType<typeof adPeriod>

type MetricKey = 'cost' | 'impressions' | 'clicks' | 'ctr' | 'cpc' | 'conversions' | 'cpl'
const METRICS: { key: MetricKey; label: string; mode: 'stack' | 'line'; format: (n: number) => string }[] = [
  { key: 'cost', label: '광고비', mode: 'stack', format: manwon },
  { key: 'impressions', label: '노출', mode: 'stack', format: shortNum },
  { key: 'clicks', label: '클릭', mode: 'stack', format: shortNum },
  { key: 'ctr', label: '클릭률(CTR)', mode: 'line', format: n => `${n.toFixed(2)}%` },
  { key: 'cpc', label: '클릭당 비용(CPC)', mode: 'line', format: manwon },
  { key: 'conversions', label: '전환 · 문의', mode: 'stack', format: num },
  { key: 'cpl', label: '건당 비용', mode: 'line', format: manwon },
]

interface Agg {
  cost: number
  imp: number
  clk: number
  conv: number
}
const agg = (list: AdDaily[]): Agg => list.reduce((a, r) => ({ cost: a.cost + (r.cost ?? 0), imp: a.imp + (r.impressions ?? 0), clk: a.clk + (r.clicks ?? 0), conv: a.conv + Number(r.conversions ?? 0) }), { cost: 0, imp: 0, clk: 0, conv: 0 })
const metricOf = (a: Agg, k: MetricKey): number | null =>
  k === 'cost' ? a.cost : k === 'impressions' ? a.imp : k === 'clicks' ? a.clk : k === 'conversions' ? a.conv : k === 'ctr' ? (a.imp ? (a.clk / a.imp) * 100 : null) : k === 'cpl' ? (a.conv ? a.cost / a.conv : null) : a.clk ? a.cost / a.clk : null

/** 제작실의 대시보드 · 광고 · 리서치 단계 안쪽 (2026-12-25 예전 광고·콘텐츠 화면을 옮김). 기간 · 매체 고르기는 주소에 남는다 */
export default function AdsWork({ stage, boost }: { stage: AdsStage; boost: ReactNode }) {
  const { query, path, navigate } = useRouter()
  const workspaceRef = useRef<HTMLDivElement>(null)
  const tabs = STAGE_TABS[stage]
  const tab = (tabs.find(([k]) => k === query.get('tab')) ?? tabs[0])[0]
  const setTab = (t: Tab) => {
    if (t === tab) return
    const keep = ['period', 'platform', 'company'].flatMap(k => (query.get(k) ? [`&${k}=${encodeURIComponent(query.get(k)!)}`] : [])).join('')
    navigate(stagePath(t) + (stageOfTab(t) === 'board' ? keep : ''))
  }
  const range = parseAdRange(query.get('period'))
  const platform = AD_PLATFORMS.find(p => p === query.get('platform')) ?? null
  const company = AD_COMPANIES.find(c => c === query.get('company')) ?? null
  const setCompany = (c: AdCompany | null) => navigate(withQuery(path, query, { company: c }))
  const setRange = (r: AdRange) => navigate(withQuery(path, query, { period: r === 14 ? null : String(r) }))
  const setPlatform = (p: AdPlatform | null) => navigate(withQuery(path, query, { platform: p }))
  const period = adPeriod(todayKey(), range)
  useEffect(() => {
    workspaceRef.current?.closest('.main')?.scrollTo({ top: 0 })
  }, [tab])
  return (
    <div className={`ads-workspace${tab === 'posts' ? ' is-board' : ''}`} ref={workspaceRef}>
      <ViewTabs label="자세히 보기" active={tab} onPick={setTab} items={tabs.map(([key, label]) => ({ key, label }))} />
      {/* 집행안 승인과 멈추기는 광고 단계에서도 늘 맨 위에 (대시보드는 PostBoard 가 보임) */}
      {stage === 'ads' && <><div className="pb"><AdPlanCard /></div><AdBatchCard /></>}
      <section className="ads-content" aria-label={tabs.find(([k]) => k === tab)![1]}>
        {tab === 'posts' ? <PostBoard /> : tab === 'boost' ? boost : tab === 'tests' ? <AbTests /> : tab === 'autopilot' ? <AdAutopilot /> : tab === 'flow' ? <MarketingFlow /> : tab === 'team' ? <AdTeamPlan /> : tab === 'plan' ? <Suspense fallback={<Empty>불러오는 중</Empty>}><div className="is-preparing"><Plan key={query.get('plan') ?? 'default'} initialCampaignId={query.get('plan') ?? undefined} /></div></Suspense>
          : NUMBER_TABS.includes(tab) ? <NumbersWorkspace tab={tab} range={range} platform={platform} company={company} period={period} setRange={setRange} setPlatform={setPlatform} setCompany={setCompany} goTab={setTab} />
          : tab === 'seo' ? <><SearchIndex /><SearchWorkspace /></>
          : <>{tab === 'competitors' && <AdCompetitors />}<ReportWorkspace key={tab} kind={tab === 'competitors' ? '경쟁사 분석' : tab === 'overseas' ? '해외 사례' : '일일 보고'} /></>}
      </section>
    </div>
  )
}

function LoadState({ error, retry }: { error?: string | null; retry?: () => void }) {
  return <div className={`ads-load-state${error ? ' error' : ''}`} role={error ? 'alert' : 'status'}>
    {error ? <TriangleAlert size={22} /> : <Loader2 size={22} className="ads-spin" />}
    <div><strong>{error ? '자료를 불러오지 못했습니다' : '자료를 불러오는 중입니다'}</strong><p>{error ? '연결 상태를 확인하고 다시 불러와 주세요.' : '잠시만 기다려 주세요.'}</p></div>
    {error && retry && <button type="button" className="btn" onClick={retry}><RefreshCw size={14} /> 다시 불러오기</button>}
  </div>
}

function NumbersWorkspace({ tab, range, platform, company, period, setRange, setPlatform, setCompany, goTab }: { tab: Tab; range: AdRange; platform: AdPlatform | null; company: AdCompany | null; period: Period; setRange: (r: AdRange) => void; setPlatform: (p: AdPlatform | null) => void; setCompany: (c: AdCompany | null) => void; goTab: (t: Tab) => void }) {
  const { api, version } = useApp()
  const { from, to, previousFrom, days } = period
  const [metric, setMetric] = useState<MetricKey>('cost')
  // 기간이 같으면 다시 읽는 동안에도 지금 화면을 그대로 둠 — 예전엔 다른 곳 저장(version)마다 그래프가 통째로 다시 그려져
  // 펼친 '모든 지표 한눈에' 가 닫히고 고른 지표가 처음으로 돌아갔음 (2026-12-16 점검)
  const requestKey = `${previousFrom}:${to}`
  const { data: all, loading, error, reload } = useAsync(async () => {
    const [rows, campaigns, last] = await Promise.all([api.listAdDaily(previousFrom, to), api.listAdCampaigns(), api.lastAdDailyDate().catch(() => null)])
    return { rows, campaigns, last, requestKey }
  }, [requestKey, version], { rows: [] as AdDaily[], campaigns: [] as AdCampaign[], last: null as string | null, requestKey: '' })
  // 회사마다 가장 최근 일일 보고 하나씩 (2026-12-26)
  const reports = useAsync(() => tab === 'summary' ? api.listAdReports() : Promise.resolve([] as AdReport[]), [tab === 'summary', version], [] as AdReport[])
  const shown = company ? [company] : AD_COMPANIES
  const mine = (x: { campaign: string }) => !company || adCompany(x.campaign) === company
  const data = { ...all, rows: all.rows.filter(mine), campaigns: all.campaigns.filter(mine) }
  const current = data.requestKey === requestKey
  const rows = current ? selectAdRows(data.rows, from, to, platform) : []
  const prev = current ? selectAdRows(data.rows, previousFrom, addDays(from, -1), platform) : []
  const platforms = AD_PLATFORMS.filter(pl => (!platform || pl === platform) && (data.rows.some(r => r.platform === pl) || data.campaigns.some(c => c.platform === pl)))
  const lastUpdate = current ? data.rows.reduce<string | null>((a, r) => (!a || r.updated_at > a ? r.updated_at : a), null) : null
  const coveredDays = new Set(rows.map(r => r.date)).size
  const fresh = adFreshness(current ? data.last : null, todayKey())
  return <>
    <div className="ads-filters">
      <div className="ads-period"><span className="ads-filter-label">조회 기간</span><div className="ads-segment" role="group" aria-label="조회 기간">{([7, 14, 30, 'month'] as AdRange[]).map(r => <button key={r} type="button" aria-pressed={range === r} className={range === r ? 'active' : ''} onClick={() => setRange(r)}>{r === 'month' ? '이번 달' : `${r}일`}</button>)}</div></div>
      <label className="ads-channel"><span className="ads-filter-label">회사</span><select aria-label="성과 조회 회사" value={company ?? ''} onChange={e => setCompany((e.target.value || null) as AdCompany | null)}><option value="">두 회사</option>{AD_COMPANIES.map(c => <option key={c}>{c}</option>)}</select></label>
      <label className="ads-channel"><span className="ads-filter-label">매체</span><select aria-label="성과 조회 매체" value={platform ?? ''} onChange={e => setPlatform((e.target.value || null) as AdPlatform | null)}><option value="">전체 매체</option>{AD_PLATFORMS.map(pl => <option key={pl}>{pl}</option>)}</select></label>
      <div className="ads-date-range"><strong>{days.length ? `${shortDate(from)} – ${shortDate(to)}` : '이번 달 집계 전'}</strong><span>어제까지 · 한국 시간</span></div>
      <button type="button" className="btn ads-refresh" onClick={reload} disabled={loading} aria-label="광고 성과 새로 불러오기"><RefreshCw size={14} className={loading ? 'ads-spin' : ''} /> 새로고침</button>
    </div>
    {error && !loading ? <LoadState error={error} retry={reload} /> : !current ? <LoadState /> : <>
      <div className="ads-data-meta"><span>{lastUpdate ? `최근 읽은 기록 갱신 ${dateTimeLabel(lastUpdate)}` : '조회 범위에 갱신 기록이 없습니다'}</span>{rows.length > 0 && <span>{days.length}일 중 {coveredDays}일 기록 · 합계는 수집된 기록 기준</span>}</div>
      {fresh.state === 'stale' && <div className="ads-inline-status ads-stale" role="status"><TriangleAlert size={15} /><span className="grow">마지막 광고 기록은 <strong>{shortDate(fresh.last)}</strong>입니다. 그 뒤 {fresh.gapDays}일 동안 받은 수치가 없습니다. 자동 운영에서 매체 연결을 확인하거나, 광고 운영팀에서 매체 수치 파일을 올려 주세요.</span><button type="button" className="link-btn" onClick={() => goTab('autopilot')}>자동 운영 연결 확인</button><button type="button" className="link-btn" onClick={() => goTab('team')}>수치 파일 올리기</button></div>}
      {rows.length === 0 ? <>
        <div className="ads-empty"><BarChart3 size={30} /><h2>{days.length ? '선택한 기간에 광고 기록이 없습니다' : '이번 달의 일별 집계가 아직 없습니다'}</h2><p>{days.length ? '광고비와 성과를 확인할 기록이 없습니다. 기간 또는 매체를 바꿔 확인해 주세요.' : '최근 7일을 선택하면 지난달 말의 기록을 확인할 수 있습니다.'}</p><div className="ads-empty-actions">{range !== 30 && <button type="button" className="btn" onClick={() => setRange(days.length ? 30 : 7)}>{days.length ? '최근 30일 보기' : '최근 7일 보기'}</button>}{platform && <button type="button" className="btn" onClick={() => setPlatform(null)}>전체 매체 보기</button>}<Link className="btn primary" to={stagePath('plan')}>광고 기획하기 <ArrowRight size={14} /></Link></div></div>
        {tab === 'summary' && <div className="ads-pair" data-n={shown.length}>{shown.map(co => <section key={co} className="ads-co" aria-label={co}><h3 className="ads-co-h">{co}</h3><LatestReport company={co} state={reports} /></section>)}</div>}
        {tab === 'summary' && <Flags campaigns={data.campaigns.filter(c => !platform || c.platform === platform)} />}
        {tab === 'platform' && platforms.length > 0 && <PlatformReport rows={rows} days={days} platforms={platforms} campaigns={data.campaigns} />}
      </> : <>
        {tab === 'charts' && <div className="chips">{METRICS.map(x => <Chip key={x.key} active={metric === x.key} onClick={() => setMetric(x.key)}>{x.label}</Chip>)}</div>}
        {/* 두 회사의 수치는 합치지 않고 회사마다 따로 (2026-12-26 대표 '아트리어와 더위클리 구분해') */}
        {/* 두 회사를 고르면 왼쪽 더위클리 · 오른쪽 아트리어, 같은 항목은 같은 높이에 (2026-12-26 대표 '좌우에서 볼 수 있도록') */}
        <div className="ads-pair" data-n={shown.length}>
        {shown.map(co => {
          const own = <T extends { campaign: string }>(list: T[]) => list.filter(x => adCompany(x.campaign) === co).map(x => ({ ...x, campaign: campaignLabel(x.campaign) }))
          const g = { rows: own(rows), prev: own(prev), campaigns: own(data.campaigns) }
          const pls = platforms.filter(pl => g.rows.some(r => r.platform === pl) || g.campaigns.some(c => c.platform === pl))
          return <section key={co} className="ads-co" aria-label={co}>
            <h3 className="ads-co-h">{co}{g.rows.length > 0 && <span>광고비 {won(agg(g.rows).cost)} · 클릭 {num(agg(g.rows).clk)}</span>}</h3>
            {tab === 'summary' && <LatestReport company={co} state={reports} />}
            {g.rows.length === 0 ? <p className="ads-help">이 기간에 {co} 광고 기록이 없습니다.</p>
              : tab === 'summary' ? <Summary rows={g.rows} prev={g.prev} days={days} platforms={pls} campaigns={g.campaigns} goTab={goTab} />
              : tab === 'platform' ? <PlatformReport rows={g.rows} days={days} platforms={pls} campaigns={g.campaigns} />
              : tab === 'charts' ? <Charts rows={g.rows} days={days} platforms={pls} campaigns={g.campaigns} metric={metric} setMetric={setMetric} />
              : <DailyTable rows={g.rows} days={days} platforms={pls} />}
          </section>
        })}
        </div>
      </>}
    </>}
  </>
}

function LatestReport({ company, state }: { company: AdCompany; state: { data: AdReport[]; loading: boolean; error?: string | null; reload: () => void } }) {
  const { navigate } = useRouter()
  const { data, loading, error, reload } = state
  const latest = data.filter(r => r.kind === '일일 보고' && reportCompany(r.title) === company).sort((a, b) => b.report_date.localeCompare(a.report_date))[0]
  if (loading && !latest) return <span className="t-cap" role="status">최근 일일 보고 확인 중…</span>
  if (error) return <div className="ads-inline-status" role="status">일일 보고를 불러오지 못했습니다. <button type="button" className="link-btn" onClick={reload}>다시 불러오기</button></div>
  if (!latest) return <p className="ads-help">{company} 일일 보고가 아직 없습니다.</p>
  return <button type="button" className="ad-report-card" onClick={() => navigate(`${stagePath('daily')}&report=${latest.id}`)}><span className="row"><Badge tone="acid">최근 일일 보고</Badge><span className="t-bodyb grow">{keepDate(latest.title)}</span><span className="t-meta">{shortDate(latest.report_date)}</span><ArrowRight size={15} /></span>{latest.summary && <SummaryLines text={latest.summary} max={3} fold={false} />}</button>
}

function ReportWorkspace({ kind }: { kind: AdReportKind }) {
  const { api, version } = useApp()
  const reports = useAsync(() => api.listAdReports(), [kind, version], [] as AdReport[])
  const creatives = useAsync(() => kind === '일일 보고' ? Promise.resolve([] as AdCreative[]) : api.listAdCreatives(), [kind, version], [] as AdCreative[])
  return <><div className="ads-report-top"><SectionHead title={kind} /><button type="button" className="btn" disabled={reports.loading || creatives.loading} onClick={() => { reports.reload(); creatives.reload() }}><RefreshCw size={14} /> 새로고침</button></div>{reports.loading ? <LoadState /> : reports.error ? <LoadState error={reports.error} retry={reports.reload} /> : <Analysis kind={kind} reports={reports.data} creatives={creatives.data.filter(c => c.side === (kind === '해외 사례' ? '해외' : '경쟁사'))} rows={[]} />}{creatives.error && !creatives.loading && <div className="ads-inline-status" role="status">참고 소재를 불러오지 못했습니다. <button type="button" className="link-btn" onClick={creatives.reload}>다시 불러오기</button></div>}</>
}

function SearchWorkspace() {
  const { api, version } = useApp()
  const { data, loading, error, reload } = useAsync(() => api.listSeoChecks(), [version], [] as SeoCheck[])
  return loading ? <LoadState /> : error ? <LoadState error={error} retry={reload} /> : <SeoPanel checks={data} />
}

// ---------------------------------------------------------------------

function Kpis({ rows, prev, days }: { rows: AdDaily[]; prev: AdDaily[]; days: string[] }) {
  const t = agg(rows)
  const p = agg(prev)
  const recordedDays = new Set(rows.map(r => r.date)).size
  const inq = inquiryTotals(rows)
  const delta = (a: number, b: number) => (b ? `${a >= b ? '▲' : '▼'} ${Math.abs(((a - b) / b) * 100).toFixed(0)}%` : '')
  return (
    <><div className="kpis kpis-4">
      <div className="kpi">
        <span className="t-cap">광고비</span>
        <span className="v">{won(t.cost)}</span>
        <span className="sub">
          기록된 {recordedDays}일 평균 {won(t.cost / Math.max(1, recordedDays))}
        </span>
      </div>
      <div className="kpi">
        <span className="t-cap">노출</span>
        <span className="v">{num(t.imp)}</span>
        <span className="sub">{prev.length ? `이전 기간 대비 ${delta(t.imp, p.imp) || '비교값 없음'}` : '이전 기간 기록 없음'}</span>
      </div>
      <div className="kpi">
        <span className="t-cap">클릭 · CTR</span>
        <span className="v">{num(t.clk)}</span>
        <span className="sub">
          CTR {pct(t.clk, t.imp)} {delta(t.clk, p.clk)}
        </span>
      </div>
      <div className="kpi">
        <span className="t-cap">클릭당 비용</span>
        <span className="v">{t.clk ? won(t.cost / t.clk) : '–'}</span>
        <span className="sub">{inq.inquiries ? `문의 ${num(inq.inquiries)}건 · 문의당 ${won(inq.costPer!)}` : '문의 기록 없음'}{inq.googleConversions ? ` · Google\u00a0전환\u00a0${num(inq.googleConversions)}` : ''}</span>
      </div>
    </div><span className="t-cap ads-comparison-note">{days.length}일 집계 · 비교는 직전 동일 기간의 수집 기록 기준</span></>
  )
}

function seriesFor(rows: AdDaily[], days: string[], platforms: AdPlatform[], k: MetricKey): Series[] {
  return platforms.map(pl => ({
    key: pl,
    label: pl,
    color: P_COLOR[pl],
    values: days.map(d => {
      const list = rows.filter(r => r.platform === pl && r.date === d)
      if (!list.length) return null
      return metricOf(agg(list), k)
    }),
  }))
}

function Legend({ platforms }: { platforms: AdPlatform[] }) {
  return (
    <div className="legend">
      {platforms.map(pl => (
        <span key={pl}>
          <i style={{ background: P_COLOR[pl] }} />
          {pl}
        </span>
      ))}
    </div>
  )
}

function Flags({ campaigns }: { campaigns: AdCampaign[] }) {
  const flags = campaigns.filter(c => c.flags)
  if (!flags.length) return null
  return (
    <details className="ads-attention">
      <summary><TriangleAlert size={17} /><strong>확인이 필요한 캠페인</strong><span className="ads-count">{flags.length}</span><span className="ads-details-hint">내용 보기</span><ChevronDown size={16} className="ads-details-chevron" /></summary>
      <div className="ads-attention-list">
      {flags.map(c => (
        <div key={`${c.platform}${c.campaign}`}><strong>{c.platform} · {c.campaign}</strong><span>{c.flags}</span></div>
      ))}
      </div>
    </details>
  )
}

/** 최근 3일이 앞 7일보다 40% 넘게 움직인 캠페인 (2026-12-22 · 화면을 열 때 계산 · 알림 없음) */
function Shifts({ rows }: { rows: AdDaily[] }) {
  const list = adShifts(rows)
  if (!list.length) return null
  const fmt = (m: AdShift['metric'], v: number) => (m === 'CTR' ? `${v.toFixed(2)}%` : manwon(Math.round(v)))
  return (
    <details className="ads-attention">
      <summary><TriangleAlert size={17} /><strong>최근 3일 크게 달라진 캠페인</strong><span className="ads-count">{list.length}</span><span className="ads-details-hint">앞 7일과 비교</span><ChevronDown size={16} className="ads-details-chevron" /></summary>
      <div className="ads-attention-list">
        {list.map(x => (
          <div key={`${x.platform}${x.campaign}${x.metric}`}>
            <strong>{x.platform} · {x.campaign}</strong>
            <span className={x.bad ? 't-red' : undefined}>
              {x.metric === 'CTR' ? '클릭률' : '클릭당 비용'} {fmt(x.metric, x.before)} → {fmt(x.metric, x.now)} ({x.change > 0 ? '▲' : '▼'}{Math.round(Math.abs(x.change) * 100)}%){x.bad ? ' · 확인 필요' : ''}
            </span>
          </div>
        ))}
      </div>
    </details>
  )
}

function Summary({ rows, prev, days, platforms, campaigns, goTab }: { rows: AdDaily[]; prev: AdDaily[]; days: string[]; platforms: AdPlatform[]; campaigns: AdCampaign[]; goTab: (t: Tab) => void }) {
  return (
    <>
      <div className="ads-slot"><Kpis rows={rows} prev={prev} days={days} /></div>
      <div className="ads-slot"><Flags campaigns={campaigns.filter(c => platforms.includes(c.platform))} />
      <Shifts rows={[...prev, ...rows].filter(r => platforms.includes(r.platform))} /></div>
      <div className="ads-slot"><SectionHead title="매체별 한눈에" right={<button type="button" className="link-btn" onClick={() => goTab('platform')}>매체별 보고서 →</button>} />
      <PlatformCards rows={rows} days={days} platforms={platforms} campaigns={campaigns} /></div>
      <div className="ads-slot"><SectionHead title="일별 광고비" right={<button type="button" className="link-btn" onClick={() => goTab('charts')}>모든 그래프 →</button>} />
      <DayChart days={days} series={seriesFor(rows, days, platforms, 'cost')} mode="stack" format={METRICS[0].format} label="일별 광고비" />
      <Legend platforms={platforms} /></div>
    </>
  )
}

function PlatformCards({ rows, days, platforms, campaigns }: { rows: AdDaily[]; days: string[]; platforms: AdPlatform[]; campaigns: AdCampaign[] }) {
  const total = agg(rows).cost
  return (
    <div className="ad-pcards">
      {platforms.map(pl => {
        const list = rows.filter(r => r.platform === pl)
        const a = agg(list)
        const camps = campaigns.filter(c => c.platform === pl)
        const budget = camps.reduce((n, c) => n + (c.daily_budget ?? 0), 0)
        return (
          <div key={pl} className="ad-pcard" style={{ borderTopColor: P_COLOR[pl] }}>
            <div className="row">
              <span className="t-bodyb grow">{pl}</span>
              {camps.some(c => c.flags) && <Badge tone="red">확인 필요</Badge>}
            </div>
            {list.length === 0 ? (
              <span className="t-cap">선택 기간의 기록 없음{camps[0]?.status ? ` · ${splitStatus(camps[0].status).state} (${shortDate(toDateKey(new Date(camps[0].checked_at)))} 확인)` : ''}</span>
            ) : (
              <>
                <span className="v">{won(a.cost)}</span>
                <span className="t-cap">
                  전체의 {total ? Math.round((a.cost / total) * 100) : 0}% · 일 예산 {budget ? won(budget) : '–'}
                </span>
                <Spark values={days.map(d => agg(list.filter(r => r.date === d)).cost)} color={P_COLOR[pl]} />
                <div className="ad-pstats">
                  <span>
                    노출 <b>{num(a.imp)}</b>
                  </span>
                  <span>
                    클릭 <b>{num(a.clk)}</b>
                  </span>
                  <span>
                    CTR <b>{pct(a.clk, a.imp)}</b>
                  </span>
                  <span>
                    CPC <b>{a.clk ? won(a.cost / a.clk) : '–'}</b>
                  </span>
                </div>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** 캠페인 상태 — 짧은 상태만 배지로, 설명은 줄이 바뀌는 글로 (한 줄 배지에 다 넣으면 옆 칸을 덮음) */
function CampStatus({ status, checkedAt }: { status?: string | null; checkedAt?: string | null }) {
  if (!status) return <>–</>
  const { state, note } = splitStatus(status)
  return <span className="ads-camp-st"><Badge tone={/중|활성|게재|운영|ON/i.test(status) && !/준비|대기/.test(status) ? 'acid' : 'gray'}>{state}</Badge>{note && <span>{note}</span>}{checkedAt && <span className="ads-camp-at">{shortDate(toDateKey(new Date(checkedAt)))} 확인</span>}</span>
}

function PlatformReport({ rows, days, platforms, campaigns }: { rows: AdDaily[]; days: string[]; platforms: AdPlatform[]; campaigns: AdCampaign[] }) {
  return (
    <>
      <PlatformCards rows={rows} days={days} platforms={platforms} campaigns={campaigns} />
      <div className="ads-slot">
      {platforms.map(pl => {
        const list = rows.filter(r => r.platform === pl)
        const names = [...new Set([...list.map(r => r.campaign), ...campaigns.filter(c => c.platform === pl).map(c => c.campaign)])]
        return (
          <section key={pl} className="col gap-6 ad-psection">
            <SectionHead title={`${pl} 보고서`} count={names.length} />
            <div className="table-wrap">
              <table className="table ads-camp">
                <thead>
                  <tr>
                    <th>캠페인</th>
                    <th>상태</th>
                    <th className="num">일 예산</th>
                    <th className="num">광고비</th>
                    <th className="num">노출</th>
                    <th className="num">클릭</th>
                    <th className="num">CTR</th>
                    <th className="num">CPC</th>
                    <th className="num">{resultLabel(pl)}</th>
                    <th className="num">{resultLabel(pl)}당 비용</th>
                    <th>추세</th>
                  </tr>
                </thead>
                <tbody>
                  {names.map(n => {
                    const c = campaigns.find(x => x.platform === pl && x.campaign === n)
                    const cl = list.filter(r => r.campaign === n)
                    const a = agg(cl)
                    return (
                      <tr key={n}>
                        <td title={c?.full_name ?? undefined}>
                          {n}
                          {c?.flags && (
                            <span className="t-red" title={c.flags}>
                              {' '}
                              ⚠
                            </span>
                          )}
                        </td>
                        <td><CampStatus status={c?.status} checkedAt={c?.checked_at} /></td>
                        <td className="num">{c?.daily_budget ? won(c.daily_budget) : '–'}</td>
                        <td className="num">{cl.length ? won(a.cost) : '–'}</td>
                        <td className="num">{cl.length ? num(a.imp) : '–'}</td>
                        <td className="num">{cl.length ? num(a.clk) : '–'}</td>
                        <td className="num">{pct(a.clk, a.imp)}</td>
                        <td className="num">{a.clk ? won(a.cost / a.clk) : '–'}</td>
                        <td className="num">{cl.some(r => r.conversions != null) ? num(a.conv) : '–'}</td>
                        <td className="num">{a.conv ? won(a.cost / a.conv) : '–'}</td>
                        <td>{cl.length ? <Spark values={days.map(d => cl.find(r => r.date === d)?.cost ?? 0)} color={P_COLOR[pl]} /> : <span className="t-meta">기록 없음</span>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <Flags campaigns={campaigns.filter(c => c.platform === pl)} />
          </section>
        )
      })}
      <span className="t-cap">숫자는 각 광고 관리자에서 전날 기준으로 읽은 값입니다(원, VAT 별도). Google 전환은 페이지 조회가 포함되어 실제보다 많을 수 있습니다. Meta · Naver 의 문의는 자동 운영이 받은 문의(리드) 건수입니다.</span>
      </div>
    </>
  )
}

function Charts({ rows, days, platforms, campaigns, metric, setMetric }: { rows: AdDaily[]; days: string[]; platforms: AdPlatform[]; campaigns: AdCampaign[]; metric: MetricKey; setMetric: (k: MetricKey) => void }) {
  const m = METRICS.find(x => x.key === metric)!
  const byCampaign = useMemo(() => {
    const keys = [...new Set(rows.map(r => `${r.platform}|${r.campaign}`))]
    return keys
      .map(k => {
        const [pl, c] = k.split('|') as [AdPlatform, string]
        const v = metricOf(agg(rows.filter(r => r.platform === pl && r.campaign === c)), metric)
        return { key: k, label: `${pl} · ${c}`, value: v ?? 0, color: P_COLOR[pl], skip: v == null }
      })
      .filter(r => !r.skip)
      .sort((a, b) => b.value - a.value)
  }, [rows, metric])
  return (
    <>
      <div className="ads-slot"><SectionHead title={`일별 ${m.label} · 매체별`} right={<span className="t-cap">{m.mode === 'stack' ? '막대 = 매체별 누적' : '선 = 매체별'} · 마우스를 올리면 값</span>} />
      <DayChart days={days} series={seriesFor(rows, days, platforms, metric)} mode={m.mode} format={m.format} height={240} label={`일별 ${m.label}`} />
      <Legend platforms={platforms} /></div>
      <div className="ads-slot"><SectionHead title={`캠페인별 ${m.label}`} count={byCampaign.length} />
      {byCampaign.length ? <CompareBars rows={byCampaign} format={m.format} /> : <Empty>이 기간에 값이 없습니다.</Empty>}</div>
      <div className="ads-slot"><details className="ads-disclosure"><summary><strong>모든 지표 한눈에</strong><span>6개 지표</span><ChevronDown size={16} className="ads-details-chevron" /></summary>
      <div className="ad-multiples">
        {METRICS.map(x => (
          <div key={x.key} className="ad-multiple">
            <button type="button" className="t-smallb link-btn" onClick={() => setMetric(x.key)}>
              {x.label}
            </button>
            <DayChart days={days} series={seriesFor(rows, days, platforms, x.key)} mode={x.mode} format={x.format} height={150} label={`일별 ${x.label}`} />
          </div>
        ))}
      </div>
      </details>
      <details className="ads-disclosure"><summary><strong>캠페인별 일별 광고비</strong><span>상세 그래프</span><ChevronDown size={16} className="ads-details-chevron" /></summary>
      <div className="ad-multiples">
        {[...new Set(rows.map(r => `${r.platform}|${r.campaign}`))].map(k => {
          const [pl, c] = k.split('|') as [AdPlatform, string]
          const cl = rows.filter(r => r.platform === pl && r.campaign === c)
          const budget = campaigns.find(x => x.platform === pl && x.campaign === c)?.daily_budget
          return (
            <div key={k} className="ad-multiple">
              <span className="t-smallb">
                {pl} · {c}
                {budget ? <span className="t-meta"> · 일 예산 {won(budget)}</span> : null}
              </span>
              <DayChart days={days} series={[{ key: k, label: c, color: P_COLOR[pl], values: days.map(d => cl.find(r => r.date === d)?.cost ?? null) }]} mode="stack" format={METRICS[0].format} height={130} label={`${pl} ${c} 일별 광고비`} />
            </div>
          )
        })}
      </div>
      </details></div>
    </>
  )
}

function DailyTable({ rows, days, platforms }: { rows: AdDaily[]; days: string[]; platforms: AdPlatform[] }) {
  const list = [...days].reverse().filter(d => rows.some(r => r.date === d))
  return (
    <div className="ads-slot">
      <SectionHead title="일별 요약" count={`${list.length}일`} right={<span className="t-cap">하루 한 줄 · 매체별 광고비</span>} />
      {list.length === 0 ? (
        <Empty>이 기간에 기록이 없습니다.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table table-compact ads-days">
            <thead>
              <tr>
                <th>날짜</th>
                <th className="num">광고비</th>
                {platforms.map(pl => (
                  <th key={pl} className="num pl">
                    <i className="ad-dot" style={{ background: P_COLOR[pl] }} /> {pl}
                  </th>
                ))}
                <th className="num">노출</th>
                <th className="num">클릭</th>
                <th className="num">CTR</th>
                <th className="num">CPC</th>
              </tr>
            </thead>
            <tbody>
              {list.map(d => {
                const dl = rows.filter(r => r.date === d)
                const a = agg(dl)
                return (
                  <tr key={d}>
                    <td>{shortDate(d)}</td>
                    <td className="num">
                      <b>{won(a.cost)}</b>
                    </td>
                    {platforms.map(pl => {
                      const pl2 = dl.filter(r => r.platform === pl)
                      return (
                        <td key={pl} className="num pl">
                          {pl2.length ? won(agg(pl2).cost) : '–'}
                        </td>
                      )
                    })}
                    <td className="num">{num(a.imp)}</td>
                    <td className="num">{num(a.clk)}</td>
                    <td className="num">{pct(a.clk, a.imp)}</td>
                    <td className="num">{a.clk ? won(a.cost / a.clk) : '–'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** 등록된 이미지가 없으면 링크한 페이지의 화면 미리보기를 대신 보여 준다 (무료 미리보기 · 공개 주소만 전달) */
function pagePreview(link: string | null) {
  try {
    const u = new URL(link ?? '')
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    if (u.username || u.password) return null
    return `https://s.wordpress.com/mshots/v1/${encodeURIComponent(u.origin + u.pathname)}?w=480&h=480`
  } catch {
    return null
  }
}
function CreativeThumb({ image, link, alt }: { image: string | null; link: string | null; alt: string }) {
  const sources = [image, pagePreview(link)].filter((v): v is string => !!v)
  const [failed, setFailed] = useState(0)
  // 미리보기는 처음 요청하면 '만드는 중' 그림(400x300)이 먼저 온다 → 잠시 뒤 다시 받는다 (최대 4번)
  const [retry, setRetry] = useState(0)
  const [pending, setPending] = useState(false)
  const timer = useRef<number>()
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const src = sources[failed]
  if (!src) return <span className="t-cap">이미지 없음</span>
  const preview = src !== image
  return (
    <>
      <img
        key={src}
        src={preview && retry ? `${src}&r=${retry}` : src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        className={preview ? 'preview' : undefined}
        hidden={pending}
        onError={() => { setPending(false); setFailed(n => n + 1) }}
        onLoad={e => {
          const making = preview && e.currentTarget.naturalWidth === 400 && e.currentTarget.naturalHeight === 300
          if (!making) return setPending(false)
          if (retry >= 4) return setFailed(n => n + 1)
          setPending(true)
          timer.current = window.setTimeout(() => setRetry(n => n + 1), 6000)
        }}
      />
      {pending && <span className="t-cap">미리보기 만드는 중…</span>}
    </>
  )
}

function Creatives({ list, rows, side }: { list: AdCreative[]; rows: AdDaily[]; side: '우리' | '경쟁사' | '해외' }) {
  const [onlyLive, setOnlyLive] = useState(side === '우리')
  const [camp, setCamp] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const camps = [...new Set(list.map(c => c.campaign || c.brand))]
  const searchText = search.trim().toLocaleLowerCase('ko-KR')
  const shown = list.filter(c => (!onlyLive || !/이전|종료|중지/.test(c.status ?? '')) && (!camp || (c.campaign || c.brand) === camp) && (!searchText || [c.name, c.brand, c.campaign, c.headline, c.body].join(' ').toLocaleLowerCase('ko-KR').includes(searchText)))
  const groups = camps.filter(k => shown.some(c => (c.campaign || c.brand) === k))
  if (!list.length) return <Empty>{side === '우리' ? '아직 등록된 소재가 없습니다.' : '아직 수집된 광고 소재가 없습니다.'}</Empty>
  return (
    <>
      <div className="ads-creative-filters">
        <label className="ads-search"><Search size={16} /><input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="소재명·광고 문구 검색" aria-label={`${side} 소재 검색`} /></label>
        <label className="ads-creative-campaign"><span className="sr-only">캠페인 또는 브랜드</span><select aria-label={`${side} 소재 캠페인`} value={camp ?? ''} onChange={e => setCamp(e.target.value || null)}><option value="">전체 캠페인·브랜드</option>{camps.map(k => <option key={k} value={k}>{k}</option>)}</select></label>
        {side === '우리' && (
          <label className="row t-small" style={{ gap: 4 }}>
            <input type="checkbox" checked={onlyLive} onChange={e => setOnlyLive(e.target.checked)} /> 최신 소재만
          </label>
        )}
        <span className="t-cap">{shown.length}개</span>
      </div>
      {shown.length === 0 && <div className="ads-empty compact"><h2>조건에 맞는 소재가 없습니다</h2><p>검색어나 캠페인, 최신 소재 필터를 바꿔 보세요.</p><button type="button" className="btn" onClick={() => { setSearch(''); setCamp(null); setOnlyLive(false) }}>필터 초기화</button></div>}
      {groups.map(g => {
        const items = shown.filter(c => (c.campaign || c.brand) === g)
        const perf = side === '우리' ? agg(rows.filter(r => r.campaign === g)) : null
        return (
          <section key={g} className="col gap-6">
            <SectionHead title={g} count={items.length} right={perf && perf.imp ? <span className="t-cap">조회 기간 광고비 {won(perf.cost)} · CTR {pct(perf.clk, perf.imp)}</span> : undefined} />
            <div className="ad-creatives">
              {items.map(c => (
                <a key={c.id} className="ad-creative" href={c.link ?? c.image_url ?? undefined} target="_blank" rel="noreferrer" title={c.note ?? c.name}>
                  <span className={`thumb${/스토리|9:16/.test(c.format ?? '') ? ' tall' : /가로/.test(c.format ?? '') ? ' wide' : ''}`}>
                    <CreativeThumb image={c.image_url} link={c.link} alt={c.name} />
                  </span>
                  <span className="row" style={{ gap: 4 }}>
                    {c.platform && <i className="ad-dot" style={{ background: P_COLOR[(c.platform as AdPlatform) in P_COLOR ? (c.platform as AdPlatform) : '기타'] }} />}
                    <span className="t-smallb truncate grow">{side === '우리' ? c.format ?? c.name : c.brand}</span>
                    {c.link && <ExternalLink size={12} />}
                  </span>
                  {c.headline && <span className="t-small">{c.headline}</span>}
                  {c.body && <span className="t-cap clamp-3">{c.body}</span>}
                  <span className="t-meta">
                    {[c.platform, c.status, c.last_seen && `확인 ${shortDate(c.last_seen)}`].filter(Boolean).join(' · ')}
                  </span>
                </a>
              ))}
            </div>
          </section>
        )
      })}
    </>
  )
}

function Analysis({ kind, reports, creatives, rows }: { kind: AdReportKind; reports: AdReport[]; creatives: AdCreative[]; rows: AdDaily[] }) {
  const { query, path, navigate } = useRouter()
  const list = reports.filter(r => r.kind === kind).sort((a, b) => b.report_date.localeCompare(a.report_date))
  // 주소의 id 는 제작실에서 콘텐츠 번호라, 보고서는 report 로 (2026-12-26 — id 를 쓰면 보고서 대신 빈 콘텐츠 화면이 열렸음)
  const open = list.find(r => r.id === query.get('report')) ?? list[0] ?? null
  // 일일 보고는 회사별로 묶음. 두 회사를 함께 적은 예전 것은 따로
  const groups = (kind === '일일 보고' ? [...AD_COMPANIES, null] : [null]).map(co => [co ?? '두 회사 함께', kind === '일일 보고' ? list.filter(r => reportCompany(r.title) === co) : list] as const).filter(([, rs]) => rs.length > 0)
  const selectReport = (id: string) => navigate(withQuery(path, query, { report: id }))
  const intro =
    kind === '일일 보고'
      ? '광고 성과, 개선점, 경쟁사 현황을 날짜별로 확인하세요.'
      : kind === '경쟁사 분석'
        ? '국내 공간 · 팝업 · 전시 · 브랜드 경험 회사의 광고 소재와 집행 방식 분석 (WKLY 총괄)'
        : '우리와 비슷한 매체 · 사업을 하는 해외 회사의 광고 집행 사례 분석 (WKLY 총괄)'
  const report = open && (
    <article className="report-paper ads-report-paper" aria-label={open.title}>
      <div className="row wrap">
        <Badge tone="acid">{kind}</Badge>
        <span className="t-meta grow">
          {open.report_date.replaceAll('-', '.')} · 수정 {dateTimeLabel(open.updated_at)}
        </span>
      </div>
      <h2>{keepDate(open.title)}</h2>
      {open.summary && <SummaryLines text={open.summary} />}
      <ReportBody body={open.body ?? ''} />
      {open.sources && (
        <details>
          <summary className="t-cap">출처</summary>
          <span className="t-cap pre">{open.sources}</span>
        </details>
      )}
    </article>
  )
  return (
    <><p className="ads-help">{intro}</p>
    {list.length === 0 && <Empty>아직 등록된 {kind} 보고서가 없습니다.</Empty>}
    {list.length > 0 && <label className="ads-report-picker"><span className="ads-filter-label">보고서 선택 · {list.length}개</span><select value={open?.id ?? ''} onChange={e => selectReport(e.target.value)}>{groups.map(([co, rs]) => { const o = rs.map(r => <option key={r.id} value={r.id}>{shortDate(r.report_date)} · {r.title}</option>); return groups.length > 1 ? <optgroup key={co} label={co}>{o}</optgroup> : o })}</select></label>}
    <div className={`ad-analysis ads-report-layout${list.length === 0 ? ' no-reports' : ''}`}>
      {list.length > 0 && <aside className="ads-report-list" aria-label="보고서 목록">
        <div className="ads-report-list-title"><strong>보고서</strong><span>{list.length}개</span></div>
        {groups.map(([co, rs]) => <Fragment key={co}>
          {groups.length > 1 && <span className="ads-co-name">{co}</span>}
          {rs.map(r => <button key={r.id} type="button" aria-current={open?.id === r.id ? 'true' : undefined} className={open?.id === r.id ? 'active' : ''} onClick={() => selectReport(r.id)}>
            <span className="t-meta">{shortDate(r.report_date)}</span><strong>{keepDate(r.title)}</strong>
          </button>)}
        </Fragment>)}
      </aside>}
      <div className="col gap-8" style={{ minWidth: 0 }}>
        {report}
        {creatives.length > 0 && (
          <>
            <SectionHead title={kind === '해외 사례' ? '해외 광고 소재' : '경쟁사 광고 소재'} count={creatives.length} />
            <Creatives list={creatives} rows={rows} side={kind === '해외 사례' ? '해외' : '경쟁사'} />
          </>
        )}
      </div>
    </div>
    </>
  )
}
