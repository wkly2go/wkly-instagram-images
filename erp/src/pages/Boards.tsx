// 위클리 보드 화면 /boards (2026-11-27 대표 지시 '모든 프로젝트에서 공통으로 사용가능하게')
//  - 2027-01-01 대표 '화이트보드를 사용성 높게 만들어': 찾기와 '새 보드'가 맨 위 한 줄 · 공통 · 프로젝트 · 템플릿 · 노트는 칸 단추로 골라 봄 · 보드는 그림 카드로 최근 것부터
import { useEffect, useState } from 'react'
import { NotebookPen, PenLine, Plus, RotateCcw, Search, Star, Trash2 } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { relativeLabel } from '../lib/date'
import { Link, useRouter } from '../lib/router'
import type { ProjectBoard } from '../lib/boardApi'
import { boardHitLink, type BoardHit, type BoardTrashItem } from '../lib/boardExtraApi'
import { boardsOf, findBoards, groupByProject, type BoardTab } from '../lib/boardList'
import type { BoardNote } from '../lib/noteApi'
import type { Project } from '../lib/types'
import { BoardCards } from '../components/BoardCards'
import { BoardNew } from '../components/BoardNew'
import { projectOptionLabel } from '../components/ProjectOptions'
import { Chip } from '../components/ui'
import './Board.css'

/** 목록에서 연 보드는 '뒤로'가 이 목록으로 (프로젝트 보드도) */
const open = (b: { id: string }) => `/board?id=${b.id}&from=boards`

export default function BoardsPage() {
  const { api, version } = useApp()
  const { navigate } = useRouter()
  const [tab, setTab] = useState<BoardTab>('전체')
  const [q, setQ] = useState('')
  const [making, setMaking] = useState(false)
  const all = useAsync(async () => {
    const [boards, projects] = await Promise.all([api.listAllBoards(), api.listProjects().catch(() => [] as Project[])])
    return { boards, projects }
  }, [api, version], { boards: [] as ProjectBoard[], projects: [] as Project[] })
  const notes = useAsync(() => api.recentBoardNotes().catch(() => [] as BoardNote[]), [api, version], [] as BoardNote[])
  const stars = useAsync(() => api.starredBoardNotes().catch(() => [] as BoardNote[]), [api, version], [] as BoardNote[])
  const { boards, projects } = all.data
  const label = (id: string) => { const p = projects.find(x => x.id === id); return p ? projectOptionLabel(p) : '프로젝트' }
  const sub = (b: ProjectBoard) => (b.is_template ? '템플릿' : b.project_id ? label(b.project_id) : '공통')
  const starred = new Set(stars.data.map(n => n.id))
  const noteList = [...stars.data, ...notes.data.filter(n => !starred.has(n.id))]
  const tabs = (['전체', '공통', '프로젝트', '템플릿'] as const).map(t => ({ t, n: boardsOf(t, boards).length })).concat([{ t: '노트' as never, n: noteList.length }]) as { t: BoardTab; n: number }[]
  const shown = boardsOf(tab, boards)
  const groups = groupByProject(boards, projects.map(p => ({ id: p.id, label: projectOptionLabel(p) })))
  const finding = q.trim().length > 0
  const found = finding ? findBoards(boards, q, label) : []
  return (
    <div className="col gap-12 boards-page">
      <div className="boards-top">
        <div className="boards-search"><Search size={16} aria-hidden="true" /><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="보드 이름 · 프로젝트 · 보드 안의 글 · 노트" aria-label="보드와 노트에서 찾기" /></div>
        <button type="button" className="btn btn-primary" onClick={() => setMaking(true)}><Plus size={15} /> 새 보드</button>
      </div>
      {finding ? <>
        {found.length > 0 && <BoardCards boards={found} sub={sub} to={open} />}
        <BoardHits q={q} skip={new Set(found.map(b => b.id))} none={!found.length} />
      </> : <>
        <div className="boards-tabs" role="group" aria-label="보드 나눠 보기">
          {tabs.filter(x => x.n > 0 || x.t === '전체' || x.t === tab).map(x => <Chip key={x.t} active={tab === x.t} onClick={() => setTab(x.t)}>{x.t}<i>{x.n}</i></Chip>)}
        </div>
        {all.loading && !boards.length ? <p className="pboards-note" role="status">보드를 불러오는 중입니다.</p>
          : all.error && !boards.length ? <p className="pboards-note" role="alert">{all.error}</p>
          : tab === '노트' ? <NoteCards notes={noteList} starred={starred} />
          : tab === '프로젝트' ? groups.map(g => (
            <section key={g.id} aria-label={g.label}>
              <h3 className="boards-h">{g.id ? <Link to={`/projects?id=${g.id}`}>{g.label}</Link> : g.label}<span>{g.boards.length}</span></h3>
              <BoardCards boards={g.boards} to={open} />
            </section>))
          : shown.length ? <BoardCards boards={shown} sub={tab === '전체' ? sub : undefined} to={open} />
          : <div className="boards-empty">아직 보드가 없습니다.<br /><button type="button" className="btn btn-outline" onClick={() => setMaking(true)}><Plus size={14} /> 첫 보드 만들기</button></div>}
        {tab === '전체' && noteList.length > 0 && <section aria-label="최근 노트">
          <h3 className="boards-h">최근 노트<span>{noteList.length}</span></h3>
          <NoteCards notes={noteList.slice(0, 4)} starred={starred} />
        </section>}
        <BoardTrash />
      </>}
      {making && <BoardNew boards={boards} projects={projects} onClose={() => setMaking(false)} onMade={id => navigate(open({ id }))} />}
    </div>
  )
}

function NoteCards({ notes, starred }: { notes: BoardNote[]; starred: Set<string> }) {
  return (
    <ul className="pboards-list">
      {notes.map(n => (
        <li key={n.id} className="pboards-row">
          <Link to={`/board?id=${n.board_id}&note=${n.id}&from=boards`} className="pboards-item"><b>{starred.has(n.id) ? <Star size={13} fill="currentColor" /> : <NotebookPen size={13} />} {n.title}</b><span className="pboards-meta">{n.kind} · {n.board?.title ?? '보드'} · {relativeLabel(n.updated_at)}</span></Link>
        </li>
      ))}
    </ul>
  )
}

/** 보드 안의 글 · 노트 글에서 찾은 것 (두 글자부터 · 이름으로 이미 보인 보드는 빼고 · 2026-12-26) */
function BoardHits({ q, skip, none }: { q: string; skip: Set<string>; none: boolean }) {
  const { api } = useApp()
  const [hits, setHits] = useState<BoardHit[] | null>(null)
  const [bad, setBad] = useState(false)
  const k = q.trim()
  useEffect(() => {
    setHits(null); setBad(false)
    if (k.length < 2) return
    let on = true
    const t = window.setTimeout(() => void api.searchBoards(k).then(h => { if (on) setHits(h) }, () => { if (on) { setHits([]); setBad(true) } }), 250)
    return () => { on = false; window.clearTimeout(t) }
  }, [k, api])
  const more = (hits ?? []).filter(h => h.kind === '노트' || !skip.has(h.id))
  if (!more.length) {
    const say = k.length < 2 ? (none ? '보드 안의 글은 두 글자부터 찾습니다.' : '') : !hits ? '보드 안의 글과 노트에서도 찾는 중입니다.' : bad ? '보드 안의 글은 찾지 못했습니다. 잠시 뒤 다시 해 주세요.' : none ? '찾은 것이 없습니다.' : ''
    return say ? <p className="pboards-note" role="status">{say}</p> : null
  }
  return (
    <section aria-label="보드 안의 글과 노트">
      <h3 className="boards-h">보드 안의 글 · 노트<span>{more.length}</span></h3>
      <ul className="pboards-list">
        {more.map(h => (
          <li key={h.kind + h.id} className="pboards-row">
            <Link to={`${boardHitLink(h)}&from=boards`} className="pboards-item"><b>{h.kind === '노트' ? <NotebookPen size={13} /> : <PenLine size={13} />} {h.title}</b><span className="pboards-meta">{h.sub} · {relativeLabel(h.updated_at)}</span>{h.snippet && <span className="boards-snip">{h.snippet}</span>}</Link>
          </li>
        ))}
      </ul>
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
