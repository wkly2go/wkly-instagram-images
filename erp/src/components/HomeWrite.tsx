import { useEffect, useState, type KeyboardEvent } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import { addDays, shortDate, timeLabel, todayKey, weekRange, weekday } from '../lib/date'
import { Link } from '../lib/router'
import { PERSONAL_TITLE_MAX } from '../lib/personalTasks'
import { isTaskLogText, taskInLog } from '../lib/taskLog'
import type { Project, Task, WorkLog } from '../lib/types'
import { ask } from './Ask'
import { LogComposer, LogEdit, ProjectPick, guessLinks } from './LogForm'
import { Badge, Button, Chip, KindBadge, Linkify, SectionHead } from './ui'
import './HomeWrite.css'

/** 바로 보이는 기록 수 (나머지는 업무 일지에서) — 오늘 것이 적으면 지난 기록으로 채워 빈 자리를 두지 않음 */
const SHOWN = 6
/** 지난 기록을 며칠 전까지 불러올지 */
const LOG_DAYS = 14
/** 할 일 제목 길이 */
const TITLE_MAX = 300

/** 쓰는 글의 종류 — 한 칸에서 고름 */
type Mode = '할 일' | '진행 중' | '한 일' | '업무 지시' | '개인'
const MODES: [Mode, string][] = [
  ['할 일', '앞으로 할 일 — 내 할 일에 들어갑니다'],
  ['진행 중', '지금 하는 일 — 내 할 일과 오늘 업무 일지에 함께 들어갑니다'],
  ['한 일', '한 일 — 업무 일지에 들어갑니다'],
  ['업무 지시', '팀원에게 맡길 일 — 그 사람의 할 일에 들어가고 알림이 갑니다'],
  ['개인', '나만 보는 할 일 — 팀 목록 · 달력 · 업무 일지 어디에도 나오지 않습니다'],
]

/**
 * 개인 업무 맨 위 '할 일 · 업무 일지 쓰기' (2026-12-28 대표 '할일 쓰기와 내할일 연동되게 만들고, 업무일지 쓰기와 할일 쓰기를 통합해')
 * 한 칸에 적고 할 일 · 진행 중 · 한 일 · 업무 지시(사람 팀원에게 · '그리고 사람 팀원에게 업무 지시할 수 있는것도 넣어')만 고른다. 할 일 · 진행 중은 tasks(→ 진행 중 · 완료로 바뀌면 서버가 일지에 적음), 한 일은 업무·근태와 같은 work_logs.
 * '개인'은 나만 보는 할 일(personal_events · 대표 '할일 중 개인업무는 외부에 노출안되게 만들어') — tasks 와 업무 일지에는 넣지 않는다.
 * day = 달력에서 고른 날(null = 오늘). 지난 날을 고르면 그날 일지, 앞날이면 그날 마감. onAdded = 새 할 일을 아래 '내 할 일' 표에서 표시.
 */
export function HomeWrite({ projects, tasks, day, onAdded }: { projects: Project[]; tasks: Task[]; day: string | null; onAdded: (id: string) => void }) {
  const { api, me, version } = useApp()
  const { busy, run } = useAction()
  const [editing, setEditing] = useState<WorkLog | null>(null)
  const [text, setText] = useState('')
  const [keepOpen, setKeepOpen] = useState(false)
  // undefined = 직접 고르지 않음 → 달력에서 지난 날을 골랐으면 한 일, 아니면 할 일
  const [modeSet, setMode] = useState<Mode | undefined>(undefined)
  // 쓰던 글이나 업무 지시 · 개인이 있으면 달력에서 날짜를 눌러도 종류를 그대로 (안 그러면 팀원에게 줄 일이 내 할 일로, 개인 일이 팀에 보이는 할 일로 들어감)
  useEffect(() => { if (!text.trim()) setMode(m => (m === '업무 지시' || m === '개인' ? m : undefined)) }, [day]) // eslint-disable-line react-hooks/exhaustive-deps
  const today = todayKey()
  const past = day && day < today ? day : null
  const mode = modeSet ?? (past ? '한 일' : '할 일')
  const write = (t: string) => {
    setText(t)
    if (t.trim()) setMode(m => m ?? mode)
  }
  const at = past ?? today
  const name = past ? `${shortDate(past)} ${weekday(past)}` : '오늘'
  const { data: logs, loading } = useAsync(() => api.listWorkLogs({ from: addDays(at, -LOG_DAYS), to: at, userId: me.id }), [version, at, me.id], [] as WorkLog[])
  const mine = [...logs].sort((a, b) => b.log_date.localeCompare(a.log_date) || b.created_at.localeCompare(a.created_at))
  const dayCount = mine.filter(l => l.log_date === at).length
  const list = past ? `/team?tab=work&date=${past}` : '/team?tab=work'
  // 오늘 한 일로 적는 글에 내 할 일 제목이 들어 있으면 그 할 일도 완료로 (지난 날 글은 오늘 일지에 또 적히므로 잇지 않음)
  const match = mode === '한 일' && !past ? taskInLog(text, tasks.filter(t => t.assignee_id === me.id)) : undefined
  useEffect(() => setKeepOpen(false), [match?.id])
  const finish = async (log: WorkLog) => {
    if (!match || keepOpen) return
    // 진행 중일 때 저절로 적힌 오늘 줄은 지금 쓴 글로 바뀌게 — 지우고 완료로 바꾸면 서버가 지금 쓴 줄에 이어 한 줄만 남는다
    const auto = mine.find(l => l.task_id === match.id && l.log_date === today && isTaskLogText(l.content, match.title))
    if (auto) {
      // 그 줄에 적어 둔 시간 · 메모는 지금 쓴 줄로 옮김
      const minutes = log.minutes ?? auto.minutes
      const memo = log.memo ?? auto.memo
      if (minutes !== log.minutes || memo !== log.memo) await api.saveWorkLog({ id: log.id, log_date: log.log_date, kind: log.kind, content: log.content, minutes, memo })
      await api.deleteWorkLog(auto.id)
    }
    await api.saveTask({ id: match.id, status: '완료' })
    return `기록하고, 내 할 일 '${match.title.trim().slice(0, 40)}'도 완료로 바꿨습니다.`
  }
  const remove = async (l: WorkLog) => {
    if (await ask(`'${l.content.slice(0, 40)}' 기록을 지울까요?`)) run(() => api.deleteWorkLog(l.id), '지웠습니다.')
  }
  return (
    <section className="home-write" aria-label="할 일 · 업무 일지 쓰기">
      <SectionHead title="할 일 · 업무 일지 쓰기" right={<Link to={list}>업무 일지 열기 ›</Link>} />
      <div className="home-write-modes" role="group" aria-label="무엇을 쓰나요">
        {MODES.map(([m, title]) => (
          <Chip key={m} active={mode === m} title={title} onClick={() => setMode(m)}>{m}</Chip>
        ))}
      </div>
      {mode === '한 일' ? (
        <LogComposer
          date={past ?? undefined}
          initialText={text}
          hint={`${name} 업무 일지에 적힙니다`}
          onText={write}
          after={finish}
          note={match && (
            <label className="row home-write-match">
              <input type="checkbox" checked={!keepOpen} onChange={e => setKeepOpen(!e.target.checked)} />
              <span>내 할 일 '{match.title.trim()}'도 완료로 바꾸기</span>
            </label>
          )}
        />
      ) : (
        <TaskFields projects={projects} day={day} mode={mode} text={text} onText={write} onAdded={onAdded} />
      )}
      <div className="home-log-h">
        <b>업무 일지</b>
        <span className="t-cap">{name} {dayCount}건</span>
      </div>
      {!dayCount && <p className="t-cap home-write-tip">{loading ? '불러오는 중…' : past ? `${name}에 적은 기록이 없습니다. '한 일'로 쓰면 그날 일지로 남습니다.` : '오늘 적은 기록이 아직 없습니다. 할 일을 진행 중 · 완료로 바꾸면 여기에도 저절로 적힙니다.'}</p>}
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

/** 어디에 들어가는지 — 쓰기 전 빈 칸에 흐린 글로 보임 (2027-01-01 대표 '아이콘의 위치를 옮겨서 화면 구성을 깔끔하게' · 설명 줄을 따로 두지 않음) */
const WHERE: Record<Exclude<Mode, '한 일'>, string> = {
  '할 일': '시작하거나 끝내면 업무 일지에도 적힙니다',
  '진행 중': '내 할 일과 오늘 업무 일지에 함께 적힙니다',
  '업무 지시': '받는 사람의 할 일에 들어가고 알림이 갑니다',
  '개인': '🔒 나만 보이고 업무 일지에도 적히지 않습니다',
}

/** 할 일 · 진행 중 · 업무 지시 칸: 적고 Enter 면 내 할 일로 바로 들어감. 담당 · 메모까지 정하는 것은 '할 일 추가' 창에서 */
function TaskFields({ projects, day, mode, text, onText, onAdded }: { projects: Project[]; day: string | null; mode: Exclude<Mode, '한 일'>; text: string; onText: (t: string) => void; onAdded: (id: string) => void }) {
  const { api, me, profiles, profileName } = useApp()
  const { busy, run } = useAction()
  const status = mode === '진행 중' ? '진행 중' : '할 일'
  const give = mode === '업무 지시'
  // 개인: 본인만 읽는 personal_events 로 (날짜가 꼭 있어야 해서 '날짜 없음'은 없음)
  const personal = mode === '개인'
  const max = personal ? PERSONAL_TITLE_MAX : TITLE_MAX
  // 받는 사람: 일하는 사람 팀원만 (나 · AI 팀원 제외)
  const people = profiles.filter(p => p.active && !p.is_agent && p.id !== me.id)
  const [to, setTo] = useState('')
  const today = todayKey()
  const tomorrow = addDays(today, 1)
  const weekEnd = weekRange(today)[1]
  // undefined = 직접 고르지 않음 → 달력에서 고른 날(지난 날이면 오늘)
  const [dueSet, setDue] = useState<string | null | undefined>(undefined)
  useEffect(() => setDue(undefined), [day])
  const dayDue = day && day > today ? day : today
  const due = dueSet === undefined || (personal && !dueSet) ? dayDue : dueSet
  // null = 아직 고르지 않음 → 적은 글에서 프로젝트를 찾아 연결 (업무 일지와 같은 방식)
  const [picked, setPicked] = useState<string | null>(null)
  const guessed = picked === null && !personal ? guessLinks(text, projects, []).projectId ?? '' : ''
  const projectId = picked ?? guessed
  const long = text.trim().length > max
  const save = async () => {
    const t = text.trim()
    if (!t || busy || long || (give && !to)) return
    const where = !due ? '날짜 없음' : due === today ? '오늘' : due <= weekEnd ? '이번 주' : '이후'
    const ok = await run(
      async () => onAdded(personal && due ? (await api.savePersonalEvent({ title: t, start_date: due, end_date: due })).id : (await api.saveTask({ title: t, assignee_id: give ? to : me.id, project_id: projectId || null, due_date: due, status })).id),
      personal ? "나만 보는 개인 업무로 넣었습니다. 아래 '내 할 일'의 '개인 업무'에 있습니다." : give ? `${profileName(to)}님에게 지시했습니다. 아래 '내가 지시한 업무'에 있습니다.` : `${status === '진행 중' ? '내 할 일과 업무 일지에 넣었습니다.' : '할 일을 넣었습니다.'} 아래 '내 할 일'의 '${where}'에 있습니다.`,
    )
    if (!ok) return
    onText('')
    setPicked(null)
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      save()
    }
  }
  return (
    // ① 내용 ② 마감 ③ 받는 사람 · 프로젝트 · 추가 — 업무 일지 쓰기(LogComposer)와 같은 차례
    <div className="col gap-6 log-composer">
      <textarea className="textarea log-text" rows={2} placeholder={`${give ? '무엇을 맡길까요? (Enter 지시)' : personal ? '나만 볼 할 일을 적어 주세요 (Enter 추가)' : status === '진행 중' ? '지금 무엇을 하고 있나요? (Enter 추가)' : '무엇을 해야 하나요? (Enter 추가)'}\n${WHERE[mode]}`} value={text} onChange={e => onText(e.target.value)} onKeyDown={onKey} aria-label="할 일 내용" />
      <div className={`log-bar${personal ? '' : ' two'}`}>
        <div className="home-task-due" role="group" aria-label="마감">
          <Chip active={due === today} onClick={() => setDue(today)}>오늘</Chip>
          <Chip active={due === tomorrow} onClick={() => setDue(tomorrow)}>내일</Chip>
          {!personal && <Chip active={due === null} onClick={() => setDue(null)}>날짜 없음</Chip>}
          <input className="input" type="date" min={today} value={due ?? ''} onChange={e => setDue(e.target.value || null)} aria-label="마감 날짜 고르기" title="마감 날짜 고르기" />
        </div>
        {give && (
          <select className="select home-task-to" value={to} onChange={e => setTo(e.target.value)} aria-label="받는 사람">
            <option value="">받는 사람 고르기</option>
            {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        {!personal && <ProjectPick projects={projects} value={projectId} onChange={setPicked} />}
        <Button size="sm" disabled={busy || long || !text.trim() || (give && !to)} onClick={save}>{give ? '지시' : '추가'}</Button>
      </div>
      {guessed && <span className="auto-link t-cap">적은 글로 프로젝트를 자동 연결했습니다. 다르면 위에서 바꾸세요.</span>}
      {long && <span className="t-cap t-red">{personal ? `개인 업무는 ${max}자까지입니다. 자세한 내용은 넣은 뒤 줄을 눌러 메모에 적어 주세요.` : `할 일은 ${max}자까지입니다. 자세한 내용은 아래 '할 일 추가'의 메모에 적어 주세요.`}</span>}
    </div>
  )
}
