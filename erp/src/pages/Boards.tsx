// 공통 화이트보드 화면 /boards (2026-11-27 대표 지시 '모든 프로젝트에서 공통으로 사용가능하게')
//  - 공통 보드(프로젝트 없음) · 템플릿 · 모든 프로젝트 보드(프로젝트별로 묶음 · 누르면 그 프로젝트 화면)
import { lazy, Suspense, useEffect, useState } from 'react'
import { NotebookPen, PenLine, RotateCcw, Star, Trash2, UserPlus } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { relativeLabel } from '../lib/date'
import { Link } from '../lib/router'
import type { ProjectBoard } from '../lib/boardApi'
import { boardHitLink, type BoardHit, type BoardTrashItem } from '../lib/boardExtraApi'
import type { BoardNote } from '../lib/noteApi'
import type { Project } from '../lib/types'
import { BoardsSection } from '../components/ProjectBoards'
import { projectOptionLabel } from '../components/ProjectOptions'
import { SectionHead } from '../components/ui'
import './Board.css'

const BoardShare = lazy(() => import('../components/BoardShare').then(m => ({ default: m.BoardShare })))

export default function BoardsPage() {
  const { api, version } = useApp()
  const [sharing, setSharing] = useState<ProjectBoard | null>(null)
  const all = useAsync(async () => {
    const [boards, projects] = await Promise.all([api.listAllBoards(), api.listProjects().catch(() => [] as Project[])])
    return { boards, projects }
  }, [api, version], { boards: [] as ProjectBoard[], projects: [] as Project[] })
  const notes = useAsync(() => api.recentBoardNotes().catch(() => [] as BoardNote[]), [api, version], [] as BoardNote[])
  const stars = useAsync(() => api.starredBoardNotes().catch(() => [] as BoardNote[]), [api, version], [] as BoardNote[])
  const templates = all.data.boards.filter(b => b.is_template)
  const byProject = new Map<string, ProjectBoard[]>()
  for (const b of all.data.boards) if (b.project_id && !b.is_template) byProject.set(b.project_id, [...(byProject.get(b.project_id) ?? []), b])
  const projectsWithBoards = all.data.projects.filter(p => byProject.has(p.id))
  return (
    <div className="col gap-16 boards-page">
      <BoardFind />
      <BoardsSection projectId={null} title="공통 위클리 보드" newTitle="공통 보드" />
      {stars.data.length > 0 && <section className="section" aria-label="즐겨찾기한 노트">
        <SectionHead title="즐겨찾기한 노트" count={String(stars.data.length)} />
        <ul className="pboards-list">
          {stars.data.map(n => (
            <li key={n.id} className="pboards-row">
              <Link to={`/board?id=${n.board_id}&note=${n.id}`} className="pboards-item"><b><Star size={13} fill="currentColor" /> {n.title}</b><span className="pboards-meta">{n.kind} · {n.board?.title ?? '보드'} · {relativeLabel(n.updated_at)}</span></Link>
            </li>
          ))}
        </ul>
      </section>}
      <section className="section" aria-label="최근 노트">
        <SectionHead title="최근 노트" count={notes.data.length ? String(notes.data.length) : undefined} />
        {notes.data.length ? (
          <ul className="pboards-list">
            {notes.data.map(n => (
              <li key={n.id} className="pboards-row">
                <Link to={`/board?id=${n.board_id}&note=${n.id}`} className="pboards-item"><b><NotebookPen size={13} /> {n.title}</b><span className="pboards-meta">{n.kind} · {n.board?.title ?? '보드'} · {relativeLabel(n.updated_at)}</span></Link>
              </li>
            ))}
          </ul>
        ) : !notes.loading && <p className="pboards-note">보드를 열고 위쪽 ‘노트’를 누르면 회의록 · 아이디어를 글로 쓸 수 있습니다.</p>}
      </section>
      <section className="section" aria-label="템플릿">
        <SectionHead title="템플릿" count={templates.length ? String(templates.length) : undefined} />
        {templates.length ? (
          <ul className="pboards-list">
            {templates.map(t => (
              <li key={t.id} className="pboards-row">
                <Link to={`/board?id=${t.id}`} className="pboards-item"><b><PenLine size={13} /> {t.title}</b><span className="pboards-meta">그림 {t.count ?? 0}개 · {relativeLabel(t.updated_at)} · 누르면 템플릿 고치기</span></Link>
              </li>
            ))}
          </ul>
        ) : <p className="pboards-note">아직 템플릿이 없습니다. 아무 보드나 오른쪽 위 틀 아이콘으로 ‘템플릿으로 저장’하면 모든 프로젝트에서 새 보드의 틀로 고를 수 있습니다.</p>}
      </section>
      <section className="section" aria-label="프로젝트 보드">
        <SectionHead title="프로젝트 보드" count={String(all.data.boards.filter(b => b.project_id).length)} />
        {!projectsWithBoards.length && !all.loading && <p className="pboards-note">아직 프로젝트에서 만든 보드가 없습니다.</p>}
        {projectsWithBoards.map(p => (
          <div key={p.id} className="boards-proj">
            <Link to={`/projects?id=${p.id}`} className="boards-proj-name">{projectOptionLabel(p)}</Link>
            <ul className="pboards-list">
              {(byProject.get(p.id) ?? []).map(b => (
                <li key={b.id} className="pboards-row">
                  <Link to={`/board?id=${b.id}`} className="pboards-item"><b><PenLine size={13} /> {b.title}</b><span className="pboards-meta">그림 {b.count ?? 0}개 · {relativeLabel(b.updated_at)}</span></Link>
                  <span className="pboards-tools"><button type="button" className="icon-btn" title="외부인과 공유" aria-label={`${b.title} 외부인과 공유`} onClick={() => setSharing(b)}><UserPlus size={13} /></button></span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <BoardTrash />
      {sharing && <Suspense fallback={null}><BoardShare board={{ id: sharing.id, title: sharing.title, project_id: sharing.project_id }} onClose={() => setSharing(null)} /></Suspense>}
    </div>
  )
}

/** 찾기: 보드 이름 · 보드 안의 글 · 노트 글 (2026-12-26) */
function BoardFind() {
  const { api } = useApp()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<BoardHit[] | null>(null)
  const [bad, setBad] = useState(false)
  useEffect(() => {
    const k = q.trim()
    if (k.length < 2) { setHits(null); setBad(false); return }
    let on = true
    const t = window.setTimeout(() => void api.searchBoards(k).then(h => { if (on) { setHits(h); setBad(false) } }, () => { if (on) { setHits([]); setBad(true) } }), 250)
    return () => { on = false; window.clearTimeout(t) }
  }, [q, api])
  return (
    <section className="section" aria-label="보드에서 찾기">
      <input className="boards-find" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="찾기 — 보드 이름, 보드 안의 글, 노트 글 (두 글자부터)" aria-label="보드와 노트에서 찾기" />
      {hits && (hits.length ? (
        <ul className="pboards-list">
          {hits.map(h => (
            <li key={h.kind + h.id} className="pboards-row">
              <Link to={boardHitLink(h)} className="pboards-item"><b>{h.kind === '노트' ? <NotebookPen size={13} /> : <PenLine size={13} />} {h.title}</b><span className="pboards-meta">{h.sub} · {relativeLabel(h.updated_at)}</span>{h.snippet && <span className="boards-snip">{h.snippet}</span>}</Link>
            </li>
          ))}
        </ul>
      ) : <p className="pboards-note" role="status">{bad ? '찾지 못했습니다. 잠시 뒤 다시 해 주세요.' : '찾은 것이 없습니다.'}</p>)}
    </section>
  )
}

/** 휴지통: 지운 보드 · 노트를 30일 동안 되살림 (2026-12-26) */
function BoardTrash() {
  const { api, version, bump, toast, profileName } = useApp()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const { data } = useAsync(() => api.listBoardTrash().catch(() => [] as BoardTrashItem[]), [api, version], [] as BoardTrashItem[])
  if (!data.length) return null
  const back = async (t: BoardTrashItem) => {
    setBusy(true)
    try { await api.restoreBoardTrash(t.id); bump(); toast(`'${t.title}'을(를) 되살렸습니다.`) } catch (e) { toast(e instanceof Error ? e.message : '되살리지 못했습니다.') } finally { setBusy(false) }
  }
  return (
    <section className="section" aria-label="휴지통">
      <button type="button" className="link-btn btrash-btn" onClick={() => setOpen(o => !o)} aria-expanded={open}><Trash2 size={13} /> 휴지통 {data.length} (30일 뒤 지워짐)</button>
      {open && <ul className="btrash">
        {data.map(t => (
          <li key={t.id}>
            <span className="btrash-t"><b>{t.title}</b><span className="pboards-meta">{t.kind === 'note' ? '노트' : '보드'} · {t.removed_by ? `${profileName(t.removed_by)} · ` : ''}{relativeLabel(t.removed_at)} 지움</span></span>
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void back(t)}><RotateCcw size={13} /> 되살리기</button>
          </li>
        ))}
      </ul>}
    </section>
  )
}
