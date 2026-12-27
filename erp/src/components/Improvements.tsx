// 대시보드의 '개선할 것' (2026-12-25 대표 '개선사항을 바로 확인하고 반영할 수 있게만들어') — 매일 보고가 넣은 것을 보고 바로 반영
//  반영하면 서버(content_improve)가 적용한다. 저절로 반영하지 않고, 광고비가 나가는 일은 여기에 넣지 않는다.
import { Check, ExternalLink } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import { IMPROVE_DONE, IMPROVE_EFFECT, type ContentReport, type Improvement } from '../lib/contentPerf'
import { shortDate, toDateKey } from '../lib/date'
import { Link } from '../lib/router'
import { stagePath } from '../lib/adsMoved'
import { Button } from './ui'

export function Improvements({ reports }: { reports: ContentReport[] }) {
  const { api, version } = useApp()
  const { run, busy } = useAction()
  const { data, reload } = useAsync(() => api.improvements(), [api, version], [] as Improvement[])
  const r = reports[0]
  const wait = data.filter(x => x.status === '제안'), done = data.filter(x => x.status === '반영')
  if (!r && !data.length) return null
  const set = async (x: Improvement, to: Improvement['status']) => { if (await run(() => api.improve(x.id, to), to === '반영' ? IMPROVE_DONE[x.action] : to === '넘김' ? '넘겼습니다' : '되돌렸습니다')) reload() }
  return (
    <section className="pb-fix" aria-label="개선할 것">
      <h2 className="pb-h">개선할 것 {wait.length > 0 && <span className="pb-sub">{wait.length}건</span>}</h2>
      {wait.length > 0 ? <ul className="pb-todo">{wait.map(x => <li key={x.id}>
        <b>{x.title}</b>{x.why && <p>{x.why}</p>}
        <div className="pb-btns"><Button className="primary" size="sm" disabled={busy} onClick={() => void set(x, '반영')}>반영</Button><Button kind="outline" size="sm" disabled={busy} onClick={() => void set(x, '넘김')}>넘기기</Button>{x.url && <a className="btn btn-outline btn-sm" href={x.url} target="_blank" rel="noreferrer"><ExternalLink size={13} aria-hidden="true" /> 열기</a>}<span className="pb-sub">{IMPROVE_EFFECT[x.action]}</span></div>
      </li>)}</ul> : data.length ? <p className="pb-sub">지금 정할 것이 없습니다.</p> : r?.next && <p>{r.next}</p>}
      {done.length > 0 && <details className="pb-done"><summary>반영한 것 {done.length}건</summary><ul>{done.map(x => <li key={x.id}><Check size={14} aria-hidden="true" /><span><b>{x.title}</b><span className="pb-sub">{x.decided_at && shortDate(toDateKey(x.decided_at))} {x.decider?.name}</span></span>{x.task_id ? <Link to={`/projects?task=${x.task_id}`}>할 일 보기</Link> : <button type="button" disabled={busy} onClick={() => void set(x, '제안')}>되돌리기</button>}</li>)}</ul></details>}
      {/* 보고 글은 '일일 보고' 탭 한 곳에서만 (2026-12-27) */}
      {r && <Link className="pb-day" to={stagePath('daily')}>{shortDate(r.day)} 일일 보고 보기</Link>}
    </section>
  )
}
