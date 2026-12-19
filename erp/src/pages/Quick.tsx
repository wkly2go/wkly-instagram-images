import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { QUICK_OPEN_ROOM, takeQuickRoom, useChatTick, ENDED_PROJECT_STATUSES, ENDED_ROOMS_LABEL } from '../lib/chat'
import { countedUnread } from '../lib/chat'
import { ChevronDown, Pin, Send, X } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { friendlyError } from '../lib/api'
import { roomTitle, useRoomMessages } from '../lib/chat'
import { timeLabel, todayKey } from '../lib/date'
import { QUICK_WINDOW, supportsPip } from '../lib/pip'
import { useRouter } from '../lib/router'
import { DIVISIONS, projectBrand, TODAY_STATUSES, type ChatRoomSummary, type Division, type Project, type TodayStatus, type WorkLog } from '../lib/types'
import { QuickLogForm } from '../components/LogForm'
import { AssignTaskButton } from '../components/AssignTask'
import { RoomSummaryButton } from '../components/RoomSummary'
import { continueList } from '../lib/listInput'
import { AgentTyping, AttachButton, DropHint, MessageList, pastedFiles, useFileDrop } from '../components/ChatMessages'
import { TABS, useSummary } from '../components/Shell'
import { Empty, KindBadge } from '../components/ui'

type Mode = 'log' | 'chat' | 'menu'

const ROOM_KEY = 'wkly-quick-room'
/** 빠른 채팅에서 이 방을 열어 달라는 신호 (detail = 방 id) */
export { QUICK_OPEN_ROOM } from '../lib/chat'

/**
 * 빠른 창 방 고르기 묶음 (대표 지시 2026-11-10 "사람 팀원과 프로젝트 구분 · 프로젝트 성격에 따라 · 진행 중과 완료")
 *  진행 중 프로젝트(구분별: 아트리어 · 더위클리 · 공통 회사운영업무) → 채팅방 → 사람 팀원 → AI 팀원 → 끝난 프로젝트
 */
function roomGroups(rooms: ChatRoomSummary[], projects: Project[], meId: string, profiles: { id: string; is_agent?: boolean }[], profileName: (id: string | null | undefined) => string): [string, ChatRoomSummary[]][] {
  const name = (r: ChatRoomSummary) => roomTitle(r, meId, profileName).replace(/^#\s*/, '')
  const div = (r: ChatRoomSummary): Division => {
    const p = projects.find(x => x.id === r.project_id)
    if (p) return projectBrand(p)
    const c = name(r).slice(0, 2)
    return c === 'TW' || c === 'RS' ? c : 'AR'
  }
  const status = (r: ChatRoomSummary) => projects.find(x => x.id === r.project_id)?.status ?? r.project_status
  const isAi = (r: ChatRoomSummary) => !!r.members?.some(id => id !== meId && profiles.find(x => x.id === id)?.is_agent)
  const proj = rooms.filter(r => !r.members && r.project_id)
  const ended = proj.filter(r => ENDED_PROJECT_STATUSES.includes(status(r) ?? ''))
  const live = proj.filter(r => !ended.includes(r))
  // 대화창 네 칸 (2026-11-19 대표 지시 '개선해' · 기획 '메신저 협업 단순화'): 내 비서 · AI → 사람 → 프로젝트 → 공지, 끝난 프로젝트는 맨 아래
  // 2026-11-19 대표 지시 '아트리어와 더위클리 진행중인 목록이 상단에 · 완료와 nic는 하단에': 진행 중 프로젝트(구분별)를 맨 위로, 끝난 것(완료 · NIC · 보류)은 맨 아래
  // 2026-11-28 대표 지시 '프로젝트 목록을 접어놓고 문의와 진행을 구분해줘': each division splits into 진행 and 문의
  const out: [string, ChatRoomSummary[]][] = [
    ...(Object.keys(DIVISIONS) as Division[]).flatMap(d => {
      const mine = live.filter(r => div(r) === d)
      const asked = mine.filter(r => status(r) === '문의')
      return [
        [`${DIVISIONS[d].label} · 진행`, mine.filter(r => !asked.includes(r))],
        [`${DIVISIONS[d].label} · 문의`, asked],
      ] as [string, ChatRoomSummary[]][]
    }),
    ['내 비서 · AI 팀원', rooms.filter(r => r.members && isAi(r))],
    ['사람 (1:1 · 그룹)', rooms.filter(r => r.members && !isAi(r))],
    ['공지 · 전체방', rooms.filter(r => !r.members && !r.project_id)],
    [ENDED_ROOMS_LABEL, ended],
  ]
  return out.filter(([, l]) => l.length)
}
const OPEN_KEY = 'wkly-quick-room-open'
/** Groups shown open by default: people, assistants and notices. Project groups start folded. */
const DEFAULT_OPEN = ['내 비서 · AI 팀원', '사람 (1:1 · 그룹)', '공지 · 전체방']

/**
 * Room picker that replaces the native select (2026-11-28 대표 지시 '프로젝트 목록을 접어놓고 문의와 진행을 구분해줘'):
 * each group is a foldable header with its room count and unread count; open groups are remembered in this browser.
 */
function RoomPicker({ groups, current, title, onPick }: {
  groups: [string, ChatRoomSummary[]][]
  current: string | null
  title: (r: ChatRoomSummary) => string
  onPick: (id: string) => void
}) {
  const [show, setShow] = useState(false)
  const [open, setOpen] = useState<string[]>(() => {
    try {
      const v = JSON.parse(load(OPEN_KEY) ?? 'null')
      return Array.isArray(v) ? v : DEFAULT_OPEN
    } catch {
      return DEFAULT_OPEN
    }
  })
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!show) return
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setShow(false) }
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setShow(false) }
    document.addEventListener('mousedown', out)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc) }
  }, [show])
  const toggle = (label: string) => setOpen(prev => {
    const next = prev.includes(label) ? prev.filter(x => x !== label) : [...prev, label]
    save(OPEN_KEY, JSON.stringify(next))
    return next
  })
  return (
    <div ref={box} className="q2-pick-wrap">
      <button type="button" className="q2-pick-hit" aria-label="채팅방 고르기" aria-expanded={show} onClick={() => setShow(v => !v)} />
      {show && (
        <div className="q2-pick" role="listbox" aria-label="채팅방">
          {groups.map(([label, list]) => {
            const isOpen = open.includes(label)
            const unread = list.reduce((n, r) => n + (r.id !== current ? r.unread : 0), 0)
            return (
              <div key={label} className="q2-pick-group">
                <button type="button" className="q2-pick-head" aria-expanded={isOpen} onClick={() => toggle(label)}>
                  <ChevronDown size={12} className={isOpen ? '' : 'shut'} />
                  <span className="q2-pick-label">{label}</span>
                  <span className="q2-pick-count">{list.length}</span>
                  {unread > 0 && <span className="q2-badge">{unread}</span>}
                </button>
                {isOpen && list.map(r => (
                  <button
                    key={r.id}
                    type="button"
                    role="option"
                    aria-selected={r.id === current}
                    className={`q2-pick-item${r.id === current ? ' on' : ''}`}
                    onClick={() => { onPick(r.id); setShow(false) }}
                  >
                    <span className="q2-pick-name">{title(r)}</span>
                    {r.unread > 0 && r.id !== current && <span className="q2-badge">{r.unread}</span>}
                  </button>
                ))}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
const MODE_KEY = 'wkly-quick-mode'
const FS_KEY = 'wkly-quick-fs'
// 글자 크기 단계 (대표 지시 2026-11-06 "빠른 채팅창 글자크기 조정")
const FS_STEPS = [0.85, 1, 1.15, 1.3, 1.5, 1.75]
const load = (k: string) => {
  try {
    return window.localStorage.getItem(k)
  } catch {
    return null
  }
}
const save = (k: string, v: string) => {
  try {
    window.localStorage.setItem(k, v)
  } catch {
    /* 저장 못 해도 동작에는 지장 없음 */
  }
}

/**
 * 빠른 창: /quick 독립 창(전체 창을 닫아도 동작, 로그인 가능) 또는 PiP(항상 위) 에서 렌더링.
 * 기록 / 채팅 / 메뉴(전체 기능으로 이동) 전환. onClose 가 있으면 PiP.
 */
export default function Quick({ onClose }: { onClose?: () => void }) {
  const { api, me, version, bump, toast, openQuick } = useApp()
  const pip = !!onClose
  const saved = load(MODE_KEY)
  const [mode, setMode] = useState<Mode>(saved === 'chat' || saved === 'menu' ? saved : 'log')
  const [fs, setFs] = useState(() => {
    const v = Number(load(FS_KEY))
    return FS_STEPS.includes(v) ? v : 1
  })
  const zoom = (d: 1 | -1) => {
    const i = Math.max(0, Math.min(FS_STEPS.length - 1, FS_STEPS.indexOf(fs) + d))
    setFs(FS_STEPS[i])
    save(FS_KEY, String(FS_STEPS[i]))
  }
  const chatTick = useChatTick()
  const { data: rooms } = useAsync(() => api.listRooms(), [version, chatTick], [] as ChatRoomSummary[])
  const unread = rooms.reduce((s, r) => s + countedUnread(r), 0)
  const pick = (m: Mode) => {
    setMode(m)
    save(MODE_KEY, m)
  }
  // 주소로 직접 연 빠른 창도 '빠른 창으로' 돌아오기 버튼이 보이도록 창 이름을 붙임
  useEffect(() => {
    if (!pip) window.name = QUICK_WINDOW
  }, [pip])
  const setStatus = async (today_status: TodayStatus) => {
    try {
      await api.updateProfile(me.id, { today_status })
      bump()
    } catch (e) {
      toast(friendlyError(e))
    }
  }
  return (
    <div className="quick q2" style={{ ['--fs-m' as string]: fs }}>
      {/* 2026-11-06 "빠른 창 디자인 세련되게": 얇은 흰 머리줄(로고 · 오늘 상태 · 글자 크기 · 고정) + 밑줄 탭 */}
      <header className="q2-top">
        <img className="q2-logo" src={`${window.location.origin}/wkly-logo-black.svg`} alt="WKLY" width={64} height={20} />
        <label className={`q2-status s-${me.today_status}`} title="오늘 상태">
          <span className="q2-dot" aria-hidden="true" />
          <select value={me.today_status} onChange={e => setStatus(e.target.value as TodayStatus)} aria-label="오늘 상태">
            {TODAY_STATUSES.map(s => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <span className="grow" />
        <span className="quick-zoom" role="group" aria-label="글자 크기">
          <button type="button" onClick={() => zoom(-1)} disabled={fs === FS_STEPS[0]} aria-label="글자 작게" title="글자 작게">
            가−
          </button>
          <button type="button" onClick={() => zoom(1)} disabled={fs === FS_STEPS[FS_STEPS.length - 1]} aria-label="글자 크게" title="글자 크게">
            가+
          </button>
        </span>
        {!pip && supportsPip() && (
          <button type="button" className="q2-icon" onClick={() => openQuick('pin')} aria-label="항상 위에 띄우기" title="다른 프로그램 위에 항상 떠 있게">
            <Pin size={15} />
          </button>
        )}
        {onClose && (
          <button type="button" className="q2-icon" onClick={onClose} aria-label="닫기">
            <X size={16} />
          </button>
        )}
      </header>
      <nav className="q2-tabs" role="tablist" aria-label="빠른 창 메뉴">
        <button type="button" role="tab" aria-selected={mode === 'log'} className={mode === 'log' ? 'on' : ''} onClick={() => pick('log')}>
          빠른 기록
        </button>
        <button type="button" role="tab" aria-selected={mode === 'chat'} className={mode === 'chat' ? 'on' : ''} onClick={() => pick('chat')}>
          채팅
          {unread > 0 && <span className="q2-badge">{unread > 99 ? '99+' : unread}</span>}
        </button>
        <button type="button" role="tab" aria-selected={mode === 'menu'} className={mode === 'menu' ? 'on' : ''} onClick={() => pick('menu')}>
          메뉴
        </button>
      </nav>
      <div className="card">
        <div className={`inner ${mode === 'chat' ? 'quick-chat' : ''}`} style={{ gap: 10 }}>
          {mode === 'log' ? <QuickLog /> : mode === 'chat' ? <QuickChat rooms={rooms} /> : <QuickMenu pip={pip} />}
        </div>
      </div>
    </div>
  )
}

/** 전체 기능으로 이동. 독립 창에서는 이 창 안에서 열리고(상단 '빠른 창으로'로 복귀), PiP 에서는 원래 ERP 창에서 열림 */
function QuickMenu({ pip }: { pip: boolean }) {
  const { api, me } = useApp()
  const { navigate } = useRouter()
  const summary = useSummary()
  const go = (path: string) => {
    navigate(path)
    if (pip) window.focus()
  }
  return (
    <>
      <div className="quick-menu">
        {TABS.filter(t => !t.admin || me.role === 'admin').map(t => {
          const n = t.key === 'approvals' ? summary.pendingToDecide : t.key === 'chat' ? summary.unread : 0
          return (
            <button key={t.key} type="button" className="quick-menu-item" onClick={() => go(t.path)}>
              {t.label}
              {n > 0 && <span className="dot">{n > 99 ? '99+' : n}</span>}
            </button>
          )
        })}
        <button type="button" className="quick-menu-item" onClick={() => go('/help')}>
          사용법
        </button>
      </div>
      <span className="t-cap">{pip ? '누르면 원래 ERP 창에서 열립니다.' : "이 창 안에서 열립니다. 위쪽 '빠른 창으로'를 누르면 돌아옵니다."}</span>
      <span className="grow" />
      <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => api.signOut()}>
        로그아웃
      </button>
    </>
  )
}

function QuickLog() {
  const { api, me, version } = useApp()
  const today = todayKey()
  const { data } = useAsync(() => api.listWorkLogs({ date: today, userId: me.id }), [version, today, me.id], [] as WorkLog[])
  const recent = [...data].reverse().slice(0, 4)
  return (
    <>
      <QuickLogForm />
      <div className="dashed" />
      <span className="t-cap">오늘 내 기록 {data.length}건</span>
      {recent.map(l => (
        <div key={l.id} className="row t-cap">
          <span className="t-meta">{timeLabel(l.created_at)}</span>
          <KindBadge kind={l.kind} />
          <span className="truncate t-blue">{l.content}</span>
        </div>
      ))}
    </>
  )
}

export function QuickChat({ rooms }: { rooms: ChatRoomSummary[] }) {
  const [chosen, setChosen] = useState(load(ROOM_KEY))
  // 바깥(왼쪽 채팅 칸의 '내 비서' 등)에서 방을 골라 줄 때
  useEffect(() => {
    const open = (id: unknown) => {
      if (typeof id !== 'string' || !id) return
      takeQuickRoom()
      setChosen(id)
      save(ROOM_KEY, id)
    }
    const on = (e: Event) => open((e as CustomEvent<string>).detail)
    // 이 칸이 뜨기 전에 온 요청(예: '내 비서'를 먼저 누름)도 놓치지 않는다
    open(takeQuickRoom())
    window.addEventListener(QUICK_OPEN_ROOM, on)
    return () => window.removeEventListener(QUICK_OPEN_ROOM, on)
  }, [])
  const { api, me, profileName, profiles, version } = useApp()
  const { data: projects } = useAsync(() => api.listProjects(), [version], [] as Project[])
  const room = rooms.find(r => r.id === chosen) ?? rooms[0] ?? null
  const roomId = room?.id ?? null
  const { messages, reads, drafts, send, sendFile, remove, edit, react } = useRoomMessages(roomId)
  const sendFiles = async (files: File[]) => {
    stick.current = true
    for (const f of files) if (!(await sendFile(f))) break
  }
  const drop = useFileDrop(files => void sendFiles(files))
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)

  useLayoutEffect(() => {
    const el = bodyRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [messages])

  const submit = async () => {
    const content = text.trim()
    if (!content || sending) return
    setSending(true)
    if (await send(content)) {
      setText('')
      stick.current = true
    }
    setSending(false)
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (continueList(e, setText)) return
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      submit()
    }
  }

  if (!rooms.length) return <Empty>채팅방이 없습니다. 채팅 탭에서 방을 만들어 주세요.</Empty>
  const dmPartner = room?.members?.find(id => id !== me.id && !profiles.find(p => p.id === id)?.is_agent) ?? null
  return (
    <div className={`chat-room ${drop.dragging ? 'chat-drop' : ''}`} {...drop.props}>
      {drop.dragging && <DropHint />}
      {/* 방 고르기: 작은 한 줄 (연번은 작은 태그 · 이름은 말줄임) — 대표 지시 2026-11-06 "너무 투박해 박스 크기 줄이고 프로젝트명 표기 조정" */}
      {(() => {
        const t = room ? roomTitle(room, me.id, profileName).replace(/^#\s*/, '') : ''
        const m = t.match(/^([A-Z]{2}\d{4}-\d{2})\s+(.*)$/)
        const others = rooms.reduce((n, r) => n + (r.id !== roomId ? r.unread : 0), 0)
        return (
          <div className="q2-room" title={t}>
            {m ? <span className="q2-room-code">{m[1]}</span> : <span className="q2-room-hash">#</span>}
            <span className="q2-room-name">{m ? m[2] : t}</span>
            {others > 0 && <span className="q2-badge">{others}</span>}
            <ChevronDown size={14} className="q2-room-chev" />
            <RoomPicker
              groups={roomGroups(rooms, projects, me.id, profiles, profileName)}
              current={roomId}
              title={r => roomTitle(r, me.id, profileName).replace(/^#\s*/, '')}
              onPick={id => {
                setChosen(id)
                save(ROOM_KEY, id)
                stick.current = true
              }}
            />
          </div>
        )
      })()}
      <div
        className="chat-body"
        ref={bodyRef}
        onScroll={e => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60
        }}
      >
        <MessageList messages={messages} reads={reads} members={room?.members} onRemove={remove} onEdit={edit} onReply={(id, c) => send(c, id)} onReact={react} onTagProject={!!room && !room.project_id} />
        <AgentTyping drafts={drafts} messages={messages} members={room?.members} />
      </div>
      <div className="quick-composer">
        <div className="composer-tools">
          <AttachButton onFiles={sendFiles} />
          <RoomSummaryButton room={room} className="assign-chip" />
          <AssignTaskButton assignee={dmPartner} className="assign-chip" label="지시" title={dmPartner ? `${profileName(dmPartner)}님에게 업무 지시` : '업무 지시'} />
        </div>
        <textarea
          className="textarea"
          placeholder="메시지 (Enter 전송 · 사진은 Ctrl+V 붙여넣기)"
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={onKey}
          onPaste={e => {
            const files = pastedFiles(e.clipboardData)
            if (files.length) {
              e.preventDefault()
              void sendFiles(files)
            }
          }}
          maxLength={4000}
          aria-label="메시지"
        />
        <button type="button" className="send-btn" onClick={submit} disabled={!text.trim() || sending} aria-label="보내기">
          <Send size={16} />
        </button>
      </div>
    </div>
  )
}
