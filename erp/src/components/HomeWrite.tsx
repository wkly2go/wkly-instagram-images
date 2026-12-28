import { useEffect, useState, type KeyboardEvent } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import { addDays, shortDate, timeLabel, todayKey, weekRange, weekday } from '../lib/date'
import { Link } from '../lib/router'
import type { Project, WorkLog } from '../lib/types'
import { ask } from './Ask'
import { LogComposer, LogEdit, ProjectPick, guessLinks } from './LogForm'
import { Badge, Button, Chip, KindBadge, Linkify, SectionHead } from './ui'
import './HomeWrite.css'

/** 바로 보이는 기록 수 (나머지는 업무 일지에서) — 오늘 것이 적으면 지난 기록으로 채워 빈 자리를 두지 않음 */
const SHOWN = 6
/** 지난 기록을 며칠 전까지 불러올지 */
const LOG_DAYS = 14

/**
 * 개인 업무 맨 위 '업무 일지 쓰기' (2026-12-28 대표 '여기에서 업무일지와 할일 작성하게 만들어')
 * 업무·근태 › 업무 일지와 같은 입력칸 · 같은 표(work_logs) — 어디서 쓰든 같은 기록이다. 목록은 내 것만(고른 날 먼저 · 모자라면 그 앞의 기록).
 * day = 달력에서 고른 날(null = 오늘). 앞날에는 일지를 쓸 수 없어 오늘로 적는다.
 */
export function HomeLog({ projects, day }: { projects: Project[]; day: string | null }) {
  const { api, me, version } = useApp()
  const { busy, run } = useAction()
  const [editing, setEditing] = useState<WorkLog | null>(null)
  const today = todayKey()
  const past = day && day < today ? day : null
  const at = past ?? today
  const name = past ? `${shortDate(past)} ${weekday(past)}` : '오늘'
  const { data: logs, loading } = useAsync(() => api.listWorkLogs({ from: addDays(at, -LOG_DAYS), to: at, userId: me.id }), [version, at, me.id], [] as WorkLog[])
  const mine = [...logs].sort((a, b) => b.log_date.localeCompare(a.log_date) || b.created_at.localeCompare(a.created_at))
  const dayCount = mine.filter(l => l.log_date === at).length
  const list = past ? `/team?tab=work&date=${past}` : '/team?tab=work'
  const remove = async (l: WorkLog) => {
    if (await ask(`'${l.content.slice(0, 40)}' 기록을 지울까요?`)) run(() => api.deleteWorkLog(l.id), '지웠습니다.')
  }
  return (
    <section className="home-write home-write-log" aria-label="업무 일지 쓰기">
      <SectionHead title="업무 일지 쓰기" count={`${name} ${dayCount}`} right={<Link to={list}>업무 일지 열기 ›</Link>} />
      <LogComposer date={past ?? undefined} />
      {!dayCount && <p className="t-cap home-write-tip">{loading ? '불러오는 중…' : past ? `${name}에 적은 기록이 없습니다. 지금 쓰면 그날 일지로 남습니다.` : '오늘 적은 기록이 아직 없습니다. 할 일을 진행 중 · 완료로 바꾸면 여기에도 저절로 적힙니다.'}</p>}
      {mine.length > 0 && (
        <ul className="home-log-list" aria-label="내 기록">
          {mine.slice(0, SHOWN).map(l => {
            const project = projects.find(p => p.id === l.project_id)
            return (
              <li key={l.id}>
                <span className="t-cap home-log-time">{l.log_date === at ? timeLabel(l.created_at) : shortDate(l.log_date)}</span>
                {l.task_id ? <Badge tone="outline" title="할 일을 바꿔서 저절로 적힌 기록입니다">할 일</Badge> : <KindBadge kind={l.kind} />}
                <span className="home-log-text">
                  <Linkify text={l.content} />
                  {project && <Link to={`/projects?id=${project.id}`} className="t-cap home-log-proj">{project.name}</Link>}
                </span>
                <span className="home-log-act">
                  <button type="button" className="icon-btn sm" title="고치기" aria-label="기록 고치기" onClick={() => setEditing(l)}><Pencil size={13} /></button>
                  <button type="button" className="icon-btn sm" title="지우기" aria-label="기록 지우기" disabled={busy} onClick={() => remove(l)}><Trash2 size={13} /></button>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {dayCount > SHOWN && <Link to={list} className="t-cap home-write-more">{name} 내 기록 {dayCount}건 모두 보기 ›</Link>}
      {editing && <LogEdit key={editing.id} l={editing} onClose={() => setEditing(null)} />}
    </section>
  )
}

/** 개인 업무 맨 위 '할 일 쓰기' — 적고 Enter 면 내 할 일로 바로 들어감. 담당 · 메모까지 정하는 것은 '할 일 추가' 창에서 */
export function HomeTaskAdd({ projects, day }: { projects: Project[]; day: string | null }) {
  const { api, me } = useApp()
  const { busy, run } = useAction()
  const today = todayKey()
  const tomorrow = addDays(today, 1)
  const weekEnd = weekRange(today)[1]
  const [title, setTitle] = useState('')
  // undefined = 직접 고르지 않음 → 달력에서 고른 날(지난 날이면 오늘)
  const [dueSet, setDue] = useState<string | null | undefined>(undefined)
  useEffect(() => setDue(undefined), [day])
  const due = dueSet === undefined ? (day && day > today ? day : today) : dueSet
  // null = 아직 고르지 않음 → 적은 글에서 프로젝트를 찾아 연결 (업무 일지와 같은 방식)
  const [picked, setPicked] = useState<string | null>(null)
  const guessed = picked === null ? guessLinks(title, projects, []).projectId ?? '' : ''
  const projectId = picked ?? guessed
  const save = async () => {
    const t = title.trim()
    if (!t || busy) return
    const where = !due ? '날짜 없음' : due === today ? '오늘' : due <= weekEnd ? '이번 주' : '이후'
    const ok = await run(
      () => api.saveTask({ title: t, assignee_id: me.id, project_id: projectId || null, due_date: due, status: '할 일' }),
      `할 일을 넣었습니다. 아래 '내 할 일'의 '${where}'에 있습니다.`,
    )
    if (!ok) return
    setTitle('')
    setPicked(null)
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      save()
    }
  }
  return (
    <section className="home-write home-write-task" aria-label="할 일 쓰기">
      <SectionHead title="할 일 쓰기" right={<span className="t-cap">마감 {due ? `${shortDate(due)} ${weekday(due)}` : '없음'}</span>} />
      <div className="col gap-6 log-composer">
        <div className="row home-task-top">
          <div className="home-task-due" role="group" aria-label="마감">
            <Chip active={due === today} onClick={() => setDue(today)}>오늘</Chip>
            <Chip active={due === tomorrow} onClick={() => setDue(tomorrow)}>내일</Chip>
            <Chip active={due === null} onClick={() => setDue(null)}>날짜 없음</Chip>
            <input className="input" type="date" min={today} value={due ?? ''} onChange={e => setDue(e.target.value || null)} aria-label="마감 날짜 고르기" title="마감 날짜 고르기" />
          </div>
          <Button size="sm" disabled={busy || !title.trim()} onClick={save}>추가</Button>
        </div>
        <textarea className="textarea log-text" rows={2} maxLength={300} placeholder="무엇을 해야 하나요? (Enter 추가)" value={title} onChange={e => setTitle(e.target.value)} onKeyDown={onKey} aria-label="할 일 내용" />
        <div className="row log-links">
          <ProjectPick projects={projects} value={projectId} onChange={setPicked} />
        </div>
        {guessed && <span className="auto-link t-cap">적은 글로 프로젝트를 자동 연결했습니다. 다르면 위에서 바꾸세요.</span>}
      </div>
    </section>
  )
}
