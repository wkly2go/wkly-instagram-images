import { ErrorBoundary } from './components/ErrorBoundary'
import { createVisiblePoller } from './lib/visiblePolling'
import { runTabTask } from './lib/tabTask'
import { lazy, Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from 'react'
import { createPortal } from 'react-dom'
import { WebPanelHost } from './components/WebSearch'
import { useApp } from './lib/app'
import { closeOffice, officeOpen, onOffice, type OfficeDoc } from './lib/office'
import { DetailColumnHost } from './components/RightPanel'
import { ShellFrame, TABS } from './components/Shell'
import { AskHost } from './components/Ask'
import { CommandPaletteHost } from './components/CommandPaletteHost'
import { Shortcuts } from './components/Shortcuts'
import { api, AppProvider } from './lib/app'
import { friendlyError } from './lib/api'
import { openPipWindow, openQuickPopup, supportsPip } from './lib/pip'
import { normalizePath, useRouter } from './lib/router'
import { QUICK_WINDOW, inQuickWindow } from './lib/pip'
import { startAsPhone } from './lib/asPhone'
import type { Profile } from './lib/types'
import Dashboard from './pages/Dashboard'
import Login from './pages/Login'
import { playAlert } from './lib/sound'
import { pokeChat, wantsAlert } from './lib/chat'
import { accessSource, desktop } from './lib/desktop'
import { LockScreen, useSessionPolicy } from './lib/session'

// 처음 화면(홈)만 바로 불러오고, 나머지 화면은 열 때 불러옴 (첫 로딩 단축)
const Home = lazy(() => import('./pages/Home'))
const Intern = lazy(() => import('./pages/Intern'))
const Download = lazy(() => import('./pages/Download'))
const Quick = lazy(() => import('./pages/Quick'))
const Approvals = lazy(() => import('./pages/Approvals'))
const Chat = lazy(() => import('./pages/Chat'))
const Tenders = lazy(() => import('./pages/Growth').then(m => ({default:m.Tenders})))
const Leads = lazy(() => import('./pages/Growth').then(m => ({default:m.Leads})))
const Sales = lazy(() => import('./pages/Sales'))
const Clients = lazy(() => import('./pages/Clients'))
const Projects = lazy(() => import('./pages/Projects'))
const Admin = lazy(() => import('./pages/Admin'))
const Library = lazy(() => import('./pages/Library'))
const ReportTemplatesPage = lazy(() => import('./pages/ReportTemplates'))
const Help = lazy(() => import('./pages/Help'))
const Team = lazy(() => import('./pages/Team'))
const Site = lazy(() => import('./pages/Site').then(m => ({ default: m.Site })))
const Agents = lazy(() => import('./pages/Agents'))
const AdsMoved = lazy(() => import('./pages/AdsMoved'))
const Drive = lazy(() => import('./pages/Drive'))
const Ledger = lazy(() => import('./pages/Ledger'))
const Design = lazy(() => import('./pages/Design'))

const Ilwi = lazy(() => import('./pages/Ilwi'))
const InterviewQuestions = lazy(() => import('./pages/InterviewQuestions'))
const Gov = lazy(() => import('./pages/Gov'))
const PlanBoard = lazy(() => import('./pages/PlanBoard'))
const Board = lazy(() => import('./pages/Board'))
const Boards = lazy(() => import('./pages/Boards'))
const OrderListPage = lazy(() => import('./pages/OrderListPage'))
const Company = lazy(() => import('./pages/Company'))
const Overdue = lazy(() => import('./pages/Overdue'))
const UsageChecks = lazy(() => import('./pages/UsageChecks'))
const HomePost = lazy(() => import('./pages/HomePost'))
const Vote = lazy(() => import('./pages/Vote'))
const Review = lazy(() => import('./pages/Review'))
const Hr = lazy(() => import('./pages/Hr'))
const Connect = lazy(() => import('./pages/Connect'))
const MailLinks = lazy(() => import('./pages/MailLinks'))

const PAGES: Record<string, React.ComponentType> = {
  '/': Dashboard,
  '/my': Home,
  '/approvals': Approvals,
  '/chat': Chat,
  '/work': Team,
  '/projects': Projects,
  '/clients': Clients,
  '/sales': Sales,
  '/tenders': Tenders,
  '/leads': Leads,
  '/ai-usage': Agents,
  '/library': Library,
  '/research': ReportTemplatesPage,
  '/report-templates': ReportTemplatesPage,
  '/drive': Drive,
  '/team': Team,
  '/site': Site,
  '/board': Board,
  '/boards': Boards,
  '/order-list': OrderListPage,
  '/overdue': Overdue,
  '/checks': UsageChecks,
  '/vote': Vote,
  '/home-post': HomePost,
  '/review': Review,
  '/mail-links': MailLinks,
  '/company': Company,
  '/design': Design,
  '/design-orders': Design,
  '/design-cards': Design,
  '/design-prices': Design,
  '/ilwi': Ilwi,
  '/design-vendors': Design,
  '/design-materials': Design,
  '/design-learn': Design,
  '/hr': Hr,
  '/admin': Admin,
  '/connect': Connect,
  '/ledger': Ledger,
  '/interview-questions': InterviewQuestions,
  '/gov': Gov,
  '/plan': PlanBoard,
  '/agents': Agents,
  '/ads': AdsMoved,
  '/help': Help,
  '/download': Download,
}

/** 문서 편집 창은 앱에 하나 (여는 곳 lib/office.ts) */
function OfficeHost() {
  const doc = useSyncExternalStore(onOffice, officeOpen)
  const { toast } = useApp()
  const [Win, setWin] = useState<ComponentType<{ doc: OfficeDoc }> | null>(null)
  useEffect(() => {
    // lazy 는 한 번 실패하면 계속 실패하므로 직접 받음 (새 버전이 올라가 예전 파일이 없을 때)
    if (doc && !Win) import('./components/OfficeWindow').then(m => setWin(() => m.default)).catch(() => { closeOffice(); toast('새 버전이 나와 문서 창을 열지 못했습니다. 새로고침한 뒤 다시 눌러 주세요.') })
  }, [doc, Win, toast])
  return doc && Win ? <ErrorBoundary key={docKey(doc)} area="문서 편집"><Win doc={doc} /></ErrorBoundary> : null
}
const keys = new WeakMap<object, number>()
let keyN = 0
const docKey = (d: object) => { if (!keys.has(d)) keys.set(d, ++keyN); return keys.get(d) }

export default function App() {
  const { path, query, navigate } = useRouter()
  const [userId, setUserId] = useState<string | null | undefined>(undefined)
  const [profiles, setProfiles] = useState<Profile[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [toastMsg, setToastMsg] = useState<{ text: string; undo?: () => void } | null>(null)
  const [pipWin, setPipWin] = useState<Window | null>(null)
  const toastTimer = useRef<number>()

  const session = useSessionPolicy(api, userId)

  const bump = useCallback(() => {
    api.invalidateReadRequests()
    setVersion(v => v + 1)
  }, [])
  const toast = useCallback((m: string, undo?: () => void) => {
    setToastMsg({ text: m, undo })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(null), undo ? 8000 : 2600)
  }, [])

  useEffect(() => {
    api.getSessionUserId().then(setUserId)
    return api.onAuthChange(id => setUserId(id))
  }, [])

  useEffect(() => {
    if (!userId) {
      setProfiles(null)
      return
    }
    api
      .listProfiles()
      .then(p => {
        setProfiles(p)
        setLoadError(null)
      })
      // 처음 불러올 때만 화면을 막고, 이미 열린 뒤 잠깐 끊긴 것은 알림만 (입력 중인 내용 유지)
      .catch(e => (profilesRef.current ? toast(friendlyError(e)) : setLoadError(friendlyError(e))))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, version])
  const profilesRef = useRef<Profile[] | null>(null)
  profilesRef.current = profiles

  // 실시간: 새 채팅·승인·상태 변경이 오면 화면 숫자를 새로 고침
  useEffect(() => {
    if (!userId) return
    // 남이 보낸 새 메시지면 알림음 (1:1 대화는 내 방 것만 들어옴)
    const offMsg = api.subscribeMessages(null, e => {
      if (e.type === 'INSERT' && e.message.user_id !== userId && wantsAlert(e.message, profilesRef.current?.find(p => p.id === userId)?.name ?? '')) playAlert('chat')
      // 앱 전체를 새로 고치지 않고 채팅 숫자 · 방 목록만 (2026-10-26 채팅 속도)
      pokeChat()
    })
    // 속도 (2026-12-03 대표 '전체가 느려요'): 예전에는 팀원 한 명의 상태 · 출근 확인(profiles)이나 결재 한 건이 바뀔 때마다
    //  열려 있는 모든 화면이 같은 순간에 전체 자료를 다시 불러와 서버가 몰렸음(한 번에 200건 넘게 · 건당 3~5초).
    //  - profiles 가 바뀌면 팀원 목록만 다시 (전체 새로 고침 없음)
    //  - approvals 가 바뀌면 잠깐 모았다가 화면마다 조금씩 다른 때에 한 번만 · 안 보이는 탭은 다시 볼 때
    let profTimer = 0
    let bumpTimer = 0
    let pendingBump = false
    const jitter = (base: number, spread: number) => base + Math.random() * spread
    const reloadProfilesSoon = () => {
      window.clearTimeout(profTimer)
      profTimer = window.setTimeout(() => void api.listProfiles().then(setProfiles).catch(() => undefined), jitter(600, 1800))
    }
    const bumpSoon = () => {
      if (document.hidden) {
        pendingBump = true
        return
      }
      window.clearTimeout(bumpTimer)
      bumpTimer = window.setTimeout(bump, jitter(1500, 3500))
    }
    const onVisible = () => {
      if (document.hidden || !pendingBump) return
      pendingBump = false
      bumpSoon()
    }
    document.addEventListener('visibilitychange', onVisible)
    const offProfiles = api.subscribeChanges(['profiles'], reloadProfilesSoon)
    const offApprovals = api.subscribeChanges(['approvals'], bumpSoon)
    const offChanges = () => {
      offProfiles()
      offApprovals()
      document.removeEventListener('visibilitychange', onVisible)
      window.clearTimeout(profTimer)
      window.clearTimeout(bumpTimer)
    }
    return () => {
      offMsg()
      offChanges()
    }
  }, [userId, bump])

  // 보이는 탭 중 같은 계정의 한 탭만 알람 확인. 서버 예약 알림은 그대로 유지.
  useEffect(() => {
    if (!userId) return
    const poller = createVisiblePoller({
      load: () => runTabTask(`reminders:${userId}`, 55_000, () => api.runReminders()),
      onValue: sent => { if (sent) window.dispatchEvent(new Event('wkly-notifications-changed')) },
      onError: () => undefined,
      isVisible: () => document.visibilityState === 'visible', intervalMs: 60_000,
    })
    document.addEventListener('visibilitychange', poller.visibilityChanged)
    poller.setEnabled(true)
    return () => { poller.stop(); document.removeEventListener('visibilitychange', poller.visibilityChanged) }
  }, [userId])

  // 2026-11-28 대표 '빠른 창은 핸드폰 버전과 동일하게': the quick window (380px · PC app keeps it on top because it opens at
  // /quick) now shows the regular intranet, which at that width is the phone layout
  useEffect(() => {
    if (path !== '/quick') return
    window.name = QUICK_WINDOW
    navigate('/my', { replace: true })
  }, [path, navigate])
  useEffect(() => {
    if (inQuickWindow() && !document.getElementById('as-phone')) startAsPhone()
  }, [path, navigate])

  // 예전·외부 링크(알림 링크 등)를 화면 주소로
  useEffect(() => {
    const full = query.toString() ? `${path}?${query.toString()}` : path
    const alias = normalizePath(full)
    if (alias !== full) navigate(alias, { replace: true })
  }, [path, query, navigate])

  // 근태: 오늘 첫 접속 = 출근. 열려 있는 동안 5분마다·창으로 돌아올 때 마지막 접속 갱신
  useEffect(() => {
    if (!userId) return
    // 창이 보일 때만 기록 (밤새 열어 둔 탭이 자정 출근으로 찍히지 않게)
    const touch = () => document.visibilityState === 'visible' && api.touchAttendance(accessSource()).catch(() => undefined)
    touch()
    const id = window.setInterval(touch, 5 * 60_000)
    const onVisible = () => document.visibilityState === 'visible' && touch()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId])

  // 어느 PC 에서나 같은 화면: 계정의 화면 설정을 받아 맞춤 · 달라진 것이 있으면 한 번 다시 그림 (lib/sameEnv.ts)
  const [env, setEnv] = useState(0)
  useEffect(() => {
    if (userId) import('./lib/sameEnv').then(m => m.startSameEnv(userId, api.prefs)).then(n => { if (n) setEnv(1) }, () => undefined)
  }, [userId])

  const openQuick = useCallback(async (kind: 'window' | 'pin' = 'window') => {
    // 빠른 창은 항상 맨 위 (대표 지시 2026-10-23): PC 프로그램은 프로그램이 맨 위로 고정,
    // 웹 브라우저는 맨 위에 떠 있는 작은 창(크롬 · 엣지 '항상 위' 창)으로
    if ((kind === 'pin' || !desktop()) && supportsPip()) {
      try {
        const w = await openPipWindow()
        if (w) {
          setPipWin(w)
          w.addEventListener('pagehide', () => setPipWin(null), { once: true })
          return
        }
      } catch {
        /* 사용자가 거부하는 등 실패하면 팝업으로 */
      }
    }
    openQuickPopup()
  }, [])

  if (userId === undefined) return <div className="center-page t-bodyb">불러오는 중…</div>
  if (!userId && path === '/download') return <Suspense fallback={<div className="center-page t-bodyb">불러오는 중…</div>}><Download /></Suspense>
  if (!userId) return <Login />
  if (loadError) return <Blocked message={loadError} />
  if (!profiles) return <div className="center-page t-bodyb">불러오는 중…</div>
  const me = profiles.find(p => p.id === userId)
  if (!me || !me.active) return <Suspense fallback={null}><Intern /></Suspense> // 인턴이면 승인받은 프로젝트만 · 아니면 막힌 안내

  if (session.locked) return <LockScreen api={api} me={me} onUnlock={session.unlock} />

  const Page = PAGES[path] ?? Home
  return (
    <AppProvider me={me} profiles={profiles} version={version} bump={bump} toast={toast} openQuick={openQuick}>
      {path === '/quick' ? (
        <ErrorBoundary area="빠른 창">
          <Suspense fallback={<div className="t-cap" style={{ padding: 24 }}>불러오는 중…</div>}>
            <Quick />
          </Suspense>
        </ErrorBoundary>
      ) : (
        <ShellFrame key={env}>
          <ErrorBoundary key={path} area={TABS.find(t => t.path === path)?.label}>
            <Suspense fallback={<div className="t-cap" style={{ padding: 24 }}>불러오는 중…</div>}>
              <Page />
            </Suspense>
          </ErrorBoundary>
        </ShellFrame>
      )}
      {path !== '/quick' && <DetailColumnHost />}
      {path !== '/quick' && <WebPanelHost />}
      {pipWin && createPortal(<ErrorBoundary area="빠른 창"><Suspense fallback={null}><Quick onClose={() => pipWin.close()} /></Suspense></ErrorBoundary>, pipWin.document.body)}
      <OfficeHost />
      <AskHost />
      {path !== '/quick' && <ErrorBoundary area="통합 검색"><CommandPaletteHost /></ErrorBoundary>}
      {path !== '/quick' && <Shortcuts />}
      {toastMsg && (
        <div className="toast" role="status">
          {toastMsg.text}
          {toastMsg.undo && <button type="button" onClick={() => { const undo = toastMsg.undo; setToastMsg(null); undo?.() }}>되돌리기</button>}
        </div>
      )}
    </AppProvider>
  )
}

function Blocked({ message }: { message: string }) {
  return (
    <div className="center-page">
      <div className="login">
        <div className="inner" style={{ alignItems: 'center', textAlign: 'center' }}>
          <p className="t-bodyb">{message}</p>
          <button type="button" className="btn btn-outline" onClick={() => api.signOut()}>
            로그아웃
          </button>
        </div>
      </div>
    </div>
  )
}
