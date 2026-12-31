import { lazy, Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowLeft, Check, ListPlus } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { relativeLabel } from '../lib/date'
import { approvalIdOf, chatRefOf, clampIndex, filterInbox, inboxClass, inboxCounts, inboxReduce, INBOX_FILTERS, yieldsToGo, type InboxAction, type InboxFilter } from '../lib/inboxTriage'
import { useRouter } from '../lib/router'
import type { AppNotification, ApprovalSummary, ChatRoomSummary } from '../lib/types'
import { DecideButtons, DueTag } from './ApprovalParts'
import { notifPath } from './Notifications'
import { GO_KEYS } from './Shortcuts'
import { Empty, Linkify } from './ui'
import './ActivityInbox.css'

// 할 일 창(일정 화면 묶음)은 T 를 누를 때만 불러옴
const InboxToTask = lazy(() => import('./InboxToTask'))

// 공통 창(Modal)은 좁은 화면에서 줄 안에 그대로 그려짐 — 그 안의 누름 · 키는 받은함이 받지 않음
const IN_DIALOG = '[role="dialog"], [role="alertdialog"], .scrim'

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
}

/**
 * 활동 받은함 (채팅 › 활동 · 2026-12-22 리서치 3차: Linear Inbox · Slack Activity)
 * 나를 부른 것 · 결재 · 할 일 알림을 한 줄씩 훑는다 — J K(↑ ↓) 이동 · Enter 열기 · E 읽음 · T 할 일로.
 * 결재 줄의 승인 · 반려는 홈 · 결재 화면과 같은 단추(DecideButtons — 반려 사유 창까지 그대로).
 */
export default function ActivityInbox({ list: all, rooms }: { list: AppNotification[]; rooms: ChatRoomSummary[] }) {
  const { api, bump, me, version } = useApp()
  const { navigate } = useRouter()
  const [filter, setFilter] = useState<InboxFilter>('all')
  const [cursor, setCursor] = useState(0)
  const [taskFor, setTaskFor] = useState<AppNotification | null>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const goAt = useRef(0)
  const list = useMemo(() => filterInbox(all, filter), [all, filter])
  const counts = useMemo(() => inboxCounts(all), [all])
  const at = clampIndex(cursor, list.length)
  const unread = list.filter(n => !n.read_at)

  // 결재 줄에 승인 · 반려를 붙이려면 그 결재의 지금 상태가 필요 — 번호가 붙은 결재 알림이 있을 때만 읽음
  const needApprovals = all.some(n => inboxClass(n.kind) === 'approval' && approvalIdOf(n.link))
  const { data: approvals } = useAsync(() => (needApprovals ? api.listApprovals().catch(() => [] as ApprovalSummary[]) : Promise.resolve([] as ApprovalSummary[])), [api, version, needApprovals], [] as ApprovalSummary[])
  const approvalOf = (n: AppNotification) => {
    const id = inboxClass(n.kind) === 'approval' ? approvalIdOf(n.link) : null
    return id ? approvals.find(a => a.id === id) ?? null : null
  }

  useEffect(() => { wrap.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => {
    wrap.current?.querySelector('.inbox-row.cur')?.scrollIntoView({ block: 'nearest' })
  }, [at])

  const markRead = async (n: AppNotification) => {
    if (n.read_at) return
    await api.markNotificationsRead([n.id]).catch(() => undefined)
    bump()
  }
  const open = async (n: AppNotification) => {
    await markRead(n)
    const to = notifPath(n)
    if (to) navigate(to)
  }
  const act = (action: InboxAction, n: AppNotification) => {
    if (action === 'open') void open(n)
    else if (action === 'read') void markRead(n)
    else setTaskFor(n)
  }
  const closeTask = () => {
    setTaskFor(null)
    wrap.current?.focus({ preventScroll: true })
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // 할 일 창이 열려 있는 동안(넓은 화면에서는 옆 칸이라 목록이 그대로 보임)은 받은함 키를 받지 않음 — 쓰던 창이 바뀌지 않게
    if (taskFor) return
    // 단축키 보기 같은 덮는 창이 떠 있으면 그 뒤의 목록은 움직이지 않음
    if (document.querySelector('.scrim')) return
    const target = e.target as HTMLElement
    // 열린 창(반려 사유 · 할 일) 안에서 누른 키는 그 창의 것
    if (!wrap.current?.contains(target) || target.closest(IN_DIALOG)) return
    const isTyping = typing(target)
    // 'G T'(개인 업무로 이동) 같은 이동 키의 둘째 글자는 받은함이 가로채지 않음
    const letter = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : ''
    const plain = !isTyping && !e.ctrlKey && !e.metaKey && !e.altKey && !e.nativeEvent.isComposing
    const toGo = plain && goAt.current > 0 && yieldsToGo(Date.now() - goAt.current, letter, Object.keys(GO_KEYS))
    goAt.current = letter === 'g' && plain && !e.shiftKey ? Date.now() : 0
    // 이동 글자가 아니면(G 다음 J 등) 받은함이 그대로 받음
    if (toGo) return
    // 단추 · 링크 위의 Enter 는 그 단추의 것
    if (e.key === 'Enter' && target.closest('button, a')) return
    const next = inboxReduce(at, list.length, { key: e.key, code: e.code, ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey, shift: e.shiftKey, composing: e.nativeEvent.isComposing, typing: isTyping })
    if (next.index === at && !next.action) {
      // 이동 키인데 끝이라 못 움직인 때도 화면이 따라 움직이지 않게
      if (['ArrowDown', 'ArrowUp'].includes(e.key) && !isTyping && list.length) e.preventDefault()
      return
    }
    e.preventDefault()
    if (next.index !== at) setCursor(next.index)
    const n = list[next.index]
    if (next.action && n) act(next.action, n)
  }

  const chatProject = (n: AppNotification) => {
    const ref = chatRefOf(n.link)
    return ref ? rooms.find(r => r.id === ref.room)?.project_id ?? null : null
  }

  return (
    <div className="chat-room inbox" ref={wrap} tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="chat-head">
        <button type="button" className="icon-btn back-btn" onClick={() => navigate('/chat')} aria-label="채팅방 목록">
          <ArrowLeft size={18} />
        </button>
        <span className="t-bodyb nowrap">활동</span>
        <span className="chips" role="tablist" aria-label="활동 종류">
          {INBOX_FILTERS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={filter === k}
              className={`chip ${filter === k ? 'active' : ''}`}
              onClick={() => {
                setFilter(k)
                setCursor(0)
              }}
            >
              {label}
              {counts[k] > 0 ? ` ${counts[k]}` : ''}
            </button>
          ))}
        </span>
        <span className="grow" />
        {unread.length > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => api.markNotificationsRead(unread.map(n => n.id)).then(bump).catch(() => undefined)}>
            모두 읽음
          </button>
        )}
      </div>
      <div className="chat-body" role="listbox" aria-label="활동 받은함" aria-activedescendant={at >= 0 ? `inbox-${list[at].id}` : undefined}>
        {list.length > 0 && <span className="t-cap inbox-keys">J K 이동 · Enter 열기 · E 읽음 · T 할 일 만들기</span>}
        {list.length === 0 && <Empty>아직 없습니다. 다른 사람이 @이름 으로 부르거나, 내 글에 답글이 달리거나, 결재 · 할 일이 오면 여기에 모입니다.</Empty>}
        {list.map((n, i) => {
          const a = approvalOf(n)
          // 채팅 결재 카드와 같은 조건: 대기 중 · 내가 결정할 수 있는 것 · 내가 올린 것은 대표만
          const canDecide = !!a && a.status === '대기' && !!a.can_decide && (a.requested_by !== me.id || me.role === 'admin')
          return (
            <div
              key={n.id}
              id={`inbox-${n.id}`}
              role="option"
              aria-selected={i === at}
              className={`activity-row inbox-row${n.read_at ? '' : ' unread'}${i === at ? ' cur' : ''}`}
              onClick={e => {
                // 반려 사유 창 안을 누른 것은 이 줄의 일이 아님
                if (!e.currentTarget.contains(e.target as Node) || (e.target as HTMLElement).closest(IN_DIALOG)) return
                setCursor(i)
                // 줄 안의 단추 · 링크를 누른 것은 그 단추의 일
                if (!(e.target as HTMLElement).closest('button, a')) void open(n)
              }}
            >
              <span className="inbox-top">
                <span className="t-meta nowrap inbox-kind">{n.kind}</span>
                <span className="t-smallb inbox-title">{n.title}</span>
                <span className="t-meta nowrap">{relativeLabel(n.created_at)}</span>
              </span>
              {n.body && <span className="t-small activity-body"><Linkify text={n.body} /></span>}
              <span className="inbox-acts">
                {a && !canDecide && <span className="t-cap nowrap">결재 {a.status}</span>}
                {canDecide && a && <DueTag a={a} />}
                {canDecide && a && <DecideButtons approval={a} compact />}
                <span className="grow" />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTaskFor(n)} title="이 알림으로 할 일 만들기 (T)">
                  <ListPlus size={13} aria-hidden="true" /> 할 일
                </button>
                {!n.read_at && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
                      void markRead(n)
                      // 읽음이 되면 이 단추가 사라짐 — 초점을 목록으로 돌려 J K 가 이어지게
                      wrap.current?.focus({ preventScroll: true })
                    }}
                    title="읽음으로 (E)"
                  >
                    <Check size={13} aria-hidden="true" /> 읽음
                  </button>
                )}
              </span>
            </div>
          )
        })}
      </div>
      {taskFor && (
        <Suspense fallback={null}>
          <InboxToTask key={taskFor.id} n={taskFor} projectId={chatProject(taskFor)} onClose={closeTask} />
        </Suspense>
      )}
    </div>
  )
}
