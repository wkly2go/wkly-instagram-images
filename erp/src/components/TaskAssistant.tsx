import { Suspense, lazy, useMemo, useRef, useEffect, useState } from 'react'
import { Bot, CornerDownLeft, NotebookPen, Paperclip } from 'lucide-react'
import { useRoomMessages } from '../lib/chat'
import { Linkify } from './ui'
import { AskAi } from './AskAi'
import { isRuleAnswer, withoutNote } from '../../supabase/functions/agent-chat/ruleNote.ts'
import { match } from '../../supabase/functions/agent-chat/quick.ts'

/**
 * 업무 창 안의 비서 대화 칸 (대표 지시 2026-11-16 '여기에 비서 넣어' — 업무 고치기 창 아래 빈 칸)
 * 이 업무의 내용(제목 · 프로젝트 · 기간 · 상태 · 메모 · 할 일 번호)을 함께 붙여 내 비서 1:1 방으로 보낸다.
 * 답은 같은 방에서 오고(agent-chat), 이 칸에는 창을 연 뒤의 대화만 보인다. 대화는 비서 대화방에도 그대로 남는다.
 */
const PrintableText = lazy(() => import('./PrintableText').then(m => ({ default: m.PrintableText })))
const QUICK: string[] = ['할 일을 단계로 나눠 줘', '필요한 서류 · 준비물 정리해 줘', '마감까지 일정 짜 줘', '이 업무 맡아서 처리해 줘']
const ASK_MARK = '\n\n질문: '

export function TaskAssistant(props: { roomId: string; agentId: string; name: string; context: string; onMemo: (text: string) => void }) {
  return <AssistantChat {...props} quick={QUICK} hint="이 업무 내용을 함께 보냅니다 · 대화는 비서 대화방에도 남아요" useLabel="메모에 넣기" />
}

/**
 * 비서 대화 칸 공용 (업무 창 · 모든 화면의 비서 창 · 2026-11-16)
 * context: 보낼 때마다 붙이는 화면 · 업무 정보 (함수면 보내는 순간에 읽음)
 */
export function AssistantChat({ roomId, agentId, name, context, onMemo, quick, hint, useLabel, placeholder, className = '' }: { roomId: string; agentId: string; name: string; context: string | (() => string); onMemo?: (text: string) => void; quick: string[]; hint: string; useLabel?: string; placeholder?: string; className?: string }) {
  const { messages, drafts, send, sendFile } = useRoomMessages(roomId)
  // 캡처 붙여넣기(Ctrl+V) · 사진 고르기 · 끌어다 놓기 → 비서 대화방에 올림 (비서가 최근 사진을 읽음 · 2026-11-29 대표 지시)
  const [attached, setAttached] = useState(0)
  const fileIn = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const addFiles = async (files: File[]) => {
    // 사진 · PDF · 엑셀 · 워드 · 글 파일 (2026-12-04 대표 '내비서와 파일 공유 · 끌어다 놓기') — 한 번에 4개
    const picked = files.filter(f => f.size > 0).slice(0, 4)
    if (!picked.length || sending) return
    setSending(true)
    let n = 0
    for (const f of picked) { if (await sendFile(f)) n++; else break }
    setSending(false)
    if (n) setAttached(v => v + n)
  }
  const dropProps = {
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setDrag(true) } },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false) },
    onDrop: (e: React.DragEvent) => { const f = [...(e.dataTransfer?.files ?? [])]; setDrag(false); if (f.length) { e.preventDefault(); void addFiles(f) } },
  }
  const [since] = useState(() => Date.now() - 2000)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const shown = useMemo(() => messages.filter(m => Date.parse(m.created_at) >= since && !m.parent_id), [messages, since])
  const draft = drafts[agentId]
  const waiting = sending || (shown.length > 0 && shown[shown.length - 1].user_id !== agentId) || !!draft

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [shown.length, draft?.text])

  const ask = async (q: string) => {
    const question = q.trim()
    if (!question || sending) return
    setSending(true)
    const ctx = typeof context === 'function' ? context() : context
    // 인트라넷이 바로 답하는 물음에는 화면 내용을 붙이지 않음
    const ok = await send(match(question) ? question : `${ctx}${ASK_MARK}${question}`)
    setSending(false)
    if (ok) { setText(''); setAttached(0) }
  }

  return (
    <section style={{ position: 'relative' }} className={`task-ai ${className}${drag ? ' is-drop' : ''}`} aria-label={`${name}에게 묻기`} {...dropProps}>
      {drag && <div className="task-ai-drop" aria-hidden="true" style={{ position: 'absolute', inset: 0, zIndex: 3, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px dashed var(--ink-strong)', borderRadius: 8, background: 'var(--v9-accent-tint)', color: 'var(--tx-title)', pointerEvents: 'none' }}>여기에 놓으면 비서에게 전달됩니다</div>}
      <div className="task-ai-h">
        <Bot size={14} aria-hidden="true" />
        <b>{name}에게 묻기</b>
        <span className="t-cap">{hint}</span>
      </div>
      <div className="task-ai-quick">
        {quick.map(q => (
          <button key={q} type="button" className="chip" disabled={sending} onClick={() => ask(q)}>
            {q}
          </button>
        ))}
      </div>
      {(shown.length > 0 || draft) && (
        <div className="task-ai-list" ref={listRef} aria-live="polite">
          {shown.map(m => {
            const mine = m.user_id !== agentId
            const body = mine ? (m.content.includes(ASK_MARK) ? m.content.slice(m.content.indexOf(ASK_MARK) + ASK_MARK.length) : m.content) : withoutNote(m.content)
            return (
              <div key={m.id} className={`task-ai-msg${mine ? ' mine' : ''}${m.pending ? ' pending' : ''}`}>
                <div className="task-ai-bubble">
                  {m.attachment && <span className="task-ai-att"><Paperclip size={12} aria-hidden="true" /> {m.attachment.name || '파일'}</span>}
                  {mine ? <Linkify text={body} /> : <Suspense fallback={<Linkify text={body.replace(/\[\[(?:파일)?출력[^\]\n]*\]\]/g, '').trim()} />}><PrintableText text={body} always auto={m.pending ? undefined : { id: String(m.id), at: m.created_at }}>{clean => <Linkify text={clean} />}</PrintableText></Suspense>}
                </div>
                {!mine && isRuleAnswer(m.content) && m.id === shown[shown.length - 1].id && <AskAi messages={shown} send={send} />}
                {!mine && onMemo && (
                  <button type="button" className="task-ai-use" onClick={() => onMemo(body)} title="이 답을 아래 메모에 덧붙이기 (저장을 눌러야 반영)">
                    <NotebookPen size={12} aria-hidden="true" /> {useLabel ?? '메모에 넣기'}
                  </button>
                )}
              </div>
            )
          })}
          {draft && !draft.done && (
            <div className="task-ai-msg">
              <div className="task-ai-bubble typing">{draft.text || draft.status || '생각하는 중…'}</div>
            </div>
          )}
          {waiting && !draft && <div className="task-ai-wait t-cap">{name}이(가) 확인하고 있어요…</div>}
        </div>
      )}
      {attached > 0 && <p className="task-ai-wait t-cap">파일 {attached}개 올림 — 할 일을 적고 ‘묻기’</p>}
      <form
        className="task-ai-input"
        onSubmit={e => {
          e.preventDefault()
          void ask(text)
        }}
      >
        <input ref={fileIn} type="file" multiple hidden onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void addFiles(f) }} />
        <button type="button" className="icon-btn" disabled={sending} onClick={() => fileIn.current?.click()} title="파일 · 사진 넣기 (끌어다 놓기 · Ctrl+V 도 됨)"><Paperclip size={14} /></button>
        <input className="input" value={text} onChange={e => setText(e.target.value)}
          onPaste={e => { const d = e.clipboardData; if (![...(d?.items ?? [])].some(i => i.kind === 'file')) return; e.preventDefault(); const files = [...(d.items ?? [])].filter(i => i.kind === 'file').map(i => i.getAsFile()).filter((f): f is File => !!f); void addFiles(files) }}
          placeholder={placeholder ?? `${name}에게 이 업무에 대해 물어보세요 (예: 법무사에 보낼 서류 목록 정리해 줘)`} maxLength={1000} />
        <button type="submit" className="btn btn-blue" disabled={!text.trim() || sending} aria-label="보내기">
          <CornerDownLeft size={13} aria-hidden="true" /> 묻기
        </button>
      </form>
    </section>
  )
}
