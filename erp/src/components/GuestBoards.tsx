// 외부 협업방 › 위클리 보드 목록 (외부인 화면 · 2026-11-27 대표 지시 '외부 협업가능하게 만들어')
// 담당자가 이 방에 공유한 보드만 보임. 누르면 방 화면(GuestRoom)이 대화와 나란히 엶 (GuestBoardsView)
import { Eye, PenLine } from 'lucide-react'
import type { GuestBoard } from '../lib/collabGuest'

const when = (iso: string) => {
  const d = new Date(iso)
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function GuestBoards({ list, onOpen }: { list: GuestBoard[]; onOpen: (b: GuestBoard) => void }) {
  return (
    <div className="gr-boards">
      {!list.length && <p className="gr-empty">지금 공유된 위클리 보드가 없습니다.</p>}
      {list.length > 0 && (
        <>
          <p className="gr-boards-hint">담당자와 같은 보드를 함께 봅니다. 고친 내용은 저절로 저장됩니다.</p>
          <ul className="gr-board-list">
            {list.map(b => (
              <li key={b.id}>
                <button type="button" className="gr-board" onClick={() => onOpen(b)}>
                  <span className="gr-board-icon" aria-hidden>{b.can_edit ? <PenLine size={16} /> : <Eye size={16} />}</span>
                  <span className="gr-board-main">
                    <b>{b.title}</b>
                    <span><i>{b.can_edit ? '함께 고칠 수 있음' : '보기만'}</i> <i>{when(b.updated_at)} 고침</i></span>
                  </span>
                  <span className="gr-board-go">열기</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
