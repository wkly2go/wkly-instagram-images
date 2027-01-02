// 인사관리 — 관리자 전용 (2027-01-02 대표 '인사관리 항목을 새로 만들고 기존것을 포함해, 여기에 새로 탭을 만드는거야')
// 관리 화면의 팀원 관리와 업무·근태에 흩어진 관리자용 휴가 · 근태 · 인턴 승인을 한곳에. 팀원이 자기 것을 보는 자리는 업무·근태 그대로.
import { CalendarDays, Clock, FileLock2, GraduationCap, ReceiptText, Scale, Users } from 'lucide-react'
import { AttendanceDay } from '../components/AttendanceDay'
import { AttendanceRulesPanel, MonthSummary, OfficeNetworkPanel, PlanApprovals, WorkPlanSection } from '../components/CheckIn'
import { PLAN_LOOKBACK } from '../components/AttendanceTodo'
import { DesktopAttendance } from '../components/DesktopAttendance'
import { HrDocs } from '../components/HrDocs'
import { HrDuties } from '../components/HrDuties'
import { HrPay } from '../components/HrPay'
import { HrMembers } from '../components/HrMembers'
import InternAccess from '../components/InternAccess'
import { LeaveSection } from '../components/Leave'
import { Shell } from '../components/Shell'
import { Badge, Empty, ViewTabs } from '../components/ui'
import { useApp, useAsync } from '../lib/app'
import { addDays, todayKey } from '../lib/date'
import { HR_TABS, hrTab, type HrTab } from '../lib/hrTabs'
import { useRouter, withQuery } from '../lib/router'

const ICON = { members: Users, leave: CalendarDays, attendance: Clock, intern: GraduationCap, docs: FileLock2, pay: ReceiptText, duty: Scale }

export default function Hr() {
  const { api, me, version } = useApp()
  const { query, navigate } = useRouter()
  const admin = me.role === 'admin'
  const tab = hrTab(query.get('tab'))
  // 탭 숫자: 내가 처리할 것만 (승인 기다리는 휴가 · 외근 신청 · 인턴이 신청한 프로젝트)
  const { data: wait } = useAsync(async () => {
    if (!admin) return { leave: 0, intern: 0, plan: 0 }
    const day = todayKey()
    const [leaves, interns, plans, checkins] = await Promise.all([api.listLeave().catch(() => []), api.intern<{ ask?: string | null }[]>('list').catch(() => []), api.listWorkPlans(addDays(day, -PLAN_LOOKBACK)).catch(() => []), api.listCheckins(day).catch(() => [])])
    return { plan: plans.filter(p => p.status === '대기').length + checkins.filter(c => c.status === '대기').length, leave: leaves.filter(l => l.status === '신청').length, intern: interns.filter(i => i.ask).length }
  }, [version, admin], { leave: 0, intern: 0, plan: 0 })
  if (!admin) return <Shell active="hr"><Empty>관리자만 볼 수 있습니다.</Empty></Shell>
  const count = (k: HrTab) => (k === 'leave' ? wait.leave : k === 'attendance' ? wait.plan : k === 'intern' ? wait.intern : 0)
  return (
    <Shell active="hr">
      <div className="row wrap">
        <h2 className="t-title">인사관리</h2>
        <Badge tone="blue">관리자만 보임</Badge>
      </div>
      <ViewTabs
        label="인사관리 메뉴"
        active={tab}
        onPick={k => navigate(withQuery('/hr', query, { tab: k === 'members' ? null : k, month: null }))}
        items={HR_TABS.map(([key, label]) => { const I = ICON[key]; return { key, label, icon: <I size={16} />, count: count(key) } })}
      />
      {tab === 'members' && <HrMembers />}
      {tab === 'leave' && <LeaveSection manage />}
      {tab === 'attendance' && (
        <>
          <PlanApprovals />
          <AttendanceDay />
          <WorkPlanSection approvals={false} />
          <MonthSummary month={query.get('month') ?? todayKey().slice(0, 7)} onMonth={m => navigate(withQuery('/hr', query, { month: m }))} />
          <AttendanceRulesPanel />
          <DesktopAttendance />
          <OfficeNetworkPanel />
        </>
      )}
      {tab === 'docs' && <HrDocs />}
      {tab === 'pay' && <HrPay />}
      {tab === 'duty' && <HrDuties />}
      {tab === 'intern' && <InternAccess empty="인턴 계정이 없습니다. 팀원 탭에서 직함에 '인턴'을 넣어 계정을 만들면 여기에 나옵니다." />}
    </Shell>
  )
}
