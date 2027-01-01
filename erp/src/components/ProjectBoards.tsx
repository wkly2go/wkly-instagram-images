// 화이트보드 목록 (로드맵 3단계 · 2026-11-20) — 프로젝트 화면 · 공통 화이트보드 화면(/boards)이 같이 씀
// 2026-11-27 대표 지시: '바로 아래로 열리게 · 전체화면 아이콘은 별도로' → 보드를 누르면 목록 바로 아래에 열림(편집기는 열 때만 불러옴)
//   '모든 프로젝트에서 공통으로' → 공통 보드(프로젝트 없음) · 템플릿에서 새 보드 · 다른 프로젝트 · 공통으로 복사 · 템플릿으로 저장
import { lazy, Suspense, useState } from 'react'
import { LayoutTemplate, Plus } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import type { ProjectBoard } from '../lib/boardApi'
import type { Project } from '../lib/types'
import { nextBoardTitle } from '../lib/boardList'
import { BoardCards } from './BoardCards'
import { ErrorBoundary } from './ErrorBoundary'
import { SectionHead } from './ui'
import '../pages/Board.css'

const BoardEditor = lazy(() => import('./BoardEditor'))

/** 프로젝트 화면: 이 프로젝트 보드 + 공통 보드(접어 둠) */
export function ProjectBoards({ project }: { project: Project }) {
  const [common, setCommon] = useState(false)
  return (
    <>
      <BoardsSection projectId={project.id} title="위클리 보드" newTitle={`${project.name} 보드`} />
      <div className="pboards-common">
        <button type="button" className="link-btn" onClick={() => setCommon(c => !c)} aria-expanded={common}>{common ? '▾' : '▸'} 공통 위클리 보드 (모든 프로젝트에서 함께 씀)</button>
        {common && <BoardsSection projectId={null} title="공통 위클리 보드" newTitle="공통 보드" compact />}
      </div>
    </>
  )
}

/** 보드 목록 한 묶음 (projectId 가 null 이면 공통 보드) */
export function BoardsSection({ projectId, title, newTitle, compact = false }: { projectId: string | null; title: string; newTitle: string; compact?: boolean }) {
  const { api, version, bump, toast } = useApp()
  const { data, loading } = useAsync(() => api.listBoards(projectId), [api, projectId, version], [] as ProjectBoard[])
  const [busy, setBusy] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const create = async (templateId?: string, templateTitle?: string) => {
    setBusy(true); setPicking(false)
    try {
      const name = `${nextBoardTitle(newTitle, data)}${templateTitle ? ` (${templateTitle})` : ''}`
      const id = templateId ? await api.copyBoard(templateId, { projectId, title: name }) : (await api.createBoard(projectId, name)).id
      bump()
      setOpenId(id)
    } catch (e) { toast(e instanceof Error ? e.message : '보드를 만들지 못했습니다.') } finally { setBusy(false) }
  }
  const close = () => { setOpenId(null); bump() }
  return (
    <section className={`section${compact ? ' pboards-compact' : ''}`} aria-label={title}>
      <SectionHead title={title} count={data.length ? String(data.length) : undefined}
        right={
          <span className="pboards-new">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setPicking(p => !p)} disabled={busy} aria-expanded={picking}><Plus size={13} /> 새 보드</button>
            {picking && <TemplatePick onPick={(id, t) => void create(id, t)} onClose={() => setPicking(false)} />}
          </span>
        } />
      {!loading && data.length === 0 && <p className="pboards-note">{projectId ? '아이디어 · 동선 · 도면 위 메모를 팀원과 함께 그리는 판입니다. 사진을 붙이고 화살표 · 메모를 남기면 자동으로 저장됩니다.' : '어느 프로젝트에도 묶이지 않은 회사 공통 보드입니다. 모든 프로젝트 화면 · 위클리 보드 메뉴에서 함께 열어 씁니다.'}</p>}
      {/* 보드를 열면 목록은 치움 — 닫으면 다시 보임 (2026-11-29 대표 지시) */}
      {data.length > 0 && !openId && <BoardCards boards={data} onOpen={b => setOpenId(b.id)} />}
      {openId && (
        <ErrorBoundary area="위클리 보드">
          <Suspense fallback={<p className="pboards-note">보드를 여는 중입니다.</p>}>
            <BoardEditor key={openId} id={openId} embedded onClose={close} />
          </Suspense>
        </ErrorBoundary>
      )}
    </section>
  )
}

/** 새 보드: 빈 보드 또는 템플릿에서 */
function TemplatePick({ onPick, onClose }: { onPick: (templateId?: string, title?: string) => void; onClose: () => void }) {
  const { api, version } = useApp()
  const { data, loading } = useAsync(() => api.listBoardTemplates(), [api, version], [] as ProjectBoard[])
  return (
    <div className="pboards-pick" role="menu" onMouseLeave={onClose}>
      <button type="button" role="menuitem" onClick={() => onPick()}><b>빈 보드</b></button>
      {loading ? <span className="pboards-meta">템플릿 불러오는 중…</span> : data.map(t => (
        <button key={t.id} type="button" role="menuitem" onClick={() => onPick(t.id, t.title)}><LayoutTemplate size={13} /> {t.title}<span className="pboards-meta"> · 그림 {t.count ?? 0}개</span></button>
      ))}
      {!loading && !data.length && <span className="pboards-meta">템플릿이 없습니다. 보드 카드의 ‘⋯’ 메뉴에서 저장할 수 있습니다.</span>}
    </div>
  )
}
