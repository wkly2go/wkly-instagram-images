// 비서가 AI 없이 찾은 답 아래의 'AI에게 묻기' (2026-12-30): 바로 앞의 내 물음을 규칙을 건너뛰고 다시 보냄
import { useState } from 'react'
import { useApp } from '../lib/app'
import { friendlyError } from '../lib/api'
import type { ChatMessage } from '../lib/types'
import { toAi } from '../../supabase/functions/agent-chat/ruleNote.ts'
import './AskAi.css'

export function AskAi({ messages, send }: { messages: ChatMessage[]; send?: (content: string) => Promise<boolean> }) {
  const { api, me, toast } = useApp()
  const [busy, setBusy] = useState(false)
  const last = [...messages].reverse().find(m => m.user_id === me.id && !m.pending)
  if (!last) return null
  const ask = async () => {
    setBusy(true)
    try {
      const text = toAi(last.content)
      if (send) await send(text)
      else await api.sendMessage(last.room_id, text)
    } catch (e) {
      toast(friendlyError(e))
    }
    setBusy(false)
  }
  return (
    <button type="button" className="ask-ai" disabled={busy} onClick={() => void ask()} title="인트라넷에서 찾은 답이 모자라면 같은 물음을 AI 에게 보냅니다">
      AI에게 묻기
    </button>
  )
}
