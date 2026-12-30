// 안 붙은 메일 /mail-links (2026-12-20 대표 '제안 모두 실행해' — 제안 7번)
// 자동 규칙으로 프로젝트에 못 붙은 메일을 보낸 사람(상대)별로 모음. 한 번만 프로젝트(또는 '프로젝트와 무관')를 정하면
// 지난 메일 · 앞으로 오는 메일이 그 프로젝트의 '대화 모아 보기'에 붙음 (서버 mail_sender_rule_set · private.mail_link).
import { useMemo, useState } from 'react'
import { ArrowLeft, MailQuestion, Search } from 'lucide-react'
import { ProjectOptions, projectOptionLabel } from '../components/ProjectOptions'
import { useAction, useApp, useAsync } from '../lib/app'
import { shortDate } from '../lib/date'
import { MAIL_PERIODS, candidates, defaultProject, liveRules, searchSenders, senderTotals, uniqueSubjects, type SenderRule, type UnlinkedSender } from '../lib/mailSenders'
import { Link, useRouter } from '../lib/router'
import type { Project } from '../lib/types'
import './MailLinks.css'

export default function MailLinks() {
  const { api, version } = useApp()
  const { run, busy } = useAction()
  const { query } = useRouter()
  const prefer = query.get('project')
  const [days, setDays] = useState<number>(90)
  const [view, setView] = useState<'left' | 'rules'>('left')
  const [q, setQ] = useState('')
  const [pick, setPick] = useState<Record<string, string>>({})
  const { data, loading } = useAsync(
    () => Promise.all([api.listUnlinkedSenders(days), api.listSenderRules(), api.listProjects()]).then(([senders, rules, projects]) => ({ senders, rules, projects })),
    [api, version, days],
    { senders: [] as UnlinkedSender[], rules: [] as SenderRule[], projects: [] as Project[] },
  )
  const known = useMemo(() => new Set(data.projects.map(p => p.id)), [data.projects])
  const byId = useMemo(() => new Map(data.projects.map(p => [p.id, p])), [data.projects])
  const shown = useMemo(() => searchSenders(data.senders, q), [data.senders, q])
  const totals = useMemo(() => senderTotals(data.senders), [data.senders])
  const rules = useMemo(() => liveRules(data.rules), [data.rules])
  const who = (s: Pick<UnlinkedSender, 'addr' | 'name'>) => s.name?.trim() || s.addr
  const projectName = (id: string | null) => { const p = id ? byId.get(id) : null; return p ? projectOptionLabel(p) : '지워진 프로젝트' }

  const attach = (s: UnlinkedSender, projectId: string) =>
    run(async () => {
      const n = await api.setSenderRule(s.addr, 'project', projectId)
      return n
    }, `${who(s)}의 메일을 ${projectName(projectId)}에 붙였습니다. 앞으로 오는 메일도 여기에 붙습니다.`)
  const ignore = (s: UnlinkedSender) => run(() => api.setSenderRule(s.addr, 'ignore'), `${who(s)}은(는) 프로젝트와 무관으로 정했습니다. 목록에서 빠집니다.`)
  const clear = (r: SenderRule) => run(() => api.setSenderRule(r.addr, 'none'), `${r.addr} 규칙을 풀었습니다. 규칙으로 붙었던 메일은 다시 안 붙은 메일로 돌아옵니다.`)

  return (
    <div className="col gap-12 mlk" data-no-fold>
      <div className="mlk-head">
        <Link to={prefer ? `/projects?id=${prefer}` : '/projects'} className="btn btn-outline btn-sm" title="프로젝트로 돌아가기"><ArrowLeft size={12} /> 프로젝트</Link>
        <h1><MailQuestion size={16} /> 안 붙은 메일</h1>
        <span className="mlk-sum">보낸 사람 {totals.senders}곳 · 메일 {totals.mails}통</span>
      </div>
      <p className="mlk-lead">
        자동으로 정하지 못한 메일입니다. 후보가 있으면 그 단추만 누르면 됩니다. 보낸 사람마다 <b>한 번만</b> 프로젝트를 골라 두면 지난 메일과 앞으로 오는 메일이 그 프로젝트의 ‘대화 모아 보기’에 붙습니다.
        제목에 다른 프로젝트 이름 · 연번이 있는 메일은 그쪽이 먼저입니다.
      </p>
      <div className="mlk-chips" role="tablist" aria-label="보기">
        <button type="button" role="tab" aria-selected={view === 'left'} className={`chip${view === 'left' ? ' active' : ''}`} onClick={() => setView('left')}>안 붙은 메일 {totals.senders}</button>
        <button type="button" role="tab" aria-selected={view === 'rules'} className={`chip${view === 'rules' ? ' active' : ''}`} onClick={() => setView('rules')}>정해 둔 규칙 {rules.length}</button>
      </div>

      {view === 'left' ? (
        <>
          <div className="mlk-bar">
            <div className="mlk-chips" role="tablist" aria-label="기간">
              {MAIL_PERIODS.map(p => (
                <button key={p.days} type="button" role="tab" aria-selected={days === p.days} className={`chip${days === p.days ? ' active' : ''}`} onClick={() => setDays(p.days)}>{p.label}</button>
              ))}
            </div>
            <label className="mlk-search">
              <Search size={13} aria-hidden="true" />
              <input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="이름 · 주소 · 제목으로 찾기" aria-label="보낸 사람 찾기" />
            </label>
          </div>
          {loading && !data.senders.length ? <p className="tx-sub">불러오는 중…</p> : !shown.length ? (
            <p className="mlk-empty">{q.trim() ? '찾는 보낸 사람이 없습니다.' : '이 기간에 안 붙은 메일이 없습니다. 👍'}</p>
          ) : (
            <ul className="mlk-list">
              {shown.map(s => {
                const chosen = pick[s.addr] ?? defaultProject(s, known, prefer)
                const maybe = candidates(s, known)
                const subjects = uniqueSubjects(s.subjects)
                const hinted = !pick[s.addr] && !prefer && !!chosen && chosen === s.suggest_project
                return (
                  <li key={s.addr} className="mlk-item">
                    <div className="mlk-who">
                      <b>{who(s)}</b>
                      <span className="mlk-meta">
                        {s.name?.trim() && <span>{s.addr}</span>}
                        <span>{s.n}통{s.n_all > s.n ? ` (전체 ${s.n_all}통)` : ''}</span>
                        {s.last_at && <span>마지막 {shortDate(s.last_at.slice(0, 10))}</span>}
                        {s.client_name && <span>거래처 {s.client_name}</span>}
                      </span>
                      {subjects.length > 0 && <ul className="mlk-subj">{subjects.map((t, i) => <li key={i}>{t}</li>)}</ul>}
                    </div>
                    <div className="mlk-act">
                      {maybe.length > 0 && (
                        <span className="mlk-maybe" role="group" aria-label={`${who(s)}의 후보 프로젝트`}>
                          <span className="mlk-hint">후보</span>
                          {maybe.map(id => (
                            <button key={id} type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => void attach(s, id)} title={`${projectName(id)}에 바로 붙입니다`}>{projectName(id)}</button>
                          ))}
                        </span>
                      )}
                      <select value={chosen} onChange={e => setPick(p => ({ ...p, [s.addr]: e.target.value }))} aria-label={`${who(s)}의 메일을 붙일 프로젝트`}>
                        <option value="">프로젝트 고르기</option>
                        <ProjectOptions projects={data.projects} />
                      </select>
                      <span className="mlk-btns">
                        <button type="button" className="btn btn-sm btn-blue" disabled={busy || !chosen} onClick={() => void attach(s, chosen)} title="이 사람의 지난 메일과 앞으로 오는 메일을 고른 프로젝트에 붙입니다">붙이기</button>
                        <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => void ignore(s)} title="뉴스레터 · 광고 · 개인 메일처럼 어느 프로젝트와도 상관없는 보낸 사람 — 이 목록에서 뺍니다">프로젝트와 무관</button>
                      </span>
                      {hinted && <span className="mlk-hint">이 사람의 다른 메일 {s.suggest_n}통이 붙어 있는 프로젝트를 골라 두었습니다.</span>}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      ) : !rules.length ? (
        <p className="mlk-empty">아직 정해 둔 규칙이 없습니다.</p>
      ) : (
        <ul className="mlk-list">
          {rules.map(r => (
            <li key={r.addr} className="mlk-item rule">
              <div className="mlk-who">
                <b>{r.addr}</b>
                <span className="mlk-meta">
                  <span>{r.action === 'ignore' ? '프로젝트와 무관' : projectName(r.project_id)}</span>
                  <span>{shortDate(r.updated_at.slice(0, 10))} 정함</span>
                </span>
              </div>
              <div className="mlk-act">
                <span className="mlk-btns">
                  <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => void clear(r)} title="규칙을 풉니다 — 이 규칙으로 붙었던 메일은 다시 안 붙은 메일로 돌아옵니다">규칙 풀기</button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
