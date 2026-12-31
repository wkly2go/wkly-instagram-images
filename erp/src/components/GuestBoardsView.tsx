// 외부 협업방 › 위클리 보드 한 장 (외부인 화면 · 2026-12-31) — 편집기는 보드를 열 때만 불러옴.
// 대화 칸은 방 화면(GuestRoom)이 옆(PC) · 아래(휴대폰)에 그대로 두고, 여기에는 여닫는 단추만 머리줄에 넣음.
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { GuestBoard, GuestError, GuestKey, GuestMe } from '../lib/collabGuest'
import { guestBoardSource } from '../lib/collabGuestBoard'

const BoardEditorCore = lazy(() => import('./BoardEditorCore'))

export default function GuestBoardsView({ k, me, board, headExtra, onLost, onUnshared, onClose }: { k: GuestKey; me: GuestMe; board: GuestBoard; headExtra: ReactNode; onLost: (e: GuestError) => void; onUnshared: () => void; onClose: () => void }) {
  const [note, setNote] = useState<string | null>(null)
  const source = useMemo(() => guestBoardSource(k.key, onLost, onUnshared), [k.key, onLost, onUnshared])
  const who = useMemo(() => ({ id: `guest:${me.id}`, name: me.name }), [me.id, me.name])
  useEffect(() => {
    if (!note) return
    const t = window.setTimeout(() => setNote(null), 4200)
    return () => window.clearTimeout(t)
  }, [note])
  return (
    <>
      <Suspense fallback={<p className="gr-empty" role="status">위클리 보드를 불러오는 중입니다.</p>}>
        <BoardEditorCore key={board.id} id={board.id} embedded guest readOnly={!board.can_edit} noImages={!me.can_upload} headExtra={headExtra} api={source} me={who} toast={setNote} onClose={onClose} />
      </Suspense>
      {note && <div className="gr-board-toast" role="status">{note}</div>}
    </>
  )
}
