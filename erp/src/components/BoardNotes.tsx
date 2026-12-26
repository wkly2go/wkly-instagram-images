// 화이트보드 › 노트 칸 (2026-12-26 대표 '화이트보드에 노션의 기능을 담아 회의록 작성이나 아이디어 노트에 사용할 수 있도록 만들어')
//  - 보드 옆에서 노션처럼 씀: '/' 로 블록 고르기 · 줄 왼쪽 손잡이로 옮기기 · '# ' '- ' '[] ' · 표 · 접는 목록 · '@' 로 사람과 날짜
//  - 1초쯤 뒤 저절로 저장 · 같은 노트를 함께 쓰면 블록마다 합침(lib/noteDoc.ts mergeNotes)
//  - 이어지는 것: 회의록으로 저장 → 결재 회의록 + 드라이브 03.회의록 + 할 일 후보 / 메모지로 → 보드에 붙임
//  - 사진 · 파일 블록은 없음(파일은 드라이브 · 사진은 보드에 — 드라이브 연동 규칙)
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Copy, Download, FileText, History, Info, ListChecks, Lightbulb, Maximize2, Minimize2, NotebookPen, Save, Star, StickyNote, Trash2, X } from 'lucide-react'
import { BlockNoteSchema, defaultBlockSpecs, defaultProps, filterSuggestionItems } from '@blocknote/core'
import { ko } from '@blocknote/core/locales'
import { createReactBlockSpec, getDefaultReactSlashMenuItems, SuggestionMenuController, useCreateBlockNote } from '@blocknote/react'
import { BlockNoteView } from '@blocknote/mantine'
import '@blocknote/mantine/style.css'
import { useApp, useAsync } from '../lib/app'
import { meetingDay, meetingNames, meetingWhen, type MeetingFields } from '../lib/boardMeeting'
import { relativeLabel, todayKey } from '../lib/date'
import type { BoardNote, NoteBacklink } from '../lib/noteApi'
import { inlineText, mergeNotes, NOTE_KINDS, noteTemplate, noteText, sameBlock, stickyLines, type NoteBlock, type NoteKind } from '../lib/noteDoc'
import { Link, useRouter } from '../lib/router'
import { inAppPath } from '../lib/inAppLink'
import type { Approval } from '../lib/types'
import { ask } from './Ask'
import type { MeetingSource } from './BoardMeeting'
import { MeetingTodos } from './MeetingTodos'
import { Modal } from './ui'
import './BoardNotes.css'

const BoardHistory = lazy(() => import('./BoardHistory'))

export interface NoteDraft { fields: MeetingFields; startMs: number; audioUrl: string | null }
export interface NotesProps {
  boardId: string
  projectId: string | null
  boardTitle: string
  /** 회의 녹음이 끝나면 넘어오는 것 → 회의록 노트를 저절로 만듦 */
  draft: NoteDraft | null
  onDraftUsed: () => void
  onStickies: (lines: string[]) => void
  wide: boolean
  onWide: () => void
  onClose: () => void
}
const { image: _i, video: _v, audio: _a, file: _f, ...blockSpecs } = defaultBlockSpecs
/** 강조 상자: 눈에 띄어야 할 말 (노션의 콜아웃) */
const callout = createReactBlockSpec({ type: 'callout', propSchema: { textColor: defaultProps.textColor }, content: 'inline' }, { render: p => <div className="bn-callout"><Info size={15} aria-hidden="true" /><div className="bn-callout-t" ref={p.contentRef} /></div> })
const schema = BlockNoteSchema.create({ blockSpecs: { ...blockSpecs, callout: callout() } })
/** 고르기 창은 낱말 첫머리에서만 — '12/30' · 메일 주소에서 열려 엔터를 가로채지 않게 */
const atWordStart = (tr: { selection: { $from: { parentOffset: number; parent: { textBetween(a: number, b: number, c?: string, d?: string): string } } } }) => {
  const f = tr.selection.$from
  return !/\S$/.test(f.parent.textBetween(0, f.parentOffset, ' ', 'x').replace(/[/@]$/, ''))
}
const ICON = { 회의록: FileText, 아이디어: Lightbulb, 노트: NotebookPen }
const md = (key: string) => { const [, m, d] = key.split('-'); return `${Number(m)}/${Number(d)}` }

export default function BoardNotes({ meeting, link, ...p }: NotesProps & { meeting: MeetingSource; link: string | null }) {
  const { api, me, toast, profileName } = useApp()
  const [tick, setTick] = useState(0)
  const [open, setOpen] = useState<string | null>(link)
  useEffect(() => { if (link) setOpen(link) }, [link])
  const { data: list, loading } = useAsync(() => api.listBoardNotes(p.boardId), [api, p.boardId, tick], [] as BoardNote[])
  const { navigate } = useRouter()
  // 즐겨찾기(사람마다 따로) · 이 보드를 글에서 연결한 다른 보드의 노트
  const { data: stars } = useAsync(() => api.starredBoardNotes().then(l => l.map(n => n.id)).catch(() => []), [api, p.boardId, tick], [] as string[])
  const { data: from } = useAsync(() => api.noteBacklinks({ board: p.boardId }).catch(() => []), [api, p.boardId, tick], [] as NoteBacklink[])
  const sorted = [...list.filter(n => stars.includes(n.id)), ...list.filter(n => !stars.includes(n.id))]
  const star = async (id: string, on: boolean) => { try { await api.starBoardNote(id, on); setTick(t => t + 1) } catch (e) { toast(e instanceof Error ? e.message : '즐겨찾기를 바꾸지 못했습니다.') } }
  const create = useCallback(async (kind: NoteKind, d?: NoteDraft) => {
    try {
      const at = d?.startMs ?? Date.now()
      const title = d?.fields.title.trim() || (kind === '회의록' ? `${meetingWhen(at).slice(5, 10).replace('-', '.')} 회의` : kind === '아이디어' ? '새 아이디어' : '새 노트')
      const n = await api.createBoardNote(p.boardId, kind, title.slice(0, 80), noteTemplate(kind, { when: meetingWhen(at), where: d?.fields.where, who: d ? d.fields.who : me.name, agenda: d?.fields.agenda, decisions: d?.fields.decisions, todos: d?.fields.todos, transcript: d?.fields.transcript, audioUrl: d?.audioUrl }))
      setOpen(n.id)
      setTick(t => t + 1)
      if (d) toast('녹음한 회의로 회의록 노트를 만들었습니다.')
    } catch (e) { toast(e instanceof Error ? e.message : '노트를 만들지 못했습니다.') }
  }, [api, me.name, p.boardId, toast])
  const used = useRef<NoteDraft | null>(null)
  useEffect(() => { if (p.draft && used.current !== p.draft) { used.current = p.draft; p.onDraftUsed(); void create('회의록', p.draft) } }, [p.draft, create]) // eslint-disable-line react-hooks/exhaustive-deps
  // 노트에서 친 글쇠가 보드의 단축키 · 붙여넣기로 새지 않게
  const stop = (e: { stopPropagation(): void }) => e.stopPropagation()
  return (
    <aside className="bnotes" aria-label="노트" onKeyDown={stop} onKeyUp={stop} onPaste={stop} onCopy={stop} onCut={stop} onWheel={stop}>
      {open ? <NoteEditor key={open} id={open} {...p} meeting={meeting} starred={stars.includes(open)} onStar={on => void star(open, on)} onOpen={setOpen} onBack={() => { setOpen(null); setTick(t => t + 1) }} /> : (
        <>
          <div className="bnotes-head"><b>노트</b><span className="grow" /><PanelButtons {...p} /></div>
          <div className="bnotes-new" role="group" aria-label="새 노트">
            {NOTE_KINDS.map(k => { const I = ICON[k]; return <button key={k} type="button" className="btn btn-outline btn-sm" onClick={() => void create(k)}><I size={13} /> {k === '노트' ? '빈 노트' : k}</button> })}
          </div>
          {!loading && !list.length && <p className="bnotes-empty">아직 노트가 없습니다. 위에서 종류를 고르면 틀이 채워진 새 노트가 열립니다.</p>}
          <ul className="bnotes-list">
            {sorted.map(n => { const I = ICON[n.kind], on = stars.includes(n.id); return <li key={n.id}><button type="button" onClick={() => setOpen(n.id)}><I size={14} /><b>{n.title}</b><span>{n.kind} · {profileName(n.updated_by ?? n.created_by)} · {relativeLabel(n.updated_at)}</span></button><StarButton on={on} title={n.title} onStar={v => void star(n.id, v)} /></li> })}
          </ul>
          {from.length > 0 && <Backlinks title="이 보드를 연결한 노트" list={from} onGo={navigate} />}
        </>
      )}
    </aside>
  )
}

function StarButton({ on, title, onStar }: { on: boolean; title: string; onStar: (on: boolean) => void }) {
  return <button type="button" className={`icon-btn bnotes-star${on ? ' on' : ''}`} aria-pressed={on} onClick={() => onStar(!on)} title={on ? '즐겨찾기 빼기' : '즐겨찾기 — 위클리 보드 첫 화면과 목록 맨 위에'} aria-label={`${title} 즐겨찾기`}><Star size={14} fill={on ? 'currentColor' : 'none'} /></button>
}
/** 이 노트 · 이 보드를 글에서 연결한 노트 */
function Backlinks({ title, list, onGo }: { title: string; list: NoteBacklink[]; onGo: (path: string) => void }) {
  return <section className="bnotes-back" aria-label={title}><h6>{title} {list.length}</h6><ul>{list.map(n => {
    const I = ICON[n.kind], path = `/board?id=${n.board_id}&note=${n.id}`
    return <li key={n.id}><a href={path} onClick={e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); onGo(path) }}><I size={14} /><b>{n.title}</b><span>{n.board} · {relativeLabel(n.updated_at)}</span></a></li>
  })}</ul></section>
}

function PanelButtons({ wide, onWide, onClose }: Pick<NotesProps, 'wide' | 'onWide' | 'onClose'>) {
  return <>
    <button type="button" className="icon-btn bnotes-wide" onClick={onWide} title={wide ? '보드와 나란히' : '노트를 넓게'} aria-label={wide ? '보드와 나란히' : '노트를 넓게'}>{wide ? <Minimize2 size={14} /> : <Maximize2 size={14} />}</button>
    <button type="button" className="icon-btn" onClick={onClose} title="노트 닫기" aria-label="노트 닫기"><X size={14} /></button>
  </>
}

type EdProps = NotesProps & { id: string; meeting: MeetingSource; onBack: () => void; starred: boolean; onStar: (on: boolean) => void; onOpen: (id: string) => void }
function NoteEditor(p: EdProps) {
  const { api } = useApp()
  const [round, setRound] = useState(0)
  const { data, loading, error } = useAsync(() => api.getBoardNote(p.id), [api, p.id, round], null)
  if (data) return <NoteBody key={data.note.version + ':' + round} {...p} note={data.note} doc={data.doc} onReload={() => setRound(r => r + 1)} />
  return <div className="bnotes-head"><button type="button" className="icon-btn" onClick={p.onBack} aria-label="노트 목록"><ArrowLeft size={14} /></button><span>{loading ? '노트를 여는 중입니다.' : error ? '노트를 열지 못했습니다.' : '지웠거나 찾을 수 없는 노트입니다.'}</span></div>
}

function NoteBody({ note, doc, meeting, projectId, boardId, onBack, onStickies, onReload, starred, onStar, onOpen, ...panel }: EdProps & { note: BoardNote; doc: NoteBlock[]; onReload: () => void }) {
  const { api, me, profiles, toast } = useApp()
  const [past, setPast] = useState(false)
  const { data: from } = useAsync(() => api.noteBacklinks({ note: note.id }).catch(() => []), [api, note.id], [] as NoteBacklink[])
  const { navigate } = useRouter()
  const [title, setTitle] = useState(note.title)
  const [state, setState] = useState<'저장됨' | '저장 전' | '저장 중' | '저장 안 됨'>('저장됨')
  const [filed, setFiled] = useState<Approval | null>(null)
  const [filedId, setFiledId] = useState(note.approval_id)
  const [busy, setBusy] = useState(false)
  const editor = useCreateBlockNote({ schema, dictionary: { ...ko, placeholders: { ...ko.placeholders, default: "글을 쓰거나 '/' 를 눌러 고르세요" } }, initialContent: doc.length ? (doc as never) : undefined })

  // ── 저장: 1초쯤 뒤 · 화면을 떠날 때 · 어긋나면 블록마다 합쳐 다시
  const now = useRef({ title: note.title, doc })
  const base = useRef({ title: note.title, doc, version: note.version })
  const dirty = useRef(false), saving = useRef(false), gone = useRef(false), timer = useRef(0)
  /** 합친 글을 편집기에: 바뀐 블록만 고쳐 커서가 튀지 않게 */
  const show = useCallback((next: NoteBlock[]) => {
    const cur = editor.document as never as NoteBlock[]
    if (cur.length === next.length && cur.every((x, i) => x.id === next[i].id)) { next.forEach((x, i) => { if (!sameBlock(x, cur[i])) editor.updateBlock(x.id, x as never) }) }
    else {
      const at = editor.isFocused() ? editor.getTextCursorPosition().block.id : null
      editor.replaceBlocks(editor.document, next as never)
      if (at && editor.getBlock(at)) editor.setTextCursorPosition(at, 'end')
    }
    now.current.doc = editor.document as never
  }, [editor])
  const flush = useCallback(async (): Promise<boolean> => {
    window.clearTimeout(timer.current)
    if (saving.current) return false
    if (!dirty.current) return true
    saving.current = true
    if (!gone.current) setState('저장 중')
    try {
      for (let i = 0; i < 4; i++) {
        dirty.current = false
        const sent = { title: now.current.title, doc: JSON.parse(JSON.stringify(now.current.doc)) as NoteBlock[] }
        const r = await api.saveBoardNote(note.id, sent.title, sent.doc, base.current.version)
        if (r.ok) { base.current = { ...sent, version: r.version }; if (!dirty.current) break; continue }
        const merged = mergeNotes(base.current.doc, now.current.doc, r.doc)
        if (now.current.title === base.current.title) { now.current.title = r.title; if (!gone.current) setTitle(r.title) }
        base.current = { title: r.title, doc: r.doc, version: r.version }
        if (gone.current) now.current.doc = merged
        else show(merged)
        dirty.current = true
      }
      if (!gone.current) setState(dirty.current ? '저장 전' : '저장됨')
      return !dirty.current
    } catch (e) {
      dirty.current = true
      if (!gone.current) { setState('저장 안 됨'); timer.current = window.setTimeout(() => void flush(), 8000) }
      else toast(e instanceof Error ? `노트를 저장하지 못했습니다 — ${e.message}` : '노트를 저장하지 못했습니다.')
      return false
    } finally { saving.current = false; if (dirty.current && !gone.current) { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => void flush(), 3000) } }
  }, [api, note.id, show, toast])
  const touch = () => { dirty.current = true; setState('저장 전'); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => void flush(), 1200) }
  useEffect(() => {
    gone.current = false
    const hide = () => { if (document.hidden) void flush() }
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) { void flush(); e.preventDefault(); e.returnValue = '' } }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('beforeunload', warn)
    return () => { gone.current = true; document.removeEventListener('visibilitychange', hide); window.removeEventListener('beforeunload', warn); void flush() }
  }, [flush])
  // 다른 사람이 고친 것: 화면이 보이는 동안 4초마다 버전만 확인
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.hidden || dirty.current || saving.current || editor.prosemirrorView?.composing) return
      void api.boardNoteVersion(note.id).then(async v => {
        if (v == null || v <= base.current.version) return
        const r = await api.getBoardNote(note.id)
        if (!r || gone.current || dirty.current || saving.current || editor.prosemirrorView?.composing) return
        base.current = { title: r.note.title, doc: r.doc, version: r.note.version }
        now.current.title = r.note.title
        setTitle(r.note.title)
        applying.current = true
        try { show(r.doc) } finally { applying.current = false }
      }).catch(() => undefined)
    }, 4000)
    return () => window.clearInterval(t)
  }, [api, editor, note.id, show])
  const applying = useRef(false)

  const file = async () => {
    setBusy(true)
    try {
      if (!(await flush()) && dirty.current) throw new Error('노트를 먼저 저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.')
      const name = `회의록 · ${now.current.title.trim() || '회의'}`
      const content = noteText(now.current.title, now.current.doc)
      const a = await api.createApproval({ kind: '회의록', title: name, content, approver_id: null, target_id: null, amount: null, payload: { project_id: projectId, board_id: boardId, note_id: note.id } as never })
      setFiledId(a.id)
      await api.boardNoteFiled(note.id, a.id).catch(() => undefined)
      let drive = ''
      if (projectId) {
        const t = Date.now()
        const up = await meeting.upload(new File([content], meetingNames(t, 'audio/webm').minutes, { type: 'text/plain' }), projectId, meetingDay(t)).catch(() => null)
        drive = up ? ` 드라이브 ${up.path.replace(/\//g, ' › ')} 에도 저장했습니다.` : ' 드라이브에는 저장하지 못했습니다.'
      }
      toast(`보고 · 결재에 회의록으로 저장했습니다.${drive}`)
      setFiled(a)
    } catch (e) { toast(e instanceof Error ? e.message : '회의록으로 저장하지 못했습니다.') } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!(await ask(`'${title}' 노트를 지울까요? 30일 동안 위클리 보드 화면의 휴지통에서 되살릴 수 있습니다.`))) return
    try { await api.deleteBoardNote(note.id); dirty.current = false; toast('노트를 휴지통으로 옮겼습니다.'); onBack() } catch (e) { toast(e instanceof Error ? e.message : '지우지 못했습니다.') }
  }
  const stick = () => {
    const sel = editor.getSelection()?.blocks as never as NoteBlock[] | undefined
    const lines = stickyLines(sel?.length ? sel : now.current.doc)
    if (!lines.length) { toast('메모지로 만들 줄이 없습니다. 목록으로 적은 줄이 메모지가 됩니다.'); return }
    onStickies(lines)
  }
  /** 할 일로: 회의록으로 저장하지 않고도 체크 목록을 바로 */
  const [todoOf, setTodoOf] = useState<Approval | null>(null)
  const toTasks = () => {
    const content = noteText(now.current.title, now.current.doc)
    if (!/할 일 \(담당/.test(content)) { toast("체크 목록이 없습니다. '[] ' 를 치면 체크 목록이 됩니다."); return }
    setTodoOf({ id: note.id, title: now.current.title, content, payload: { project_id: projectId } } as never as Approval)
  }
  const duplicate = async () => {
    if (!(await flush())) { toast('노트를 먼저 저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); return }
    try { await api.createBoardNote(boardId, note.kind, `${now.current.title} 사본`.slice(0, 80), JSON.parse(JSON.stringify(now.current.doc)) as NoteBlock[]); toast('사본을 만들었습니다. 노트 목록에 있습니다.') } catch (e) { toast(e instanceof Error ? e.message : '사본을 만들지 못했습니다.') }
  }
  const download = async (kind: 'docx' | 'md') => {
    try {
      const { noteFile } = await import('../lib/noteExport')
      const f = await noteFile(kind, now.current.title, now.current.doc)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(f); a.download = f.name; a.rel = 'noopener'; a.style.display = 'none'
      document.body.appendChild(a); a.click()
      window.setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href) }, 10_000)
    } catch (e) { toast(e instanceof Error ? e.message : '파일을 만들지 못했습니다.') }
  }
  /** 인트라넷 주소로 — 이 보드의 다른 노트는 이 칸에서 바로 */
  const go = (path: string) => void flush().then(ok => {
    if (!ok && dirty.current) return void toast('노트가 아직 저장되지 않았습니다. 잠시 뒤 다시 눌러 주세요.')
    const u = new URL(path, window.location.origin), other = u.searchParams.get('note')
    if (u.pathname === '/board' && u.searchParams.get('id') === boardId && other) { if (other !== note.id) onOpen(other) } else navigate(path)
  })
  // '@' 로 이어 줄 화면: 프로젝트 · 할 일 · 다른 보드 · 노트 (처음 '@' 를 칠 때 한 번 받음)
  const places = useRef<Promise<{ title: string; group: string; path: string }[]> | null>(null)
  const loadPlaces = () => (places.current ??= Promise.all([api.listProjects().catch(() => []), api.listTasks().catch(() => []), api.listAllBoards().catch(() => []), api.recentBoardNotes(500).catch(() => [])]).then(([ps, ts, bs, ns]) => [
    ...ps.map(x => ({ title: x.name, group: '프로젝트', path: `/projects?id=${x.id}` })),
    ...ts.filter(x => x.status !== '완료').map(x => ({ title: x.title, group: '할 일', path: `/projects?view=mine&task=${x.id}` })),
    ...bs.filter(x => x.id !== boardId && !x.is_template).map(x => ({ title: x.title, group: '위클리 보드', path: `/board?id=${x.id}` })),
    ...ns.filter(x => x.id !== note.id).map(x => ({ title: x.title, group: '노트', path: `/board?id=${x.board_id}&note=${x.id}` })),
  ]))
  const people = profiles.filter(x => x.active && !x.is_agent)
  const mentions = async (q: string) => {
    const today = todayKey(), add = (n: number) => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
    const put = (t: string) => () => editor.insertInlineContent([{ type: 'text', text: `@${t}`, styles: { bold: true } }, { type: 'text', text: ' ', styles: {} }] as never)
    const days = [['오늘', 0], ['내일', 1], ['모레', 2], ['일주일 뒤', 7]] as const
    const link = (t: string, path: string) => () => editor.insertInlineContent([{ type: 'link', href: window.location.origin + path, content: t }, { type: 'text', text: ' ', styles: {} }] as never)
    // 이름이 많아 한 글자라도 친 뒤에만 · 묶음마다 여섯 줄까지
    const all = q.trim() ? filterSuggestionItems((await loadPlaces()).map(x => ({ title: x.title, group: x.group, onItemClick: link(x.title, x.path) })), q) : []
    const linked = ['프로젝트', '할 일', '위클리 보드', '노트'].flatMap(g => all.filter(x => x.group === g).slice(0, 6))
    return [...filterSuggestionItems([
      ...people.map(x => ({ title: x.name, group: '담당', onItemClick: put(x.name) })),
      ...days.map(([t, n]) => ({ title: `${t} (${md(add(n))})`, group: '기한', onItemClick: put(md(add(n))) })),
    ], q), ...linked]
  }
  if (past) return <Suspense fallback={null}><BoardHistory back itemId={note.id} what="노트" before={flush} after={onReload} show={async d => ({ text: noteText('', (Array.isArray(d) ? d : []) as NoteBlock[]).trim() })} onClose={() => setPast(false)} /></Suspense>
  const slash = async (q: string) => {
    const box = { title: '강조 상자', group: '기본 블록', aliases: ['callout', '콜아웃', '알림', '중요'], icon: <Info size={18} />, subtext: '눈에 띄어야 할 말', onItemClick: () => { const at = editor.getTextCursorPosition().block; const empty = !inlineText(at.content).trim(); const [made] = empty ? [editor.updateBlock(at, { type: 'callout', content: [] } as never)] : editor.insertBlocks([{ type: 'callout' }] as never, at, 'after'); editor.setTextCursorPosition(made as never, 'end') } }
    // 같은 묶음('기본 블록')끼리 붙어 있어야 제목이 한 번만 나옴
    const items = getDefaultReactSlashMenuItems(editor as never), at = items.map(v => v.group).lastIndexOf(box.group) + 1
    return filterSuggestionItems([...items.slice(0, at), box, ...items.slice(at)], q)
  }
  return (
    <>
      <div className="bnotes-head">
        <button type="button" className="icon-btn" onClick={() => void flush().finally(onBack)} title="노트 목록" aria-label="노트 목록"><ArrowLeft size={14} /></button>
        <span className="bnotes-state" role="status"><span className="bnotes-kind">{note.kind} · </span>{state}</span>
        <span className="grow" />
        <StarButton on={starred} title={title} onStar={onStar} />
        <button type="button" className="icon-btn" onClick={() => void duplicate()} title="사본 만들기" aria-label="사본 만들기"><Copy size={14} /></button>
        <button type="button" className="icon-btn" onClick={() => void download('docx')} title="워드 파일로 받기" aria-label="워드 파일로 받기"><Download size={14} /></button>
        <button type="button" className="icon-btn" onClick={() => void flush().then(() => setPast(true))} title="지난 모습 — 저절로 남은 앞 글을 보고 되돌리기" aria-label="지난 모습"><History size={14} /></button>
        {(note.created_by === me.id || me.role === 'admin') && <button type="button" className="icon-btn" onClick={() => void remove()} title="노트 지우기" aria-label="노트 지우기"><Trash2 size={14} /></button>}
        <PanelButtons {...panel} />
      </div>
      <div className="bnotes-page" onClickCapture={e => {
        // 인트라넷 주소는 새 창 대신 이 화면에서
        const a = (e.target as HTMLElement).closest('a[href]'), path = a && inAppPath((a as HTMLAnchorElement).href, window.location.origin)
        if (path && !e.metaKey && !e.ctrlKey) { e.preventDefault(); e.stopPropagation(); go(path) }
      }}>
        <input className="bnotes-title" value={title} maxLength={80} placeholder="제목" aria-label="노트 제목" onChange={e => { setTitle(e.target.value); now.current.title = e.target.value; touch() }} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); editor.focus() } }} />
        <BlockNoteView editor={editor} theme={document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'} emojiPicker={false} filePanel={false} comments={false} slashMenu={false}
          onChange={() => { now.current.doc = editor.document as never; if (!applying.current) touch() }}>
          <SuggestionMenuController triggerCharacter="/" shouldOpen={atWordStart} getItems={slash as never} />
          <SuggestionMenuController triggerCharacter="@" shouldOpen={atWordStart} getItems={mentions} />
        </BlockNoteView>
        {from.length > 0 && <Backlinks title="이 노트를 연결한 노트" list={from} onGo={go} />}
      </div>
      <div className="bnotes-foot">
        <button type="button" className="btn btn-outline btn-sm" onClick={stick} title="목록으로 적은 줄을 메모지로 만들어 보드에 붙임 (줄을 골라 두면 고른 줄만)"><StickyNote size={13} /> 메모지로 붙이기</button>
        <button type="button" className="btn btn-outline btn-sm" onClick={toTasks} title="체크 목록의 줄을 담당 · 기한과 함께 할 일로"><ListChecks size={13} /> 할 일로</button>
        <span className="grow" />
        {filedId && <Link to={`/approvals?id=${filedId}`} className="link-btn">저장한 회의록</Link>}
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void file()} title="보고 · 결재 회의록 + 프로젝트 드라이브 03.회의록 + 할 일 후보"><Save size={13} /> {busy ? '저장 중' : '회의록으로 저장'}</button>
      </div>
      {todoOf && <Modal title="체크 목록을 할 일로" wide onClose={() => setTodoOf(null)} actions={<button type="button" className="btn btn-primary" onClick={() => setTodoOf(null)}>닫기</button>}><MeetingTodos a={todoOf} /></Modal>}
      {filed && <Modal title="회의록을 저장했습니다" onClose={() => setFiled(null)} actions={<button type="button" className="btn btn-primary" onClick={() => setFiled(null)}>닫기</button>}>
        <p className="t-small">체크하지 않은 항목을 할 일로 만들 수 있습니다.</p>
        <MeetingTodos a={filed} />
      </Modal>}
    </>
  )
}
