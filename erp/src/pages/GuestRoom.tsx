// 외부 협업방 — 외부인 화면 /c/<초대 링크> (로드맵 2단계 · 2026-11-17 · docs/EXTERNAL_COLLAB.md)
//  - 로그인 없음 · 인트라넷 메뉴 · 다른 화면 없음 · 휴대폰 우선 · 밝은 화면
//  - [대화 | 자료 | 일정 | 위클리 보드] · 보드를 열면 대화가 옆(PC) · 아래 칸(휴대폰)에 함께 (2026-12-31)
//  - 대화 칸은 늘 떠 있음(숨기기만) — 보드를 여닫거나 칸을 옮겨도 쓰던 글이 남음
//  - 접속이 막혀도 기기 열쇠는 지우지 않음: 까닭을 보여 주고 저절로 다시 확인. 열쇠가 없는 것('bad')일 때만 지움
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowDown, ArrowUp, CalendarDays, ChevronDown, Copy, Download, Eye, File as FileIcon, FileImage, FileSpreadsheet, FileText, Folder, Lock, MessageSquare, PanelRightClose, Paperclip, PenLine, RefreshCw, UserRound, X } from 'lucide-react'
import { forgetKey, GuestError, guestApi, INVITE_RE, inviteKnown, keysPersist, loadKeys, nameAsked, openInvite, rememberTitle, staffSignedIn, type GuestBoard, type GuestFile, type GuestKey, type GuestMe, type GuestMember, type GuestPeople, type GuestRead, type GuestRoomInfo } from '../lib/collabGuest'
import { addMessages, applyGone, inAppBrowser, mergePeople, namesLine, onlineNow, openOutside, pollGap, readUnder, retryGap, type InApp } from '../lib/collabGuestEnter'
import type { CollabEvent, CollabFileRef, CollabMessage } from '../lib/types'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { GuestBoards } from '../components/GuestBoards'
import './GuestRoom.css'

// 편집기는 보드를 열 때만 불러옴
const GuestBoardsView = lazy(() => import('../components/GuestBoardsView'))

const FULL_EVERY = 60_000
const BOARDS_EVERY = 30_000
/** 막힌 까닭을 보여 주고 다시 확인하는 것 ('bad' 만 열쇠를 지움) */
const SHUT = ['revoked', 'expired', 'closed']
const HOLD_EVERY = 20_000
/** 보드와 대화를 나란히 두는 폭 */
const WIDE = '(min-width: 900px)'

// ── 표시 도우미 ─────────────────────────────────────────────────────────
const kst = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString()
const WEEK = ['일', '월', '화', '수', '목', '금', '토']
const dayLabel = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`)
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${WEEK[d.getUTCDay()]})`
}
const shortDay = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`)
  return { md: `${d.getUTCMonth() + 1}.${String(d.getUTCDate()).padStart(2, '0')}`, wd: WEEK[d.getUTCDay()] }
}
const dotDate = (ymd: string | null) => (ymd ? ymd.replace(/-/g, '.') : '')
const todayKst = () => kst(new Date().toISOString()).slice(0, 10)
const sizeLabel = (n: number | null) => (n == null ? '' : n < 1024 ? `${n}B` : n < 1024 * 1024 ? `${Math.round(n / 1024)}KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)}MB`)
const canView = (mime: string | null) => !!mime && (mime.startsWith('image/') || mime === 'application/pdf' || mime === 'application/vnd.google-apps.document' || mime === 'application/vnd.google-apps.presentation')
const iconOf = (mime: string | null) => (mime?.startsWith('image/') ? FileImage : /sheet|excel|csv/.test(mime ?? '') ? FileSpreadsheet : /pdf|document|word|text|presentation/.test(mime ?? '') ? FileText : FileIcon)
const URL_RE = /(https?:\/\/[^\s<>"')\]]+)/g
function Linked({ text }: { text: string }) {
  const parts = text.split(URL_RE)
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer">
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </>
  )
}

// ── 시작: 주소의 초대 링크는 읽자마자 지움 (앱 안 브라우저에서 '다른 브라우저로 열기'를 누를 때만 잠깐 되돌려 놓음) ──
export function mountGuestRoom(el: HTMLElement) {
  const m = window.location.pathname.match(/^\/c\/([^/?#]+)\/?$/)
  const raw = m?.[1] ?? null
  const invite = raw && INVITE_RE.test(raw) ? raw : null
  const roomParam = new URLSearchParams(window.location.search).get('r')
  if (raw) window.history.replaceState(null, '', roomParam ? `/c?r=${encodeURIComponent(roomParam)}` : '/c')
  const meta = (name: string, content: string) => {
    const tag = document.createElement('meta')
    tag.name = name
    tag.content = content
    document.head.appendChild(tag)
  }
  meta('robots', 'noindex, nofollow')
  meta('referrer', 'no-referrer')
  document.querySelector('link[rel="manifest"]')?.remove()
  document.title = '협업방'
  document.documentElement.dataset.theme = 'light'
  createRoot(el).render(<ErrorBoundary area="협업방" full><GuestApp invite={invite} badLink={!!raw && !invite} roomParam={roomParam} /></ErrorBoundary>)
}

type Phase =
  | { kind: 'loading' }
  | { kind: 'inapp'; invite: string; app: InApp }
  | { kind: 'confirm'; invite: string; staff: boolean }
  | { kind: 'error'; message: string; code: string; invite?: string }
  | { kind: 'pick'; keys: GuestKey[] }
  | { kind: 'room'; key: GuestKey }

function GuestApp({ invite, badLink, roomParam }: { invite: string | null; badLink: boolean; roomParam: string | null }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })
  const enter = useCallback(async (inv: string) => {
    setPhase({ kind: 'loading' })
    try {
      const k = await openInvite(inv)
      window.history.replaceState(null, '', `/c?r=${k.room_id}`)
      setPhase({ kind: 'room', key: k })
    } catch (e) {
      const g = e instanceof GuestError ? e : new GuestError('잠시 뒤에 다시 시도해 주세요.', 'error', 0)
      setPhase({ kind: 'error', message: g.message, code: g.code, invite: inv })
    }
  }, [])
  useEffect(() => {
    void (async () => {
      if (badLink) return setPhase({ kind: 'error', code: 'bad', message: '초대 링크가 올바르지 않습니다. 받은 링크 전체를 눌러 열어 주세요.' })
      if (invite) {
        // 이 기기에서 이미 연 링크면 바로 · 처음이면 버튼을 눌러야 씀 (메일 보안 검사기 · 미리보기가 링크를 써 버리지 않게)
        if (await inviteKnown(invite)) return enter(invite)
        const app = inAppBrowser(navigator.userAgent)
        if (app) {
          // 그 앱의 메뉴 '다른 브라우저로 열기'는 주소줄의 주소를 넘기므로, 들어가기 전까지만 링크를 되돌려 놓음
          window.history.replaceState(null, '', `/c/${invite}`)
          return setPhase({ kind: 'inapp', invite, app })
        }
        return setPhase({ kind: 'confirm', invite, staff: staffSignedIn() })
      }
      const keys = loadKeys()
      const hit = roomParam ? keys.find(k => k.room_id === roomParam) : null
      if (hit) return setPhase({ kind: 'room', key: hit })
      if (keys.length === 1) return setPhase({ kind: 'room', key: keys[0] })
      if (keys.length > 1) return setPhase({ kind: 'pick', keys })
      setPhase({ kind: 'error', code: 'nokey', message: '받은 초대 링크를 눌러 들어와 주세요. 이 기기에는 아직 들어온 협업방이 없습니다.' })
    })()
  }, [invite, badLink, roomParam, enter])

  if (phase.kind === 'room')
    return (
      <Room
        key={phase.key.room_id}
        k={phase.key}
        others={loadKeys().length > 1}
        onLost={e => {
          forgetKey(phase.key.room_id)
          setPhase({ kind: 'error', message: e.message, code: e.code })
        }}
        onSwitch={() => setPhase({ kind: 'pick', keys: loadKeys() })}
      />
    )
  return (
    <div className="gr gr-center">
      <div className="gr-card gr-gate">
        <div className="gr-gate-icon">
          <Lock size={18} />
        </div>
        {phase.kind === 'loading' && <p className="gr-muted">협업방을 여는 중…</p>}
        {phase.kind === 'inapp' && <InAppStep app={phase.app} invite={phase.invite} onHere={() => void enter(phase.invite)} />}
        {phase.kind === 'confirm' && !phase.staff && (
          <>
            <h1>협업방 초대</h1>
            <p>아래 버튼을 누르면 이 기기에서 협업방이 열립니다.</p>
            <p className="gr-muted">휴대폰과 PC 등 기기 두 대까지 같은 링크로 들어올 수 있습니다. 두 번째 기기는 3일 안에 열어 주세요.</p>
            <div className="gr-row">
              <button type="button" className="gr-btn gr-primary" onClick={() => void enter(phase.invite)}>
                협업방 들어가기
              </button>
            </div>
          </>
        )}
        {phase.kind === 'confirm' && phase.staff && (
          <>
            <h1>팀원 계정으로 로그인된 기기입니다</h1>
            <p>이 초대 링크는 기기 두 대까지만 열립니다. 여기서 열면 초대받은 분이 쓸 수 있는 기기가 한 대 줄어듭니다.</p>
            <p className="gr-muted">링크를 확인만 하려면 닫고, 초대받은 분께 그대로 보내 주세요.</p>
            <div className="gr-row">
              <button type="button" className="gr-btn" onClick={() => setPhase({ kind: 'error', code: 'cancel', message: '열지 않았습니다. 링크는 그대로 쓸 수 있습니다.' })}>
                닫기
              </button>
              <button type="button" className="gr-btn gr-primary" onClick={() => void enter(phase.invite)}>
                이 기기에서 열기
              </button>
            </div>
          </>
        )}
        {phase.kind === 'error' && (
          <>
            <h1>{phase.code === 'cancel' ? '열지 않았습니다' : '협업방을 열 수 없습니다'}</h1>
            <p>{phase.message}</p>
            {phase.invite && !['bad', 'used', 'revoked', 'expired', 'guest_expired', 'closed'].includes(phase.code) && (
              <div className="gr-row">
                <button type="button" className="gr-btn gr-primary" onClick={() => void enter(phase.invite!)}>
                  <RefreshCw size={14} /> 다시 시도
                </button>
              </div>
            )}
          </>
        )}
        {phase.kind === 'pick' && (
          <>
            <h1>협업방 고르기</h1>
            <div className="gr-pick">
              {phase.keys.map(k => (
                <button key={k.room_id} type="button" className="gr-pick-row" onClick={() => setPhase({ kind: 'room', key: k })}>
                  <MessageSquare size={13} />
                  <span>{k.title ?? '협업방'}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/** 카카오톡 · 네이버 · 인스타그램 안에서 연 경우: 크롬 · 사파리로 여는 길 먼저 (여기서 열어도 됨) */
function InAppStep({ app, invite, onHere }: { app: InApp; invite: string; onHere: () => void }) {
  const url = `${window.location.origin}/c/${invite}`
  const out = openOutside(app, url)
  const [copied, setCopied] = useState<'ok' | 'no' | null>(null)
  const browser = app.os === 'ios' ? '사파리' : app.os === 'android' ? '크롬' : '크롬 · 사파리'
  const copy = async () => {
    const { copyText } = await import('../lib/board')
    setCopied((await copyText(url)) ? 'ok' : 'no')
  }
  return (
    <>
      <h1>{browser}에서 열어 주세요</h1>
      <p>{app.app} 안에서 열면 접속 정보가 지워져 다시 못 들어올 수 있습니다.</p>
      <div className="gr-row gr-col">
        {out && (
          <a className="gr-btn gr-primary" href={out} rel="noreferrer">
            {browser}로 열기
          </a>
        )}
        <button type="button" className={`gr-btn${out ? '' : ' gr-primary'}`} onClick={() => void copy()}>
          <Copy size={14} /> 링크 복사
        </button>
      </div>
      {copied === 'ok' && <p role="status">복사했습니다. {browser} 주소창에 붙여 넣어 주세요.</p>}
      {copied === 'no' && <p role="status">복사하지 못했습니다. 받은 메시지의 링크를 길게 눌러 복사해 주세요.</p>}
      <button type="button" className="gr-link gr-here" onClick={onHere}>
        여기서 열기
      </button>
    </>
  )
}

/** 화면 폭이 넓은지 (보드와 대화를 나란히) */
function useWide(): boolean {
  const [on, set] = useState(() => window.matchMedia(WIDE).matches)
  useEffect(() => {
    const mq = window.matchMedia(WIDE)
    const go = () => set(mq.matches)
    mq.addEventListener('change', go)
    return () => mq.removeEventListener('change', go)
  }, [])
  return on
}
/** 자판이 올라온 만큼 뺀 실제 보이는 높이를 CSS 값으로 (--vvh · --vvt) — 글 칸이 자판에 가리지 않게 */
function useVisible(el: React.RefObject<HTMLElement | null>, ready: boolean) {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv || !ready) return
    const go = () => {
      const st = el.current?.style
      if (!st) return
      st.setProperty('--vvh', `${Math.round(vv.height)}px`)
      st.setProperty('--vvt', `${Math.round(vv.offsetTop)}px`)
      el.current!.classList.toggle('kb', window.innerHeight - vv.height > 140)
    }
    go()
    vv.addEventListener('resize', go)
    vv.addEventListener('scroll', go)
    return () => { vv.removeEventListener('resize', go); vv.removeEventListener('scroll', go) }
  }, [el, ready])
}

// ── 방 ────────────────────────────────────────────────────────────────────
type Tab = 'chat' | 'files' | 'events' | 'boards'
interface State {
  me: GuestMe
  room: GuestRoomInfo
  people: GuestPeople
  events: CollabEvent[]
  messages: CollabMessage[]
  members: GuestMember[]
  reads: GuestRead[]
  more: boolean
}

function Room({ k, others, onLost, onSwitch }: { k: GuestKey; others: boolean; onLost: (e: GuestError) => void; onSwitch: () => void }) {
  const [s, setS] = useState<State | null>(null)
  const [tab, setTab] = useState<Tab>('chat')
  const [boards, setBoards] = useState<GuestBoard[]>([])
  const [board, setBoard] = useState<GuestBoard | null>(null)
  const [folded, setFolded] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [notice, setNotice] = useState<{ text: string; board?: GuestBoard } | null>(null)
  const [hold, setHold] = useState<GuestError | null>(null)
  const [checking, setChecking] = useState(false)
  const [offline, setOffline] = useState(false)
  const [naming, setNaming] = useState<'first' | 'edit' | null>(k.ask_name ? 'first' : null)
  const wide = useWide()
  const root = useRef<HTMLDivElement>(null)
  useVisible(root, !!s && !hold)

  const last = useRef(0)
  const lastFull = useRef(0)
  const busy = useRef(false)
  const fails = useRef(0)
  const held = useRef(false)
  const lively = useRef(Date.now())
  const lostRef = useRef(onLost)
  lostRef.current = onLost

  /** 막혔을 때: 열쇠가 없는 것만 끝 · 나머지는 까닭을 보이고 저절로 다시 확인 */
  const shut = useCallback((e: GuestError) => {
    if (e.code === 'bad') return lostRef.current(e)
    if (SHUT.includes(e.code)) { held.current = true; setHold(e) }
  }, [])

  const pull = useCallback(
    async (forceFull = false) => {
      if (busy.current) return
      busy.current = true
      try {
        const full = forceFull || !last.current || Date.now() - lastFull.current > FULL_EVERY
        // 전체를 받을 때는 조금 앞부터 — 동시에 적힌 글이 번호 순서와 다르게 들어와 빠지는 일이 없게
        const r = await guestApi.sync(k.key, full && last.current ? Math.max(1, last.current - 50) : last.current, full)
        if (full) lastFull.current = Date.now()
        fails.current = 0
        held.current = false
        setOffline(false)
        setHold(null)
        const top = r.messages.reduce((a, m) => Math.max(a, m.id), 0)
        if (top > last.current) { last.current = top; lively.current = Date.now() }
        setS(prev => {
          const room = r.room ?? prev?.room
          if (!room) return prev
          return {
            me: { ...r.me, read_upto: Math.max(r.me.read_upto, prev?.me.read_upto ?? 0) },
            room,
            events: r.events ?? prev?.events ?? [],
            people: mergePeople(prev?.people, r.people),
            messages: applyGone(addMessages(prev?.messages ?? [], r.messages), r.gone),
            members: r.members ?? prev?.members ?? [],
            reads: r.reads ?? prev?.reads ?? [],
            more: prev ? prev.more : !!r.more,
          }
        })
        if (r.room) rememberTitle(k.room_id, r.room.title)
      } catch (e) {
        if (e instanceof GuestError && (e.code === 'bad' || SHUT.includes(e.code))) shut(e)
        else { fails.current++; if (fails.current > 1 || !last.current) setOffline(true) }
      } finally {
        busy.current = false
      }
    },
    [k, shut],
  )

  const chatShown = !hold && tab === 'chat' && (!board || (wide ? !folded : sheet))
  const shownRef = useRef(chatShown)
  shownRef.current = chatShown
  // 확인 주기: 대화를 보는 중 3초 · 다른 칸 8초 · 조용하면 천천히 · 화면을 내리면 멈춤
  useEffect(() => {
    let t = 0
    let gone = false
    const plan = () => {
      window.clearTimeout(t)
      if (gone || document.visibilityState !== 'visible') return
      const gap = held.current ? HOLD_EVERY : fails.current ? retryGap(fails.current) : pollGap(shownRef.current, Date.now() - lively.current)
      t = window.setTimeout(() => void pull().finally(plan), gap)
    }
    const back = () => {
      window.clearTimeout(t)
      if (document.visibilityState !== 'visible') return
      lively.current = Date.now()
      void pull().finally(plan)
    }
    void pull().finally(plan)
    document.addEventListener('visibilitychange', back)
    window.addEventListener('online', back)
    return () => {
      gone = true
      window.clearTimeout(t)
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('online', back)
    }
  }, [pull, chatShown])

  // 공유된 위클리 보드: 30초마다 · 화면으로 돌아오면 바로. 새로 공유되면 알리고, 거두면 열린 보드만 닫음
  const known = useRef<Set<string> | null>(null)
  const boardRef = useRef(board)
  boardRef.current = board
  const wideRef = useRef(wide)
  wideRef.current = wide
  const openBoard = useCallback((b: GuestBoard) => {
    setBoard(b)
    setTab('chat')
    setSheet(false)
    setNotice(null)
  }, [])
  const loadBoards = useCallback(async () => {
    if (document.visibilityState !== 'visible' || held.current) return
    try {
      const list = await guestApi.boards(k.key)
      setBoards(list)
      const first = known.current === null
      const fresh = first ? [] : list.filter(b => !known.current!.has(b.id))
      known.current = new Set(list.map(b => b.id))
      const open = boardRef.current
      const now = open && list.find(b => b.id === open.id)
      if (open && !now) {
        setBoard(null)
        setNotice({ text: `담당자가 ‘${open.title}’ 보드의 공유를 끝냈습니다.` })
      } else if (now && (now.can_edit !== open.can_edit || now.title !== open.title)) setBoard(now)
      if (fresh.length) setNotice({ text: `담당자가 ‘${fresh[0].title}’ 위클리 보드를 공유했습니다.`, board: fresh[0] })
      // 넓은 화면에서는 처음 들어올 때 보드와 대화를 함께 보임
      if (first && list.length && wideRef.current && !open) openBoard(list[0])
      setTab(v => (v === 'boards' && !list.length ? 'chat' : v))
    } catch (e) {
      if (e instanceof GuestError) shut(e)
    }
  }, [k.key, shut, openBoard])
  useEffect(() => {
    const go = () => void loadBoards()
    go()
    const t = window.setInterval(go, BOARDS_EVERY)
    document.addEventListener('visibilitychange', go)
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', go) }
  }, [loadBoards])
  const unshared = useCallback(() => void loadBoards(), [loadBoards])

  // 읽음 표시 (대화 칸을 보고 있을 때)
  const topId = s?.messages.length ? s.messages[s.messages.length - 1].id : 0
  const readUpto = s?.me.read_upto ?? 0
  useEffect(() => {
    if (!topId || !chatShown || topId <= readUpto) return
    const t = window.setTimeout(() => {
      if (document.visibilityState !== 'visible') return
      void guestApi.read(k.key, topId).catch(() => undefined)
      setS(p => (p ? { ...p, me: { ...p.me, read_upto: topId } } : p))
    }, 1000)
    return () => window.clearTimeout(t)
  }, [chatShown, topId, readUpto, k.key])

  const addMine = useCallback((m: CollabMessage) => {
    lively.current = Date.now()
    // 번호(last)는 올리지 않음 — 사이에 온 상대 글을 건너뛰지 않게. 같은 글은 번호로 한 번만 들어감
    setS(p => (p ? { ...p, me: { ...p.me, read_upto: Math.max(p.me.read_upto, m.id) }, messages: addMessages(p.messages, [m]) } : p))
  }, [])
  const older = useCallback(async (before: number) => {
    const r = await guestApi.older(k.key, before)
    setS(p => (p ? { ...p, people: mergePeople(r.people, p.people), messages: addMessages(p.messages, r.messages), more: r.more } : p))
  }, [k.key])

  const meId = s?.me.id
  const unread = s ? s.messages.filter(m => m.id > readUpto && m.guest_id !== meId && !m.deleted_at).length : 0
  const roomTitle = s?.room.title
  useEffect(() => {
    if (roomTitle) document.title = `${unread ? `(${unread}) ` : ''}${roomTitle} · 협업방`
  }, [unread, roomTitle])

  // 휴대폰: 보드 위의 대화 칸은 Esc 로도 닫힘
  useEffect(() => {
    if (!sheet) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheet(false) }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [sheet])

  const again = async () => {
    setChecking(true)
    await pull(true)
    await loadBoards()
    setChecking(false)
  }
  const holdCard = hold && (
    <div className="gr-hold" role="alertdialog" aria-label="접속 확인">
      <div className="gr-card gr-gate">
        <div className="gr-gate-icon">
          <Lock size={18} />
        </div>
        <h1>{hold.code === 'closed' ? '협업방이 닫혀 있습니다' : '지금은 들어갈 수 없습니다'}</h1>
        {hold.code !== 'closed' && <p>{hold.message}</p>}
        <p className="gr-muted">담당자가 다시 열면 이 화면이 저절로 이어집니다.</p>
        <div className="gr-row">
          <button type="button" className="gr-btn gr-primary" disabled={checking} onClick={() => void again()}>
            <RefreshCw size={14} /> {checking ? '확인 중' : '다시 확인'}
          </button>
          {others && (
            <button type="button" className="gr-btn" onClick={onSwitch}>
              다른 방
            </button>
          )}
        </div>
      </div>
    </div>
  )
  if (!s)
    return holdCard ?? (
      <div className="gr gr-center">
        <p className="gr-muted" role="status">{offline ? '연결을 확인하고 있습니다. 잠시만 기다려 주세요.' : '협업방을 여는 중…'}</p>
      </div>
    )

  const online = onlineNow(s.members, s.me.id)
  const upcoming = s.events.filter(e => (e.end_day ?? e.day) >= todayKst()).length
  const here = (
    <span className="gr-here-now" role="status">
      {online.length > 0 && <i aria-hidden />}
      {online.length > 0 ? `${namesLine(online)} 접속 중` : '글을 남기시면 담당자에게 알림이 갑니다.'}
    </span>
  )
  const badge = unread > 0 && <span className="gr-badge">{unread > 99 ? '99+' : unread}</span>
  const toggle = wide ? (
    <button type="button" className="gr-btn gr-chat-btn" aria-expanded={!folded} onClick={() => setFolded(v => !v)}>
      {folded ? <MessageSquare size={14} /> : <PanelRightClose size={14} />} {folded ? '대화 보기' : '대화 접기'}
      {folded && badge}
    </button>
  ) : (
    <button type="button" className="gr-btn gr-chat-btn" aria-expanded={sheet} onClick={() => setSheet(true)}>
      <MessageSquare size={14} /> 대화
      {badge}
    </button>
  )
  return (
    <div ref={root} className={`gr gr-app${board ? ' with-board' : ''}${board && wide && folded ? ' folded' : ''}${board && !wide && sheet ? ' sheet' : ''}`}>
      {notice && (
        <div className="gr-notice" role="status">
          <span>{notice.text}</span>
          {notice.board && (
            <button type="button" className="gr-btn gr-primary" onClick={() => openBoard(notice.board!)}>
              열기
            </button>
          )}
          <button type="button" className="gr-icon" aria-label="알림 닫기" onClick={() => setNotice(null)}>
            <X size={14} />
          </button>
        </div>
      )}
      {board && (
        <section className="gr-stage" aria-label={`위클리 보드 ${board.title}`}>
          <Suspense fallback={<p className="gr-empty" role="status">위클리 보드를 불러오는 중입니다.</p>}>
            <GuestBoardsView key={board.id} k={k} me={s.me} board={board} headExtra={toggle} onLost={shut} onUnshared={unshared} onClose={() => { setBoard(null); setSheet(false); setTab(wide ? 'boards' : 'chat') }} />
          </Suspense>
        </section>
      )}
      {board && !wide && sheet && <button type="button" className="gr-shade" aria-label="대화 닫기" onClick={() => setSheet(false)} />}
      <div className="gr-side" role={board && !wide ? 'dialog' : undefined} aria-label={board && !wide ? '대화' : undefined}>
        <header className="gr-head">
          {!board && (
            <div className="gr-head-top">
              <span className="gr-brand">{s.room.company}</span>
              <span className="gr-private">
                <Lock size={11} /> 초대받은 분만
              </span>
              {others && (
                <button type="button" className="gr-link" onClick={onSwitch}>
                  다른 방
                </button>
              )}
            </div>
          )}
          <div className="gr-title-row">
            <h1 className="gr-title">{s.room.title}</h1>
            <button type="button" className="gr-me" onClick={() => setNaming('edit')} title="내 이름 고치기" aria-label={`내 이름 ${s.me.name} 고치기`}>
              <UserRound size={13} /> <span>{s.me.name}</span>
            </button>
            {board && !wide && (
              <button type="button" className="gr-icon" aria-label="대화 닫기" onClick={() => setSheet(false)}>
                <ChevronDown size={18} />
              </button>
            )}
          </div>
          <div className="gr-sub">{here}</div>
          <nav className="gr-tabs" role="tablist">
            <TabBtn on={tab === 'chat'} onClick={() => setTab('chat')} icon={<MessageSquare size={13} />} label="대화" badge={tab !== 'chat' ? unread : 0} />
            <TabBtn on={tab === 'files'} onClick={() => setTab('files')} icon={<Folder size={13} />} label="자료" />
            <TabBtn on={tab === 'events'} onClick={() => setTab('events')} icon={<CalendarDays size={13} />} label="일정" count={upcoming} />
            {!board && boards.length > 0 && <TabBtn on={tab === 'boards'} onClick={() => setTab('boards')} icon={<PenLine size={13} />} label="위클리 보드" count={boards.length} />}
          </nav>
        </header>
        {offline && <div className="gr-banner" role="status">연결이 끊겨 다시 연결하고 있습니다. 쓰던 글은 그대로 있습니다.</div>}
        {!keysPersist && <div className="gr-banner warn">이 브라우저는 접속 정보를 저장하지 못합니다. 창을 닫으면 다시 들어올 수 없으니 크롬 · 사파리에서 열어 주세요.</div>}
        <Chat k={k} s={s} hidden={tab !== 'chat'} shown={chatShown} onSent={addMine} onOlder={older} onBusy={() => { lively.current = Date.now() }} />
        {tab === 'files' && <Files k={k} s={s} onPosted={addMine} />}
        {tab === 'events' && <Events events={s.events} />}
        {tab === 'boards' && !board && <GuestBoards list={boards} onOpen={openBoard} />}
      </div>
      {naming && !hold && (
        <NameBox
          first={naming === 'first'}
          name={s.me.name}
          onClose={() => setNaming(null)}
          onSave={async name => {
            if (name !== s.me.name) {
              const r = await guestApi.rename(k.key, name)
              setS(p => (p ? { ...p, me: { ...p.me, name: r.me.name }, people: { ...p.people, g: { ...p.people.g, [p.me.id]: { ...(p.people.g[p.me.id] ?? { org: p.me.org, role: p.me.role }), name: r.me.name } } } } : p))
            }
            nameAsked(k.room_id)
            setNaming(null)
          }}
        />
      )}
      {holdCard}
    </div>
  )
}

/** 처음 들어올 때 이름 확인 · 나중에 고치기 */
function NameBox({ first, name, onSave, onClose }: { first: boolean; name: string; onSave: (name: string) => Promise<void>; onClose: () => void }) {
  const [v, setV] = useState(name)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const save = async () => {
    const t = v.replace(/\s+/g, ' ').trim()
    if (!t || busy) return
    setBusy(true)
    setErr(null)
    try {
      await onSave(t)
    } catch (e) {
      setErr(e instanceof Error ? e.message : '바꾸지 못했습니다.')
      setBusy(false)
    }
  }
  return (
    <div className="gr-hold gr-dim" role="dialog" aria-modal="true" aria-label="내 이름">
      <form className="gr-card gr-gate" onSubmit={e => { e.preventDefault(); void save() }}>
        <h1>{first ? '이름을 확인해 주세요' : '내 이름'}</h1>
        <p>담당자와 함께 보는 분들에게 이 이름으로 보입니다.</p>
        <input className="gr-input" value={v} maxLength={40} aria-label="이름" onChange={e => setV(e.target.value)} />
        {err && <div className="gr-err" role="alert">{err}</div>}
        <div className="gr-row">
          {!first && (
            <button type="button" className="gr-btn" onClick={onClose}>
              닫기
            </button>
          )}
          <button type="submit" className="gr-btn gr-primary" disabled={busy || !v.trim()}>
            {first ? '이 이름으로 들어가기' : '저장'}
          </button>
        </div>
      </form>
    </div>
  )
}

function TabBtn({ on, onClick, icon, label, badge, count }: { on: boolean; onClick: () => void; icon: ReactNode; label: string; badge?: number; count?: number }) {
  return (
    <button type="button" role="tab" aria-selected={on} className={`gr-tab${on ? ' on' : ''}`} onClick={onClick}>
      {icon}
      <span>{label}</span>
      {!!badge && <span className="gr-badge">{badge > 99 ? '99+' : badge}</span>}
      {!badge && !!count && <span className="gr-count">{count}</span>}
    </button>
  )
}

// ── 대화 ──────────────────────────────────────────────────────────────────
function authorOf(m: CollabMessage, s: State): { name: string; org: string; mine: boolean } {
  if (m.guest_id) {
    const g = s.people.g[m.guest_id]
    return { name: g?.name ?? '외부인', org: g?.org ?? g?.role ?? '', mine: m.guest_id === s.me.id }
  }
  const u = m.user_id ? s.people.u[m.user_id] : null
  return { name: u ? `${u.name}${u.title ? ` ${u.title}` : ''}` : '담당자', org: u?.org ?? s.room.company, mine: false }
}

function Chat({ k, s, hidden, shown, onSent, onOlder, onBusy }: { k: GuestKey; s: State; hidden: boolean; shown: boolean; onSent: (m: CollabMessage) => void; onOlder: (before: number) => Promise<void>; onBusy: () => void }) {
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [pending, setPending] = useState<{ n: number; file: File; ratio: number; ref?: CollabFileRef; error?: string }[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [below, setBelow] = useState(false)
  const [reading, setReading] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const pick = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const stick = useRef(true)
  const serial = useRef(0)
  const keep = useRef<number | null>(null)
  const topId = s.messages.length ? s.messages[s.messages.length - 1].id : 0
  const firstId = s.messages[0]?.id ?? 0
  const readId = readUnder(s.messages, s.me.id, s.reads)

  const toEnd = () => {
    const el = list.current
    if (el) el.scrollTop = el.scrollHeight
    stick.current = true
    setBelow(false)
  }
  useEffect(() => {
    if (!shown) return
    if (stick.current) toEnd()
    else setBelow(true)
  }, [topId, shown])
  useEffect(() => { if (stick.current) toEnd() }, [readId])
  // 이전 대화를 위에 붙여도 보던 자리 그대로
  useLayoutEffect(() => {
    const el = list.current
    if (el && keep.current != null) el.scrollTop = el.scrollHeight - keep.current
    keep.current = null
  }, [firstId])
  // 자판이 올라오면 마지막 글이 보이게
  useEffect(() => {
    const el = list.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => { if (stick.current) el.scrollTop = el.scrollHeight })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const groups = useMemo(() => {
    const out: { day: string; items: CollabMessage[] }[] = []
    for (const m of s.messages) {
      const day = kst(m.created_at).slice(0, 10)
      if (out[out.length - 1]?.day !== day) out.push({ day, items: [] })
      out[out.length - 1].items.push(m)
    }
    return out
  }, [s.messages])

  const canFile = s.me.can_upload && s.room.files
  const uploadAll = async (files: File[]) => {
    setErr(null)
    const rows = files.map(file => ({ n: ++serial.current, file, ratio: 0 }))
    setPending(p => [...p, ...rows])
    const put = (n: number, v: object) => setPending(p => p.map(x => (x.n === n ? { ...x, ...v } : x)))
    for (const { n, file } of rows) {
      try {
        const ref = await guestApi.upload(k.key, file, ratio => put(n, { ratio }))
        put(n, { ratio: 1, ref })
      } catch (e) {
        put(n, { error: e instanceof Error ? e.message : '올리지 못했습니다.' })
      }
    }
  }
  const ready = pending.filter(p => p.ref)
  const uploading = pending.some(p => !p.ref && !p.error)
  const size = (t: HTMLTextAreaElement | null) => {
    if (!t) return
    t.style.height = 'auto'
    t.style.height = `${Math.min(t.scrollHeight, 132)}px`
  }
  const send = async () => {
    const body = text.trim()
    if ((!body && !ready.length) || sending || uploading) return
    setSending(true)
    setErr(null)
    try {
      const r = await guestApi.post(k.key, body, ready.map(p => p.ref!.id))
      stick.current = true
      onSent(r.message)
      setText('')
      setPending([])
      requestAnimationFrame(() => size(area.current))
    } catch (e) {
      setErr(`${e instanceof Error ? e.message : '보내지 못했습니다.'} 쓰신 글은 그대로 있습니다.`)
    } finally {
      setSending(false)
    }
  }
  const more = async () => {
    if (reading || !firstId) return
    setReading(true)
    setErr(null)
    try {
      const el = list.current
      if (el) keep.current = el.scrollHeight - el.scrollTop
      await onOlder(firstId)
    } catch (e) {
      keep.current = null
      setErr(e instanceof Error ? e.message : '이전 대화를 불러오지 못했습니다.')
    } finally {
      setReading(false)
    }
  }
  const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches

  return (
    <div className="gr-chat-wrap" hidden={hidden}>
      <div
        className="gr-scroll gr-chat"
        ref={list}
        onScroll={e => {
          const el = e.currentTarget
          if (!el.clientHeight) return
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
          if (stick.current) setBelow(false)
        }}
      >
        {s.more && (
          <button type="button" className="gr-btn gr-older" disabled={reading} onClick={() => void more()}>
            {reading ? '불러오는 중' : '이전 대화 보기'}
          </button>
        )}
        {!s.more && s.room.intro && <div className="gr-intro">{s.room.intro}</div>}
        {!s.messages.length && (
          <div className="gr-empty">
            <MessageSquare size={22} />
            <p>
              {s.me.name}님, 반갑습니다.
              <br />
              {s.room.company} 담당자와 이야기 나누는 방입니다. 첫 메시지를 남겨 주세요.
            </p>
          </div>
        )}
        {groups.map(g => (
          <section key={g.day}>
            <div className="gr-day">{dayLabel(g.day)}</div>
            {g.items.map((m, i) => {
              const a = authorOf(m, s)
              const prev = g.items[i - 1]
              const same = prev && (prev.guest_id ?? prev.user_id) === (m.guest_id ?? m.user_id) && Date.parse(m.created_at) - Date.parse(prev.created_at) < 5 * 60e3
              return (
                <div key={m.id} className={`gr-msg${a.mine ? ' mine' : ''}${same ? ' same' : ''}`}>
                  {!a.mine && !same && (
                    <div className="gr-who">
                      <b>{a.name}</b>
                      {a.org && <span>{a.org}</span>}
                    </div>
                  )}
                  <div className="gr-bubble-row">
                    <div className={`gr-bubble${m.deleted_at ? ' gone' : ''}`}>
                      {m.deleted_at ? '삭제된 메시지' : <Linked text={m.body} />}
                      {!m.deleted_at && m.files.length > 0 && (
                        <div className="gr-files">
                          {m.files.map(f => (
                            <FileChip key={f.id} k={k} f={f} />
                          ))}
                        </div>
                      )}
                    </div>
                    <time>{kst(m.created_at).slice(11, 16)}</time>
                  </div>
                  {m.id === readId && <div className="gr-read">읽음</div>}
                </div>
              )
            })}
          </section>
        ))}
      </div>
      {below && (
        <button type="button" className="gr-btn gr-below" onClick={toEnd}>
          <ArrowDown size={13} /> 새 메시지
        </button>
      )}
      <div className="gr-compose">
        {err && <div className="gr-err" role="alert">{err}</div>}
        {pending.length > 0 && (
          <div className="gr-pending">
            {pending.map(p => (
              <span key={p.n} className={`gr-pend${p.error ? ' bad' : ''}`} title={p.error ?? ''}>
                <Paperclip size={12} />
                <span className="gr-ell">{p.file.name}</span>
                {p.error ? ' · 실패' : p.ref ? '' : ` · ${Math.round(p.ratio * 100)}%`}
                <button type="button" aria-label="빼기" onClick={() => setPending(x => x.filter(v => v.n !== p.n))}>
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="gr-compose-row">
          {canFile && (
            <>
              <button type="button" className="gr-icon" aria-label="파일 붙이기" onClick={() => pick.current?.click()}>
                <Paperclip size={16} />
              </button>
              <input
                ref={pick}
                type="file"
                multiple
                hidden
                onChange={e => {
                  const files = [...(e.target.files ?? [])]
                  e.target.value = ''
                  if (files.length) void uploadAll(files.slice(0, 10))
                }}
              />
            </>
          )}
          <textarea
            ref={area}
            value={text}
            rows={1}
            maxLength={4000}
            placeholder="메시지를 입력하세요"
            aria-label="메시지"
            onChange={e => {
              setText(e.target.value)
              onBusy()
              size(e.currentTarget)
            }}
            onPaste={e => {
              const files = [...e.clipboardData.files]
              if (!files.length || !canFile) return
              e.preventDefault()
              void uploadAll(files.slice(0, 10))
            }}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !coarse && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void send()
              }
            }}
          />
          <button type="button" className="gr-send" aria-label="보내기" disabled={sending || uploading || (!text.trim() && !ready.length)} onPointerDown={e => e.preventDefault()} onClick={() => void send()}>
            <ArrowUp size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}

/** 파일 보기(새 창) · 받기 — 누를 때마다 5분짜리 받기 주소를 받아 엶 */
function useOpener(k: GuestKey, fileId: string) {
  const [busy, setBusy] = useState(false)
  const open = async (inline: boolean) => {
    if (busy) return
    setBusy(true)
    // 휴대폰 브라우저가 팝업을 막지 않게, 누른 순간 창을 먼저 연다
    const w = inline ? window.open('', '_blank') : null
    if (w) w.opener = null
    try {
      const url = await guestApi.ticket(k.key, fileId, inline)
      if (w) w.location.href = url
      else window.location.href = url
    } catch (e) {
      w?.close()
      window.alert(e instanceof Error ? e.message : '파일을 열지 못했습니다.')
    } finally {
      setBusy(false)
    }
  }
  return { busy, open }
}

function FileChip({ k, f }: { k: GuestKey; f: CollabFileRef }) {
  const Icon = iconOf(f.mime)
  const { open } = useOpener(k, f.id)
  return (
    <div className="gr-chip">
      <Icon size={13} />
      <span className="gr-chip-name">{f.name}</span>
      <span className="gr-chip-size">{sizeLabel(f.size)}</span>
      {canView(f.mime) && (
        <button type="button" aria-label="보기" onClick={() => void open(true)}>
          <Eye size={14} />
        </button>
      )}
      <button type="button" aria-label="받기" onClick={() => void open(false)}>
        <Download size={14} />
      </button>
    </div>
  )
}

// ── 자료 ──────────────────────────────────────────────────────────────────
function Files({ k, s, onPosted }: { k: GuestKey; s: State; onPosted: (m: CollabMessage) => void }) {
  const [list, setList] = useState<GuestFile[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [up, setUp] = useState<string | null>(null)
  const pick = useRef<HTMLInputElement>(null)
  const load = useCallback(async () => {
    setErr(null)
    try {
      setList((await guestApi.files(k.key)).files)
    } catch (e) {
      setErr(e instanceof Error ? e.message : '자료를 불러오지 못했습니다.')
      setList([])
    }
  }, [k.key])
  useEffect(() => {
    if (s.room.files) void load()
    else setList([])
  }, [load, s.room.files])
  const upload = async (files: File[]) => {
    const refs: CollabFileRef[] = []
    try {
      for (const [i, f] of files.entries()) {
        setUp(`${i + 1}/${files.length} ${f.name}`)
        refs.push(await guestApi.upload(k.key, f, r => setUp(`${i + 1}/${files.length} ${f.name} · ${Math.round(r * 100)}%`)))
      }
      if (refs.length) onPosted((await guestApi.post(k.key, '', refs.map(r => r.id))).message)
    } catch (e) {
      setErr(e instanceof Error ? e.message : '올리지 못했습니다.')
    } finally {
      setUp(null)
      void load()
    }
  }
  const who = (f: GuestFile) => (f.guest_id ? (s.people.g[f.guest_id]?.name ?? '외부인') : f.user_id ? (s.people.u[f.user_id]?.name ?? s.room.company) : s.room.company)
  const groups = useMemo(() => {
    const m = new Map<string, GuestFile[]>()
    for (const f of list ?? []) m.set(f.folder, [...(m.get(f.folder) ?? []), f])
    return [...m.entries()].sort((a, b) => (a[0] === '' ? -1 : b[0] === '' ? 1 : a[0].localeCompare(b[0], 'ko')))
  }, [list])
  return (
    <div className="gr-scroll gr-pad">
      <div className="gr-files-head">
        <span className="gr-muted">{list ? `자료 ${list.length}개` : '불러오는 중…'}</span>
        <button type="button" className="gr-btn" onClick={() => void load()} disabled={!s.room.files}>
          <RefreshCw size={13} /> 새로고침
        </button>
        {s.me.can_upload && s.room.files && (
          <>
            <button type="button" className="gr-btn gr-primary" disabled={!!up} onClick={() => pick.current?.click()}>
              <Paperclip size={13} /> 올리기
            </button>
            <input
              ref={pick}
              type="file"
              multiple
              hidden
              onChange={e => {
                const files = [...(e.target.files ?? [])]
                e.target.value = ''
                if (files.length) void upload(files.slice(0, 10))
              }}
            />
          </>
        )}
      </div>
      {up && <div className="gr-banner">올리는 중 {up}</div>}
      {err && <div className="gr-err">{err}</div>}
      {!s.room.files && <div className="gr-empty">이 방은 자료 공유를 쓰지 않습니다.</div>}
      {s.room.files && list && !list.length && !err && (
        <div className="gr-empty">
          <Folder size={22} />
          <p>아직 공유된 자료가 없습니다.</p>
        </div>
      )}
      {groups.map(([folder, files]) => (
        <section key={folder} className="gr-card gr-file-group">
          {folder && (
            <div className="gr-folder">
              <Folder size={14} /> {folder}
            </div>
          )}
          {files.map(f => {
            const Icon = iconOf(f.mime)
            return (
              <div key={f.id} className="gr-file">
                <Icon size={14} className="gr-file-icon" />
                <div className="gr-file-main">
                  <div className="gr-ell gr-file-name">{f.name}</div>
                  <div className="gr-muted gr-file-meta">
                    {[sizeLabel(f.size), f.modified ? dotDate(kst(f.modified).slice(0, 10)) : '', who(f)].filter(Boolean).join(' · ')}
                  </div>
                </div>
                <FileActions k={k} f={f} />
              </div>
            )
          })}
        </section>
      ))}
    </div>
  )
}
function FileActions({ k, f }: { k: GuestKey; f: GuestFile }) {
  const { busy, open } = useOpener(k, f.id)
  return (
    <div className="gr-file-actions">
      {canView(f.mime) && (
        <button type="button" className="gr-btn" onClick={() => void open(true)} disabled={busy} aria-label="보기">
          <Eye size={14} /> <span className="gr-btn-label">보기</span>
        </button>
      )}
      <button type="button" className="gr-btn" onClick={() => void open(false)} disabled={busy} aria-label="받기">
        <Download size={14} /> <span className="gr-btn-label">받기</span>
      </button>
    </div>
  )
}

// ── 일정 ──────────────────────────────────────────────────────────────────
function Events({ events }: { events: CollabEvent[] }) {
  const [past, setPast] = useState(false)
  const today = todayKst()
  const next = events.filter(e => (e.end_day ?? e.day) >= today)
  const done = events.filter(e => (e.end_day ?? e.day) < today).reverse()
  const row = (e: CollabEvent) => {
    const d = shortDay(e.day)
    return (
      <div key={e.id} className={`gr-event k-${e.kind}`}>
        <div className="gr-event-date">
          <b>{d.md}</b>
          <span>{d.wd}</span>
        </div>
        <div className="gr-event-main">
          <div className="gr-event-title">
            <span className="gr-kind">{e.kind}</span>
            {e.title}
          </div>
          <div className="gr-muted">
            {[e.end_day && e.end_day !== e.day ? `~ ${dotDate(e.end_day)}` : '', e.start_time ?? '', e.place ?? ''].filter(Boolean).join(' · ')}
          </div>
          {e.note && <div className="gr-event-note">{e.note}</div>}
        </div>
      </div>
    )
  }
  return (
    <div className="gr-scroll gr-pad">
      {!events.length && (
        <div className="gr-empty">
          <CalendarDays size={22} />
          <p>공유된 일정이 없습니다.</p>
        </div>
      )}
      {next.length > 0 && <section className="gr-card">{next.map(row)}</section>}
      {done.length > 0 && (
        <>
          <button type="button" className="gr-link gr-past" onClick={() => setPast(v => !v)}>
            지난 일정 {done.length}개 {past ? '접기 ▲' : '보기 ▼'}
          </button>
          {past && <section className="gr-card gr-past-list">{done.map(row)}</section>}
        </>
      )}
    </div>
  )
}
