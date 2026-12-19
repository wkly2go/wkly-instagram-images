// 관리 맨 위 '대표 확인 목록' — 바깥 사이트에서 대표가 마지막 한 번만 하면 되는 설정. 순서 · 링크 · 끝났는지.
import { useApp, useAsync } from '../lib/app'
import { ownerLeft, ownerTasks, type OwnerChecklistState } from '../lib/ownerChecklist'
import { Link } from '../lib/router'
import { SectionHead } from './ui'
import './AdminConsole.css'

export function OwnerChecklist() {
  const { api, version } = useApp()
  const s = useAsync<OwnerChecklistState | null>(() => api.ownerChecklist().catch(() => null), [api, version], null).data
  if (!s) return null
  const tasks = ownerTasks(s)
  const left = ownerLeft(s)
  return (
    <section className="card owl" id="owner-checklist">
      <SectionHead title="대표 확인 목록" count={left ? `남은 일 ${left}건 · 끝난 일 ${tasks.length - left}건` : '모두 끝남'} />
      <p className="acon-note">인트라넷이 대신 할 수 없는 바깥 사이트 로그인 · 신청만 모았습니다. 나머지 준비는 끝나 있고, 순서대로 마지막 단계만 하시면 됩니다. 끝나면 줄이 저절로 '끝남'으로 바뀝니다.</p>
      {tasks.map(t => (
        <details key={t.id} className={`owl-item${t.done ? ' done' : ''}`} open={!t.done && t.id === tasks.find(x => !x.done)?.id}>
          <summary><b>{t.title}</b><span className={t.done ? 'owl-ok' : 'owl-todo'}>{t.done ? '끝남' : '해 주실 일'}</span></summary>
          <p className="owl-why">{t.why}</p>
          <ol className="owl-steps">{t.steps.map((x, i) => <li key={i}>{x}</li>)}</ol>
          <div className="owl-links">
            {t.links.map(l => <a key={l.href} className="btn btn-outline btn-sm" href={l.href} target="_blank" rel="noreferrer noopener">{l.label} ↗</a>)}
            {t.inApp && (t.inApp.to.startsWith('/admin#')
              ? <a className="btn btn-sm" href={t.inApp.to.slice(6)}>{t.inApp.label}</a>
              : <Link className="btn btn-sm" to={t.inApp.to}>{t.inApp.label}</Link>)}
          </div>
          <p className="owl-after">{t.after}</p>
        </details>
      ))}
    </section>
  )
}
