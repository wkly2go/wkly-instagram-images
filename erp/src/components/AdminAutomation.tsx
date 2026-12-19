// 관리 › 자동으로 도는 일 (2026-12-19 · 타사 장점 B7): 예약 작업이 언제 돌고 마지막에 어떻게 끝났는지 한눈에. 읽기만.
import { useApp, useAsync } from '../lib/app'
import { autoSummary, groupJobs, msLabel, stepWhen, type AutomationOverview } from '../lib/automation'
import { Link } from '../lib/router'
import { SectionHead } from './ui'
import './AdminConsole.css'

const when = (s: string | null) => (s ? new Date(s).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '—')

export function AdminAutomation() {
  const { api, version } = useApp()
  const data = useAsync<AutomationOverview | null>(() => api.adminAutomation().catch(() => null), [api, version], null).data
  if (!data) return null
  const s = autoSummary(data)
  const groups = groupJobs(data.jobs)
  const stepsOn = data.steps.filter(x => x.enabled)
  return (
    <section className="card auto" id="automation">
      <SectionHead title="자동으로 도는 일" count={`${s.on}개 켜짐 · 지난 24시간 ${s.runs.toLocaleString('ko-KR')}회${s.fails ? ` · 실패 ${s.fails}` : ' · 실패 없음'}`} />
      <p className="acon-note">서버가 사람 없이 정해진 때에 하는 일입니다. 묶음을 누르면 펼쳐집니다 · 실패가 있는 묶음은 처음부터 펼쳐 둡니다. AI 에이전트 {data.agents.on}개의 시각 · 지시문은 <Link to="/agents?tab=api">AI 팀·비용 › API 에이전트</Link>에 있습니다.</p>
      {groups.map(g => (
        <details key={g.group} className="auto-group" open={g.fails > 0}>
          <summary><b>{g.group}</b><span>{g.rows.length}개</span>{g.fails > 0 && <em className="red">실패 {g.fails}</em>}</summary>
          <ul className="auto-list">
            {g.rows.map(r => (
              <li key={r.name} className={r.state === '꺼짐' ? 'off' : ''}>
                <div className="auto-name"><b>{r.label}</b>{r.what && <span>{r.what}</span>}</div>
                <div className="auto-when">{r.when}</div>
                <div className="auto-last">{r.last_start ? <>{when(r.last_start)}{r.last_ms != null && <i> · {msLabel(r.last_ms)}</i>}</> : <i>최근 기록 없음</i>}</div>
                <div className={`auto-state${r.state === '실패' ? ' red' : ''}`} title={r.last_note ?? undefined}>{r.state}{r.runs_24h > 0 && <i> · {r.runs_24h}회{r.fails_24h > 0 ? ` 중 ${r.fails_24h} 실패` : ''}</i>}</div>
              </li>
            ))}
          </ul>
        </details>
      ))}
      {data.steps.length > 0 && (
        <details className="auto-group" open={s.stepFails > 0}>
          <summary><b>영업 맥박 단계</b><span>{stepsOn.length}개 켜짐 · {data.steps.length - stepsOn.length}개 꺼짐</span>{s.stepFails > 0 && <em className="red">실패 {s.stepFails}</em>}</summary>
          <ul className="auto-list">
            {data.steps.map(x => (
              <li key={x.step} className={x.enabled ? '' : 'off'}>
                <div className="auto-name"><b>{x.label || x.step}</b></div>
                <div className="auto-when">{stepWhen(x)}</div>
                <div className="auto-last">{x.last_ok ? <>{when(x.last_ok)}{x.last_ms != null && <i> · {msLabel(x.last_ms)}</i>}</> : <i>기록 없음</i>}</div>
                <div className={`auto-state${x.enabled && x.fails > 0 ? ' red' : ''}`}>{!x.enabled ? '꺼짐' : x.fails > 0 ? `연속 실패 ${x.fails}` : '정상'}</div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
