import { usePanelWide } from './RightPanel'
import { applySpot, focusMain, screenKey, spotTurn } from '../lib/scrollSpot'
import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type ReactNode } from 'react'
import { useMyAgents } from './AgentDesk'
import { InstallSteps, MobileAppBar, TopAppButton, installHere } from './InstallCard'
import { useTheme } from '../lib/theme'
import { menuColor } from '../lib/menuColors'
import { FOLD_EVENT, FOLD_GROUP, readFoldedCache, splitFolded, writeFoldedCache } from '../lib/menuFold'
import { startPcBridge } from '../lib/pcBridge'
import { RefreshCw, Smartphone } from 'lucide-react'
import { BadgeCheck, CalendarClock, UserCog, Camera, Images, Video, FolderArchive, PencilRuler, Truck, Inbox, Calculator, Sigma, Building2, Layers, GraduationCap, Ruler, BookOpen, Bookmark, Bot, ListTodo, Plus, Search, Briefcase, HardDrive, ChevronDown, ChevronLeft, PenLine, ChevronRight, CircleHelp, PanelLeftClose, PanelLeftOpen, ClipboardCheck, FolderKanban, Home, Library, Megaphone, MessageCircle, MoreHorizontal, Plug, Settings, Users, UserRound, Landmark, FileQuestion, HandCoins, type LucideIcon } from 'lucide-react'
import { accessSource, isDesktopApp } from '../lib/desktop'
import { useAttendance } from '../lib/attendance'
const AssignTaskModal = lazy(() => import('./AssignTask').then(m => ({ default: m.AssignTaskModal })))
import { NotificationBell } from './Notifications'
import { TopMenu, webSlot } from './WebSearch'
import { openCommandPalette } from './CommandPaletteHost'
import { detailSlot } from './RightPanel'

/** 검색 창 자리(한 개뿐인 DOM)를 이 화면의 .body 끝으로 옮김 */
const mountWebSlot = (el: HTMLDivElement | null) => {
  if (!el) return
  // 순서: … 본 화면 │ 결과 칸 │ 인터넷 칸
  if (detailSlot && detailSlot.parentElement !== el) el.appendChild(detailSlot)
  if (webSlot && (webSlot.parentElement !== el || webSlot.previousSibling !== detailSlot)) el.appendChild(webSlot)
}
import { useApp, useAsync, initial } from '../lib/app'
import { friendlyError } from '../lib/api'
import { addDays, addMonths, monthGrid, todayKey } from '../lib/date'
import { squareThumb } from '../lib/image'
import { inQuickWindow } from '../lib/pip'
import { Link, useRouter } from '../lib/router'
import { TODAY_STATUSES, type TodayStatus } from '../lib/types'
import { Presence, toneOf } from './ui'
import { countedUnread, rememberRoomLevels, useChatTick } from '../lib/chat'
import { TopbarEvent } from './TopbarEvent'
import { ErrorBoundary } from './ErrorBoundary'
import { MailComposeHost } from './MailComposeHost'
import './ShellUsability.css'

// 왼쪽 채팅 칸 안의 대화 부품 · 비서 창은 본 화면이 뜬 뒤 따로 불러온다 (첫 화면 묶음을 가볍게 · 2026-11-19 성능)
const CameraSave = lazy(() => import('./CameraSave'))
const MultiCamera = lazy(() => import('./MultiCamera'))
const TopClock = lazy(() => import('./TopClock'))
const AssistantFloat = lazy(() => import('./AssistantFloat').then(m => ({ default: m.AssistantFloat })))

export type TabKey = 'hr' | 'design' | 'designOrders' | 'designCards' | 'designPrices' | 'ilwi' | 'designVendors' | 'designMaterials' | 'designLearn' | 'tenders' | 'leads' | 'sales' | 'home' | 'my' | 'reportTemplates' | 'approvals' | 'chat' | 'work' | 'projects' | 'clients' | 'library' | 'drive' | 'boards' | 'company' | 'team' | 'site' | 'agents' | 'review' | 'ledger' | 'interviewQuestions' | 'gov' | 'connect' | 'admin' | 'plan'

export const TABS: { key: TabKey; label: string; path: string; admin?: boolean; keywords?: string[] }[] = [
  // 홈 = 회사 대시보드 · 개인 일은 '개인 업무' (대표 지시 2026-11-28 '홈 화면은 개인만 사용하는 공간으로 · 개인 업무로 이름 변경 · 홈은 대시보드로')
  { key: 'home', label: '홈', path: '/', keywords: ['대시보드', '회사 현황'] },
  { key: 'my', label: '개인 업무', path: '/my', keywords: ['내 할 일', '내 업무', '출근', '개인'] },
  // 리서치와 보고서는 따로 (대표 지시 2026-11-12)
  { key: 'reportTemplates', label: '리서치', path: '/research' },
  { key: 'approvals', label: '보고서', path: '/approvals' },
  { key: 'chat', label: '채팅', path: '/chat' },
  { key: 'projects', label: '프로젝트', path: '/projects' },
  { key: 'drive', label: '드라이브', path: '/drive' },
  // 공통 화이트보드 (2026-11-27 대표 '모든 프로젝트에서 공통으로') — 공통 보드 · 템플릿 · 모든 프로젝트 보드
  { key: 'boards', label: '위클리 보드', path: '/boards', keywords: ['위클리 보드', '화이트보드', '보드', '템플릿', '피그마', '피그잼'] },
  { key: 'company', label: '회사 자료실', path: '/company', keywords: ['회사 자료', '양식', '서식', '사업자등록증', '통장 사본', '회사 소개서', '사업계획서', '구독', '프로그램 구독', '결제일'] },
  { key: 'team', label: '업무·근태', path: '/team' },
  // 현장 실측: 사진 위 치수 · 도면 배치 · 체크리스트 (2026-11-04)
  { key: 'site', label: '현장 실측', path: '/site', keywords: ['현장', '실측', '치수', '체크리스트'] },
  // 설계·견적: 인테리어 디자인 자동화 통합 (2026-11-15)
  { key: 'design', label: '설계 프로젝트', path: '/design', keywords: ['설계', '견적', '수량표', '공정표', '스케치업', '인테리어 자동화'] },
  { key: 'designOrders', label: '실행·발주', path: '/design-orders', admin: true, keywords: ['실행 내역', '발주서', '손익', '실행가'] },
  { key: 'designCards', label: '검토함', path: '/design-cards', keywords: ['견적 확정', '단가 가져오기', '검토'] },
  { key: 'designPrices', label: '단가', path: '/design-prices', keywords: ['판매 단가', '실행 단가', '물가 기준', '나라장터 자재목록'] },
  // 일위대가: 일반 인테리어 견적과 따로 (2026-11-18 대표 지시 '분리해서 개발')
  { key: 'ilwi', label: '일위대가', path: '/ilwi', keywords: ['일위대가', '품셈', '노임단가', '재료비', '노무비', '경비', '시장시공가격'] },
  { key: 'designVendors', label: '협력사', path: '/design-vendors', keywords: ['협력업체', '시공사', '나라장터 후보'] },
  { key: 'designMaterials', label: '자재', path: '/design-materials', keywords: ['마감재', '자재 코드', '스펙'] },
  { key: 'designLearn', label: '학습 자료', path: '/design-learn', keywords: ['도면 세트', '스펙북', '표본', '학습'] },
  { key: 'agents', label: 'AI 팀·비용', path: '/agents', keywords: ['AI팀', 'AI 팀', 'AI 사용', '사용량', '비용', '예산', 'API', '에이전트'] },
  // 콘텐츠 제작실: 제작 → 배포(확인 포함) → 광고 (2026-12-22 대표 지시 · 검수 단계는 12-27 에 배포로 합침 · 메뉴 열쇠 이름은 검수함 때 그대로)
  { key: 'review', label: '콘텐츠 제작실', path: '/review', keywords: ['제작실', '편집실', '캐러셀', '검수함', '검수', '승인', '콘텐츠', '릴스', '피드', '완성본', '광고·콘텐츠', '광고', '대시보드', '자동 운영', '리서치', '경쟁사', '게시물 현황', '배포 현황', '성과', '조회수', '인스타그램', 'Instagram', 'Meta', '블로그', '유튜브', '틱톡', '캠페인', '소재', '마케팅', 'SEO'] },
  { key: 'ledger', label: '입출금 장부', path: '/ledger', admin: true },
  // 인사관리: 팀원 · 휴가 · 근태 · 인턴을 한곳에 (2027-01-02 대표 지시)
  { key: 'hr', label: '인사관리', path: '/hr', admin: true, keywords: ['인사', '팀원 관리', '직원', '휴가', '연차', '근태', '인턴', '비밀번호 재설정', '입사', '퇴사'] },
  { key: 'interviewQuestions', label: '인터뷰 질문 은행', path: '/interview-questions', admin: true, keywords: ['인터뷰지', '질문 은행', '서면 인터뷰', '인터뷰 질문', '구글 폼'] },
  // 정부지원사업: 공고 자동 수집 · 회사별 판정 · 마감 알림 (2026-11-19 대표 지시 · 관리자 전용)
  { key: 'gov', label: '정부지원사업', path: '/gov', admin: true, keywords: ['지원사업', '정부 지원', '보조금', '바우처', 'K-Startup', '기업마당', '창업 지원', '공고'] },
  // 외부 사이트 연결을 한곳에 (2026-12-25 대표 '클로드에서 mcp를 설치할때 … 우리 인트라넷에 넣어서')
  { key: 'connect', label: '외부 연결', path: '/connect', admin: true, keywords: ['커넥터', 'MCP', '열쇠', 'API 키', 'ChatGPT', 'Gemini', '그록', '메타 AI', '계정 연결', '로그인 연결'] },
  { key: 'admin', label: '관리', path: '/admin', admin: true },
  { key: 'leads', label: '연락처 검토함', path: '/leads' },
  { key: 'sales', label: '영업·수주', path: '/sales', keywords: ['나라장터', '공고', '입찰', '신규 영업', '인테리어'] },
  // 연간 · 월간 · 주간 경영 계획 (2027-01-02 대표 '위치와 권한 확정') — 업무 묶음 맨 위. 단축키(Alt+숫자) 차례가 밀리지 않게 이 목록에서는 맨 뒤
  { key: 'plan', label: '경영 계획', path: '/plan', keywords: ['사업계획', '연간', '성과표'] },
]

/** 휴대폰 · 태블릿 아래 메뉴: 자주 쓰는 4개 + 더보기 */
const ICONS: Record<TabKey, LucideIcon> = {
  sales: Briefcase,
  tenders: Briefcase,
  leads: Briefcase,
  home: Home,
  my: UserRound,
  approvals: ClipboardCheck,
  reportTemplates: BookOpen,
  chat: MessageCircle,
  work: Briefcase,
  projects: FolderKanban,
  clients: Briefcase,
  library: Library,
  drive: HardDrive,
  boards: PenLine,
  company: FolderArchive,
  team: Users,
  site: Ruler,
  design: PencilRuler,
  designOrders: Truck,
  designCards: Inbox,
  designPrices: Calculator,
  ilwi: Sigma,
  designVendors: Building2,
  designMaterials: Layers,
  designLearn: GraduationCap,
  agents: Bot,
  review: BadgeCheck,
  ledger: Landmark,
  hr: UserCog,
  interviewQuestions: FileQuestion,
  gov: HandCoins,
  connect: Plug,
  admin: Settings,
  plan: CalendarClock,
}
const MAIN_TABS: TabKey[] = ['home', 'my', 'approvals', 'chat', 'projects', 'site']
const SHORT: Partial<Record<TabKey, string>> = { my: '내 업무', approvals: '보고서', site: '현장', review: '제작실', boards: '보드', company: '자료실', design: '설계', ledger: '장부', interviewQuestions: '질문 은행', gov: '지원사업', leads: '연락처' }
const NAV_SHUT_KEY = 'wkly-side-groups-open'
export const NAV_GROUPS: { label: string; icon?: LucideIcon; tabs: TabKey[] }[] = [
  { label: '업무', icon: Briefcase, tabs: ['plan', 'my', 'reportTemplates', 'approvals', 'projects'] },
  { label: '협업·자료', icon: Users, tabs: ['chat', 'drive', 'boards', 'company', 'team'] },
  // 2026-11-29 대표 '마케팅으로 변경해' · '설계 견적을 관리 위로 이동시켜'
  { label: '마케팅', icon: Megaphone, tabs: ['review', 'sales', 'leads', 'gov'] }, // 정부지원사업은 마케팅 묶음 (2026-11-29 대표 지시 · 여전히 관리자에게만 보임)
  // 설계·견적 (인테리어 디자인 자동화) — 별도 묶음으로 세분화 (대표 지시 2026-11-15)
  { label: '설계·견적', icon: PencilRuler, tabs: ['site', 'design', 'designOrders', 'designCards', 'designPrices', 'ilwi', 'designVendors', 'designMaterials', 'designLearn'] },
  // AI 팀·비용은 관리 묶음으로 (대표 지시 2026-11-16) — 팀원에게는 이 묶음에 AI 팀·비용만 보이므로 이름을 '관리'로 보여 줌
  { label: '관리자 전용', icon: Settings, tabs: ['agents', 'ledger', 'hr', 'connect', 'admin'] },
]

export interface Summary {
  myOpenTasks: number
  pendingToDecide: number
  unread: number
  /** 나중에 보기 (안 끝낸 것) */
  saved?: number
  countsError?: string | null
  retryCounts?: () => void
}

/** 프로필 칸·탭·카운터에 쓰는 요약 숫자 */
export function useSummary(): Summary {
  const { api, me, version } = useApp()
  const { data, error: countsError, reload: retryCounts } = useAsync<Summary>(
    async () => {
      return { ...await api.getNavigationCounts(me), unread: 0 }
    },
    [version, me.id, me.role],
    { myOpenTasks: 0, pendingToDecide: 0, unread: 0, saved: 0 },
  )
  // 안 읽은 채팅 수는 채팅 신호로만 (새 메시지마다 할 일 · 결재까지 다시 불러오지 않음)
  const chatTick = useChatTick()
  const { data: unread } = useAsync(
    async () => {
      const rooms = await api.listRooms()
      // 방마다 알림 단계 반영: 멘션만인 방은 나를 부른 것만, 끈 방은 세지 않음
      rememberRoomLevels(rooms)
      return rooms.reduce((s, r) => s + countedUnread(r), 0)
    },
    [version, chatTick, me.id],
    0,
  )
  return { ...data, unread, countsError, retryCounts }
}

/** 왼쪽 프로필 사진: 눌러서 올리기 · 바꾸기 (256px 로 줄여 저장) */
function PhotoBox() {
  const { api, me, bump, toast } = useApp()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const put = async (photo: string | null) => {
    setBusy(true)
    try {
      await api.updateProfile(me.id, { photo })
      bump()
      toast(photo ? '사진을 올렸습니다.' : '사진을 지웠습니다.')
    } catch (e) {
      toast(friendlyError(e))
    } finally {
      setBusy(false)
    }
  }
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      await put(await squareThumb(file))
    } catch (err) {
      toast(friendlyError(err))
    }
  }
  return (
    <div className="photo-wrap">
      <button
        type="button"
        className={`photo ${me.photo ? 'has-img' : toneOf(me.name)}`}
        onClick={() => input.current?.click()}
        disabled={busy}
        aria-label={me.photo ? '프로필 사진 바꾸기' : '프로필 사진 올리기'}
        title={me.photo ? '사진 바꾸기' : '사진 올리기'}
      >
        {me.photo ? <img src={me.photo} alt="" /> : <span aria-hidden="true">{initial(me.name)}</span>}
        <Presence status={me.today_status} className="on-photo" />
        <span className="photo-cta">
          {busy ? '올리는 중…' : me.photo ? '사진 바꾸기' : '사진 올리기'}
        </span>
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={onFile} />
      {me.photo && (
        <button type="button" className="btn-ghost photo-del t-cap" onClick={() => put(null)} disabled={busy}>
          사진 지우기
        </button>
      )}
    </div>
  )
}

/**
 * 왼쪽 메뉴 (2026-10-23 "오른쪽 탭은 삭제, 다른 방법"): 아이콘 · 이름 · 처리할 숫자를 한 줄씩
 *  - 맨 위 '+ 새로 만들기' 하나로 할 일 · 결재 · 프로젝트 · 업무 일지 · 메시지 · AI 지시
 */
/** 접어 둔 메뉴 (2026-12-20 관리 › 메뉴 접기): 이 브라우저의 사본으로 바로 그리고, 서버 값을 한 번 읽어 맞춤 */
function useFoldedMenus(): string[] {
  const { api } = useApp()
  const [folded, setFolded] = useState<string[]>(readFoldedCache)
  useEffect(() => {
    let on = true
    const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])
    const sync = () => setFolded(prev => { const next = readFoldedCache(); return same(prev, next) ? prev : next })
    void api.getFoldedMenus().then(keys => { if (on && !same(keys, readFoldedCache())) writeFoldedCache(keys) }).catch(() => {})
    window.addEventListener(FOLD_EVENT, sync)
    return () => { on = false; window.removeEventListener(FOLD_EVENT, sync) }
  }, [api])
  return folded
}

function SideNav({ active, summary, onExpand }: { active: TabKey; summary: Summary; onExpand: () => void }) {
  const { me } = useApp()
  const { navigate } = useRouter()
  const tabs = TABS.filter(t => !t.admin || me.role === 'admin')
  const foldedKeys = useFoldedMenus()
  const split = splitFolded<TabKey, (typeof NAV_GROUPS)[number]>(NAV_GROUPS, foldedKeys)
  const navGroups = [...split.groups, { label: FOLD_GROUP, icon: FolderArchive, tabs: split.folded }]
  // 큰 묶음(업무 · 설계·견적 …) 접기 (대표 지시 2026-11-16 · 2026-11-22 '접으면 모두 접히게' — 지금 보는 화면 줄도 숨김, 숨은 숫자 합은 묶음 이름 옆)
  const [shut, setShut] = useState<string[]>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(NAV_SHUT_KEY) ?? '[]')
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(-1) : []
    } catch {
      return []
    }
  })
  const toggleGroup = (label: string) =>
    setShut(prev => {
      // 2026-11-29 대표 '탭을 누르면 다른 탭은 자동으로 접히게': one group open at a time
      const next = prev.includes(label) ? [] : [label]
      try {
        localStorage.setItem(NAV_SHUT_KEY, JSON.stringify(next))
      } catch {
        /* 저장 못 해도 이번엔 그대로 */
      }
      return next
    })
  // 새로고침한 뒤 지금 메뉴가 왼쪽 칸 아래로 숨어 있으면 보이는 데까지만 옮김 (칸만 움직이고 본문은 그대로)
  const navRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const t = window.setTimeout(() => {
      const box = navRef.current?.closest<HTMLElement>('aside.profile'), on = box?.querySelector<HTMLElement>('.side-item.on')
      if (!box || !on || !on.offsetParent || getComputedStyle(on).visibility === 'hidden') return
      const b = box.getBoundingClientRect(), r = on.getBoundingClientRect()
      if (r.bottom > b.bottom - 10) box.scrollTop += r.bottom - b.bottom + 10
      else if (r.top < b.top + 10) box.scrollTop -= b.top + 10 - r.top
    }, 320)
    return () => window.clearTimeout(t)
  }, [active, shut])
  const count = (k: TabKey) => (k === 'chat' ? summary.unread : summary.countsError ? 0 : k === 'approvals' ? summary.pendingToDecide : k === 'projects' ? summary.myOpenTasks : 0)
  return (
    <nav className="side-nav" aria-label="메뉴" ref={navRef}>
      <NewMenu onExpand={onExpand} />
      {navGroups.map(group => {
        const items = group.tabs.map(key => tabs.find(t => t.key === key)).filter((t): t is typeof tabs[number] => !!t)
        if (!items.length) return null
        // 2026-11-28 대표 '메뉴들을 아이콘으로 만들고 기본 아이콘을 누르면 확장되는 방식': each group is one raised icon tile,
        // closed until pressed (the list in `shut` now holds the groups the user opened)
        const closed = !shut.includes(group.label)
        const GroupIcon = group.icon ?? ChevronDown
        const hidden = closed ? items.filter(t => t.key !== 'projects').reduce((a, t) => a + count(t.key), 0) : 0
        return <div className={`side-nav-group${closed ? ' shut' : ''}${items.some(t => t.key === active) ? ' has-on' : ''}`} key={group.label}>
          <button type="button" className="side-group-label" onClick={() => toggleGroup(group.label)} aria-expanded={!closed} title={closed ? `${group.label} 펼치기` : `${group.label} 접기`}>
            <span className="side-group-ico" aria-hidden="true"><GroupIcon size={16} /></span><span className="grow">{group.label === '관리자 전용' && me.role !== 'admin' ? '관리' : group.label}</span>
            {hidden > 0 && <span className="side-n">{hidden > 99 ? '99+' : hidden}</span>}
            <ChevronDown size={13} className="side-group-chev" aria-hidden="true" />
          </button>
          <div className="side-group-fold"><div className="side-group-items">
          {items.map(t => {
            const Icon = ICONS[t.key]
            const n = count(t.key)
            const index = tabs.indexOf(t)
            return <a key={t.key} href={t.path} className={`side-item ${t.key === active ? 'on' : ''} ${n && t.key !== 'projects' ? 'has-n' : ''}${t.key === 'chat' ? ' side-chat' : ''}`} aria-current={t.key === active ? 'page' : undefined} style={{ '--mc': menuColor(t.key) } as CSSProperties} title={`${t.label}${index < 9 ? ` (Alt+${index + 1})` : ''}`} onClick={event => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return
              event.preventDefault()
              navigate(t.path)
              if (!window.matchMedia?.('(pointer: coarse)').matches) focusMain(document.getElementById('wkly-main'))
            }}>
              <Icon size={17} aria-hidden="true" /><span className="grow">{t.label}</span>
              {n > 0 && <span className={`side-n ${t.key === 'projects' ? 'soft' : ''}`} aria-label={`${t.key === 'approvals' ? '처리할 보고서' : t.key === 'chat' ? '안 읽은 메시지' : '내 할 일'} ${n}개`}>{n > 99 ? '99+' : n}</span>}
            </a>
          })}
          </div></div>
        </div>
      })}
      {!!summary.saved && !summary.countsError && (
        <Link to="/chat?view=saved" className="side-item sub">
          <Bookmark size={13} aria-hidden="true" />
          <span className="grow">나중에 보기</span>
          <span className="side-n soft">{summary.saved}</span>
        </Link>
      )}
      {summary.countsError && <button type="button" className="btn-ghost t-cap t-red" onClick={summary.retryCounts} title={summary.countsError}>메뉴 숫자 확인 실패 · 다시 확인</button>}
    </nav>
  )
}

function NewMenu({ onExpand }: { onExpand: () => void }) {
  const { navigate } = useRouter()
  const [open, setOpen] = useState(false)
  const [task, setTask] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setOpen(false)
      trigger.current?.focus()
    }
    window.addEventListener('mousedown', off)
    window.addEventListener('keydown', escape)
    const frame = requestAnimationFrame(() => ref.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus())
    return () => {
      window.removeEventListener('mousedown', off)
      window.removeEventListener('keydown', escape)
      cancelAnimationFrame(frame)
    }
  }, [open])
  const items: [string, LucideIcon, () => void][] = [
    ['할 일 · 업무 지시', ListTodo, () => setTask(true)],
    ['보고서 결재 올리기', ClipboardCheck, () => navigate('/approvals?new=1')],
    ['새 프로젝트', FolderKanban, () => navigate('/projects?new=1')],
    ['업무 일지 쓰기', Briefcase, () => navigate('/work')],
    ['메시지 · 1:1 대화', MessageCircle, () => navigate('/chat')],
    ['AI 에게 시키기', Bot, () => openCommandPalette()],
  ]
  return (
    <div className="new-menu" ref={ref}>
      <button type="button" ref={trigger} className="new-btn" onClick={() => { if (!open) onExpand(); setOpen(o => !o) }} aria-expanded={open} aria-haspopup="menu" aria-controls={open ? menuId : undefined}>
        <Plus size={15} className="new-plus" /> 새로 만들기
      </button>
      {/* 2026-11-28 대표 '+ 이미지는 삭제하고 새로 만들기를 클릭하면 아래로 확장하면서 기능들이 나오게': the list unfolds
          in place below the button (pushes the menu down) instead of floating over it */}
      <div className={`new-fold${open ? ' open' : ''}`} aria-hidden={!open}>
        <div id={menuId} className="new-pop" role="menu" aria-label="새 업무 만들기" onKeyDown={event => {
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
          event.preventDefault()
          const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : event.key === 'ArrowDown' ? (index + 1) % buttons.length : (index - 1 + buttons.length) % buttons.length
          buttons[next]?.focus()
        }}>
          {items.map(([label, Icon, run]) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              tabIndex={open ? 0 : -1}
              onClick={() => {
                setOpen(false)
                run()
              }}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>
      {task && <Suspense fallback={null}><AssignTaskModal onClose={() => setTask(false)} /></Suspense>}
    </div>
  )
}

/** 왼쪽 칸 아이콘만 보기 (이 PC에 기억) */
const RAIL_KEY = 'wkly-side-rail'
/** 아이패드 세로: 아래 메뉴가 없으므로 홈이 아닌 화면에도 왼쪽 메뉴를 아이콘만 둠 (2026-12-25) */
const TABLET_TALL = '(pointer: coarse) and (min-width: 641px) and (max-width: 1000px)'
function useSideRail(force: boolean): [boolean, (v: boolean) => void] {
  const [rail, set] = useState(() => {
    try {
      return localStorage.getItem(RAIL_KEY) === '1'
    } catch {
      return false
    }
  })
  useEffect(() => {
    const m = window.matchMedia?.(TABLET_TALL)
    const put = () => document.documentElement.classList.toggle('side-rail', m?.matches ? force : rail)
    put()
    m?.addEventListener?.('change', put)
    return () => m?.removeEventListener?.('change', put)
  }, [rail, force])
  const setRail = (v: boolean) => {
    set(v)
    try {
      localStorage.setItem(RAIL_KEY, v ? '1' : '0')
    } catch {
      /* 기억 못 해도 이번 화면에서는 적용 */
    }
  }
  return [rail, setRail]
}

function ProfilePanel({ summary, active }: { summary: Summary; active: TabKey }) {
  const [, setRail] = useSideRail(active !== 'home')
  const { api, me, bump, toast, openQuick } = useApp()
  const [editing, setEditing] = useState(false)
  const [msg, setMsg] = useState(me.status_message ?? '')
  // 근태: 고르고 '확인'을 눌러야 인정 (대표 지시 2026-10-28)
  const [pick, setPick] = useState<TodayStatus>(me.today_status)
  useEffect(() => setPick(me.today_status), [me.today_status])
  const [punching, setPunching] = useState(false)
  const att = useAttendance().get(me.id)
  const hm = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' }) : null)
  const confirmStatus = async () => {
    setPunching(true)
    try {
      if (pick === '출근' || pick === '외근' || pick === '현장' || pick === '재택' || pick === '퇴근') {
        const r = await api.punchAttendance(pick === '현장' ? '현장 직출' : pick, accessSource())
        toast(`${pick} 확인 · ${hm(r.at) ?? ''}`)
      } else {
        await api.updateProfile(me.id, { today_status: pick })
        toast(`오늘 상태: ${pick}`)
      }
      bump()
    } catch (e) {
      toast(friendlyError(e))
      setPick(me.today_status)
    } finally {
      setPunching(false)
    }
  }

  // 인트라넷에 들어오면 바로 출근 (대표 지시 2026-12-03 '로그인하면 출근으로 변경해')
  //  - 오늘 출근 확인이 아직 없을 때 하루 한 번만 · 휴가 · 외근 · 재택으로 둔 날은 건드리지 않음
  //  - 휴대폰은 예전처럼 직접 확인 (밖에서 열어도 출근이 되면 안 되므로 · 휴대폰 출근은 승인 절차가 따로 있음)
  const autoPunched = useRef(false)
  const attRef = useRef(att)
  attRef.current = att
  const statusRef = useRef(me.today_status)
  statusRef.current = me.today_status
  useEffect(() => {
    if (accessSource() === 'mobile') return
    // 근태 기록을 불러올 시간을 조금 준 뒤, 그때도 출근 확인이 없으면 넣음
    const t = window.setTimeout(() => {
      if (autoPunched.current || attRef.current?.checkin_at) return
      if (statusRef.current === '휴가' || statusRef.current === '외근' || statusRef.current === '현장' || statusRef.current === '재택') return
      const key = `wkly-auto-punch-${me.id}`
      const day = todayKey()
      try {
        if (localStorage.getItem(key) === day) return
        localStorage.setItem(key, day)
      } catch {
        /* 저장을 못 해도 이번 한 번은 진행 */
      }
      autoPunched.current = true
      void api
        .punchAttendance('출근', accessSource())
        .then(r => {
          toast(`출근 확인 · ${hm(r.at) ?? ''} (들어오면 자동)`)
          bump()
        })
        .catch(() => undefined)
    }, 4000)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.id])

  const save = async (patch: { today_status?: TodayStatus; status_message?: string | null }) => {
    try {
      await api.updateProfile(me.id, patch)
      bump()
    } catch (e) {
      toast(friendlyError(e))
    }
  }

  return (
    <aside className="profile" aria-label="내 프로필">
      {/* 작게 (대표 지시 2026-10-29 "이 부분을 줄여서 작업 공간 확보"): 사진 · 이름 한 줄, 달력 접기, 아이콘만 보기 */}
      <div className="me-row">
        <PhotoBox />
        <div className="me-name">
          <span className="t-bodyb truncate">{me.name}</span>
          {me.title && <span className="t-cap truncate">{me.title}</span>}
        </div>
        <button type="button" className="icon-btn sm side-fold" onClick={() => setRail(true)} aria-label="왼쪽 칸 접기" title="왼쪽 칸 접기 (아이콘만)">
          <PanelLeftClose size={15} />
        </button>
      </div>
      <button type="button" className="icon-btn side-unfold" onClick={() => setRail(false)} aria-label="왼쪽 칸 펼치기" title="왼쪽 칸 펼치기">
        <PanelLeftOpen size={16} />
      </button>
      <MiniCalendar />
      <SideNav active={active} summary={summary} onExpand={() => setRail(false)} />
      <div className="today-is">
        <span className="t-meta">TODAY IS</span>
        <select value={pick} onChange={e => setPick(e.target.value as TodayStatus)} aria-label="오늘 상태">
          {TODAY_STATUSES.map(s => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button type="button" className="today-ok" onClick={() => void confirmStatus()} disabled={punching} title="고른 상태로 출근 · 퇴근을 확인합니다 (눌러야 근태 인정)">
          확인
        </button>
      </div>
      <span className="today-rec t-meta">
        {att?.checkin_at ? `출근 확인 ${hm(att.checkin_at)}${att.kind && att.kind !== '출근' ? ` · ${att.kind}` : ''}${att.checkout_at ? ` · 퇴근 ${hm(att.checkout_at)}` : ''}` : '오늘 출근 확인 전 — PC 로 들어오면 자동, 휴대폰은 확인을 눌러 주세요'}
      </span>
      {editing ? (
        <div className="status-msg">
          <textarea
            autoFocus
            rows={3}
            maxLength={80}
            value={msg}
            onChange={e => setMsg(e.target.value)}
            onBlur={() => {
              setEditing(false)
              if (msg !== (me.status_message ?? '')) save({ status_message: msg.trim() || null })
            }}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                ;(e.target as HTMLTextAreaElement).blur()
              }
            }}
            aria-label="오늘의 한마디"
          />
        </div>
      ) : (
        <div
          className="status-msg"
          role="button"
          tabIndex={0}
          title="눌러서 오늘의 한마디 수정"
          onClick={() => {
            setMsg(me.status_message ?? '')
            setEditing(true)
          }}
          onKeyDown={e => {
            if (e.key !== 'Enter' && e.key !== ' ') return
            e.preventDefault()
            setMsg(me.status_message ?? '')
            setEditing(true)
          }}
        >
          {me.status_message || <span className="t-muted">오늘의 한마디를 남겨 보세요.</span>}
        </div>
      )}
      <div className="side-tools">
        <Link to="/help" className="quick-btn" title="사용법" style={{ textDecoration: 'none' }}>
          <CircleHelp size={14} /> 사용법
        </Link>
        {inQuickWindow() ? null : (
          <button type="button" className="quick-btn pc-only" onClick={() => openQuick('window')} title="작은 독립 창. 전체 창을 닫아도 계속 쓸 수 있습니다.">
            빠른 창 띄우기
          </button>
        )}
      </div>
    </aside>
  )
}

/** 왼쪽 위 작은 달력: 날짜를 누르면 그 주 일정으로 (날짜 아래 점은 2026-12-26 대표 '점을 삭제해'로 없앰 · 일정은 날짜에 올리면 보임) */
function MiniCalendar() {
  const { api, version, profileName } = useApp()
  const { navigate, path, query } = useRouter()
  const today = todayKey()
  const [month, setMonth] = useState(today.slice(0, 7))
  // 달력은 늘 펼쳐 둠 (대표 지시 2026-10-29 "왼쪽 달력 고정")
  const open = true
  const { data } = useAsync(
    async () => {
      const [tasks, projects, leaves] = await Promise.all([api.listTasks(), api.listProjects(), api.listLeave()])
      return { tasks, projects, leaves }
    },
    [version],
    { tasks: [], projects: [], leaves: [] } as { tasks: Awaited<ReturnType<typeof api.listTasks>>; projects: Awaited<ReturnType<typeof api.listProjects>>; leaves: Awaited<ReturnType<typeof api.listLeave>> },
  )
  const byDay = useMemo(() => {
    const m = new Map<string, string[]>()
    const add = (d: string | null | undefined, label: string) => {
      if (!d || d.slice(0, 7) !== month) return
      m.set(d, [...(m.get(d) ?? []), label])
    }
    for (const t of data.tasks) {
      if (t.status === '완료') continue
      add(t.due_date ?? t.start_date, `${t.title} · ${profileName(t.assignee_id)}`)
    }
    for (const p of data.projects) {
      if (p.status === '보류') continue
      add(p.start_date, `${p.name} 시작`)
      add(p.end_date, `${p.name} 종료`)
    }
    for (const l of data.leaves) {
      if (l.status !== '승인') continue
      for (let d = l.start_date; d <= l.end_date; d = addDays(d, 1)) add(d, `${profileName(l.profile_id)} ${l.masked ? (l.kind === '반차' ? '반차' : '휴가') : l.kind}`)
    }
    return m
  }, [data, month, profileName])
  const [y, mo] = month.split('-')
  // 주간 보기 중이면 그 주(월~일)를 표시
  const weekOf = useMemo<[string, string] | null>(() => {
    if (path !== '/projects' || query.get('view') !== 'week') return null
    const d = query.get('date') ?? today
    const dow = (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7
    return [addDays(d, -dow), addDays(d, 6 - dow)]
  }, [path, query, today])
  return (
    <section className={`mini-cal${open ? '' : ' folded'}`} aria-label="이번 달 달력">
      <div className="row">
        {open && (
          <button type="button" className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label="이전 달">
            <ChevronLeft size={14} />
          </button>
        )}
        <button type="button" className="mini-cal-title grow" onClick={() => setMonth(today.slice(0, 7))} title="이번 달로">
          {y}.{mo}
        </button>
        {open && (
          <button type="button" className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} aria-label="다음 달">
            <ChevronRight size={14} />
          </button>
        )}
      </div>
      {open && <div className="mini-cal-grid">
        {['일', '월', '화', '수', '목', '금', '토'].map(w => (
          <span key={w} className="wd">
            {w}
          </span>
        ))}
        {monthGrid(month).map((d, i) => {
          if (!d) return <span key={i} />
          const ev = byDay.get(d)
          const dow = i % 7
          return (
            <button
              key={d}
              type="button"
              className={`day${d === today ? ' today' : ''}${dow === 0 ? ' sun' : ''}${weekOf && d >= weekOf[0] && d <= weekOf[1] ? ' in-week' : ''}`}
              aria-label={`${y}년 ${Number(mo)}월 ${Number(d.slice(8))}일${ev ? ` · ${ev.length}개 일정` : ''} · 주간 일정 보기`}
              aria-current={d === today ? 'date' : undefined}
              title={ev ? ev.join('\n') : '이 주 일정 보기'}
              onClick={() => navigate(`/projects?view=week&date=${d}`)}
            >
              {Number(d.slice(8))}
            </button>
          )
        })}
      </div>}
    </section>
  )
}

/** 로그인 · 내려받기 카드 위 로고 — 2026-11-29 대표 '모바일 버전 로고 업데이트해': the blue tile was the last old logo; now the same black mark as the top bar */
export function LogoTile() {
  return (
    <Link to="/" className="profile-logo" aria-label="THE WKLY 홈" style={{ alignSelf: 'center' }}>
      <img src="/wkly-logo-black.svg" alt="WKLY" width={120} height={38} />
    </Link>
  )
}

/**
 * 화면 틀 (위쪽 줄 · 프로필 · 왼쪽 메뉴 · 인터넷 칸)은 한 번만 만들고 계속 유지 (2026-10-22 "화면 전환 애니메이션이 부자연스러워")
 *  - 예전: 화면마다 <Shell> 을 새로 만들어 이동할 때마다 틀 전체가 지워졌다 다시 그려짐 → 깜빡임 · 숫자 0 표시 · 인터넷 칸 다시 나타남
 *  - 지금: App 이 <ShellFrame> 을 한 번 그리고, 각 화면의 <Shell> 은 탭 표시(active · flush)만 알려 줌. 가운데만 부드럽게 바뀜
 */
type ShellState = { active: TabKey; flush: boolean }
const ShellCtx = createContext<((s: ShellState) => void) | null>(null)

export function Shell({ active, flush, children }: { active: TabKey; flush?: boolean; children: ReactNode }) {
  const set = useContext(ShellCtx)
  useLayoutEffect(() => {
    set?.({ active, flush: !!flush })
  }, [set, active, flush])
  if (!set) return <ShellFrame initial={{ active, flush: !!flush }}>{children}</ShellFrame>
  return <>{children}</>
}

function OneBox() {
  const ai = useMyAgents()[0]
  return (
    <button type="button" className="top-ai one-box" onClick={() => openCommandPalette()} aria-label="통합 검색 열기 (Ctrl K 또는 ⌘ K)" title={`사람 · 프로젝트 · 자료 찾기, ${ai?.name ?? 'AI'}에게 묻기, 인터넷 검색`}>
      <Search size={17} aria-hidden="true" /><span className="one-box-label">프로젝트·사람·자료 검색</span><span className="one-box-hint">AI에게 묻기</span><kbd className="pc-only">⌘ / Ctrl K</kbd>
    </button>
  )
}

export function ShellFrame({ children, initial }: { children: ReactNode; initial?: ShellState }) {
  const { api, me } = useApp()
  // 내 비서 ↔ 이 PC: PC 프로그램 안에서만 켜짐 (브라우저 · 휴대폰에서는 아무 일도 안 함)
  useEffect(() => startPcBridge(api, me.id), [api, me.id])
  // 현장 실측 사진 드라이브 자동 저장: PC(마우스)에서 1분 켜 두면 밀린 치수선 그림을 10장까지 만듦 (20분에 한 번 · 누를 때만 불러오는 코드)
  useEffect(() => {
    if (typeof window === 'undefined' || window.matchMedia?.('(pointer: coarse)').matches) return
    const t = window.setTimeout(() => void import('../lib/siteMarkRender').then(m => m.backfillMarked(api)).catch(() => undefined), 60_000)
    return () => window.clearTimeout(t)
  }, [api])
  const { path, query } = useRouter()
  const summary = useSummary()
  const [{ active, flush }, setState] = useState<ShellState>(initial ?? { active: 'home', flush: false })
  const set = useCallback((s: ShellState) => setState(o => (o.active === s.active && o.flush === s.flush ? o : s)), [])
  // 2026-11-29 대표 '탭 스위치가 작동 안되는거 있어': pages that never call <Shell active> (화이트보드 · 회사 자료실) left the
  // previous menu row lit. The address decides the lit row whenever it is exactly a menu's own address.
  useLayoutEffect(() => {
    const t = TABS.find(x => x.path === path)
    if (t) setState(o => (o.active === t.key ? o : { ...o, active: t.key }))
  }, [path])
  // 메뉴마다 다른 강조색: 지금 화면의 색을 --v9-accent 로 (mono.css 의 빛 · 연한 바탕이 이 값에서 계산됨)
  useEffect(() => {
    document.documentElement.style.setProperty('--v9-accent', menuColor(active))
  }, [active])
  const mainRef = useRef<HTMLElement>(null)
  // 새 화면 · 탭은 맨 위부터, 뒤로 가기 · 상세 닫기는 보던 자리로 (lib/scrollSpot.ts)
  const panelWide = usePanelWide()
  const screen = `${screenKey(path, query, panelWide)}#${spotTurn()}`
  const wasWide = useRef(panelWide)
  useLayoutEffect(() => {
    // 창 폭만 바뀐 것은 화면 이동이 아님
    if (wasWide.current !== panelWide) { wasWide.current = panelWide; return }
    return applySpot(mainRef.current)
  }, [screen, panelWide])
  // PageDown · 스페이스가 본문을 넘기게 (마우스를 쓰는 화면만 — 터치는 초점이 필요 없음)
  useEffect(() => { if (!window.matchMedia?.('(pointer: coarse)').matches) focusMain(mainRef.current) }, [path])
  return (
    <ShellCtx.Provider value={set}>
    <div className={`page app-page tab-${active}`}>
      <a href="#wkly-main" className="shell-skip-link" onClick={event => { event.preventDefault(); mainRef.current?.focus({ preventScroll: true }); mainRef.current?.scrollTo({ top: 0 }) }}>본문으로 바로가기</a>
      <div className="mini">
        <div className="book">
          <div className="inner">
            <header className="topbar">
              <Link to="/" className="top-logo" aria-label="THE WKLY 홈">
                <img className="logo-white" src="/wkly-logo-white.svg" alt="WKLY" width={76} height={24} />
                <img className="logo-ink" src="/wkly-logo-black.svg" alt="" aria-hidden="true" width={76} height={24} />
              </Link>
              <span className="site-url t-meta">{window.location.host}</span>
              {api.mode === 'demo' && <span className="mode-badge" title="Supabase 연결 전 체험 모드. 데이터는 이 브라우저에만 저장됩니다.">DEMO</span>}
              {/* 기념일 · 이벤트에 맞춰 위쪽 바 장식 · 인사말 (2026-11-16) */}
              <TopbarEvent />
              {/* 입력칸 하나 (2026-10-23): 찾기 · AI 에게 묻기 · 인터넷 검색을 Ctrl K 한 칸으로 */}
              {/* 화면 뒤로 · 앞으로: 가운데 창 위 한 줄을 없애고 위쪽 바로 (2026-10-28 "여백 정리") */}
              <span className="main-nav" role="group" aria-label="화면 이동">
                <button type="button" className="icon-btn sm" onClick={() => window.history.back()} aria-label="이전 화면" title="이전 화면 (Alt+←)">
                  <ChevronLeft size={15} />
                </button>
                <button type="button" className="icon-btn sm" onClick={() => window.history.forward()} aria-label="다음 화면" title="다음 화면 (Alt+→)">
                  <ChevronRight size={15} />
                </button>
                {/* 태블릿만 (2026-12-14 대표 '아이패드 하단 모바일버전 네비게이션은 삭제해'): 아래 메뉴 '더보기 › 새로고침' 대신 */}
                <button type="button" className="icon-btn sm tb-refresh" onClick={() => window.location.reload()} aria-label="새로고침" title="새로고침">
                  <RefreshCw size={15} />
                </button>
                {/* 태블릿만 (2026-12-16 대표 '아이패드에서 촬영 버튼은 살려줘'): 아래 메뉴 '촬영'과 같은 사진 · 영상 · 앨범 고르기 */}
                <button type="button" className="icon-btn sm tb-camera" onClick={() => window.dispatchEvent(new Event(CAMERA_OPEN))} aria-label="촬영" title="촬영 (사진 · 영상 · 앨범 → 드라이브 저장)">
                  <Camera size={15} />
                </button>
              </span>
              <span className="grow" />
              {/* 2026-11-30 대표 '상단 네비게이션에 날씨도 연동시키고 시간도 연동시켜' */}
              <ErrorBoundary area="날씨 · 시계"><Suspense fallback={null}><TopClock /></Suspense></ErrorBoundary>
              {/* 검색창은 오른쪽 (2026-10-29) */}
              <OneBox />
              {/* 휴대폰 앱 받기: 검색창 옆 (PC) */}
              <TopAppButton />
              <NotificationBell />
              {/* 오른쪽 위 아이콘들은 '보기' 펼침 메뉴 하나로 (2026-10-28) */}
              <TopMenu showDownload={!isDesktopApp()} />
              {/* 2026-11-30 대표 '내비서 위치 상단으로' → '오른쪽 끝으로': the assistant button sits at the right end of the top bar on PC (AssistantFloat portals into it) */}
              <span id="ast-slot" className="ast-slot" />
            </header>
            {/* 휴대폰 홈 맨 위: 앱 다운로드 한 줄 (PC 는 홈 본문 맨 위 QR 칸) */}
            {(active === 'home' || active === 'my') && <MobileAppBar />}
            <div className="body" ref={mountWebSlot}>
              <ProfilePanel summary={summary} active={active} />
              {/* 2026-11-30 대표 '아이폰 삭제하고 내비서와 통합해': the left iPhone column is gone — chat · briefing · SNS live in the assistant window, the main area takes the width */}
              <main id="wkly-main" ref={mainRef} tabIndex={-1} aria-label={`${TABS.find(t => t.key === active)?.label ?? '업무'} 본문`} className={`main ${flush ? 'flush' : ''}`}>
                {/* 화면이 바뀔 때만 가운데 내용이 살짝 나타남 (같은 화면 안 탭 · 검색 이동은 그대로) */}
                <div className="main-view" key={path}>
                  {children}
                </div>
              </main>
            </div>
            {/* 휴대폰 홈 맨 아래: 지금 보고 있는 버전 (배포 시각) — 새 버전이 들어왔는지 확인용 */}
            {active === 'home' && <p className="m-ver phone-only">인트라넷 버전 {buildLabel()}</p>}
          </div>
        </div>
        <MobileNav active={active} summary={summary} />
        {/* 모든 화면의 AI 비서 창 (2026-11-16) */}
        <ErrorBoundary area="비서">
          <Suspense fallback={null}>
            <AssistantFloat pageLabel={TABS.find(t => t.key === active)?.label ?? '업무'} />
          </Suspense>
        </ErrorBoundary>
      </div>
    </div>
    </ShellCtx.Provider>
  )
}

/** 위쪽 바 '촬영'(태블릿) → 아래 메뉴의 촬영 고르기를 엶 */
const CAMERA_OPEN = 'wkly-camera-open'

/** 휴대폰 · 태블릿(터치 화면) 아래 고정 메뉴: 홈 · 결제 · 채팅 · 프로젝트 · 더보기 (나머지 메뉴는 더보기 시트) */
function MobileNav({ active, summary }: { active: TabKey; summary: Summary }) {
  const { me } = useApp()
  const [more, setMore] = useState(false)
  // 더보기 › 앱 설치 (2026-12-14 대표 '앱설치 없어'): 좁은 화면 · 설치 줄을 닫은 뒤에도 설치할 길이 늘 있게
  const [install, setInstall] = useState(false)
  const canInstall = installHere().can
  useEffect(() => {
    if (!more) setInstall(false)
  }, [more])
  const tabs = TABS.filter(t => !t.admin || me.role === 'admin')
  const foldedKeys = useFoldedMenus()
  // 접어 둔 메뉴는 더보기 맨 뒤로 (2026-12-20 관리 › 메뉴 접기 · 없애지 않음)
  const rest = [...tabs.filter(t => !MAIN_TABS.includes(t.key) && !foldedKeys.includes(t.key)), ...tabs.filter(t => !MAIN_TABS.includes(t.key) && foldedKeys.includes(t.key))]
  const dotOf = (k: TabKey) => (k === 'approvals' && !summary.countsError ? summary.pendingToDecide : k === 'chat' ? summary.unread : 0)
  const restActive = rest.some(t => t.key === active)
  // 2026-11-29 대표 '하단에 카메라를 넣고': the phone camera opens straight away; shots are saved to the drive folder by CameraSave
  const camera = useRef<HTMLInputElement>(null)
  const [shots, setShots] = useState<File[] | null>(null)
  // 2026-11-29 대표 '카메라의 성능을 전부 사용할 수 있도록 카메라 원본 ui ux를 사용': '촬영' opens the phone's own camera app
  // (zoom · lenses · HDR). The in-page burst camera stays as a second choice on the save sheet.
  const [burst, setBurst] = useState(false)
  const camcorder = useRef<HTMLInputElement>(null)
  // 2026-12-12 대표 '현장사진 촬영한 모든 사진이 업로드 가능하게': photos already taken with the phone's camera app
  // are picked from the album, many at once (no capture attribute → the album / file picker opens)
  const album = useRef<HTMLInputElement>(null)
  const [camPick, setCamPick] = useState(false)
  // 태블릿은 아래 메뉴가 없어 위쪽 바 '촬영' 단추가 이 고르기를 엶 (2026-12-16)
  useEffect(() => {
    const open = () => setCamPick(true)
    window.addEventListener(CAMERA_OPEN, open)
    return () => window.removeEventListener(CAMERA_OPEN, open)
  }, [])
  return (
    <>
      {burst && (
        <ErrorBoundary area="연속 촬영">
          <Suspense fallback={null}>
            <MultiCamera onCancel={() => setBurst(false)} onNative={() => camera.current?.click()} onDone={files => { setBurst(false); setShots(files) }} />
          </Suspense>
        </ErrorBoundary>
      )}
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={e => {
        const list = Array.from(e.target.files ?? []).filter(f => f.type.startsWith('image/') || !f.type)
        e.target.value = ''
        if (list.length) { setBurst(false); setShots(list) }
      }} />
      {/* 2026-11-29 대표 '사진과 영상을 찍어서 저장하게': the phone's own camcorder; the clip goes to the same drive folder */}
      <input ref={camcorder} type="file" accept="video/*" capture="environment" hidden onChange={e => {
        const list = Array.from(e.target.files ?? []).filter(f => f.type.startsWith('video/') || !f.type)
        e.target.value = ''
        if (list.length) { setBurst(false); setShots(list) }
      }} />
      <input ref={album} type="file" accept="image/*,video/*" multiple hidden onChange={e => {
        const list = Array.from(e.target.files ?? []).filter(f => f.type.startsWith('image/') || f.type.startsWith('video/') || !f.type)
        e.target.value = ''
        if (list.length) { setBurst(false); setShots(list) }
      }} />
      {camPick && (
        <div className="cam-pick-scrim" onClick={() => setCamPick(false)}>
          <div className="cam-pick" role="dialog" aria-label="촬영 고르기" onClick={e => e.stopPropagation()}>
            <button type="button" className="btn btn-primary" onClick={() => { setCamPick(false); camera.current?.click() }} title="휴대폰 카메라로 사진 찍기"><Camera size={16} aria-hidden="true" /> 사진</button>
            <button type="button" className="btn btn-primary" onClick={() => { setCamPick(false); camcorder.current?.click() }} title="휴대폰 카메라로 영상 찍기"><Video size={16} aria-hidden="true" /> 영상</button>
            <button type="button" className="btn btn-primary" onClick={() => { setCamPick(false); album.current?.click() }} title="앨범에서 찍어 둔 사진 · 영상을 여러 개 골라 올리기"><Images size={16} aria-hidden="true" /> 앨범</button>
          </div>
        </div>
      )}
      {shots && (
        <ErrorBoundary area="사진 · 영상 저장">
          <Suspense fallback={null}>
            <CameraSave shots={shots} onMore={() => camera.current?.click()} onVideo={() => camcorder.current?.click()} onAlbum={() => album.current?.click()} onBurst={() => setBurst(true)} onClose={() => setShots(null)} />
          </Suspense>
        </ErrorBoundary>
      )}
      <ErrorBoundary area="메일 쓰기"><MailComposeHost /></ErrorBoundary>
      <nav className="m-nav" aria-label="메뉴">
        {tabs
          .filter(t => MAIN_TABS.includes(t.key))
          .map(t => {
            const Icon = ICONS[t.key]
            const dot = dotOf(t.key)
            return (
              <Link key={t.key} to={t.path} className={t.key === active ? 'on' : ''} aria-current={t.key === active ? 'page' : undefined}>
                <Icon size={20} aria-hidden="true" />
                {SHORT[t.key] ?? t.label}
                {dot > 0 && <span className="m-dot">{dot > 99 ? '99+' : dot}</span>}
              </Link>
            )
          })}
        <button type="button" className={`m-cam${camPick ? ' on' : ''}`} onClick={() => setCamPick(v => !v)} aria-expanded={camPick} title="휴대폰 카메라로 사진 · 영상을 찍어 드라이브에 저장">
          <Camera size={20} aria-hidden="true" />
          촬영
        </button>
        <button type="button" className={restActive || more ? 'on' : ''} onClick={() => setMore(v => !v)} aria-expanded={more}>
          <MoreHorizontal size={20} aria-hidden="true" />
          {restActive ? (SHORT[active] ?? TABS.find(t => t.key === active)?.label) : '더보기'}
        </button>
      </nav>
      {more && (
        <div className="m-more-scrim" onClick={() => setMore(false)}>
          <div className="m-more" role="dialog" aria-label="전체 메뉴" onClick={e => e.stopPropagation()}>
            {install && canInstall ? (
              <div className="m-more-install" role="region" aria-label="앱 설치">
                <button type="button" className="btn btn-outline btn-sm m-more-back" onClick={() => setInstall(false)}>
                  <ChevronLeft size={14} aria-hidden="true" /> 메뉴로
                </button>
                <InstallSteps />
              </div>
            ) : (
              <div className="m-more-grid">
                {rest.map(t => {
                  const Icon = ICONS[t.key]
                  return (
                    <Link key={t.key} to={t.path} className={t.key === active ? 'on' : ''} onNavigate={() => setMore(false)}>
                      <Icon size={22} aria-hidden="true" />
                      {t.label}
                    </Link>
                  )
                })}
                <Link to="/help" onNavigate={() => setMore(false)}>
                  <CircleHelp size={22} aria-hidden="true" />
                  사용법
                </Link>
                {/* 홈 화면 앱(아이패드 · 휴대폰)에는 브라우저 새로고침 단추가 없음 (2026-12-14) */}
                <a
                  href={window.location.pathname}
                  onClick={e => {
                    e.preventDefault()
                    window.location.reload()
                  }}
                >
                  <RefreshCw size={22} aria-hidden="true" />
                  새로고침
                </a>
                {canInstall && (
                  <a
                    href="/install.html"
                      onClick={e => {
                      e.preventDefault()
                      setInstall(v => !v)
                    }}
                  >
                    <Smartphone size={22} aria-hidden="true" />
                    앱 설치
                  </a>
                )}
              </div>
            )}
            <ThemePick />
          </div>
        </div>
      )}
    </>
  )
}

/** 빌드 번호(배포 시각 36진수-커밋) → '11.04 23:41 · 1a2b3c4' */
function buildLabel(): string {
  const [t, sha] = __BUILD_ID__.split('-')
  const ms = parseInt(t, 36)
  if (!ms) return __BUILD_ID__
  const d = new Date(ms)
  const p2 = (n: number) => String(n).padStart(2, '0')
  return `${p2(d.getMonth() + 1)}.${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}${sha ? ` · ${sha}` : ''}`
}

/** 더보기 메뉴: 화면 밝기 (기본 밝게 · 어둡게는 본인이 고를 때만, 이 기기에만 기억) */
function ThemePick() {
  const [theme, setTheme] = useTheme()
  return (
    <div className="m-theme" role="group" aria-label="화면 밝기">
      <span>화면</span>
      <div className="seg2">
        <button type="button" className={theme === 'light' ? 'on' : ''} aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>
          밝게
        </button>
        <button type="button" className={theme === 'dark' ? 'on' : ''} aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>
          어둡게
        </button>
      </div>
    </div>
  )
}
