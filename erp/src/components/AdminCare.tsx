// 관리 › 살펴볼 것 (2027-01-02): 직원이 말하지 않아도 보이게 — 최근 7일 화면 오류 · 최근 30일 지운 결제(되살리기)
import { useAction, useApp, useAsync } from '../lib/app'
import type { AdminCare as Care } from '../lib/adminConsole'
import { SectionHead } from './ui'
import './AdminConsole.css'

const when = (s: string) => new Date(s).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })

export function AdminCare() {
  const { api, version } = useApp()
  const { run, busy } = useAction()
  const data = useAsync<Care | null>(() => api.adminCare().catch(() => null), [api, version], null).data
  if (!data) return null
  const total = data.errors.reduce((a, e) => a + e.n, 0)
  const restore = (id: number, title: string | null) => {
    if (window.confirm(`'${title || '제목 없음'}' 결제를 지우기 전 그대로 되살릴까요?`)) void run(() => api.restorePayment(id), '결제를 되살렸습니다.')
  }
  return (
    <section className="card auto" id="care">
      <SectionHead title="살펴볼 것" count={total || data.deleted.length ? `화면 오류 ${total.toLocaleString('ko-KR')}회 · 지운 결제 ${data.deleted.length}건` : '없음'} />
      <p className="acon-note">화면 오류는 최근 7일, 지운 결제는 최근 30일입니다. 오류에는 누구의 화면인지와 적던 글을 남기지 않습니다.</p>
      {data.errors.length > 0 && (
        <details className="auto-group" open>
          <summary><b>화면 오류</b><span>{data.errors.length}가지</span></summary>
          <ul className="auto-list">
            {data.errors.map(e => (
              <li key={`${e.area}|${e.note}`}>
                <div className="auto-name"><b>{e.area}</b><span>{e.note}</span></div>
                <div className="auto-when">{e.n.toLocaleString('ko-KR')}회</div>
                <div className="auto-last">{when(e.last_at)}</div>
                <div className="auto-state">{e.build.split('-').pop()}</div>
              </li>
            ))}
          </ul>
        </details>
      )}
      {data.deleted.length > 0 && (
        <details className="auto-group">
          <summary><b>지운 결제</b><span>{data.deleted.length}건</span></summary>
          <ul className="auto-list">
            {data.deleted.map(d => (
              <li key={d.id}>
                <div className="auto-name"><b>{d.title || '제목 없음'}</b><span>{[d.project, d.payee, d.amount?.toLocaleString('ko-KR')].filter(Boolean).join(' · ')}</span></div>
                <div className="auto-when">{d.who ?? '서버'}</div>
                <div className="auto-last">{when(d.at)}</div>
                <div className="auto-state">{d.restored ? '되살림' : <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => restore(d.id, d.title)}>되살리기</button>}</div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
