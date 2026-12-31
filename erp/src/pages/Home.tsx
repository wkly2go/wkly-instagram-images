import { useState } from 'react'
import { isOpenProject } from '../lib/types'
import { CalendarClock, FileCheck2, FolderKanban, MessageCircle } from 'lucide-react'
import { countedUnread } from '../lib/chat'
import { useApp, useAsync } from '../lib/app'
import { dateLabel, relativeLabel, todayKey } from '../lib/date'
import { Link } from '../lib/router'
import { type ApprovalSummary, type ChatRoomSummary, type Project, type Task } from '../lib/types'
import { CheckInCard } from '../components/CheckIn'
import { Shell } from '../components/Shell'
import { PhonePushLine, PushSetupCard } from '../components/PushSetup'
import { KindTag, Empty, SectionHead, StatusBadge } from '../components/ui'
import { DecideButtons, DueTag } from '../components/ApprovalParts'
import { byDue } from '../lib/docConfirm'
import { PollLine } from '../components/PollLine'
import { ReviewLine } from '../components/ReviewLine'
import { HomeWrite } from '../components/HomeWrite'
import { MonthCalendar } from './Schedule'
import { HomeMyTasks } from '../components/HomeMyTasks'
import { HomeSentTasks } from '../components/HomeSentTasks'

interface HomeData {
  approvals: ApprovalSummary[]
  tasks: Task[]
  projects: Project[]
  rooms: ChatRoomSummary[]
}

// '개인 업무'(/my): 나만 쓰는 공간 — 내 할 일 · 내가 지시한 업무 · 출근 · 내 결재 (2026-11-28 대표 지시 · 회사 전체는 홈 대시보드 pages/Dashboard.tsx)
export default function Home() {
  const { api, me, version, profileName } = useApp()
  const today = todayKey()
  // 달력에서 고른 날 — null 이면 늘 오늘(자정이 지나도 어제 날짜로 적히지 않게)
  const [picked, setPicked] = useState<string | null>(null)
  const day = picked ?? today
  // 방금 위에서 넣은 할 일 — 아래 '내 할 일' 표에서 표시
  const [fresh, setFresh] = useState<string | null>(null)
  const [agendaSlot, setAgendaSlot] = useState<HTMLElement | null>(null)
  const { data, loading } = useAsync<HomeData>(
    async () => {
      const [approvals, tasks, projects, rooms] = await Promise.all([api.listApprovals(), api.listTasks(), api.listProjects(), api.listRooms()])
      return { approvals, tasks, projects, rooms }
    },
    [version, today],
    { approvals: [], tasks: [], projects: [], rooms: [] },
  )

  const toDecide = byDue(data.approvals.filter(a => a.status === '대기' && a.can_decide && (a.requested_by !== me.id || me.role === 'admin')))
  const mine = data.approvals.filter(a => a.requested_by === me.id).slice(0, 4)
  const open = data.tasks.filter(t => t.status !== '완료')
  const myProjects = data.projects.filter(p => p.owner_id === me.id && isOpenProject(p)).length
  const unreadRooms = data.rooms.filter(r => countedUnread(r) > 0)

  const myOpen = open.filter(t => t.assignee_id === me.id)
  const myLate = myOpen.filter(t => t.due_date && t.due_date < today).length
  const myToday = myOpen.filter(t => t.due_date === today).length
  const hour = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Seoul' }).format(new Date()))
  const hello = hour < 5 ? '늦은 시간까지 수고 많으세요' : hour < 11 ? '좋은 아침이에요' : hour < 17 ? '오후도 힘내세요' : '오늘 하루 수고 많으셨어요'
  const unread = data.rooms.reduce((s, r) => s + countedUnread(r), 0)

  return (
    <Shell active="my">
      <PollLine />
      <ReviewLine />
      {/* 맨 위: 인사 · 달력 · 할 일 · 업무 일지 쓰기(한 칸) · 숫자 카드 (2026-12-28 대표 '여기에서 업무일지와 할일 작성하게 만들어' · '달력을 볼 수 있게 만들어') — 아래 '내 할 일' 표와 겹치던 할 일 3줄 자리를 쓰는 칸으로 */}
      <div className="home-hero-wrap">
      <section className="home-hero" aria-label="오늘 한눈에">
        <div className="home-hello">
          <h1>
            {me.name}님, {hello}
          </h1>
          <span className="t-cap">
            {dateLabel(today)} · 내 할 일 오늘 {myToday}건{myLate ? ` · 지연 ${myLate}건` : ''}
          </span>
        </div>
        <section className="home-cal" aria-label="달력">
          <SectionHead title="달력" right={<Link to="/projects?view=calendar">크게 보기 ›</Link>} />
          <MonthCalendar projects={data.projects} tasks={data.tasks} home={{ day, onDay: d => setPicked(d === today ? null : d), slot: agendaSlot }} />
        </section>
        <HomeWrite projects={data.projects} tasks={data.tasks} day={picked} onAdded={setFresh} />
        <div className="home-agenda" ref={setAgendaSlot} />
        <div className="home-kpis">
          <Link to="/approvals" className={`home-kpi${toDecide.length ? ' warn' : ''}`}>
            <span className="home-kpi-tile k-approve" aria-hidden="true"><FileCheck2 size={16} /></span>
            <span className="t-cap">승인 대기</span>
            <b>{toDecide.length}</b>
            <span className="t-cap">{toDecide.length ? '내가 처리할 결재' : '처리할 결재 없음'}</span>
          </Link>
          <Link to="/projects?view=mine" className={`home-kpi${myLate ? ' bad' : ''}`}>
            <span className="home-kpi-tile k-due" aria-hidden="true"><CalendarClock size={16} /></span>
            <span className="t-cap">내 오늘 마감</span>
            <b>{myToday}</b>
            <span className={`t-cap ${myLate ? 't-red' : ''}`}>{myLate ? `내 지연 ${myLate}건` : '지연 없음'}</span>
          </Link>
          <Link to="/projects?view=list" className="home-kpi">
            <span className="home-kpi-tile k-proj" aria-hidden="true"><FolderKanban size={16} /></span>
            <span className="t-cap">내 담당 프로젝트</span>
            <b>{myProjects}</b>
            <span className="t-cap">진행 · 문의 중</span>
          </Link>
          <Link to="/chat" className="home-kpi">
            <span className="home-kpi-tile k-chat" aria-hidden="true"><MessageCircle size={16} /></span>
            <span className="t-cap">안 읽은 채팅</span>
            <b>{unread}</b>
            <span className="t-cap">{unreadRooms.length ? `채팅방 ${unreadRooms.length}곳` : '모두 읽음'}</span>
          </Link>
        </div>
      </section>
      </div>

      {/* 내 할 일 표: 지연 · 오늘 · 이번 주를 홈에서 바로 처리 (대표 지시 2026-11-17 '홈에 내할일 넣어줘') */}
      <HomeMyTasks tasks={data.tasks} projects={data.projects} loading={loading} fresh={fresh} />
      <HomeSentTasks tasks={data.tasks} projects={data.projects} fresh={fresh} />

      <CheckInCard />
      <PushSetupCard />
      <PhonePushLine />
      <SectionHead title="승인 대기" count={toDecide.length} right={<Link to="/approvals">전체 보기 ›</Link>} />
      {toDecide.length === 0 ? (
        mine.length ? (
          <div className="col">
            <span className="t-cap">처리할 승인이 없습니다. 내가 올린 요청:</span>
            {mine.map(a => (
              <div key={a.id} className="item-row">
                <KindTag kind={a.kind} />
                <Link to={`/approvals?id=${a.id}`} className="t-smallb truncate grow">
                  {a.title}
                </Link>
                <DueTag a={a} />
                <span className="t-cap">{relativeLabel(a.created_at)}</span>
                <StatusBadge status={a.status} />
              </div>
            ))}
          </div>
        ) : (
          <Empty>{loading ? '불러오는 중…' : '처리할 승인이 없습니다.'}</Empty>
        )
      ) : (
        <div className="col gap-2">
          {toDecide.slice(0, 5).map(a => (
            // 어떤 결재인지(제목)가 먼저 · 크게, 종류 · 요청자 · 시간은 아래 작은 줄 (대표 지시 2026-11-04)
            <div key={a.id} className="item-row decide-row">
              <div className="decide-main">
                <Link to={`/approvals?id=${a.id}`} className="decide-title">
                  {a.title}
                </Link>
                <span className="decide-meta" style={{ flexWrap: 'wrap' }}>
                  <KindTag kind={a.kind} />
                  <span className="t-cap">
                    {profileName(a.requested_by)} · {relativeLabel(a.created_at)}
                  </span>
                  <DueTag a={a} />
                </span>
              </div>
              <DecideButtons approval={a} compact />
            </div>
          ))}
        </div>
      )}

      {/* 일일 보고 · AI 팀원에게 지시 · 팀 한마디는 홈에서 뺌 (대표 지시 2026-11-19 '이제 없애') — 보고서 · AI 팀 · 전체 채팅방에서 그대로 */}

    </Shell>
  )
}

