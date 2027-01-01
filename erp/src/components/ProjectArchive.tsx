// 끝난 프로젝트 카드 (2026-12-19 · 타사 장점 B6): 끝난 프로젝트를 한 장씩 — 기간 · 거래처 · 함께 한 업체 · 한 일 · 참고할 점 — 낱말로 찾음. 금액은 넣지 않음.
import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import { closeMine } from '../lib/closeout'
import { shortDate, todayKey } from '../lib/date'
import { buildArchive, searchArchive, topVendors, type ArcCard } from '../lib/projectArchive'
import { Link, useRouter, withQuery } from '../lib/router'
import type { Client, Payment, Project, Task } from '../lib/types'
import './ProjectArchive.css'

export function ProjectArchive({ projects, clients, tasks }: { projects: Project[]; clients: Client[]; tasks: Task[] }) {
  const { api, version, me, profiles } = useApp()
  const { path, query, navigate } = useRouter()
  const open = query.get('open') === '1' // 홈 '나를 기다리는 것'의 마감 줄이 이 주소로 옴
  const { data: payments } = useAsync<Payment[]>(() => api.listPayments().catch(() => []), [api, version], [])
  const { data: covers } = useAsync<Record<string, string>>(() => api.projectCovers().catch(() => ({})), [api], {})
  const [q, setQ] = useState('')
  const cards = useMemo(() => buildArchive(projects, clients, tasks, payments), [projects, clients, tasks, payments])
  const mine = useMemo(() => {
    const active = new Set(profiles.filter(p => p.active && !p.is_agent).map(p => p.id)), today = todayKey()
    return cards.filter(c => closeMine(c.project, me, active, today))
  }, [cards, profiles, me])
  const shown = useMemo(() => searchArchive(open ? mine : cards, q), [open, mine, cards, q])
  const quick = useMemo(() => topVendors(cards), [cards])
  return (
    <div className="parc">
      <div className="parc-bar">
        <label className="parc-search"><Search size={14} aria-hidden="true" /><input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="프로젝트 · 거래처 · 업체 · 장소 · 참고할 점으로 찾기" aria-label="끝난 프로젝트 찾기" /></label>
        <span className="t-cap">끝난 프로젝트 {cards.length}곳{q.trim() || open ? ` 중 ${shown.length}곳` : ''}{cards.some(c => !c.project.closeout_at) ? ` · 마감 점검 전 ${cards.filter(c => !c.project.closeout_at).length}곳` : ''}</span>
        {(mine.length > 0 || open) && <button type="button" className={`chip${open ? ' active' : ''}`} aria-pressed={open} onClick={() => navigate(withQuery(path, query, { open: open ? null : '1' }), { replace: true })}>내가 마감할 것 {mine.length}</button>}
      </div>
      {quick.length > 0 && <div className="parc-quick"><span className="t-cap">자주 함께 한 업체</span>{quick.map(v => <button key={v.name} type="button" className={`chip${q === v.name ? ' active' : ''}`} onClick={() => setQ(q === v.name ? '' : v.name)}>{v.name} {v.projects}</button>)}</div>}
      {cards.length === 0 ? <p className="t-cap">상태가 ‘완료’인 프로젝트가 아직 없습니다. 프로젝트를 완료로 바꾸면 여기에 카드가 생깁니다.</p>
        : shown.length === 0 && !q.trim() ? <p className="t-cap">내가 마감할 프로젝트가 없습니다.</p>
        : shown.length === 0 ? <p className="t-cap">‘{q}’에 맞는 끝난 프로젝트가 없습니다.</p>
        : <ul className="parc-grid">{shown.map(c => <Card key={c.project.id} c={c} cover={covers[c.project.id]} />)}</ul>}
    </div>
  )
}

function Card({ c, cover }: { c: ArcCard; cover?: string }) {
  const { api } = useApp()
  const { busy, run } = useAction()
  const p = c.project
  const [edit, setEdit] = useState(false)
  const [text, setText] = useState(p.lessons ?? '')
  const save = () => run(async () => { await api.saveProject({ id: p.id, lessons: text.trim().slice(0, 2000) || null } as Partial<Project>); setEdit(false) }, '참고할 점을 저장했습니다.')
  const period = p.start_date ? `${shortDate(p.start_date)}${p.end_date && p.end_date !== p.start_date ? ` ~ ${shortDate(p.end_date)}` : ''}${c.days ? ` · ${c.days}일` : ''}` : ''
  return (
    <li className="parc-card">
      {cover && <img className="parc-cover" src={cover} alt="" loading="lazy" />}
      <div className="parc-body">
        <div className="parc-name">{p.code && <span className="parc-code">{p.code}</span>}<Link to={`/projects?id=${p.id}`}>{p.name}</Link>{!p.closeout_at && <Link className="parc-open" to={`/projects?id=${p.id}`} title="받을 돈 · 계산서 · 남은 할 일 · 준공 사진 · 참고할 점을 아직 확인하지 않았습니다 — 누르면 점검 칸이 열립니다">마감 점검 전</Link>}</div>
        <div className="parc-meta">{[c.client, p.category, period, p.location].filter(Boolean).join(' · ')}</div>
        {c.vendors.length > 0 && (
          <dl className="parc-vendors">
            {c.vendors.slice(0, 5).map(v => <div key={v.category}><dt>{v.category}</dt><dd>{v.names.slice(0, 4).join(' · ')}{v.names.length > 4 ? ` 외 ${v.names.length - 4}` : ''}</dd></div>)}
            {c.vendors.length > 5 && <div><dt>그 밖</dt><dd>공사구분 {c.vendors.length - 5}개 더</dd></div>}
          </dl>
        )}
        <div className="parc-meta">{[c.vendorCount ? `업체 ${c.vendorCount}곳` : '업체 기록 없음', c.tasksAll ? `할 일 ${c.tasksDone}/${c.tasksAll}` : null, c.phases.length ? c.phases.join(' → ') : null].filter(Boolean).join(' · ')}</div>
        {edit ? (
          <div className="parc-lesson">
            <textarea className="input" rows={3} maxLength={2000} value={text} onChange={e => setText(e.target.value)} placeholder="다음에 비슷한 일을 할 때 참고할 점 (잘된 것 · 아쉬운 것 · 업체 평가 등)" aria-label="참고할 점" disabled={busy} />
            <div className="parc-acts"><button type="button" className="btn btn-ghost btn-sm" onClick={() => { setEdit(false); setText(p.lessons ?? '') }} disabled={busy}>취소</button><button type="button" className="btn btn-blue btn-sm" onClick={() => void save()} disabled={busy}>저장</button></div>
          </div>
        ) : p.lessons ? (
          <div className="parc-lesson"><b>참고할 점</b><p>{p.lessons}</p><button type="button" className="link-btn t-cap" onClick={() => setEdit(true)}>고치기</button></div>
        ) : (
          <button type="button" className="btn btn-ghost btn-sm parc-add" onClick={() => setEdit(true)}>참고할 점 적기</button>
        )}
      </div>
    </li>
  )
}
