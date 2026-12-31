// 홈 = 회사 대시보드 (2026-11-28 대표 지시 '홈은 대시보드로' → '대시보드또한 디자인 배치 다시하고' · 디자인 v9 모노톤 + 네온 빛)
//  - 배치는 대표가 고른 참고 화면 구성: 인사 · 숫자 카드 넷(작은 막대 + 아래 설명 줄) → 큰 흐름 그래프(점 격자) + 팀원 막대 → 마감이 가까운 프로젝트 표 → 앞으로 7일 · 구분별 → 진행 프로젝트 카드
//  - 개인 일은 '개인 업무'(/my). 여기는 회사 전체를 읽기만 · 계산은 lib/dashboard.ts (AI 없음 · 이미 받던 할 일 · 프로젝트 · 결재만)
import { AlarmClock, ArrowUpRight, CalendarClock, FileCheck2, FolderKanban } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { addDays, dateLabel, todayKey } from '../lib/date'
import { byDivision, dashKpis, dayFlow, nearDeadlines, teamLoad, teamRequests, weekAhead } from '../lib/dashboard'
import { dueLabel, dueUrgent } from '../lib/docConfirm'
import { Link } from '../lib/router'
import { DIVISIONS, type ApprovalSummary, type LeaveRecord, type Project, type Task, type WorkPlan } from '../lib/types'
import { Shell } from '../components/Shell'
import { PhonePushLine } from '../components/PushSetup'
import { PollLine } from '../components/PollLine'
import { ReviewLine } from '../components/ReviewLine'
import { SectionHead } from '../components/ui'
import './Dashboard.css'

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']
const dow = (key: string) => new Date(`${key}T00:00:00`).getDay()

export default function Dashboard() {
  const { api, me, version, profiles } = useApp()
  const today = todayKey()
  const { data, loading } = useAsync(
    async () => {
      const [approvals, tasks, projects, leave, plans] = await Promise.all([
        api.listApprovals(), api.listTasks(), api.listProjects(),
        // people's own requests (leave · outside work) — readable only where RLS allows, empty otherwise
        api.listLeave().catch(() => [] as LeaveRecord[]), api.listWorkPlans(addDays(today, -31)).catch(() => [] as WorkPlan[]),
      ])
      return { approvals, tasks, projects, leave, plans }
    },
    [version, today],
    { approvals: [] as ApprovalSummary[], tasks: [] as Task[], projects: [] as Project[], leave: [] as LeaveRecord[], plans: [] as WorkPlan[] },
  )
  const k = dashKpis(data.tasks, data.projects, today)
  const waitingList = data.approvals.filter(a => a.status === '대기')
  const people = profiles.filter(p => !p.is_agent && p.active !== false)
  const asks = teamRequests({ approvals: data.approvals, leave: data.leave, plans: data.plans, tasks: data.tasks }, people, me.id, 4)
  const load = teamLoad(data.tasks, people, today)
  const maxLoad = Math.max(1, ...load.map(r => r.open))
  const divs = byDivision(data.projects)
  const maxDiv = Math.max(1, ...divs.map(d => d.total))
  const week = weekAhead(data.tasks, data.projects, today)
  const near = nearDeadlines(data.tasks, data.projects, today, 5)
  const flow = dayFlow(data.tasks, today)
  const flowMax = Math.max(4, ...flow.map(d => d.done + d.due + d.late))
  const projName = (id?: string | null) => { const p = data.projects.find(x => x.id === id); return p ? p.code ?? p.name : '' }
  const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Seoul' }).format(new Date()))
  const hello = hour < 11 ? '좋은 아침입니다' : hour < 17 ? '좋은 오후입니다' : '오늘도 수고 많으셨습니다'

  return (
    <Shell active="home">
      <div className="dash dash-one dash-paper" data-no-fold>
        <PhonePushLine />
        <PollLine />
        <ReviewLine />
        <header className="dash-head">
          <div>
            <h1>{me.name}님, {hello}</h1>
            <span className="dash-sub">{dateLabel(today)} · 회사 전체 현황</span>
          </div>
          <span className="grow" />
          <Link to="/projects?view=calendar" className="btn btn-outline btn-sm">달력</Link>
          <Link to="/my" className="btn btn-primary btn-sm">개인 업무 <ArrowUpRight size={13} /></Link>
        </header>

        <div className="dash-kpis" role="group" aria-label="오늘 숫자">
          <Link to="/projects?view=list" className="dash-kpi is-key">
            <span className="dash-kpi-l">진행 프로젝트</span>
            <b>{k.active}</b><span className="dash-kpi-ic" aria-hidden="true"><FolderKanban size={18} /></span>
            <span className="dash-kpi-foot">문의 {k.inquiry} · 전체 {data.projects.length}</span>
          </Link>
          <Link to="/projects?view=tasks" className="dash-kpi">
            <span className="dash-kpi-l">오늘 마감</span>
            <b>{k.dueToday}</b><span className="dash-kpi-ic" aria-hidden="true"><CalendarClock size={18} /></span>
            <span className="dash-kpi-foot">앞으로 7일 {k.week}건</span>
          </Link>
          <Link to="/overdue?scope=all" className={`dash-kpi${k.late ? ' bad' : ''}`} title="밀린 할 일 정리">
            <span className="dash-kpi-l">지연</span>
            <b>{k.late}</b><span className="dash-kpi-ic" aria-hidden="true"><AlarmClock size={18} /></span>
            <span className="dash-kpi-foot">{k.late ? '마감이 지난 할 일' : '지연 없음'}</span>
          </Link>
          <Link to="/approvals" className="dash-kpi">
            <span className="dash-kpi-l">결재 대기</span>
            <b>{waitingList.length}</b><span className="dash-kpi-ic" aria-hidden="true"><FileCheck2 size={18} /></span>
            <span className="dash-kpi-foot">7일간 끝낸 일 {k.doneWeek}건</span>
          </Link>
        </div>

        <div className="dash-grid wide-left">
          <section className="dash-card dfl-card" aria-label="업무 흐름">
            <SectionHead title="업무 흐름" right={<Link to="/projects?view=tasks">할 일 보기 ›</Link>} />
            <div className="dash-body dfl-body">
              <div className="dfl-top">
                <span className="dfl-stat"><b>{flow.filter(d => d.date <= today).reduce((n, d) => n + d.done, 0)}</b>지난 2주 끝낸 일</span>
                <span className="dfl-stat"><b>{flow.filter(d => d.date >= today).reduce((n, d) => n + d.due, 0)}</b>앞으로 2주 마감</span>
                <span className="grow" />
                <span className="dfl-legend"><i className="k-done" />끝낸 일<i className="k-due" />마감 예정<i className="k-late" />지연</span>
              </div>
              <div className="dfl-chart" role="img" aria-label="지난 2주 끝낸 일과 앞으로 2주 마감 예정">
                <b className="dfl-tick t-top">{flowMax}</b><b className="dfl-tick t-mid">{Math.round(flowMax / 2)}</b><b className="dfl-tick t-zero">0</b>
                {flow.map((d, i) => {
                  // '오늘' 바로 옆 칸이 월요일이면 주 시작 날짜 글이 '오늘'과 겹침 → 옆 칸은 날짜 글을 뺌 (점선은 그대로)
                  const nearToday = flow[i - 1]?.date === today || flow[i + 1]?.date === today
                  const pct = (v: number) => (v > 0 ? `${Math.max(4, (v / flowMax) * 100)}%` : '0')
                  const sum = d.done + d.late + d.due
                  return (
                    <div key={d.date} className={`dfl-col${d.date === today ? ' is-today' : ''}${dow(d.date) === 1 ? ' is-week' : ''}`} title={`${d.date.slice(5)} · 끝낸 일 ${d.done} · 마감 예정 ${d.due}${d.late ? ` · 지연 ${d.late}` : ''}`}>
                      <div className="dfl-stack">
                        {sum > 0 && <em>{sum}</em>}
                        {d.due > 0 && <i className="k-due" style={{ height: pct(d.due) }} />}
                        {d.late > 0 && <i className="k-late" style={{ height: pct(d.late) }} />}
                        {d.done > 0 && <i className="k-done" style={{ height: pct(d.done) }} />}
                      </div>
                      <span>{d.date === today ? '오늘' : dow(d.date) === 1 && !nearToday ? d.date.slice(5).replace('-', '.') : ''}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
          <section className="dash-card dfl-card" aria-label="팀원별 업무량">
            <SectionHead title="팀원별 업무량" right={<Link to="/projects?view=tasks">전체 ›</Link>} />
            <div className="dash-body dfl-body">
              {load.length === 0 && <p className="dash-empty">{loading ? '불러오는 중…' : '팀원이 없습니다.'}</p>}
              {load.length > 0 && (
                <div className="dfl-legend dfl-legend-r"><i className="k-due" />지연 없음<i className="k-done" />지연 있음<i className="k-late" />절반 이상</div>
              )}
              <div className="dbb">
                {load.slice(0, 8).map(r => {
                  const d = Math.round(22 + 34 * Math.sqrt(r.open / maxLoad))
                  const tone = r.late === 0 ? 'k-due' : r.late * 2 >= r.open ? 'k-late' : 'k-done'
                  return (
                    <div key={r.id} className="dbb-item" title={`${r.name} · 안 끝난 일 ${r.open}${r.late ? ` · 지연 ${r.late}` : ''}`}>
                      <i className={`dbb-dot ${tone}`} style={{ width: d, height: d }}>{r.open}</i>
                      <span className="dbb-name">{r.name}{r.id === me.id ? ' · 나' : ''}</span>
                      <span className="dbb-sub">{r.late ? `지연 ${r.late}` : ""}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
        </div>

        <div className="dash-grid wide-left">
          <section className="dash-card" aria-label="마감이 가까운 프로젝트">
            <SectionHead title="마감이 가까운 프로젝트" right={<Link to="/projects?view=list">전체 보기 ›</Link>} />
            <div className="dash-body dash-table-wrap">
              {near.length === 0 ? <p className="dash-empty">{loading ? '불러오는 중…' : '끝나는 날이 정해진 진행 프로젝트가 없습니다.'}</p> : (
                <table className="dash-table">
                  <thead><tr><th>연번</th><th>프로젝트</th><th className="dash-opt">구분</th><th>마감</th><th>진행</th><th className="dash-opt">남은 일</th><th>상태</th></tr></thead>
                  <tbody>
                    {near.map(p => (
                      <tr key={p.id}>
                        <td className="mono">{p.code || '—'}</td>
                        <td><Link to={`/projects?id=${p.id}`} className="dash-table-name">{p.name}</Link></td>
                        <td className="dash-opt">{DIVISIONS[p.div].label}</td>
                        <td><span className={`dash-d${p.daysLeft < 0 ? ' late' : p.daysLeft <= 7 ? ' soon' : ''}`}>{p.daysLeft < 0 ? `${-p.daysLeft}일 지남` : p.daysLeft === 0 ? '오늘' : `D-${p.daysLeft}`}</span></td>
                        <td><span className="dash-prog" aria-label={`진행 ${p.progress}%`}><i style={{ width: `${p.progress}%` }} /></span><span className="mono dash-pct">{p.progress}%</span></td>
                        <td className="mono dash-opt">{p.openTasks}</td>
                        <td>{p.lateTasks ? <span className="dash-pill bad">지연 {p.lateTasks}</span> : p.daysLeft < 0 ? <span className="dash-pill bad">기한 지남</span> : <span className="dash-pill ok">정상</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
          <div className="dash-stack">
            <section className="dash-card" aria-label="구분별 프로젝트">
              <SectionHead title="구분별 프로젝트" right={<Link to="/projects?view=list">전체 ›</Link>} />
              <div className="dash-body">
                <div className="dash-legend"><i className="s-active" />진행 <i className="s-inq" />문의 <i className="s-done" />완료 <i className="s-other" />그 밖</div>
                {divs.map(d => (
                  <div key={d.div} className="dash-bar-row">
                    <span className="dash-bar-name">{DIVISIONS[d.div].label}</span>
                    <span className="dash-bar" style={{ width: `${d.total ? Math.max(4, (d.total / maxDiv) * 100) : 0}%` }} title={`진행 ${d.active} · 문의 ${d.inquiry} · 완료 ${d.done} · 그 밖 ${d.other}`}>
                      {d.active > 0 && <i className="s-active" style={{ flex: d.active }} />}
                      {d.inquiry > 0 && <i className="s-inq" style={{ flex: d.inquiry }} />}
                      {d.done > 0 && <i className="s-done" style={{ flex: d.done }} />}
                      {d.other > 0 && <i className="s-other" style={{ flex: d.other }} />}
                    </span>
                    <span className="dash-bar-n"><b>{d.active}</b> / {d.total}</span>
                  </div>
                ))}
              </div>
            </section>
            {/* 2026-11-30 대표 '사람 팀원의 요청사항들도 대시보드에 포함시켜' */}
            <section className="dash-card" aria-label="팀원 요청">
              <SectionHead title={`팀원 요청 ${asks.total}건`} right={<Link to="/approvals">결재함 ›</Link>} />
              <div className="dash-body dash-table-wrap">
                {asks.rows.length === 0 ? <p className="dash-empty">{loading ? '불러오는 중…' : '기다리는 팀원 요청이 없습니다.'}</p> : (
                  <table className="dash-table dash-asks">
                    <tbody>
                      {asks.rows.map(r => (
                        <tr key={`${r.kind}:${r.id}`}>
                          <td className="dash-ask-kind">{r.kind}</td>
                          <td className="dash-ask-who">{r.who}</td>
                          <td><Link to={r.to} className="dash-table-name">{r.title}</Link>{r.due && <div className={`dash-ask-due${dueUrgent(r.due) ? ' hot' : ''}`}>마감 {dueLabel(r.due)}</div>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {asks.total > asks.rows.length && <span className="dash-more">외 {asks.total - asks.rows.length}건</span>}
              </div>
            </section>
          </div>
        </div>

        <section className="dash-card" aria-label="앞으로 7일">
          <SectionHead title="앞으로 7일" right={<Link to="/projects?view=calendar">달력으로 ›</Link>} />
          <div className="dash-body">
            <div className="dash-week">
              {week.map(d => (
                <div key={d.date} className={`dash-day${d.date === today ? ' is-today' : ''}${[0, 6].includes(dow(d.date)) ? ' is-rest' : ''}`}>
                  <div className="dash-day-h"><b>{Number(d.date.slice(8))}</b> {WEEKDAY[dow(d.date)]}</div>
                  {d.items.slice(0, 2).map(it => (
                    <Link key={it.id} to={it.kind === 'task' ? `/projects?view=tasks&task=${it.id}` : `/projects?id=${it.projectId}`} className={`dash-ev e-${it.kind}`} title={`${it.title}${it.kind === 'task' && projName(it.projectId) ? ` · ${projName(it.projectId)}` : ''}`}>
                      {it.kind === 'end' ? '마감 · ' : it.kind === 'start' ? '시작 · ' : ''}{it.title}
                    </Link>
                  ))}
                  {d.items.length > 2 && <span className="dash-more">외 {d.items.length - 2}건</span>}
                  {!d.items.length && <span className="dash-more">—</span>}
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </Shell>
  )
}
