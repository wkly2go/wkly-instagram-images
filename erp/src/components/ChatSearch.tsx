import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { useApp } from '../lib/app'
import { dateTimeLabel } from '../lib/date'
import { useRouter } from '../lib/router'
import { filterKind, kindCounts, SEARCH_KINDS, searchIdle, snippet, textMatches, type SearchKind } from '../lib/chatSearchKind'
import type { ChatMessage } from '../lib/types'
import './ChatSearch.css'

const MAX_ROWS = 60

/**
 * 이 방에서 찾기 — 찾는 말 + 종류 칩(전체 · 파일 · 사진 · 링크 · 나를 부른 것).
 * 이미 불러온 글 안에서만 찾음(서버를 따로 부르지 않음). 줄을 누르면 그 글 자리로.
 */
export default function ChatSearch({ roomId, messages, onClose }: { roomId: string; messages: ChatMessage[]; onClose: () => void }) {
  const { me, profileName } = useApp()
  const { navigate } = useRouter()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<SearchKind>('all')
  const opt = useMemo(() => ({ myName: me.name, myId: me.id, nameOf: (id: string | null) => (id ? profileName(id) : '') }), [me.name, me.id, profileName])
  const hits = useMemo(() => textMatches(messages, q, opt), [messages, q, opt])
  const counts = useMemo(() => kindCounts(hits, opt), [hits, opt])
  const idle = searchIdle(q, kind)
  const list = idle ? [] : filterKind(hits, kind, opt)

  const jump = (m: ChatMessage) => {
    if (m.parent_id) navigate(`/chat?room=${roomId}&thread=${m.parent_id}`)
    // 답글은 스레드가 펼쳐진 뒤에 자리를 찾음
    window.setTimeout(() => {
      const el = document.getElementById(`msg-${m.id}`)
      if (!el) return
      el.scrollIntoView({ block: 'center' })
      el.classList.add('chat-search-hit')
      window.setTimeout(() => el.classList.remove('chat-search-hit'), 2400)
    }, m.parent_id ? 220 : 0)
  }

  return (
    <div className="chat-search" role="search" aria-label="이 방에서 찾기">
      <div className="chat-search-top">
        <input
          className="input"
          autoFocus
          value={q}
          onChange={e => setQ(e.target.value)}
          onKeyDown={e => e.key === 'Escape' && onClose()}
          placeholder="이 방에서 찾기 · 글 · 파일 이름 · 사람"
          aria-label="찾는 말"
        />
        <button type="button" className="icon-btn" onClick={onClose} aria-label="찾기 닫기" title="찾기 닫기">
          <X size={16} />
        </button>
      </div>
      <div className="chips" role="tablist" aria-label="찾을 종류">
        {SEARCH_KINDS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} className={`chip ${kind === k ? 'active' : ''}`} onClick={() => setKind(k)}>
            {label}
            {k !== 'all' && counts[k] > 0 ? ` ${counts[k]}` : ''}
          </button>
        ))}
      </div>
      {idle ? (
        <span className="t-cap">찾는 말을 적거나 종류를 고르세요. 불러온 최근 글 {messages.length}통 안에서 찾습니다.</span>
      ) : list.length === 0 ? (
        <span className="t-cap">맞는 글이 없습니다 (불러온 최근 글 {messages.length}통 안).</span>
      ) : (
        <div className="chat-search-list">
          {list.slice(0, MAX_ROWS).map(m => (
            <button key={m.id} type="button" className="chat-search-row" onClick={() => jump(m)} title="이 글로 가기">
              <span className="chat-search-meta">
                <span className="t-smallb">{m.user_id ? profileName(m.user_id) : '알 수 없음'}</span>
                <span className="t-cap">{dateTimeLabel(m.created_at)}{m.parent_id ? ' · 답글' : ''}</span>
              </span>
              <span className="chat-search-text">{snippet(m, q)}</span>
              {m.attachment && !m.attachment.card && m.content.trim() && <span className="t-cap chat-search-text">{m.attachment.name}</span>}
            </button>
          ))}
          {list.length > MAX_ROWS && <span className="t-cap">{list.length}건 중 최근 {MAX_ROWS}건만 보입니다. 찾는 말을 더 적어 주세요.</span>}
        </div>
      )}
    </div>
  )
}
