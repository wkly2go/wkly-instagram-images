import { useEffect, useState } from 'react'
import { useAction, useApp, useAsync } from '../lib/app'
import { todayKey, weekRange } from '../lib/date'
import { Link } from '../lib/router'
import { openPersonal } from '../lib/personalTasks'
import type { PersonalEvent, Project, Task } from '../lib/types'
import { PersonalEventModal, TaskAssignModal } from '../pages/Schedule'
import { HomePersonalTasks } from './HomePersonalTasks'
import { NEXT_TASK_STATUS, TaskBoard } from './TaskBoard'
import { Badge, Empty, SectionHead } from './ui'

const MORE_KEY = 'wkly-home-tasks-more'
const readMore = () => { try { return localStorage.getItem(MORE_KEY) === '1' } catch { return false } }

/**
 * 홈의 '내 할 일' 표 (대표 지시 2026-11-17 '홈에 내할일 넣어줘')
 * 프로젝트 › 내 할 일과 같은 표(체크 · 상태 · 할 일 · 프로젝트 · 담당 · 마감 · 알람)를 홈에서 바로 처리한다.
 * 지연 · 오늘 · 이번 주는 늘 보이고, 이후 · 날짜 없음은 접어 둔다. 고치면 업무 일지에도 자동으로 적힌다(서버 트리거).
 */
export function HomeMyTasks({ tasks, projects, loading, fresh = null }: { tasks: Task[]; projects: Project[]; loading: boolean; /** 방금 맨 위 칸에서 넣은 할 일 */ fresh?: string | null }) {
  const { api, me, version } = useApp()
  const { run } = useAction()
  const today = todayKey()
  const [, we] = weekRange(today)
  const [editing, setEditing] = useState<Task | null>(null)
  const [adding, setAdding] = useState(false)
  const [more, setMore] = useState(readMore)
  // 개인 업무(나만 보임): 이번 주까지는 늘 보이고 그 뒤는 접힌 묶음과 함께
  const { data: events } = useAsync(() => api.listPersonalEvents(), [version], [] as PersonalEvent[])
  const personal = openPersonal(events, we)
  const [pEdit, setPEdit] = useState<PersonalEvent | null>(null)
  const mine = tasks.filter(t => t.assignee_id === me.id && t.status !== '완료')
  const groups: [string, Task[]][] = [
    ['지연', mine.filter(t => t.due_date && t.due_date < today)],
    ['오늘', mine.filter(t => t.due_date === today)],
    ['이번 주', mine.filter(t => t.due_date && t.due_date > today && t.due_date <= we)],
  ]
  const later: [string, Task[]][] = [
    ['이후', mine.filter(t => t.due_date && t.due_date > we)],
    ['날짜 없음', mine.filter(t => !t.due_date)],
  ]
  // 최근 7일 완료 (대표 지시 2026-11-18 '완료일까지 표시해') — 완료일 칸과 함께 접어 둠
  const weekAgo = new Date(Date.now() - 7 * 86400_000).toISOString()
  const recentDone = tasks.filter(t => t.assignee_id === me.id && t.status === '완료' && t.completed_at && t.completed_at >= weekAgo).sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
  later.push(['최근 7일 완료', recentDone])
  // 방금 넣은 할 일이 접힌 묶음(이후 · 날짜 없음)에 들어갔으면 펼쳐서 보이게 (고른 접기 설정은 그대로)
  const freshHidden = !!fresh && (later.some(([, l]) => l.some(t => t.id === fresh)) || personal.later.some(e => e.id === fresh))
  useEffect(() => { if (freshHidden) setMore(true) }, [fresh, freshHidden])
  const laterCount = later.reduce((s, [, l]) => s + l.length, personal.later.length)
  const toggleMore = () => {
    const next = !more
    setMore(next)
    try { localStorage.setItem(MORE_KEY, next ? '1' : '0') } catch { /* 저장 못 해도 화면은 그대로 */ }
  }
  const board = ([label, list]: [string, Task[]]) =>
    list.length ? (
      <div key={label} className="col gap-2">
        <div className="home-tasks-h">
          <span className={`t-bodyb ${label === '지연' ? 't-red' : ''}`}>{label}</span>
          <Badge tone={label === '지연' ? 'red' : label.includes('완료') ? 'green' : 'yellow'}>{list.length}</Badge>
        </div>
        <TaskBoard list={list} late={label === '지연'} fresh={fresh} projects={projects} onStatus={t => run(() => api.saveTask({ id: t.id, status: NEXT_TASK_STATUS[t.status] }))} onEdit={t => setEditing(t)} />
      </div>
    ) : null
  return (
    <section className="section home-tasks" aria-label="내 할 일">
      <SectionHead
        title="내 할 일"
        count={mine.length}
        right={
          <>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAdding(true)}>
              할 일 추가
            </button>
            {groups[0][1].length > 0 && <Link to="/overdue" className="btn btn-outline btn-sm t-red" title="기한이 지난 할 일을 한 번에 정리">밀린 {groups[0][1].length}건 정리</Link>}
            <Link to="/projects?view=mine">전체 보기 ›</Link>
          </>
        }
      />
      {mine.length === 0 && recentDone.length === 0 && !personal.now.length && !personal.later.length ? (
        <Empty>{loading ? '불러오는 중…' : '나에게 배정된 할 일이 없습니다.'}</Empty>
      ) : (
        <div className="col gap-10">
          {groups.map(board)}
          {groups.every(([, l]) => l.length === 0) && !more && <span className="t-cap">이번 주까지 마감인 할 일이 없습니다.</span>}
          <HomePersonalTasks label="개인 업무" list={personal.now} fresh={fresh} onEdit={setPEdit} />
          {more && later.map(board)}
          {more && <HomePersonalTasks label="개인 업무 · 이후" list={personal.later} fresh={fresh} onEdit={setPEdit} />}
          {laterCount > 0 && (
            <button type="button" className="btn btn-ghost btn-sm home-tasks-more" aria-expanded={more} onClick={toggleMore}>
              {more ? '접기' : `이후 · 날짜 없음 · 최근 완료 ${laterCount}건 보기`}
            </button>
          )}
        </div>
      )}
      {pEdit && <PersonalEventModal key={pEdit.id} ev={pEdit} onClose={() => setPEdit(null)} />}
      {editing && <TaskAssignModal key={editing.id} task={editing} projects={projects} tasks={tasks} onClose={() => setEditing(null)} />}
      {adding && <TaskAssignModal key="new" projects={projects} tasks={tasks} presetAssignee={me.id} presetDate={today} onClose={() => setAdding(false)} />}
    </section>
  )
}
