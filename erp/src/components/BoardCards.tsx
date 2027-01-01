// 위클리 보드 카드 — 그림 미리보기 + 이름 + 이름이 적힌 메뉴 (2027-01-01 대표 '화이트보드를 사용성 높게 만들어')
//  - 위클리 보드 화면(/boards)과 프로젝트 화면이 같은 카드를 씀. 뜻을 알 수 없던 아이콘 여섯 개는 '⋯' 메뉴 하나로
//  - 미리보기는 편집기가 보관함에 올려 둔 그림(project_boards.preview_path) — 새로 만들지 않음
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Copy, Ellipsis, LayoutTemplate, Link2, Maximize2, PenLine, Pencil, Trash2, UserPlus } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { boardLink, copyText } from '../lib/board'
import type { ProjectBoard } from '../lib/boardApi'
import { relativeLabel } from '../lib/date'
import { Link } from '../lib/router'
import type { Project } from '../lib/types'
import { ask } from './Ask'
import { ProjectOptions } from './ProjectOptions'
import { Modal } from './ui'
import './BoardCards.css'

const BoardShare = lazy(() => import('./BoardShare').then(m => ({ default: m.BoardShare })))

/** 보드마다 미리보기 주소 (보관함 경로 → 주소) */
export function useBoardThumbs(boards: ProjectBoard[]): Record<string, string> {
  const { api } = useApp()
  const paths = boards.flatMap(b => (b.preview_path ? [b.preview_path] : [])).sort()
  const { data } = useAsync(async () => (paths.length && api.boardPreviews ? api.boardPreviews(paths).catch(() => ({})) : {}), [api, paths.join('|')], {} as Record<string, string>)
  return data
}

type Target = { board: ProjectBoard; mode: 'copy' | 'template' | 'rename' | 'share' }

/** 카드 목록. to 가 있으면 누를 때 그 주소로, 없으면 onOpen */
export function BoardCards({ boards, sub, to, onOpen, onRemoved }: { boards: ProjectBoard[]; sub?: (b: ProjectBoard) => ReactNode; to?: (b: ProjectBoard) => string; onOpen?: (b: ProjectBoard) => void; onRemoved?: (id: string) => void }) {
  const { api, me, bump, toast, profileName } = useApp()
  const thumbs = useBoardThumbs(boards)
  const [menu, setMenu] = useState<string | null>(null)
  const [target, setTarget] = useState<Target | null>(null)
  const remove = async (b: ProjectBoard) => {
    if (!(await ask(`'${b.title}' ${b.is_template ? '템플릿을' : '보드를'} 지울까요? 노트와 댓글도 함께 지워지고, 30일 동안 위클리 보드 화면의 휴지통에서 되살릴 수 있습니다.`))) return
    try { await api.deleteBoard(b.id); onRemoved?.(b.id); bump(); toast('휴지통으로 옮겼습니다.') } catch (e) { toast(e instanceof Error ? e.message : '지우지 못했습니다.') }
  }
  const link = async (b: ProjectBoard) => toast((await copyText(boardLink(b.id, window.location.origin))) ? '보드 주소를 복사했습니다.' : '복사하지 못했습니다.')
  // 창을 닫으면 초점이 '⋯' 단추로 돌아오게 먼저 옮겨 둠 (메뉴 줄은 곧 사라짐)
  const pick = (b: ProjectBoard, mode: Target['mode']) => { document.activeElement?.closest('li')?.querySelector<HTMLElement>('button.bcard-more')?.focus({ preventScroll: true }); setMenu(null); setTarget({ board: b, mode }) }
  return (
    <>
      <ul className="bcards">
        {boards.map(b => {
          const src = b.count !== 0 && b.preview_path ? thumbs[b.preview_path] : undefined
          const who = b.updated_by ?? b.created_by
          const body = <>
            <span className="bcard-pic">{src ? <Thumb src={src} /> : <span className="bcard-none"><PenLine size={18} />{b.count === 0 ? '빈 보드' : b.preview_path ? '' : '열면 미리보기가 생깁니다'}</span>}</span>
            <span className="bcard-text">
              <b>{b.title}</b>
              {sub && <span className="bcard-sub">{sub(b)}</span>}
              <span className="bcard-sub">{who ? `${profileName(who)} · ` : ''}{relativeLabel(b.updated_at)}</span>
            </span>
          </>
          return (
            <li key={b.id} className={`bcard${menu === b.id ? ' open' : ''}${to ? '' : ' wide'}`}>
              {to ? <Link to={to(b)} className="bcard-main">{body}</Link> : <button type="button" className="bcard-main" onClick={() => onOpen?.(b)}>{body}</button>}
              {!to && <Link to={`/board?id=${b.id}`} className="icon-btn bcard-more bcard-wide" title={`${b.title} 넓은 화면으로 열기`}><Maximize2 size={14} /></Link>}
              <button type="button" className="icon-btn bcard-more" aria-haspopup="menu" aria-expanded={menu === b.id} aria-label={`${b.title} 메뉴`} title="이름 바꾸기 · 복사 · 공유 · 지우기" onClick={() => setMenu(m => (m === b.id ? null : b.id))}><Ellipsis size={16} /></button>
              {menu === b.id && (
                <CardMenu onClose={() => setMenu(null)}>
                  <button type="button" role="menuitem" onClick={() => pick(b, 'rename')}><Pencil size={14} /> 이름 바꾸기</button>
                  <button type="button" role="menuitem" onClick={() => pick(b, 'copy')}><Copy size={14} /> 복사해서 새 보드</button>
                  {!b.is_template && <button type="button" role="menuitem" onClick={() => pick(b, 'template')}><LayoutTemplate size={14} /> 템플릿으로 저장</button>}
                  <button type="button" role="menuitem" onClick={() => { setMenu(null); void link(b) }}><Link2 size={14} /> 주소 복사</button>
                  {!b.is_template && <button type="button" role="menuitem" onClick={() => pick(b, 'share')}><UserPlus size={14} /> 외부인과 공유</button>}
                  {(b.created_by === me.id || me.role === 'admin') && <button type="button" role="menuitem" className="danger" onClick={() => { setMenu(null); void remove(b) }}><Trash2 size={14} /> 지우기</button>}
                </CardMenu>
              )}
            </li>
          )
        })}
      </ul>
      {target?.mode === 'share' && <Suspense fallback={null}><BoardShare board={{ id: target.board.id, title: target.board.title, project_id: target.board.project_id }} onClose={() => { setTarget(null); bump() }} /></Suspense>}
      {target?.mode === 'rename' && <RenameDialog board={target.board} onClose={() => setTarget(null)} />}
      {(target?.mode === 'copy' || target?.mode === 'template') && <CopyDialog board={target.board} template={target.mode === 'template'} onClose={() => setTarget(null)} />}
    </>
  )
}

/** 그림을 못 받으면(지난 주소 등) 빈 칸 대신 연필 표시 */
function Thumb({ src }: { src: string }) {
  const [bad, setBad] = useState('')
  return bad === src ? <span className="bcard-none"><PenLine size={18} /></span> : <img src={src} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBad(src)} />
}

/** 카드 메뉴: 바깥을 누르거나 Esc 로 닫힘 · 위아래 화살표로 옮김 */
function CardMenu({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const el = ref.current
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const items = () => [...(el?.querySelectorAll<HTMLElement>('button, a') ?? [])]
    items()[0]?.focus({ preventScroll: true })
    el?.scrollIntoView({ block: 'nearest' })
    const down = (e: PointerEvent) => { const li = el?.closest('li'); if (!(e.target instanceof Node) || !(el?.contains(e.target) || li?.querySelector('button.bcard-more')?.contains(e.target))) close.current() }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close.current(); opener?.focus({ preventScroll: true }); return }
      if (e.key === 'Tab') { close.current(); return }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      const list = items(), at = list.indexOf(document.activeElement as HTMLElement)
      e.preventDefault()
      list[(at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus()
    }
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key) }
  }, [])
  return <div ref={ref} className="bcard-menu" role="menu">{children}</div>
}

function RenameDialog({ board, onClose }: { board: ProjectBoard; onClose: () => void }) {
  const { api, bump, toast } = useApp()
  const [name, setName] = useState(board.title)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    if (!name.trim() || busy) return
    setBusy(true)
    try { await api.renameBoard(board.id, name); bump(); onClose() } catch (e) { toast(e instanceof Error ? e.message : '이름을 바꾸지 못했습니다.') } finally { setBusy(false) }
  }
  return (
    <Modal title="이름 바꾸기" onClose={onClose}
      actions={<><button type="button" className="btn btn-ghost" onClick={onClose}>취소</button><button type="button" className="btn btn-primary" onClick={() => void run()} disabled={busy || !name.trim()}>저장</button></>}>
      <form onSubmit={e => { e.preventDefault(); void run() }}>
        <label className="vf-field wide"><span>보드 이름</span><input className="input" autoFocus value={name} maxLength={60} onChange={e => setName(e.target.value)} onFocus={e => e.target.select()} /></label>
      </form>
    </Modal>
  )
}

/** 복사 · 템플릿으로 저장 */
function CopyDialog({ board, template, onClose }: { board: ProjectBoard; template: boolean; onClose: () => void }) {
  const { api, bump, toast } = useApp()
  const projects = useAsync(() => api.listProjects(), [api], [] as Project[])
  const [to, setTo] = useState<string>(board.project_id ?? '')
  const [name, setName] = useState(template || board.is_template ? board.title : `${board.title} 사본`)
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      await api.copyBoard(board.id, { projectId: to || null, title: name, template })
      bump()
      const where = template ? '템플릿' : to ? projects.data.find(p => p.id === to)?.name ?? '프로젝트' : '공통 위클리 보드'
      toast(`'${name}' 을(를) ${where}${template ? '으로 저장했습니다.' : '에 복사했습니다.'}`)
      onClose()
    } catch (e) { toast(e instanceof Error ? e.message : '복사하지 못했습니다.') } finally { setBusy(false) }
  }
  return (
    <Modal title={template ? '템플릿으로 저장' : '복사해서 새 보드'} onClose={onClose}
      actions={<><button type="button" className="btn btn-ghost" onClick={onClose}>취소</button><button type="button" className="btn btn-primary" onClick={() => void run()} disabled={busy || !name.trim()}>{template ? '템플릿으로 저장' : '복사'}</button></>}>
      <div className="col gap-10">
        <p className="pboards-note">{template ? '이 보드의 그림을 틀로 저장합니다. ‘새 보드’를 만들 때 이 틀을 고르면 같은 그림에서 시작합니다. 원래 보드는 그대로입니다.' : '이 보드의 그림을 그대로 복사해 새 보드를 만듭니다. 원래 보드는 그대로입니다.'}</p>
        <label className="vf-field wide"><span>{template ? '템플릿 이름' : '새 보드 이름'}</span><input className="input" value={name} maxLength={60} onChange={e => setName(e.target.value)} /></label>
        {!template && <PlacePick value={to} onChange={setTo} projects={projects.data} />}
      </div>
    </Modal>
  )
}

export function PlacePick({ value, onChange, projects }: { value: string; onChange: (v: string) => void; projects: Project[] }) {
  return (
    <label className="vf-field wide"><span>어디에</span>
      <select className="input" value={value} onChange={e => onChange(e.target.value)}>
        <option value="">공통 (프로젝트 없음)</option>
        <ProjectOptions projects={projects} />
      </select>
    </label>
  )
}
