// 인턴 화면 (2027-01-02 대표 '인턴은 제한된 프로젝트만 열람 가능하고 승인 받은 프로젝트만 사용 가능하도록 만들어')
//  비활성 계정이 들어오면 App 이 이 화면을 엶 → 인턴이 아니면 예전처럼 막힌 안내. 전체 메뉴(Shell)는 주지 않음
import { Suspense, lazy, useCallback, useEffect, useState, type FormEvent } from 'react'
import { api } from '../lib/app'
import { friendlyError } from '../lib/api'
import { shortDate, todayKey } from '../lib/date'
import type { InternDesk, InternFn } from '../lib/intern'
import { TASK_STATUSES } from '../lib/types'
import './Intern.css'

const MyPayslips = lazy(() => import('../components/MyPayslips'))

export default function Intern() {
  const [d, setD] = useState<InternDesk | null | undefined>(undefined)
  const [pick, setPick] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => api.intern<InternDesk | null>('desk').then(setD), [])
  useEffect(() => { load().catch(e => { setMsg(friendlyError(e)); setD(null) }) }, [load])
  const run = async (fn: InternFn, args: Record<string, unknown>, ok: string) => {
    setBusy(true); setMsg('')
    try { await api.intern(fn, args); await load(); setMsg(ok); return true } catch (e) { setMsg(friendlyError(e)); return false } finally { setBusy(false) }
  }
  if (d === undefined) return <div className="center-page t-bodyb">불러오는 중…</div>
  if (!d) return (
    <div className="center-page"><div className="login"><div className="inner" style={{ alignItems: 'center', textAlign: 'center' }}>
      <p className="t-bodyb">{msg || '비활성화된 계정이거나 프로필이 없습니다. 관리자에게 문의하세요.'}</p>
      <button type="button" className="btn btn-outline" onClick={() => api.signOut()}>로그아웃</button>
    </div></div></div>
  )
  const p = d.projects.find(x => x.id === pick) ?? d.projects[0] ?? null
  const tasks = d.tasks.filter(t => t.project === p?.id), logs = d.logs.filter(l => l.project === p?.id)
  const today = todayKey()
  const send = (fn: InternFn, key: string, ok: string, more: (f: FormData) => Record<string, unknown> = () => ({})) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget, f = new FormData(form), text = String(f.get('text') ?? '').trim()
    if (text && await run(fn, { [key]: text, ...more(f) }, ok)) form.reset()
  }
  return (
    <div className="itn">
      <header className="itn-top">
        <div><h1>{d.me.name}님의 프로젝트</h1><p>승인받은 프로젝트만 보입니다.{d.boss ? ` 승인: ${d.boss}` : ''}</p></div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => api.signOut()}>로그아웃</button>
      </header>
      {msg && <p className="itn-msg" role="status">{msg}</p>}
      <div className="itn-cols">
        <aside className="itn-side">
          <section className="itn-card"><h2>프로젝트 {d.projects.length}</h2>
            {d.projects.map(x => (
              <button key={x.id} type="button" className={`itn-pj${x.id === p?.id ? ' on' : ''}`} aria-pressed={x.id === p?.id} onClick={() => setPick(x.id)}>
                <b>{x.name}</b><span>{[x.status, x.end && `${shortDate(x.end)}까지`, x.place].filter(Boolean).join(' · ')}</span>
              </button>
            ))}
            {!d.projects.length && <p className="itn-none">아직 승인받은 프로젝트가 없습니다. 아래에서 신청해 주세요.</p>}
          </section>
          <section className="itn-card"><h2>프로젝트 신청</h2>
            {d.ask ? <p className="itn-none">신청함: {d.ask}<br />승인을 기다리는 중입니다.</p> : (
              <form className="itn-form col" onSubmit={send('ask', 'p_body', '신청했습니다. 승인되면 목록에 나옵니다.')}>
                <input className="input" name="text" maxLength={200} placeholder="맡은 프로젝트나 일" aria-label="필요한 프로젝트" required />
                <button className="btn btn-outline btn-sm" disabled={busy}>신청하기</button>
              </form>
            )}
          </section>
        </aside>
        {p && <main className="itn-main">
          <section className="itn-card"><h2>할 일 {tasks.filter(t => t.status !== '완료').length}</h2>
            <form className="itn-form" onSubmit={send('task_add', 'p_title', '할 일을 더했습니다.', f => ({ p_project: p.id, p_due: f.get('due') || null }))}>
              <input className="input" name="text" maxLength={200} placeholder="내 할 일 더하기" aria-label="할 일" required />
              <input className="input itn-date" type="date" name="due" aria-label="마감일" />
              <button className="btn btn-blue btn-sm" disabled={busy}>더하기</button>
            </form>
            <ul className="itn-list">{tasks.map(t => (
              <li key={t.id} className={t.status === '완료' ? 'done' : ''}>
                <span className="itn-t">{t.title}</span>
                <span className="itn-who">{t.who ?? '담당 없음'}</span>
                <span className={`itn-due${t.due && t.due < today && t.status !== '완료' ? ' late' : ''}`}>{t.due ? shortDate(t.due) : ''}</span>
                {t.mine ? <select className="select" value={t.status} disabled={busy} aria-label={`${t.title} 상태`} onChange={e => run('task_set', { p_task: t.id, p_status: e.target.value }, '상태를 바꿨습니다.')}>{TASK_STATUSES.map(s => <option key={s}>{s}</option>)}</select> : <span className="itn-st">{t.status}</span>}
              </li>))}</ul>
            {!tasks.length && <p className="itn-none">할 일이 없습니다.</p>}
          </section>
          <section className="itn-card"><h2>업무 일지</h2>
            <form className="itn-form" onSubmit={send('log_add', 'p_content', '일지를 적었습니다.', () => ({ p_project: p.id }))}>
              <input className="input" name="text" maxLength={1000} placeholder="오늘 한 일" aria-label="오늘 한 일" required />
              <button className="btn btn-blue btn-sm" disabled={busy}>적기</button>
            </form>
            <ul className="itn-list logs">{logs.map(l => <li key={l.id}><span className="itn-due">{shortDate(l.day)}</span><span className="itn-t">{l.content}</span></li>)}</ul>
            {!logs.length && <p className="itn-none">아직 적은 일지가 없습니다.</p>}
          </section>
        </main>}
      </div>
      <Suspense fallback={null}><MyPayslips /></Suspense>
    </div>
  )
}
