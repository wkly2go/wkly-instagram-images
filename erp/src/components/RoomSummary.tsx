import { useState } from 'react'
import { ListChecks } from 'lucide-react'
import { friendlyError } from '../lib/api'
import { useApp } from '../lib/app'
import { ASSISTANT_SHOW, pokeChat, roomTitle } from '../lib/chat'
import { summaryRequest } from '../lib/chatSummary'
import { useRouter } from '../lib/router'
import type { ChatRoomSummary } from '../lib/types'

/**
 * '요약' — hands the recent conversation of this room to the user's own assistant (2026-12-19 대표 '타사 장점 모두 적용해' · B3).
 * Runs only when pressed. The answer arrives in the assistant's 1:1 room, which only the owner can read.
 */
export function RoomSummaryButton({ room, className = 'btn btn-sm btn-outline' }: { room: ChatRoomSummary | null | undefined; className?: string }) {
  const { api, me, profiles, profileName, toast, bump } = useApp()
  const { path, navigate } = useRouter()
  const [busy, setBusy] = useState(false)
  if (!room) return null
  // a room with an AI member is already a conversation with an assistant
  if (room.members?.some(id => profiles.find(p => p.id === id)?.is_agent)) return null
  const run = async () => {
    if (busy) return
    setBusy(true)
    try {
      const list = await api.listMessages(room.id, 80)
      const req = summaryRequest(roomTitle(room, me.id, profileName).replace(/^#\s*/, ''), list, id => (id ? profileName(id) : '알 수 없음'))
      if (!req) {
        toast('요약할 대화가 아직 적습니다 (글 3통부터).')
        return
      }
      const mine = await api.openMyAssistant()
      await api.sendMessage(mine.room_id, req.text)
      pokeChat()
      bump()
      toast(`내 비서에게 최근 ${req.used}통 요약을 맡겼습니다. 답은 비서 대화에 옵니다.`)
      if (path.startsWith('/chat')) navigate(`/chat?room=${mine.room_id}`)
      else window.dispatchEvent(new CustomEvent(ASSISTANT_SHOW))
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <button type="button" className={className} onClick={run} disabled={busy} title="이 대화의 결정 · 할 일 · 답 없는 질문을 내 비서가 요약 (누를 때만 · 답은 나만 봄)">
      <ListChecks size={13} /> {busy ? '맡기는 중' : '요약'}
    </button>
  )
}
