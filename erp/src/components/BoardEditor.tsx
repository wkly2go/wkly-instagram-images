// 협업 화이트보드 편집기 — 팀원 화면용 (/board 화면 · 프로젝트 화면이 함께 씀)
// 실제 편집기는 BoardEditorCore.tsx (외부 협업방의 외부인 화면도 같이 씀 · 2026-11-27). 여기는 인트라넷 API · 로그인한 사람 · 알림 · 피그마 불러오기를 넘겨 줄 뿐.
import { OFFICE_URL, openOffice } from '../lib/office'
import { fromDrive } from '../lib/boardHandoff'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { envReady } from '../lib/sameEnv'
import { UserPlus } from 'lucide-react'
import { useApp } from '../lib/app'
import { useRouter } from '../lib/router'
import BoardEditorCore, { type OutsideProps } from './BoardEditorCore'
import { countLabel } from '../lib/collabStaff'
import { useBoardRooms, useCollabUnread } from './CollabChat'
import type { ShareBoard } from './BoardShare'
import './BoardShare.css'
import { BoardFigmaImport } from './BoardFigmaImport'
import type { MeetingSource } from './BoardMeeting'
import type { BoardScene } from '../lib/board'
import type { NewBoardStyle } from '../lib/boardStyles'

// 글 편집기(BlockNote · 무료 오픈소스)는 노트를 열 때만 불러옴
const BoardNotes = lazy(() => import('./BoardNotes'))
const BoardTalk = lazy(() => import('./BoardTalk'))
const BoardHistory = lazy(() => import('./BoardHistory'))
const BoardShare = lazy(() => import('./BoardShare').then(m => ({ default: m.BoardShare })))
const BoardChat = lazy(() => import('./BoardShare').then(m => ({ default: m.BoardChat })))
/** 외부 대화 칸을 펴 두었는지 (이 기기에서 기억) */
const CHAT_KEY = 'wkly-board-outside'
/** 이보다 좁으면 처음에는 접어 둠 — 대화를 펴면 그리기 판이 700px 아래로 줄어 편집기가 휴대폰 모양이 됨 */
const CHAT_WIDE = 1440

type Props = { id: string; embedded?: boolean; onClose?: () => void }
/** 다른 PC 에서 쓰던 칸 · 도구 모양을 먼저 받고 엶 (lib/sameEnv.ts · 2027-01-02) */
export default function BoardEditor(p: Props) {
  const [ready, setReady] = useState(false)
  useEffect(() => { let on = true; void envReady().then(() => { if (on) setReady(true) }); return () => { on = false } }, [])
  return ready ? <Editor {...p} /> : null
}
function Editor({ id, embedded = false, onClose }: Props) {
  const { api, me, toast, bump } = useApp()
  // 외부인과 공유 (2026-12-31): 공유한 방이 있으면 '외부 공유 중' + 옆 대화 칸. 넓은 화면에서만 처음부터 펴 둠
  const { rooms, reload: reloadRooms } = useBoardRooms(id)
  const outRooms = rooms ?? []
  const { unread, reload: reloadUnread } = useCollabUnread(outRooms.length > 0)
  const [chatOn, setChatOn] = useState(() => { try { return !embedded && window.innerWidth >= CHAT_WIDE && localStorage.getItem(CHAT_KEY) !== '0' } catch { return false } })
  const [sharing, setSharing] = useState<ShareBoard | null>(null)
  const moved = useRef<((projectId: string) => void) | null>(null)
  const openChat = (on: boolean) => { setChatOn(on); try { if (!embedded && window.innerWidth >= CHAT_WIDE) localStorage.setItem(CHAT_KEY, on ? '1' : '0') } catch { /* 기억하지 못해도 됨 */ } }
  const waiting = outRooms.reduce((n, r) => n + (unread[r.room.id] ?? 0), 0)
  const outside = ({ board, busy, phone, free, onProject }: OutsideProps) => {
    if (board.is_template || !rooms) return { head: null, side: null }
    const open = chatOn && !busy
    const share = (room?: string) => { moved.current = onProject; setSharing({ id: board.id, title: board.title, project_id: board.project_id ?? null, room }) }
    return {
      head: <>
        {outRooms.length > 0 && <button type="button" className={`btn btn-outline btn-sm board-outbtn${open ? ' on' : ''}`} aria-pressed={open} aria-label={`외부 공유 중 · 대화 ${open ? '접기' : '열기'}${waiting ? ` · 새 글 ${waiting}` : ''}`} title={`외부 공유 중 · ${outRooms.map(r => r.room.title).join(' · ')}`} onClick={() => { if (!open) free(); openChat(!open) }}><i aria-hidden="true" />외부<span className="board-out-long"> 공유 중</span>{waiting > 0 && <em>{countLabel(waiting)}</em>}</button>}
        {!outRooms.length && <button type="button" className="btn btn-outline btn-sm board-sharebtn" onClick={() => share()} title="외부인과 공유 — 로그인 없이 이 보드와 대화만 보는 링크 만들기" aria-label="외부인과 공유"><UserPlus size={13} /><span className="board-share-word"> <span className="board-share-long">외부인과 </span>공유</span></button>}
      </>,
      side: open && outRooms.length > 0 ? <Suspense fallback={null}><BoardChat rooms={outRooms} unread={unread} phone={phone} onRead={reloadUnread} onManage={share} onClose={() => openChat(false)} /></Suspense> : null,
      close: () => openChat(false),
    }
  }
  const { query } = useRouter()
  const linkNote = embedded ? null : query.get('note'), linkTalk = embedded ? null : query.get('comment')
  // 드라이브 ↔ 인트라넷 연동 규칙: 보드 PDF 는 그 프로젝트 드라이브(수신방)에 새 파일로 — 기존 자료는 안 건드림
  const saveToDrive = async (file: File, projectId: string) => {
    const { uploadLarge } = await import('../lib/gdrive')
    const s = await api.inboxUploadStart(projectId, { name: file.name, mime: file.type, size: file.size })
    const g = await uploadLarge('', file, s.folder_id, async () => s.url)
    await api.inboxUploadDone(projectId, { file_id: g.id, folder_id: s.folder_id, kind: s.kind, name: file.name })
  }
  // 회의 녹음 (2026-12-21): 녹음 · 받아쓴 글 · 회의록 글 → 프로젝트 드라이브 01.협의자료/03.회의록/<YYMMDD>_회의 (새 파일만) · 회의록은 보고 · 결재 '회의록'으로
  const meeting = useMemo<MeetingSource>(() => ({
    async upload(file, projectId, day) {
      const s = await api.meetingUploadStart(projectId, { name: file.name, mime: file.type || 'application/octet-stream', size: file.size, day })
      if (!s) return null
      const { uploadLarge } = await import('../lib/gdrive')
      const g = await uploadLarge('', file, s.folder_id, async () => s.url)
      // 우리가 올린 것 — 드라이브 자동 정리가 수신 자료로 다시 올리지 않게 기록
      if (g.id) await api.submitDocDone(projectId, { file_id: g.id, folder_id: s.folder_id }).catch(() => null)
      return { url: g.webViewLink ?? (g.id ? `https://drive.google.com/file/d/${g.id}/view` : ''), folderUrl: `https://drive.google.com/drive/folders/${s.folder_id}`, path: s.path }
    },
    async saveMinutes(p) {
      await api.createApproval({ kind: '회의록', title: p.title, content: p.content, approver_id: null, target_id: null, amount: null, payload: { project_id: p.projectId, board_id: p.boardId } as never })
    },
  }), [api])
  // 피그마 페이지 연결: 피그마는 읽기만(주소로 프레임 목록 · 요소 · 바뀐 시각)
  const figmaSync = useMemo(() => ({ outline: (url: string) => api.figmaOutline(url), live: (url: string, since: string | null) => api.figmaLive(url, since), content: (url: string, ids: string[], have?: string[], sigs?: Record<string, string>) => api.figmaContentByUrl(url, ids, have, sigs), probe: (keys: string[]) => api.figmaProbe(keys) }), [api])
  // 디자인 칸: 회사 사진(광고에 써도 되는 목록) · 회사 템플릿(템플릿으로 저장한 보드) — 새 표 없이 있는 것을 씀 (2026-12-26)
  const design = useMemo(() => ({
    photos: async () => (await api.adPhotos()).filter(p => p.active).map(p => ({ id: p.id, title: p.title, url: p.image_url })),
    styles: { list: () => api.listBoardStyles(), add: (s: NewBoardStyle) => api.addBoardStyle(s), edit: (id: string, s: Partial<NewBoardStyle>) => api.editBoardStyle(id, s), remove: (id: string) => api.deleteBoardStyle(id) },
    templates: async () => (await api.listBoardTemplates()).map(b => ({ id: b.id, title: b.title })),
    async open(tid: string) {
      const got = await api.getBoard(tid)
      if (!got) return null
      return { elements: got.scene.elements as never, file: async (fid: string) => { const f = got.scene.files[fid]; return f ? { mimeType: f.mimeType, blob: await api.downloadBoardFile(f.path) } : null } }
    },
    async saveTemplate(boardId: string, name: string, scene: BoardScene) {
      const tid = await api.copyBoard(boardId, { projectId: null, title: name, template: true })
      try { const r = await api.saveBoard(tid, scene, 1); if (!r.ok) throw new Error('템플릿을 저장하지 못했습니다. 다시 눌러 주세요.') } catch (e) { await api.deleteBoard(tid).catch(() => undefined); throw e }
    },
  }), [api])
  // 보드에 넣은 문서의 원본: 프로젝트 보드는 그 프로젝트 수신방, 아니면 '문서 편집' 폴더에 새 파일로 (2026-12-26)
  const docs = useMemo(() => OFFICE_URL ? {
    async keep(file: File, projectId: string | null) {
      const { serverDriveToken, uploadLarge } = await import('../lib/gdrive')
      if (projectId) {
        const s = await api.inboxUploadStart(projectId, { name: file.name, mime: file.type, size: file.size })
        const g = await uploadLarge('', file, s.folder_id, async () => s.url)
        await api.inboxUploadDone(projectId, { file_id: g.id, folder_id: s.folder_id, kind: s.kind, name: file.name })
        return g.id
      }
      const token = await serverDriveToken(() => api.driveAccessToken())
      if (!token) return null
      const { editFolder, newDoc } = await import('../lib/officeDrive')
      return (await newDoc(token, file, await editFolder(token), false)).id
    },
    open: (src: { id: string; name: string }, done: (file: File) => void) => openOffice({ name: src.name, driveId: src.id, onDone: s => done(fromDrive(s.file, s.id)) }),
  } : undefined, [api])
  return <><BoardEditorCore outside={outside} docs={docs} design={design} onPicture={bump} fromList={!embedded && query.get('from') === 'boards'} linkNote={linkNote} id={id} embedded={embedded} onClose={onClose} api={api} me={{ id: me.id, name: me.name }} toast={toast} figma={p => <BoardFigmaImport {...p} />} figmaSync={figmaSync} saveToDrive={saveToDrive} meeting={meeting}
    talk={p => <Suspense fallback={null}><BoardTalk {...p} link={linkTalk} /></Suspense>} history={p => <Suspense fallback={null}><BoardHistory {...p} /></Suspense>}
    notes={p => <Suspense fallback={<aside className="bnotes"><p className="bnotes-empty" role="status">노트를 여는 중입니다.</p></aside>}><BoardNotes {...p} link={linkNote} meeting={meeting} /></Suspense>} />
    {sharing && <Suspense fallback={null}><BoardShare board={sharing} over onClose={() => setSharing(null)} onChange={reloadRooms} onProject={p => moved.current?.(p)} /></Suspense>}
  </>
}
