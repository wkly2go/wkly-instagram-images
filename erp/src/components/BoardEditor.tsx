// 협업 화이트보드 편집기 — 팀원 화면용 (/board 화면 · 프로젝트 화면이 함께 씀)
// 실제 편집기는 BoardEditorCore.tsx (외부 협업방의 외부인 화면도 같이 씀 · 2026-11-27). 여기는 인트라넷 API · 로그인한 사람 · 알림 · 피그마 불러오기를 넘겨 줄 뿐.
import { lazy, Suspense, useMemo } from 'react'
import { useApp } from '../lib/app'
import BoardEditorCore from './BoardEditorCore'
import { BoardFigmaImport } from './BoardFigmaImport'
import type { MeetingSource } from './BoardMeeting'

// 글 편집기(BlockNote · 무료 오픈소스)는 노트를 열 때만 불러옴
const BoardNotes = lazy(() => import('./BoardNotes'))

export default function BoardEditor({ id, embedded = false, onClose }: { id: string; embedded?: boolean; onClose?: () => void }) {
  const { api, me, toast } = useApp()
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
  const figmaSync = useMemo(() => ({ outline: (url: string) => api.figmaOutline(url), content: (url: string, ids: string[], have?: string[]) => api.figmaContentByUrl(url, ids, have), probe: (keys: string[]) => api.figmaProbe(keys) }), [api])
  return <BoardEditorCore id={id} embedded={embedded} onClose={onClose} api={api} me={{ id: me.id, name: me.name }} toast={toast} figma={p => <BoardFigmaImport {...p} />} figmaSync={figmaSync} saveToDrive={saveToDrive} meeting={meeting}
    notes={p => <Suspense fallback={<aside className="bnotes"><p className="bnotes-empty" role="status">노트를 여는 중입니다.</p></aside>}><BoardNotes {...p} meeting={meeting} /></Suspense>} />
}
