// 업무·근태 대시보드 (2026-11-29 대표 '인트라넷 홈과 같은 디자인으로 업무근태에 대시보드 만들어')
// Same black-and-white paper layout as the home dashboard (pages/Dashboard.css .dash-paper): number strip → 14-day attendance
// stacked bars + this week's work-log circles → today's people table → the week ahead. Reads only; rules in lib/teamDash.ts.
import { useApp, useAsync } from '../lib/app'
import { addDays, dateLabel, timeLabel, todayKey } from '../lib/date'
import { Link } from '../lib/router'
import { aheadWeek, attendanceFlow, mondayOf, teamKpis, todayRows, weekLogs } from '../lib/teamDash'
import type { Attendance, LeaveRecord, Task, WorkLog, WorkPlan } from '../lib/types'
import { SectionHead } from './ui'
import '../pages/Dashboard.css'

const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토']
const dow = (key: string) => new Date(`${key}T00:00:00`).getDay()
const hours = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : m ? `${m}분` : '')

export default function TeamDashboard() {
  const { api, me, version, profiles } = useApp()
  const today = todayKey()
  const from = addDays(today, -13)
  const people = profiles.filter(p => !p.is_agent && p.active !== false)
  const ids = people.map(p => p.id).join(',')
  const { data, loading } = useAsync(
    async () => {
      const [att, plans, leave, logs, tasks] = await Promise.all([
        Promise.all(people.map(p => api.listAttendanceFor(p.id, from).catch(() => [] as Attendance[]))).then(x => x.flat()),
        api.listWorkPlans(from).catch(() => [] as WorkPlan[]),
        api.listLeave().catch(() => [] as LeaveRecord[]),
        api.listWorkLogs({ from, to: today, limit: 1000 }).catch(() => [] as WorkLog[]),
        api.listTasks().catch(() => [] as Task[]),
      ])
      return { att, plans, leave, logs, tasks }
    },
    [version, today, ids],
    { att: [] as Attendance[], plans: [] as WorkPlan[], leave: [] as LeaveRecord[], logs: [] as WorkLog[], tasks: [] as Task[] },
  )
  const rows = todayRows(people, data.att, data.plans, data.leave, data.logs, data.tasks, today)
  const k = teamKpis(rows, data.plans, data.leave)
  const flow = attendanceFlow(people, data.att, data.plans, data.leave, today)
  const flowMax = Math.max(2, people.length)
  const week = weekLogs(people, data.logs, mondayOf(today), today)
  const maxLog = Math.max(1, ...week.map(r => r.count))
  const ahead = aheadWeek(people, data.plans, data.leave, today)
  const avg = (() => { const d = flow.filter(x => ![0, 6].includes(dow(x.date)) && x.date < today); return d.length ? Math.round((d.reduce((n, x) => n + x.office + x.out, 0) / d.length) * 10) / 10 : 0 })()

  return (
    <div className="dash dash-one dash-paper" data-no-fold>
      <header className="dash-head">
        <div>
          <h1>업무 · 근태 현황</h1>
          <span className="dash-sub">{dateLabel(today)} · 팀원 {k.total}명{me.role === 'admin' ? '' : ' · 휴가는 내 것만 보입니다'}</span>
        </div>
        <span className="grow" />
        <Link to="/team?tab=attendance" className="btn btn-outline btn-sm">근태</Link>
        <Link to="/team?tab=work" className="btn btn-primary btn-sm">업무 일지</Link>
      </header>

      <div className="dash-kpis" role="group" aria-label="오늘 숫자">
        <Link to="/team?tab=attendance" className="dash-kpi is-key">
          <span className="dash-kpi-l">오늘 출근</span>
          <b>{k.present + k.out}<small> / {k.total}</small></b>
          <span className="dash-kpi-foot">사무실 {k.present} · 외근 · 재택 {k.out}</span>
        </Link>
        <Link to="/team?tab=attendance" className={`dash-kpi${k.absent ? ' is-bad' : ''}`}>
          <span className="dash-kpi-l">미출근</span>
          <b>{k.absent}</b>
          <span className="dash-kpi-foot">휴가 {k.leave}명</span>
        </Link>
        <Link to="/team?tab=work" className="dash-kpi">
          <span className="dash-kpi-l">오늘 일지 쓴 사람</span>
          <b>{k.logged}<small> / {k.total}</small></b>
          <span className="dash-kpi-foot">오늘 기록 {rows.reduce((n, r) => n + r.logs, 0)}건</span>
        </Link>
        <Link to="/team?tab=attendance" className="dash-kpi">
          <span className="dash-kpi-l">승인 대기 신청</span>
          <b>{k.pending}</b>
          <span className="dash-kpi-foot">외근 · 재택 · 휴가</span>
        </Link>
      </div>

      <div className="dash-grid wide-left">
        <section className="dash-card dfl-card" aria-label="지난 2주 출근">
          <SectionHead title="지난 2주 출근" right={<Link to="/team?tab=attendance">근태 보기 ›</Link>} />
          <div className="dash-body dfl-body">
            <div className="dfl-top">
              <span className="dfl-stat"><b>{avg}</b>평일 하루 평균 출근</span>
              <span className="dfl-stat"><b>{flow.reduce((n, d) => n + d.leave, 0)}</b>2주 휴가 (일 · 명)</span>
              <span className="grow" />
              <span className="dfl-legend"><i className="k-done" />사무실<i className="k-late" />외근 · 재택<i className="k-due" />휴가</span>
            </div>
            <div className="dfl-chart" role="img" aria-label="지난 2주 날마다 출근 인원">
              <b className="dfl-tick t-top">{flowMax}</b><b className="dfl-tick t-mid">{Math.round(flowMax / 2)}</b><b className="dfl-tick t-zero">0</b>
              {flow.map(d => {
                const pct = (v: number) => (v > 0 ? `${Math.max(4, (v / flowMax) * 100)}%` : '0')
                const sum = d.office + d.out
                return (
                  <div key={d.date} className={`dfl-col${d.date === today ? ' is-today' : ''}${dow(d.date) === 1 ? ' is-week' : ''}`} title={`${d.date.slice(5)} (${WEEKDAY[dow(d.date)]}) · 사무실 ${d.office} · 외근 · 재택 ${d.out} · 휴가 ${d.leave}`}>
                    <div className="dfl-stack">
                      {sum > 0 && <em>{sum}</em>}
                      {d.leave > 0 && <i className="k-due" style={{ height: pct(d.leave) }} />}
                      {d.out > 0 && <i className="k-late" style={{ height: pct(d.out) }} />}
                      {d.office > 0 && <i className="k-done" style={{ height: pct(d.office) }} />}
                    </div>
                    {/* 월요일 날짜는 '오늘' 바로 옆이면 빼서 두 이름표가 겹치지 않게 */}
                    <span>{d.date === today ? '오늘' : dow(d.date) === 1 && addDays(d.date, 1) !== today && addDays(d.date, -1) !== today ? d.date.slice(5).replace('-', '.') : ''}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </section>
        <section className="dash-card dfl-card" aria-label="이번 주 업무 일지">
          <SectionHead title="이번 주 업무 일지" right={<Link to="/team?tab=weekly">주간 보고 ›</Link>} />
          <div className="dash-body dfl-body">
            {week.length === 0 && <p className="dash-empty">{loading ? '불러오는 중…' : '팀원이 없습니다.'}</p>}
            {week.length > 0 && <div className="dfl-legend dfl-legend-r"><i className="k-due" />기록 없음<i className="k-done" />기록 있음<i className="k-late" />매일 기록</div>}
            <div className="dbb">
              {week.slice(0, 8).map(r => {
                const d = Math.round(22 + 34 * Math.sqrt(r.count / maxLog))
                const need = Math.min(5, Math.max(1, dow(today) === 0 ? 5 : dow(today)))
                const tone = r.count === 0 ? 'k-due' : r.days >= need ? 'k-late' : 'k-done'
                return (
                  <div key={r.id} className="dbb-item" title={`${r.name} · 이번 주 ${r.count}건 · ${r.days}일${r.minutes ? ` · ${hours(r.minutes)}` : ''}`}>
                    <i className={`dbb-dot ${tone}`} style={{ width: d, height: d }}>{r.count}</i>
                    <span className="dbb-name">{r.name}{r.id === me.id ? ' · 나' : ''}</span>
                    <span className="dbb-sub">{r.count ? `${r.days}일` : ''}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </section>
      </div>

      <section className="dash-card" aria-label="오늘 팀원 현황">
        <SectionHead title="오늘 팀원 현황" right={<Link to="/team?tab=attendance">사람별로 보기 ›</Link>} />
        <div className="dash-body dash-table-wrap">
          {rows.length === 0 ? <p className="dash-empty">{loading ? '불러오는 중…' : '팀원이 없습니다.'}</p> : (
            <table className="dash-table td-table">
              <thead><tr><th>이름</th><th>상태</th><th className="dash-opt">출근</th><th className="dash-opt">오늘 일지</th><th>남은 할 일</th><th>지연</th></tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id}>
                    <td><Link to={`/team?tab=attendance&user=${r.id}`} className="dash-table-name">{r.name}</Link>{r.title && <span className="td-title">{r.title}</span>}</td>
                    <td><span className={`dash-pill ${r.state === '미출근' ? 'bad' : 'ok'}`}>{r.state}</span></td>
                    <td className="mono dash-opt">{r.firstAt ? timeLabel(r.firstAt) : '–'}</td>
                    <td className="mono dash-opt">{r.logs ? `${r.logs}건${r.minutes ? ` · ${hours(r.minutes)}` : ''}` : '–'}</td>
                    <td className="mono">{r.open}</td>
                    <td className="mono">{r.late ? <span className="dash-pill bad">지연 {r.late}</span> : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="dash-card" aria-label="앞으로 7일 휴가 · 외근">
        <SectionHead title="앞으로 7일 휴가 · 외근" right={<Link to="/team?tab=leave">휴가 ›</Link>} />
        <div className="dash-body">
          <div className="dash-week">
            {ahead.map(d => (
              <div key={d.date} className={`dash-day${d.date === today ? ' is-today' : ''}${[0, 6].includes(dow(d.date)) ? ' is-rest' : ''}`}>
                <div className="dash-day-h"><b>{Number(d.date.slice(8))}</b> {WEEKDAY[dow(d.date)]}</div>
                {d.items.slice(0, 2).map((it, i) => (
                  <span key={i} className={`dash-ev ${it.pending ? 'e-task' : 'e-start'}`} title={`${it.who} · ${it.label}${it.pending ? ' (승인 대기)' : ''}`}>{it.who} · {it.label}{it.pending ? ' (대기)' : ''}</span>
                ))}
                {d.items.length > 2 && <span className="dash-more">외 {d.items.length - 2}건</span>}
                {!d.items.length && <span className="dash-more">—</span>}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
