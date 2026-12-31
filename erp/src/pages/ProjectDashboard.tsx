import { isOpenProject } from '../lib/types'
import { useMemo, type ReactNode } from 'react'
import { useApp, useAsync } from '../lib/app'
import { addMonths, manwon, shortDate, toDateKey, todayKey, weekRange, periodLabel } from '../lib/date'
import { budgetByCategory, isOverdue, monthlyFlow, paymentChecks, paymentRun, projectMoney, runMonday, upcomingPayments, vendorSummary } from '../lib/finance'
import { Link, useRouter } from '../lib/router'
import { DIVISIONS, DIVISION_KEYS, projectBrand, type BudgetLine, type Client, type Payment, type Project, type ProjectFinance, type Task } from '../lib/types'
import { BarChart, FlowChart, HBarChart, Meter, StackBar } from '../components/charts'
import { Badge, Empty, type Tone } from '../components/ui'
import { DashInsights } from '../components/DashInsights'
import { COMPANIES, companyOfProject, setCompany, type CompanyKey } from '../lib/company'
import { byCompany, type CompanySlice } from '../lib/moneyCheck'
import './ProjectDashboard.css'

interface FinData {
  finances: ProjectFinance[]
  payments: Payment[]
  lines: BudgetLine[]
}

type MoneyMap = Map<string, ReturnType<typeof projectMoney>>
/** 회사마다 나눈 자료 (2026-12-31) — 이 화면의 돈은 늘 아트리어 | 더위클리 따로. 두 회사를 더한 금액을 만들지 말 것 */
type Split = Record<CompanyKey | 'none', CompanySlice<Project>>

/** 왼쪽 아트리어 · 오른쪽 더위클리 (좁으면 위아래) */
function CompanyPair({ children }: { children: (company: CompanyKey) => ReactNode }) {
  return (
    <div className="co-pair">
      {(['AR', 'TW'] as const).map(c => (
        <div key={c} className="co-col" role="group" aria-label={COMPANIES[c].label}>
          <span className="co-name">{COMPANIES[c].label}</span>
          {children(c)}
        </div>
      ))}
    </div>
  )
}

const pct = (n: number | null | undefined, digits = 1) => (n == null || !isFinite(n) ? '–' : `${n.toFixed(digits)}%`)

export function ProjectDashboard({ projects, tasks, clients }: { projects: Project[]; tasks: Task[]; clients: Client[] }) {
  const { api, version } = useApp()
  // 재무는 구성원 모두 열람 (대표 지시 2026-10-18): 예전 관리자 전용 칸도 모두에게 보임
  const admin = true
  const today = todayKey()
  const { data: fin } = useAsync<FinData>(
    async () => {
      const [finances, payments, lines] = await Promise.all([api.listFinances(), api.listPayments(), api.listBudgetLines()])
      return { finances, payments, lines }
    },
    [version, admin],
    { finances: [], payments: [], lines: [] },
  )

  const money = useMemo(() => {
    const m = new Map<string, ReturnType<typeof projectMoney>>()
    for (const p of projects) {
      const f = fin.finances.find(x => x.project_id === p.id)
      const pays = fin.payments.filter(x => x.project_id === p.id)
      const lines = fin.lines.filter(x => x.project_id === p.id)
      if (f || pays.length) m.set(p.id, projectMoney(f, pays, lines, today))
    }
    return m
  }, [projects, fin, today])

  const split = useMemo(() => byCompany(projects, fin.payments), [projects, fin.payments])
  const months = Array.from({ length: 6 }, (_, i) => addMonths(today.slice(0, 7), i - 5))

  return (
    <div className="col gap-12">
      {admin ? <AdminKpis projects={projects} split={split} money={money} today={today} /> : <MemberKpis projects={projects} tasks={tasks} today={today} />}
      {admin && <CheckStrip fin={fin} split={split} projects={projects} today={today} />}
      <CompanyPair>
        {c => {
          const ids = new Set(split[c].projects.map(p => p.id))
          return <DashInsights company={c} projects={split[c].projects} tasks={tasks.filter(t => t.project_id && ids.has(t.project_id))} clients={clients} fin={split[c]} money={money} today={today} />
        }}
      </CompanyPair>
      <Orders projects={projects} split={split} money={money} today={today} admin={admin} />
      <ProgressBoard projects={projects} tasks={tasks} today={today} />
      <OwnerProgress projects={projects} tasks={tasks} money={money} today={today} />
      {admin && (
        <>
          <Profitability projects={projects} money={money} />
          <BudgetAlerts projects={projects} fin={fin} />
          <Vendors split={split} clients={clients} today={today} />
          <section className="section" aria-label="월별 수금·지급">
            <div className="section-h">
              <span className="t-bodyb">월별 수금 · 지급</span>
              <span className="cap">완료 기준 · 공급가액</span>
            </div>
            <CompanyPair>{c => <FlowChart data={monthlyFlow(split[c].payments, months)} />}</CompanyPair>
          </section>
          <Upcoming split={split} projects={projects} today={today} />
        </>
      )}
    </div>
  )
}

function AdminKpis({ projects, split, money, today }: { projects: Project[]; split: Split; money: MoneyMap; today: string }) {
  const { navigate } = useRouter()
  const count = (s: Project['status']) => projects.filter(p => p.status === s).length
  const none = split.none
  const live = none.payments.filter(p => p.status !== '취소')
  return (
    <section className="section" aria-label="회사별 요약">
      <div className="section-h">
        <button type="button" className="link-btn t-bodyb" onClick={() => navigate('/projects?view=list')}>진행 프로젝트 {count('진행')}</button>
        <span className="cap">
          문의 {count('문의')} · 제안 · 견적 {count('제안 · 견적')} · NIC {count('NIC')} · 보류 {count('보류')}
        </span>
      </div>
      <CompanyPair>{c => <CompanyKpis company={c} slice={split[c]} money={money} today={today} />}</CompanyPair>
      {/* 어느 회사 것인지 모르는 것은 한쪽에 더하지 않고 건수만 */}
      {(none.projects.length > 0 || live.length > 0) && (
        <Link to="/projects?view=payments&project=none" className="t-cap co-none" onNavigate={() => setCompany('all')}>
          회사 미정: 프로젝트 {none.projects.length} · 결제 {live.length}건 ›
        </Link>
      )}
    </section>
  )
}

function CompanyKpis({ company, slice, money, today }: { company: CompanyKey; slice: CompanySlice<Project>; money: MoneyMap; today: string }) {
  const { navigate } = useRouter()
  const year = today.slice(0, 4)
  const thisYear = slice.projects.filter(p => (p.start_date ?? p.created_at).startsWith(year) && p.status !== '보류' && p.status !== 'NIC')
  const withMargin = thisYear.map(p => money.get(p.id)).filter((m): m is NonNullable<typeof m> => !!m?.contract)
  const contractSum = withMargin.reduce((n, m) => n + (m.contract ?? 0), 0)
  const rate = contractSum ? (withMargin.reduce((n, m) => n + (m.margin ?? 0), 0) / contractSum) * 100 : null
  const targeted = withMargin.filter(m => m.target != null)
  const tSum = targeted.reduce((n, m) => n + (m.contract ?? 0), 0)
  const target = tSum ? targeted.reduce((n, m) => n + (m.target ?? 0) * (m.contract ?? 0), 0) / tSum : null
  const { receivable, overdueIn, payable } = projectMoney(undefined, slice.payments, [], today)
  const [, we] = weekRange(today)
  const thisWeek = slice.payments.filter(p => p.direction === '지급' && !p.is_estimate && ['예정', '대기', '청구'].includes(p.status) && p.due_date && p.due_date <= we)
  const month = today.slice(0, 7)
  const inMonth = (m: string) => slice.payments.filter(p => p.direction === '수금' && p.status === '완료' && p.paid_date?.startsWith(m)).reduce((n, p) => n + p.amount - p.vat, 0)
  const diff = rate != null && target != null ? rate - target : null
  // 누르면 그 회사만 고른 결제 대장으로 — 숫자와 목록이 맞게
  const open = (dir: string) => () => (setCompany(company), navigate(`/projects?view=payments&dir=${dir}&st=open`))
  const row = (label: string, value: string, sub: string, red = false, onClick?: () => void) => {
    const body = (
      <>
        <span className="co-label">{label}</span>
        <b className="co-value">{value}</b>
        <span className={`co-sub ${red ? 't-red' : ''}`}>{sub}</span>
      </>
    )
    return onClick ? <button type="button" className="co-row" onClick={onClick}>{body}</button> : <div className="co-row">{body}</div>
  }
  return (
    <div className="co-rows">
      {row('올해 계약액', contractSum ? manwon(contractSum) : '–', `프로젝트 ${withMargin.length}건 · 부가세 별도`)}
      {row('예상 마진율', pct(rate), target != null ? `목표 ${pct(target, 0)}${diff == null ? '' : diff >= 0 ? ` · ▲${diff.toFixed(1)}%p 달성` : ` · ▼${Math.abs(diff).toFixed(1)}%p 미달`}` : '목표 마진 미입력', diff != null && diff < 0)}
      {row('받을 돈 (미수)', manwon(receivable) || '0', overdueIn.length ? `연체 ${overdueIn.length}건 · ${manwon(overdueIn.reduce((n, p) => n + p.amount - p.vat, 0))}` : '연체 없음', overdueIn.length > 0, open('수금'))}
      {row('줄 돈 (미지급)', manwon(payable) || '0', `이번 주 지급 ${thisWeek.length}건 · 부가세 포함`, false, open('지급'))}
      {row('이번 달 입금', manwon(inMonth(month)) || '0', `지난달 ${manwon(inMonth(addMonths(month, -1))) || '0'}`)}
    </div>
  )
}

function MemberKpis({ projects, tasks, today }: { projects: Project[]; tasks: Task[]; today: string }) {
  const { me } = useApp()
  const { navigate } = useRouter()
  const open = tasks.filter(t => t.status !== '완료')
  const mine = open.filter(t => t.assignee_id === me.id)
  const late = open.filter(t => t.due_date && t.due_date < today)
  const [, we] = weekRange(today)
  return (
    <div className="kpis">
      <button type="button" className="kpi" onClick={() => navigate('/projects?view=list')}>
        <span className="t-cap">진행 프로젝트</span>
        <span className="v">{projects.filter(p => p.status === '진행').length}</span>
        <span className="sub">
          문의 {projects.filter(p => p.status === '문의').length} · NIC {projects.filter(p => p.status === 'NIC').length}
        </span>
      </button>
      <button type="button" className="kpi" onClick={() => navigate('/projects?view=mine')}>
        <span className="t-cap">내 할 일</span>
        <span className="v">{mine.length}</span>
        <span className="sub">이번 주 마감 {mine.filter(t => t.due_date && t.due_date <= we).length}</span>
      </button>
      <button type="button" className="kpi" onClick={() => navigate('/projects?view=tasks')}>
        <span className="t-cap">지연 할 일 (팀)</span>
        <span className="v">{late.length}</span>
        <span className={`sub ${late.some(t => t.assignee_id === me.id) ? 'red' : ''}`}>내 것 {late.filter(t => t.assignee_id === me.id).length}</span>
      </button>
    </div>
  )
}

const STATUS_COLOR: Record<Project['status'], string> = { 진행: 'var(--blue)', 문의: 'var(--green)', '제안 · 견적': 'var(--ink-mid)', NIC: 'var(--red)', 완료: 'var(--pink)', 보류: 'var(--gray)' }

/** 수주 현황: 상태별 프로젝트 수(전체) + 회사마다 월별 수주액 = 프로젝트 시작 월 기준 계약액(공급가) */
function Orders({ projects, split, money, today, admin }: { projects: Project[]; split: Split; money: MoneyMap; today: string; admin: boolean }) {
  const months = Array.from({ length: 12 }, (_, i) => addMonths(today.slice(0, 7), i - 11))
  const monthOf = (p: Project) => (p.start_date ?? toDateKey(p.created_at)).slice(0, 7)
  const year = today.slice(0, 4)
  const ofCompany = (c: CompanyKey) => {
    const won = split[c].projects.filter(p => p.status !== '보류' && p.status !== 'NIC')
    const total = (list: Project[]) => list.reduce((s, p) => s + (money.get(p.id)?.contract ?? 0), 0)
    const data = months.map(m => {
      const list = won.filter(p => monthOf(p) === m)
      return { key: m, label: String(Number(m.slice(5))), name: `${Number(m.slice(5))}월`, value: total(list), note: `${Number(m.slice(5))}월 ${list.length ? `${list.length}건 · ${list.map(p => p.name).join(', ')}` : '수주 없음'}` }
    })
    const thisYear = won.filter(p => monthOf(p).startsWith(year))
    return (
      <>
        <div className="co-line">
          <span>{year}년 수주 <b>{thisYear.length}건</b> · <b>{manwon(total(thisYear)) || '0'}</b></span>
          <span>최근 12개월 <b>{manwon(data.reduce((s, d) => s + d.value, 0)) || '0'}</b></span>
        </div>
        <BarChart data={data} label={`${COMPANIES[c].label} 월별 수주액`} />
      </>
    )
  }
  return (
    <section className="section" aria-label="수주 현황">
      <div className="section-h">
        <span className="t-bodyb">수주 현황</span>
        <span className="cap">{admin ? '수주액 = 프로젝트 시작 월의 계약액 (부가세 별도)' : '상태별 프로젝트 수'}</span>
      </div>
      <StackBar label="상태별 프로젝트" parts={(['진행', '제안 · 견적', '문의', 'NIC', '완료', '보류'] as const).map(s => ({ key: s, label: s, value: projects.filter(p => p.status === s).length, color: STATUS_COLOR[s] }))} />
      {admin && <CompanyPair>{ofCompany}</CompanyPair>}
    </section>
  )
}

/** 프로젝트 진행 현황: 일정 경과율(기간 중 지난 날) vs 업무 완료율(할 일 완료/전체) → 뒤처짐 표시 */
function ProgressBoard({ projects, tasks, today }: { projects: Project[]; tasks: Task[]; today: string }) {
  const { profileName } = useApp()
  const rows = projects
    .filter(p => isOpenProject(p) || p.status === 'NIC')
    .map(p => {
      const ts = tasks.filter(t => t.project_id === p.id)
      const done = ts.filter(t => t.status === '완료').length
      const late = ts.filter(t => t.status !== '완료' && t.due_date && t.due_date < today).length
      let elapsed: number | null = null
      if (p.start_date && p.end_date) {
        const span = Date.parse(p.end_date) - Date.parse(p.start_date)
        elapsed = span > 0 ? Math.max(0, Math.min(100, ((Date.parse(today) - Date.parse(p.start_date)) / span) * 100)) : today >= p.end_date ? 100 : 0
      }
      const progress = ts.length ? (done / ts.length) * 100 : null
      const next = ts.filter(t => t.status !== '완료' && t.due_date).sort((a, b) => a.due_date!.localeCompare(b.due_date!))[0]
      const behind = elapsed != null && progress != null && progress + 15 < elapsed
      return { p, ts, done, late, elapsed, progress, next, behind }
    })
    .sort((a, b) => Number(b.behind) - Number(a.behind) || b.late - a.late || (a.p.end_date ?? '').localeCompare(b.p.end_date ?? ''))
  // 프로젝트 목록과 같게 구분해서 보기 (대표 지시 2026-10-23): 아트리어 · 더위클리 · 공통 회사운영업무, NIC 는 따로
  const groups = [
    ...DIVISION_KEYS.map(k => ({ key: k as string, title: DIVISIONS[k].full, color: DIVISIONS[k].color, list: rows.filter(r => r.p.status !== 'NIC' && projectBrand(r.p) === k) })),
    { key: 'NIC', title: 'NIC 프로젝트', color: 'var(--gray)', list: rows.filter(r => r.p.status === 'NIC') },
  ].filter(g => g.list.length)
  return (
    <section className="section" aria-label="프로젝트 진행 현황">
      <div className="section-h">
        <span className="t-bodyb">프로젝트 진행 현황</span>
        <span className="cap">파랑 막대 = 업무 완료율 · 회색 눈금 = 일정 경과율 (완료율이 15%p 이상 뒤지면 뒤처짐)</span>
      </div>
      {rows.length === 0 ? (
        <Empty>진행 · 문의 중인 프로젝트가 없습니다.</Empty>
      ) : (
        <div className="div-cards progress-cards">
          {groups.map(g => (
            <section key={g.key} className="div-card" style={{ borderTopColor: g.color }}>
              <div className="row gap-6">
                <span className="t-bodyb grow" style={{ color: g.color }}>
                  {g.title}
                </span>
                <span className="board-count">{g.list.length}</span>
                {g.list.some(r => r.behind) && <Badge tone="red">뒤처짐 {g.list.filter(r => r.behind).length}</Badge>}
                {g.list.some(r => r.late) && <Badge tone="yellow">지연 할 일 {g.list.reduce((n, r) => n + r.late, 0)}</Badge>}
              </div>
              <div className="table-wrap">
                <table className="table progress-table">
                  <colgroup>
                    <col style={{ width: '30%' }} />
                    <col style={{ width: '10%' }} />
                    <col style={{ width: '32%' }} />
                    <col style={{ width: '20%' }} />
                    <col style={{ width: '8%' }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>프로젝트</th>
                      <th>담당</th>
                      <th style={{ minWidth: 190 }}>업무 완료 · 일정 경과</th>
                      <th>다음 마감</th>
                      <th className="num">지연</th>
                    </tr>
                  </thead>
                  <tbody>
              {g.list.map(r => (
                <tr key={r.p.id}>
                  <td className="max">
                    <Link to={`/projects?view=schedule&project=${r.p.id}`} className="strong truncate" style={{ display: 'block' }} title={`${r.p.name} 일정표`}>
                      {r.p.code && <span className="t-mono" style={{ marginRight: 6 }}>{r.p.code}</span>}
                      {r.p.name}
                    </Link>
                    <span className="t-cap">
                      {r.p.status} · {periodLabel(r.p.start_date, r.p.end_date, '기간 미정')}
                    </span>
                  </td>
                  <td className="nowrap">{r.p.owner_id ? profileName(r.p.owner_id) : <span className="t-cap">미정</span>}</td>
                  <td>
                    <span className="row" style={{ gap: 8 }}>
                      <Meter value={r.progress ?? 0} target={r.elapsed} red={r.behind} label={`${r.p.name} 업무 완료율`} />
                      <span className={`t-meta ${r.behind ? 't-red' : 't-blue'}`} style={{ width: 92, textAlign: 'right' }}>
                        {r.progress == null ? '할 일 없음' : `${Math.round(r.progress)}%`} / {r.elapsed == null ? '–' : `${Math.round(r.elapsed)}%`}
                      </span>
                      {r.behind && <Badge tone="red">뒤처짐</Badge>}
                    </span>
                  </td>
                  <td className="max truncate t-cap" title={r.next?.title}>
                    {r.next ? `${shortDate(r.next.due_date)} ${r.next.title}` : '–'}
                  </td>
                  <td className="num">{r.late ? <Badge tone="red">{r.late}건</Badge> : '0'}</td>
                </tr>
              ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  )
}

function OwnerProgress({ projects, tasks, money, today }: { projects: Project[]; tasks: Task[]; money: Map<string, ReturnType<typeof projectMoney>>; today: string }) {
  const { profiles } = useApp()
  const admin = true // 재무 전체 공개
  const rows = profiles
    .filter(p => p.active)
    .map(p => {
      const owned = projects.filter(x => x.owner_id === p.id)
      const mine = tasks.filter(t => t.assignee_id === p.id)
      const done = mine.filter(t => t.status === '완료').length
      return {
        p,
        진행: owned.filter(x => x.status === '진행').length,
        문의: owned.filter(x => x.status === '문의').length,
        완료: owned.filter(x => x.status === '완료').length,
        total: mine.length,
        done,
        late: mine.filter(t => t.status !== '완료' && t.due_date && t.due_date < today).length,
        contract: (['AR', 'TW'] as const).map(c => owned.filter(x => companyOfProject(x) === c && x.status !== '보류' && x.status !== 'NIC').reduce((n, x) => n + (money.get(x.id)?.contract ?? 0), 0)),
      }
    })
    .filter(r => r.진행 + r.문의 + r.완료 + r.total > 0)
  return (
    <section className="section" aria-label="담당자별 진행상황">
      <div className="section-h">
        <span className="t-bodyb">담당자별 진행상황</span>
        <span className="cap">할 일 완료율 = 완료 ÷ 전체</span>
      </div>
      {rows.length === 0 ? (
        <Empty>담당 프로젝트나 할 일이 아직 없습니다.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>담당</th>
                <th className="num">진행</th>
                <th className="num">문의</th>
                <th className="num">완료</th>
                <th style={{ minWidth: 150 }}>할 일 완료율</th>
                <th className="num">지연</th>
                {admin && (['AR', 'TW'] as const).map(c => <th key={c} className="num">{COMPANIES[c].label} 계약</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(r => {
                const rate = r.total ? (r.done / r.total) * 100 : 0
                return (
                  <tr key={r.p.id}>
                    <td className="nowrap">
                      <span className="row" style={{ gap: 6 }}>
                        <Link to={`/work?user=${r.p.id}`} className="strong">
                          {r.p.name}
                        </Link>
                        {r.p.is_agent && <Badge tone="acid">AI</Badge>}
                      </span>
                    </td>
                    <td className="num">{r.진행}</td>
                    <td className="num">{r.문의}</td>
                    <td className="num">{r.완료}</td>
                    <td>
                      <span className="row" style={{ gap: 8 }}>
                        <Meter value={rate} label={`${r.p.name} 할 일 완료율`} />
                        <span className="t-meta t-blue" style={{ width: 70, textAlign: 'right' }}>
                          {r.total ? `${Math.round(rate)}% (${r.done}/${r.total})` : '–'}
                        </span>
                      </span>
                    </td>
                    <td className="num">{r.late ? <Badge tone="red">{r.late}건</Badge> : '0'}</td>
                    {admin && r.contract.map((n, i) => <td key={i} className="num">{n ? manwon(n) : '–'}</td>)}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function Profitability({ projects, money }: { projects: Project[]; money: Map<string, ReturnType<typeof projectMoney>> }) {
  const { profileName } = useApp()
  const order: Record<Project['status'], number> = { 진행: 0, '제안 · 견적': 1, 문의: 2, NIC: 3, 완료: 4, 보류: 5 }
  const rows = projects
    .filter(p => money.get(p.id)?.contract != null && p.status !== '보류' && p.status !== 'NIC')
    .sort((a, b) => order[a.status] - order[b.status] || (a.end_date ?? '').localeCompare(b.end_date ?? ''))
  return (
    <section className="section" aria-label="프로젝트별 수익성">
      <div className="section-h">
        <span className="t-bodyb">프로젝트별 수익성</span>
        <span className="cap">마진 = 계약액 − 비용 (지급·예상 합계, 없으면 예산)</span>
      </div>
      {rows.length === 0 ? (
        <Empty>프로젝트 상세 › 재무에서 계약액과 목표 마진을 입력하면 여기에 나옵니다.</Empty>
      ) : (
        <>
          <HBarChart
            label="프로젝트별 마진율"
            data={rows.map(p => {
              const m = money.get(p.id)!
              return { key: p.id, label: p.name, value: m.marginRate ?? null, target: m.target, note: `계약 ${manwon(m.contract ?? 0) || '0'} · 비용 ${manwon(m.cost) || '0'}${m.byBudget ? ' (예산)' : ''} · 지급·결재 반영` }
            })}
          />
          <div className="legend">
            <span>
              <i style={{ background: 'var(--blue)' }} />
              목표 달성
            </span>
            <span>
              <i style={{ background: 'var(--pink)' }} />
              목표 미달
            </span>
            <span>
              <i style={{ background: 'var(--red)' }} />
              적자
            </span>
            <span>
              <i style={{ background: 'var(--green)', width: 3 }} />
              목표 마진
            </span>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>프로젝트</th>
                  <th>담당</th>
                  <th className="num">계약액</th>
                  <th className="num">비용</th>
                  <th style={{ minWidth: 200 }}>마진율 · 목표</th>
                  <th className="num">수금률</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(p => {
                  const m = money.get(p.id)!
                  const ok = m.marginRate != null && m.target != null ? m.marginRate >= m.target : null
                  return (
                    <tr key={p.id}>
                      <td className="max">
                        <Link to={`/projects?id=${p.id}`} className="strong truncate" style={{ display: 'block' }} title={p.name}>
                          {p.name}
                        </Link>
                      </td>
                      <td className="nowrap">{profileName(p.owner_id)}</td>
                      <td className="num">{manwon(m.contract)}</td>
                      <td className="num" title={m.byBudget ? '아직 지급 내역이 없어 예산으로 계산' : `완료 ${manwon(m.paid)} · 미지급 ${manwon(m.payable)} · 예상 ${manwon(m.estimate)}`}>
                        {m.byBudget ? `예산 ${manwon(m.cost)}` : manwon(m.cost)}
                      </td>
                      <td>
                        <span className="row" style={{ gap: 8 }}>
                          <Meter value={Math.max(0, m.marginRate ?? 0)} max={50} target={m.target} red={(m.marginRate ?? 0) < 0} label={`${p.name} 마진율`} />
                          <span className={`t-meta ${(m.marginRate ?? 0) < 0 ? 't-red' : 't-blue'}`} style={{ minWidth: 48, textAlign: 'right', whiteSpace: 'nowrap' }}>
                            {pct(m.marginRate)}
                          </span>
                          {ok != null && <Badge tone={ok ? 'acid' : 'yellow'}>{ok ? '달성' : '미달'}</Badge>}
                        </span>
                      </td>
                      <td className="num">{pct(m.collectRate, 0)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <span className="t-cap">막대 = 마진율 (0–50%), 회색 눈금 = 목표 마진</span>
        </>
      )}
    </section>
  )
}

function BudgetAlerts({ projects, fin }: { projects: Project[]; fin: FinData }) {
  const rows = projects.flatMap(p => {
    const lines = fin.lines.filter(l => l.project_id === p.id)
    if (!lines.length) return []
    return budgetByCategory(lines, fin.payments.filter(x => x.project_id === p.id))
      .filter(r => r.over > 0)
      .map(r => ({ p, r }))
  })
  if (!fin.lines.length) return null
  return (
    <section className="section" aria-label="예산 초과 항목">
      <div className="section-h">
        <span className="t-bodyb">예산 초과 항목</span>
        {rows.length > 0 && <Badge tone="red">{rows.length}</Badge>}
        <span className="cap">공사 구분별 실행 예산 대비 · 예상 비용 포함</span>
      </div>
      {rows.length === 0 ? (
        <span className="t-cap">예산을 넘은 공사 구분이 없습니다.</span>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>프로젝트</th>
                <th>공사 구분</th>
                <th className="num">예산</th>
                <th className="num">집행</th>
                <th className="num">초과</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 8).map(({ p, r }) => (
                <tr key={`${p.id}-${r.category}`}>
                  <td className="max">
                    <Link to={`/projects?id=${p.id}`} className="strong truncate" style={{ display: 'block' }}>
                      {p.name}
                    </Link>
                  </td>
                  <td className="nowrap">{r.category}</td>
                  <td className="num">{r.budget ? manwon(r.budget) : '예산 없음'}</td>
                  <td className="num">{manwon(r.spent)}</td>
                  <td className="num red">+{manwon(r.over)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}


function Vendors({ split, clients, today }: { split: Split; clients: Client[]; today: string }) {
  return (
    <section className="section" aria-label="업체별 결제 현황">
      <div className="section-h">
        <span className="t-bodyb">업체별 결제 현황</span>
        <span className="cap">받을 돈 = 수금 미완료 · 줄 돈 = 지급 미완료 · 부가세 별도</span>
      </div>
      <CompanyPair>{c => <VendorRows company={c} rows={vendorSummary(split[c].payments, clients, today).slice(0, 8)} />}</CompanyPair>
    </section>
  )
}

function VendorRows({ company, rows }: { company: CompanyKey; rows: ReturnType<typeof vendorSummary> }) {
  return (
    <>
      {rows.length === 0 ? (
        <Empty>결제 내역이 없습니다.</Empty>
      ) : (
        <div className="vsum-list" style={{ display: 'flex', flexDirection: 'column' }}>
          {rows.map(r => (
            <Link key={r.key} to={`/projects?view=payments&q=${encodeURIComponent(r.name)}`} onNavigate={() => setCompany(company)} className="vsum-row" title={r.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', columnGap: 10, rowGap: 2, padding: '8px 2px', borderBottom: '1px solid var(--fx-stroke)', color: 'inherit', textDecoration: 'none' }}>
              <span className="vsum-name strong">{r.name}</span>
              <span className="vsum-amt mono" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', whiteSpace: 'nowrap', gridRow: 'span 2', justifyContent: 'center' }}>
                {r.receivable ? <span>받을 {manwon(r.receivable)}</span> : null}
                {r.payable ? <span>줄 {manwon(r.payable)}</span> : null}
                {!r.receivable && !r.payable ? <span className="t-cap">정산 끝</span> : null}
              </span>
              <span className="vsum-meta t-cap" style={{ color: 'var(--tx-sub)' }}>
                {r.kind ?? '업체'}
                {r.received ? ` · 받은 ${manwon(r.received)}` : ''}
                {r.paid ? ` · 준 ${manwon(r.paid)}` : ''}
                {r.next ? ` · 다음 ${shortDate(r.next)}` : ''}
                {r.overdue ? <b className="vsum-late" style={{ color: 'var(--red)' }}> · 연체 {r.overdue}건</b> : null}
              </span>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}

const PAY_TONE: Record<Payment['status'], Tone> = { 예정: 'outline', 청구: 'yellow', 대기: 'yellow', 완료: 'acid', 보류: 'paper', 취소: 'paper' }

function Upcoming({ split, projects, today }: { split: Split; projects: Project[]; today: string }) {
  const none = upcomingPayments(split.none.payments, today, 14).length
  return (
    <section className="section" aria-label="다가오는 결제">
      <div className="section-h">
        <span className="t-bodyb">다가오는 결제</span>
        <span className="cap">14일 이내 · 연체 포함 · 실제 금액</span>
        <Link to="/projects?view=payments&st=open" className="t-cap" onNavigate={() => setCompany('all')}>
          결제 대장 ›
        </Link>
      </div>
      <CompanyPair>{c => <UpcomingRows company={c} rows={upcomingPayments(split[c].payments, today, 14).slice(0, 10)} projects={projects} today={today} />}</CompanyPair>
      {none > 0 && <Link to="/projects?view=payments&project=none&st=open" className="t-cap co-none" onNavigate={() => setCompany('all')}>회사 미정 {none}건 ›</Link>}
    </section>
  )
}

function UpcomingRows({ company, rows, projects, today }: { company: CompanyKey; rows: Payment[]; projects: Project[]; today: string }) {
  return (
    <>
      {rows.length === 0 ? (
        <Empty>14일 안에 예정된 결제가 없습니다.</Empty>
      ) : (
        rows.map(p => {
          const late = isOverdue(p, today)
          const project = projects.find(x => x.id === p.project_id)
          return (
            <Link key={p.id} to={`/projects?view=payments&pid=${p.id}`} className="co-pay" onNavigate={() => setCompany(company)}>
              <span className={late ? 't-red' : undefined}>{shortDate(p.due_date)}</span>
              <b>{p.payee ?? '-'}</b>
              <span className="co-amt">{p.direction} {manwon(p.amount)}</span>
              <Badge tone={late ? 'red' : PAY_TONE[p.status]}>{late ? '연체' : p.status}</Badge>
              <span className="co-what">{p.title}{project ? ` · ${project.name}` : ''}</span>
            </Link>
          )
        })
      )}
    </>
  )
}

/** 관리자: 결제 점검 요약 + 이번 지급일 */
function CheckStrip({ fin, split, projects, today }: { fin: FinData; split: Split; projects: Project[]; today: string }) {
  const checks = paymentChecks(fin.payments, fin.lines, projects, today)
  const monday = runMonday(today)
  const runs = (['AR', 'TW', 'none'] as const).map(c => {
    const { groups } = paymentRun(split[c].payments, monday)
    return { c, count: groups.reduce((n, g) => n + g.items.length, 0), total: groups.reduce((n, g) => n + g.total, 0) }
  }).filter(r => r.count)
  if (!checks.length && !runs.length) return null
  return (
    <div className={`note ${checks.some(c => c.level === 'high') ? 'warn' : ''}`} style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', alignItems: 'center' }}>
      {runs.map(r => (
        <Link key={r.c} to="/projects?view=payments&sub=run" onNavigate={() => setCompany(r.c === 'none' ? 'all' : r.c)}>
          {shortDate(monday)} 월요일 지급 {r.c === 'none' ? `회사 미정 ${r.count}건` : `${COMPANIES[r.c].label} ${r.count}건 · ${manwon(r.total)}`} ›
        </Link>
      ))}
      {checks.length > 0 && (
        <Link to="/projects?view=payments&sub=check" onNavigate={() => setCompany('all')}>
          결제 점검 {checks.reduce((n, c) => n + c.items.length, 0)}건: {checks.slice(0, 4).map(c => `${c.title} ${c.items.length}`).join(' · ')} ›
        </Link>
      )}
    </div>
  )
}
