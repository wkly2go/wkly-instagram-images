import { isOpenProject } from '../lib/types'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { ListTextarea } from '../components/ListTextarea'
import { ProjectOptions, taskProjects } from '../components/ProjectOptions'
import { TextLinks } from '../components/ui'
import { Bot, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import { addDays, addMonths, mondayOf, monthGrid, shortDate, toDateKey, todayKey, weekday, periodLabel } from '../lib/date'
import { Link, useRouter, withQuery } from '../lib/router'
import { useWidth } from '../lib/useWidth'
import { withoutCopies } from '../lib/googleEvents'
import { ACCOUNTS_CHANGED, type EventRef, type MyCalendar, type MyEvent } from '../lib/personalAccountsApi'
import { TASK_STATUSES, type LeaveRecord, type PersonalEvent, type Project, type Task, type TaskStatus } from '../lib/types'
import { Badge, Button, Chip, Empty, Field, Modal, StatusBadge } from '../components/ui'
import { MyAccounts } from '../components/MyAccounts'
import { GoogleCalendarModal, googleEventLink } from '../components/GoogleCalendar'
import { GoogleEventModal } from '../components/GoogleEventModal'
import { TaskAssistant } from '../components/TaskAssistant'
import { ask } from '../components/Ask'

const DAY = 86_400_000
const ms = (key: string) => Date.parse(`${key}T00:00:00Z`)
/** 그 주 월요일 */
const weeksBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / (7 * DAY))

/** 업무 기간: 시작일이 없으면 마감일 하루, 마감일이 없으면 시작일 하루 */
const spanOf = (t: Task): [string, string] | null => {
  const s = t.start_date ?? t.due_date
  const e = t.due_date ?? t.start_date
  return s && e ? [s, e] : null
}

const PHASE_ORDER = ['디자인 기획', '디자인 개발', '디자인 보고', '시공', '운영']

// ---------------------------------------------------------------------
// 업무 지시 (새 업무 · 고치기)
// ---------------------------------------------------------------------

export function TaskAssignModal({ task, projects, tasks, presetProject, presetAssignee, presetDate, presetTitle, presetMemo, presetRef, onClose }: { task?: Task; projects: Project[]; tasks: Task[]; presetProject?: string | null; presetAssignee?: string | null; /** 캘린더에서 날짜를 눌러 만들 때 그 날 */ presetDate?: string | null; /** 채팅 메시지 → 할 일 (2026-12-22): 제목 · 메모 · 출처(origin_ref) 미리 채움 */ presetTitle?: string; presetMemo?: string; presetRef?: string | null; onClose: () => void }) {
  const { api, me, profiles } = useApp()
  const { busy, run } = useAction()
  const [f, setF] = useState({
    title: task?.title ?? presetTitle ?? '',
    assignee_id: task?.assignee_id ?? presetAssignee ?? '',
    project_id: task?.project_id ?? presetProject ?? '',
    phase: task?.phase ?? '',
    start_date: task?.start_date ?? presetDate ?? '',
    due_date: task?.due_date ?? presetDate ?? '',
    status: task?.status ?? ('할 일' as TaskStatus),
    memo: task?.memo ?? presetMemo ?? '',
  })
  // 완료할 때 후속 업무 (대표 지시 2026-11-18 '업무완료 후 후속 업무 작성도 필요해') — 같은 프로젝트 · 단계로 새 할 일을 바로 만듦
  const [follow, setFollow] = useState({ on: false, title: '', assignee_id: task?.assignee_id ?? presetAssignee ?? '', due_date: '' })
  const phases = useMemo(() => [...new Set([...PHASE_ORDER, ...tasks.map(t => t.phase).filter((p): p is string => !!p)])], [tasks])
  const assigneeOpen = tasks.filter(t => t.assignee_id === f.assignee_id && t.status !== '완료').length
  const bad = !f.title.trim() || !f.assignee_id || (!!f.start_date && !!f.due_date && f.start_date > f.due_date) || (!!task && f.status === '완료' && follow.on && (!follow.title.trim() || !follow.assignee_id))
  const people = profiles.filter(p => p.active && !p.is_agent)
  // 내 AI 비서도 받는 사람으로 (대표 지시 2026-11-16 '여기에도 비서를 넣어줘') — 맡기면 비서 대화방에 업무 내용을 넘겨 바로 처리
  const [assistant, setAssistant] = useState<{ agent_id: string; room_id: string } | null>(null)
  useEffect(() => {
    let live = true
    api.openMyAssistant().then(a => live && setAssistant(a)).catch(() => undefined)
    return () => {
      live = false
    }
  }, [api])
  const assistantName = assistant ? profiles.find(p => p.id === assistant.agent_id)?.name ?? `${me.name} 비서` : ''
  const handToAssistant = async (saved: Task) => {
    if (!assistant || saved.assignee_id !== assistant.agent_id) return
    if (task && task.assignee_id === assistant.agent_id) return // 이미 비서 일이었으면 다시 보내지 않음
    const proj = projects.find(p => p.id === saved.project_id)
    const lines = [
      `[업무 맡김] ${saved.title}`,
      proj ? `프로젝트: ${proj.code ? proj.code + ' ' : ''}${proj.name}` : '',
      saved.start_date || saved.due_date ? `기간: ${saved.start_date ?? '-'} ~ ${saved.due_date ?? '-'}` : '',
      saved.memo ? `메모: ${saved.memo}` : '',
      `할 일 번호: ${saved.id}`,
      '이 업무를 처리하고 결과를 여기에 알려 주세요. 끝나면 이 할 일을 완료로 바꿔 주세요. 제가 해야 할 부분이 있으면 무엇이 필요한지 정리해 주세요.',
    ].filter(Boolean)
    try {
      await api.sendMessage(assistant.room_id, lines.join('\n'))
    } catch {
      /* 할 일은 저장됨 · 대화방 전달만 실패 */
    }
  }
  const save = async () => {
    if (bad) return
    const draft = {
      ...(task ? { id: task.id } : {}),
      ...(!task && presetRef ? { origin_ref: presetRef } : {}),
      title: f.title.trim(),
      assignee_id: f.assignee_id,
      project_id: f.project_id || null,
      phase: f.phase.trim() || null,
      start_date: f.start_date || null,
      due_date: f.due_date || null,
      status: f.status,
      memo: f.memo.trim() || null,
    }
    const toAssistant = !!assistant && f.assignee_id === assistant.agent_id
    const who = toAssistant ? assistantName : profiles.find(p => p.id === f.assignee_id)?.name ?? ''
    const msg = toAssistant ? `${who}에게 맡겼습니다. 비서 대화방에서 처리 결과를 알려 드려요.` : task ? '업무를 고쳤습니다.' : `${who}님에게 업무를 지시했습니다. 일정표와 할 일 목록에 들어갔어요.`
    const withFollow = f.status === '완료' && follow.on && !!follow.title.trim() && !!follow.assignee_id
    const done = await run(async () => {
      handToAssistant(await api.saveTask(draft))
      if (withFollow)
        await api.saveTask({
          title: follow.title.trim(),
          assignee_id: follow.assignee_id,
          project_id: f.project_id || null,
          phase: f.phase.trim() || null,
          start_date: todayKey(),
          due_date: follow.due_date || null,
          status: '할 일',
          memo: `후속 업무 · 앞선 일: ${f.title.trim()}`,
        })
    }, withFollow ? `${msg} 후속 업무 '${follow.title.trim()}'도 만들었습니다.` : msg)
    if (done) onClose()
  }
  const gLink = googleEventLink(
    { title: f.title.trim() || '업무', start_date: f.start_date || null, due_date: f.due_date || null, memo: f.memo.trim() || null },
    [projects.find(p => p.id === f.project_id)?.name, profiles.find(p => p.id === f.assignee_id)?.name && `담당: ${profiles.find(p => p.id === f.assignee_id)?.name}`].filter(Boolean).join(' · '),
  )
  const remove = async () => {
    if (task && (await ask(`'${task.title}' 업무를 삭제할까요?`)) && (await run(() => api.deleteTask(task.id), '삭제했습니다.'))) onClose()
  }
  return (
    <Modal
      title={task ? '업무 고치기' : '업무 지시'}
      onClose={onClose}
      actions={
        <>
          {task && (
            <Button kind="ghost" onClick={remove} disabled={busy} className="del-btn" style={{ marginRight: 'auto' }}>
              삭제
            </Button>
          )}
          {gLink && (
            <a className="btn btn-outline" href={gLink} target="_blank" rel="noreferrer" title="이 업무를 내 구글 캘린더에 일정으로 넣기">
              구글 캘린더에 추가
            </a>
          )}
          <Button kind="ghost" onClick={onClose}>
            취소
          </Button>
          <Button onClick={save} disabled={busy || bad}>
            {task ? '저장' : '지시하기'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <div className="label full" role="group" aria-label="받는 사람">
          <span>받는 사람</span>
          <div className="chips">
            {people.map(p => {
              const open = tasks.filter(t => t.assignee_id === p.id && t.status !== '완료').length
              return (
                <Chip key={p.id} active={f.assignee_id === p.id} onClick={() => setF({ ...f, assignee_id: p.id })}>
                  {p.name}
                  {p.id === me.id ? ' (나)' : ''}
                  <span className={`chip-count${open > 15 ? ' over' : ''}`} title="남은 할 일">
                    {open}
                  </span>
                </Chip>
              )
            })}
            {assistant && (
              <Chip key={assistant.agent_id} active={f.assignee_id === assistant.agent_id} onClick={() => setF({ ...f, assignee_id: assistant.agent_id })} className="chip-ai" title="나만 보는 AI 비서에게 맡기기 · 비서 대화방으로 업무 내용이 넘어가 바로 처리합니다">
                <Bot size={13} aria-hidden="true" />
                {assistantName}
                <span className="chip-count" title="남은 할 일">
                  {tasks.filter(t => t.assignee_id === assistant.agent_id && t.status !== '완료').length}
                </span>
              </Chip>
            )}
          </div>
        </div>
        <Field label="업무" className="full">
          <input className="input" autoFocus value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="예) 평면 프로그램 개발" maxLength={200} />
        </Field>
        <Field label="프로젝트">
          <select className="select" value={f.project_id} onChange={e => setF({ ...f, project_id: e.target.value })}>
            <option value="">없음</option>
            <ProjectOptions projects={taskProjects(projects, f.project_id)} />
          </select>
        </Field>
        <Field label="단계 (일정표 묶음)">
          <input className="input" list="task-phases" value={f.phase} onChange={e => setF({ ...f, phase: e.target.value })} placeholder="예) 디자인 기획" maxLength={40} />
          <datalist id="task-phases">
            {phases.map(p => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </Field>
        {/* 업무 지시일 (대표 지시 2026-11-25) — 만든 날 · 지시한 사람, 새 업무는 오늘 */}
        <div className="label full task-ordered" aria-label="업무 지시일">
          <span>업무 지시일</span>
          <span className="t-body">{task ? `${shortDate(toDateKey(task.created_at))} ${weekday(toDateKey(task.created_at))} · ${profiles.find(p => p.id === task.created_by)?.name ?? '지시한 사람 모름'} 지시` : `${shortDate(todayKey())} ${weekday(todayKey())} (오늘 · 저장하면 기록)`}</span>
        </div>
        <Field label="시작일">
          <input className="input" type="date" value={f.start_date} onChange={e => setF({ ...f, start_date: e.target.value })} />
        </Field>
        <Field label="마감일">
          <input className="input" type="date" value={f.due_date} min={f.start_date || undefined} onChange={e => setF({ ...f, due_date: e.target.value })} />
        </Field>
        {task && (
          <div className="label full" role="group" aria-label="상태">
            <span>상태</span>
            <div className="chips">
              {TASK_STATUSES.map(s => (
                <Chip key={s} active={f.status === s} onClick={() => setF({ ...f, status: s })}>
                  {s}
                </Chip>
              ))}
            </div>
          </div>
        )}
        {task && f.status === '완료' && (
          <div className="full task-follow" role="group" aria-label="후속 업무">
            <label className="row gap-6" style={{ alignItems: 'center' }}>
              <input type="checkbox" checked={follow.on} onChange={e => setFollow({ ...follow, on: e.target.checked })} />
              <span className="t-bodyb">후속 업무 만들기</span>
            </label>
            <span className="t-cap">완료와 함께 다음 할 일을 바로 등록합니다 (같은 프로젝트 · 단계)</span>
            {follow.on && (
              <div className="task-follow-row">
                <input className="input" autoFocus value={follow.title} maxLength={200} onChange={e => setFollow({ ...follow, title: e.target.value })} placeholder="후속 업무 (예: 회의 결과 정리해 공유)" aria-label="후속 업무 제목" />
                <select className="select" value={follow.assignee_id} onChange={e => setFollow({ ...follow, assignee_id: e.target.value })} aria-label="후속 업무 담당">
                  <option value="">담당 고르기</option>
                  {people.map(p => <option key={p.id} value={p.id}>{p.id === me.id ? `${p.name} (나)` : p.name}</option>)}
                </select>
                <input type="date" className="input" value={follow.due_date} min={todayKey()} onChange={e => setFollow({ ...follow, due_date: e.target.value })} aria-label="후속 업무 마감" />
              </div>
            )}
            {follow.on && !follow.title.trim() && <span className="t-cap t-red">후속 업무 제목을 적어 주세요.</span>}
          </div>
        )}
        <Field label="메모 (선택)" className="full">
          <ListTextarea className="textarea" value={f.memo} onValue={memo => setF(x => ({ ...x, memo }))} placeholder="1. 참고 자료 · 요청 사항" />
          <TextLinks text={f.memo} />
        </Field>
      </div>
      {f.start_date && f.due_date && f.start_date > f.due_date && <span className="t-cap t-red">시작일이 마감일보다 늦습니다.</span>}
      {!task && f.assignee_id && assigneeOpen > 15 && <span className="t-cap t-red">⚠ 이 사람은 남은 할 일이 {assigneeOpen}건입니다. 다른 사람에게 나누거나 마감을 넉넉히 잡아 주세요.</span>}
      {assistant && (
        <TaskAssistant
          roomId={assistant.room_id}
          agentId={assistant.agent_id}
          name={assistantName}
          context={[
            `[업무 상담] ${f.title.trim() || '(제목 없음)'}`,
            projects.find(p => p.id === f.project_id) ? `프로젝트: ${projects.find(p => p.id === f.project_id)!.code ?? ''} ${projects.find(p => p.id === f.project_id)!.name}`.trim() : '',
            f.start_date || f.due_date ? `기간: ${f.start_date || '-'} ~ ${f.due_date || '-'}` : '',
            `담당: ${assistant.agent_id === f.assignee_id ? assistantName : profiles.find(p => p.id === f.assignee_id)?.name ?? '-'} · 상태: ${f.status}`,
            f.memo.trim() ? `메모: ${f.memo.trim()}` : '',
            task ? `할 일 번호: ${task.id}` : '아직 저장 전인 새 업무',
            '이 업무 정보는 참고용입니다. 제가 처리를 부탁하기 전에는 할 일을 고치지 말고 답만 주세요.',
          ]
            .filter(Boolean)
            .join('\n')}
          onMemo={text => setF(prev => ({ ...prev, memo: prev.memo.trim() ? `${prev.memo.trim()}\n\n${text}` : text }))}
        />
      )}
      {!task && <span className="t-cap">받는 사람에게 알림이 가고, 그 사람의 '내 할 일'과 프로젝트 일정표에 바로 들어갑니다. 이름 옆 숫자는 남은 할 일입니다.</span>}
    </Modal>
  )
}

// ---------------------------------------------------------------------
// 업무 일정표 (주 단위 간트)
// ---------------------------------------------------------------------

export function Gantt({ projects, tasks }: { projects: Project[]; tasks: Task[] }) {
  const { profileName } = useApp()
  const { query, path, navigate } = useRouter()
  const today = todayKey()
  const active = projects.filter(p => isOpenProject(p) || p.status === 'NIC')
  const projectId = query.get('project') ?? 'all'
  const project = projects.find(p => p.id === projectId) ?? null
  const [editing, setEditing] = useState<Task | 'new' | null>(null)
  // NIC(계약 전) 프로젝트는 접어 둠 (대표 지시 2026-10-28)
  const [showNic, setShowNic] = useState(false)
  const [wrapRef, wrapW] = useWidth<HTMLDivElement>(1100, 320, true)
  // null = 오늘 근처에서 시작 · 프로젝트를 바꾸면 다시 오늘 근처로
  const [winOff, setWinOff] = useState<number | null>(null)
  useEffect(() => setWinOff(null), [projectId])
  const nicCount = active.filter(p => p.status === 'NIC').length

  // 같은 내용(제목 · 담당자가 같은 할 일)은 한 줄로 합침 (대표 지시 2026-10-31 "동일 내용 합치고")
  const items = useMemo(() => {
    if (!project) return [] as Task[]
    const m = new Map<string, Task[]>()
    for (const t of tasks) {
      if (t.project_id !== project.id || !spanOf(t)) continue
      const k = `${t.title.replace(/\s+/g, ' ').trim()}|${t.assignee_id ?? ''}`
      m.set(k, [...(m.get(k) ?? []), t])
    }
    return [...m.values()].map(list => {
      if (list.length === 1) return list[0]
      const spans = list.map(t => spanOf(t)!)
      const start = spans.map(x => x[0]).sort()[0]
      const end = spans.map(x => x[1]).sort().reverse()[0]
      const open = list.find(t => t.status !== '완료') ?? list[0]
      return { ...open, start_date: start, due_date: end, status: list.every(t => t.status === '완료') ? '완료' : open.status, title: `${open.title} (${list.length}건)` } as Task
    })
  }, [tasks, project])
  // 프로젝트를 고르면 일 단위 (대표 지시 2026-10-31 "주 단위를 일간으로") · 전체 프로젝트는 주 단위
  const daily = !!project
  const dates = project
    ? [project.start_date, project.end_date, ...items.flatMap(t => spanOf(t)!)]
    : active.flatMap(p => [p.start_date, p.end_date])
  const known = dates.filter((d): d is string => !!d).sort()
  const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / DAY)
  const first = known[0] ?? addDays(today, -14)
  const from = daily ? addDays(first < today ? first : today, -1) : mondayOf(first)
  const lastDay = [known[known.length - 1] ?? addDays(today, 56), today].sort().reverse()[0]
  const total = daily ? Math.min(150, Math.max(14, daysBetween(from, lastDay) + 2)) : Math.min(60, Math.max(8, weeksBetween(from, mondayOf(lastDay)) + 1))
  const allCols = Array.from({ length: total }, (_, i) => addDays(from, daily ? i : i * 7))
  const todayAll = daily ? daysBetween(from, today) : weeksBetween(from, mondayOf(today))
  // 옆으로 미는 스크롤 금지(2026-12-11) — 칸 폭에 들어가는 만큼만 보이고 '이전 · 오늘 · 다음'으로 옮김
  const labelW = wrapW < 600 ? 120 : 200
  const fit = Math.max(7, Math.floor((wrapW - labelW - 2) / (daily ? 28 : 36)))
  const weeks = Math.min(total, fit)
  const maxOff = total - weeks
  const autoOff = Math.max(0, Math.min(maxOff, todayAll - (daily ? 2 : 1)))
  const off = Math.max(0, Math.min(maxOff, winOff ?? autoOff))
  const cols = allCols.slice(off, off + weeks)
  const todayCol = todayAll - off
  const months: { label: string; span: number }[] = []
  for (const c of cols) {
    const label = `${Number(c.slice(5, 7))}월`
    if (months.length && months[months.length - 1].label === label) months[months.length - 1].span++
    else months.push({ label, span: 1 })
  }
  const colAll = (d: string) => (daily ? daysBetween(from, d) : weeksBetween(from, mondayOf(d)))
  const colOf = (d: string) => Math.max(0, Math.min(weeks - 1, colAll(d) - off))
  /** 막대가 지금 보이는 구간에 걸치는지 */
  const inView = (s: string, e: string) => colAll(e) >= off && colAll(s) < off + weeks
  const grid = { gridTemplateColumns: `${labelW}px repeat(${weeks}, minmax(0, 1fr))` }
  const move = (n: number) => setWinOff(Math.max(0, Math.min(maxOff, off + n)))

  const groups = useMemo(() => {
    const m = new Map<string, Task[]>()
    for (const t of items) m.set(t.phase || '기타', [...(m.get(t.phase || '기타') ?? []), t])
    for (const list of m.values()) list.sort((a, b) => spanOf(a)![0].localeCompare(spanOf(b)![0]))
    return [...m.entries()].sort(([a], [b]) => (PHASE_ORDER.indexOf(a) + 1 || 99) - (PHASE_ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b))
  }, [items])
  const unscheduled = project ? tasks.filter(t => t.project_id === project.id && !spanOf(t)) : []

  const cells = (row: number) => (
    <>
      {cols.map((c, i) => (
        <span key={c} className={`g-cell ${i === todayCol ? 'today' : ''}${daily && (weekday(c) === '토' || weekday(c) === '일') ? ' wkend' : ''}`} style={{ gridRow: row, gridColumn: i + 2 }} />
      ))}
    </>
  )
  let row = 2
  return (
    <div className="col gap-10">
      <div className="row wrap">
        {/* 프로젝트 고르기: 칩이 너무 많아 풀다운으로 (대표 지시 2026-10-28) */}
        <select
          className="select gantt-pick"
          value={project ? project.id : 'all'}
          onChange={e => navigate(withQuery(path, query, { project: e.target.value === 'all' ? null : e.target.value }), { replace: true })}
          aria-label="프로젝트 고르기"
        >
          <option value="all">전체 프로젝트 ({active.length})</option>
          {/* ProjectOptions 가 이미 '구분 · 상태'로 묶음 (optgroup 안에 optgroup 을 넣으면 잘못된 목록) */}
          <ProjectOptions projects={active.filter(p => (['진행', '제안 · 견적', '문의', 'NIC'] as string[]).includes(p.status))} />
          {project && !active.some(p => p.id === project.id) && <option value={project.id}>{project.name}</option>}
        </select>
        <span className="grow" />
        <Button onClick={() => setEditing('new')}>
          업무 지시
        </Button>
      </div>
      {project && (
        <div className="row wrap t-cap">
          <Link to={`/projects?id=${project.id}`} className="t-bodyb">
            {project.name}
          </Link>
          <span>
            {project.start_date || project.end_date ? `${periodLabel(project.start_date, project.end_date)} · ` : ''}담당 {profileName(project.owner_id)}
          </span>
        </div>
      )}
      {maxOff > 0 && (
        <div className="row wrap gantt-nav">
          <Button kind="ghost" size="sm" onClick={() => move(-Math.max(1, weeks - 2))} disabled={off === 0} aria-label="이전 기간">
            <ChevronLeft size={16} aria-hidden="true" /> 이전
          </Button>
          <Button kind="ghost" size="sm" onClick={() => setWinOff(null)} disabled={off === autoOff}>
            오늘
          </Button>
          <Button kind="ghost" size="sm" onClick={() => move(Math.max(1, weeks - 2))} disabled={off === maxOff} aria-label="다음 기간">
            다음 <ChevronRight size={16} aria-hidden="true" />
          </Button>
          <span className="t-cap">
            {shortDate(cols[0])} ~ {shortDate(addDays(cols[cols.length - 1], daily ? 0 : 6))} · 전체 {shortDate(allCols[0])} ~ {shortDate(addDays(allCols[total - 1], daily ? 0 : 6))}
          </span>
        </div>
      )}
      <div className="gantt-wrap" ref={wrapRef}>
        <div className="gantt" style={grid} role="table" aria-label="업무 일정표">
          <span className="g-head g-label" style={{ gridRow: '1 / span 2', gridColumn: 1 }}>
            {project ? '업무 상세' : '프로젝트'}
          </span>
          {months.reduce<{ el: JSX.Element[]; at: number }>(
            (acc, m) => {
              acc.el.push(
                <span key={`m${acc.at}`} className="g-head g-month" style={{ gridRow: 1, gridColumn: `${acc.at + 2} / span ${m.span}` }}>
                  {m.label}
                </span>,
              )
              acc.at += m.span
              return acc
            },
            { el: [], at: 0 },
          ).el}
          {cols.map((c, i) => (
            <span key={c} className={`g-head g-week ${i === todayCol ? 'today' : ''}${daily && weekday(c) === '일' ? ' t-red' : ''}`} style={{ gridRow: 2, gridColumn: i + 2 }} title={daily ? `${shortDate(c)} (${weekday(c)})` : `${shortDate(c)} 주`}>
              {daily ? (
                <>
                  {Number(c.slice(8, 10))}
                  <small className="g-wd">{weekday(c)}</small>
                </>
              ) : (
                `${i + off + 1}주`
              )}
            </span>
          ))}
          {project
            ? groups.map(([phase, list]) => {
                const head = ++row
                return (
                  <div key={phase} style={{ display: 'contents' }}>
                    <span className="g-phase" style={{ gridRow: head, gridColumn: `1 / span ${weeks + 1}` }}>
                      {phase}
                    </span>
                    {list.map(t => {
                      const r = ++row
                      const [s, e] = spanOf(t)!
                      const late = t.status !== '완료' && !!t.due_date && t.due_date < today
                      return (
                        <div key={t.id} style={{ display: 'contents' }}>
                          <button type="button" className="g-label g-task" style={{ gridRow: r, gridColumn: 1 }} onClick={() => setEditing(tasks.find(x => x.id === t.id) ?? t)} title="눌러서 고치기">
                            <span className="truncate">{t.title}</span>
                            <span className="t-cap">{profileName(t.assignee_id)}</span>
                          </button>
                          {cells(r)}
                          {inView(s, e) && <button
                            type="button"
                            className={`g-bar s-${t.status === '완료' ? 'done' : t.status === '진행 중' ? 'doing' : 'todo'} ${late ? 'late' : ''}`}
                            style={{ gridRow: r, gridColumn: `${colOf(s) + 2} / ${colOf(e) + 3}` }}
                            onClick={() => setEditing(tasks.find(x => x.id === t.id) ?? t)}
                            title={`${t.title} · ${profileName(t.assignee_id)} · ${shortDate(s)}~${shortDate(e)} · ${late ? '지연' : t.status}`}
                          >
                            {t.title}
                          </button>}
                        </div>
                      )
                    })}
                  </div>
                )
              })
            : [
                ...active.filter(p => p.status !== 'NIC'),
                ...(nicCount ? [null] : []),
                ...(showNic ? active.filter(p => p.status === 'NIC') : []),
              ].map(p => {
                if (!p) {
                  const r = ++row
                  return (
                    <button key="nic" type="button" className="g-phase g-fold" style={{ gridRow: r, gridColumn: `1 / span ${weeks + 1}` }} onClick={() => setShowNic(v => !v)} aria-expanded={showNic}>
                      {showNic ? '▾' : '▸'} NIC 프로젝트 (계약 전) {nicCount}개 · {showNic ? '접기' : '펼치기'}
                    </button>
                  )
                }
                const r = ++row
                const s = p.start_date ?? p.end_date
                const e = p.end_date ?? p.start_date
                const ts = tasks.filter(t => t.project_id === p.id)
                const done = ts.filter(t => t.status === '완료').length
                return (
                  <div key={p.id} style={{ display: 'contents' }}>
                    <button type="button" className="g-label g-task" style={{ gridRow: r, gridColumn: 1 }} onClick={() => navigate(withQuery(path, query, { project: p.id }), { replace: true })}>
                      <span className="truncate">{p.name}</span>
                      <span className="t-cap">
                        {profileName(p.owner_id)} · 업무 {done}/{ts.length}
                      </span>
                    </button>
                    {cells(r)}
                    {s && e && inView(s, e) && (
                      <button
                        type="button"
                        className={`g-bar ${p.status === '진행' ? 's-doing' : 's-todo'}`}
                        style={{ gridRow: r, gridColumn: `${colOf(s) + 2} / ${colOf(e) + 3}` }}
                        onClick={() => navigate(withQuery(path, query, { project: p.id }), { replace: true })}
                        title={`${p.name} · ${shortDate(s)}~${shortDate(e)} · ${p.status}`}
                      >
                        {p.name}
                      </button>
                    )}
                  </div>
                )
              })}
        </div>
      </div>
      <div className="legend">
        <span>
          <i style={{ background: 'var(--cal-mine)' }} />
          완료
        </span>
        <span>
          <i style={{ background: 'var(--acid)', outline: '1px solid var(--blue)' }} />
          진행 중
        </span>
        <span>
          <i style={{ background: 'var(--blue-tint)' }} />
          할 일
        </span>
        <span>
          <i style={{ background: 'var(--white)', outline: '2px solid var(--red)' }} />
          지연
        </span>
        <span>
          <i style={{ background: 'var(--yellow)', outline: '1px solid var(--line)' }} />
          이번 주
        </span>
      </div>
      {project && groups.length === 0 && <Empty>아직 일정이 있는 업무가 없습니다. '업무 지시'로 시작일 · 마감일을 넣어 추가하세요.</Empty>}
      {unscheduled.length > 0 && (
        <span className="t-cap">
          날짜가 없는 업무 {unscheduled.length}건은 일정표에 나오지 않습니다:{' '}
          {unscheduled.map((t, i) => (
            <button key={t.id} type="button" className="name-btn t-cap" onClick={() => setEditing(tasks.find(x => x.id === t.id) ?? t)}>
              {t.title}
              {i < unscheduled.length - 1 ? ',' : ''}
            </button>
          ))}
        </span>
      )}
      {editing && <TaskAssignModal key={editing === 'new' ? 'new' : editing.id} task={editing === 'new' ? undefined : editing} projects={projects} tasks={tasks} presetProject={project?.id} onClose={() => setEditing(null)} />}
    </div>
  )
}

// ---------------------------------------------------------------------
// 월간 캘린더 (업무 기간 · 마감 · 프로젝트 시작/종료 · 휴가)
// ---------------------------------------------------------------------

const NO_CALENDAR: MyCalendar = { events: [], errors: [], accounts: 0 }

interface CalItem {
  key: string
  label: string
  tone: 'mine' | 'task' | 'late' | 'done' | 'project' | 'leave' | 'personal'
  task?: Task
  personal?: PersonalEvent
  /** 내 구글 캘린더 일정 — 나만 보임 · 누르면 고치는 창, 고칠 수 없는 것은 구글에서 열림 */
  google?: MyEvent
  to?: string
}

const isDone = (it: CalItem) => (it.task ? it.task.status === '완료' : !!it.personal?.done)

const askCompany = (title: string) => ask(`'${title}' 개인 일정을 회사 일정으로 바꿀까요?\n팀원 모두에게 제목과 메모가 보이고, 내 할 일에 들어갑니다.`)

/** 개인 일정 (대표 지시 2026-11-10 "켈린더에 개인일정 저장기능") — 나만 보임 */
export function PersonalEventModal({ ev, presetDate, onClose }: { ev?: PersonalEvent; presetDate?: string | null; onClose: () => void }) {
  const { api } = useApp()
  const { busy, run } = useAction()
  const d0 = presetDate ?? todayKey()
  const [f, setF] = useState({
    title: ev?.title ?? '',
    start_date: ev?.start_date ?? d0,
    end_date: ev?.end_date ?? d0,
    start_time: ev?.start_time?.slice(0, 5) ?? '',
    memo: ev?.memo ?? '',
  })
  const ok = f.title.trim() && f.start_date && f.end_date
  const save = async () => {
    if (!ok) return
    const end = f.end_date < f.start_date ? f.start_date : f.end_date
    if (await run(() => api.savePersonalEvent({ ...(ev ? { id: ev.id } : {}), title: f.title.trim(), start_date: f.start_date, end_date: end, start_time: f.start_time || null, memo: f.memo.trim() || null }), '개인 일정을 저장했습니다.')) onClose()
  }
  const del = async () => {
    if (!ev || !(await ask(`'${ev.title}' 개인 일정을 지울까요?`))) return
    if (await run(() => api.deletePersonalEvent(ev.id), '개인 일정을 지웠습니다.')) onClose()
  }
  const toCompany = async () => {
    if (!ev || !(await askCompany(ev.title))) return
    if (await run(() => api.personalToTask(ev.id), '회사 일정으로 바꿨습니다. 내 할 일에 있습니다.')) onClose()
  }
  // 고치던 것이 있으면 저장한 뒤에만 옮김 (저장 안 한 글이 빠진 채 옮겨지지 않게)
  const dirty = !!ev && (f.title.trim() !== ev.title || f.start_date !== ev.start_date || f.end_date !== ev.end_date || f.start_time !== (ev.start_time?.slice(0, 5) ?? '') || f.memo.trim() !== (ev.memo ?? ''))
  return (
    <Modal title={ev ? '개인 일정 고치기' : '새 개인 일정'} onClose={onClose}>
      <div className="col gap-10">
        <span className="t-cap">🔒 개인 일정은 나만 볼 수 있습니다. 팀원 · 관리자 달력에는 나오지 않습니다. '구글 캘린더 연동'을 켜 두면 내 구글 캘린더에 자동으로 들어갑니다 (구글이 몇 시간마다 다시 읽음).</span>
        <Field label="제목">
          <input className="input" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} maxLength={200} autoFocus placeholder="예: 병원 · 은행 · 개인 약속" />
        </Field>
        <div className="form-grid">
          <Field label="시작일">
            <input className="input" type="date" value={f.start_date} onChange={e => setF({ ...f, start_date: e.target.value, end_date: f.end_date < e.target.value ? e.target.value : f.end_date })} />
          </Field>
          <Field label="종료일">
            <input className="input" type="date" value={f.end_date} min={f.start_date} onChange={e => setF({ ...f, end_date: e.target.value })} />
          </Field>
          <Field label="시간 (선택)">
            <input className="input" type="time" value={f.start_time} onChange={e => setF({ ...f, start_time: e.target.value })} />
          </Field>
        </div>
        <Field label="메모 (선택)">
          <ListTextarea className="input" rows={3} value={f.memo} onValue={memo => setF(x => ({ ...x, memo }))} />
        </Field>
        {ev && (
          <div className="row wrap">
            <Button kind="outline" size="sm" disabled={busy || dirty} onClick={toCompany} title={dirty ? '고친 내용을 먼저 저장해 주세요' : '팀에 보이는 회사 일정(내 할 일)으로 바꾸기'}>
              회사 일정으로
            </Button>
            <a className="btn btn-outline btn-sm" target="_blank" rel="noreferrer" href={googleEventLink({ title: `${ev.start_time ? ev.start_time.slice(0, 5) + ' ' : ''}${ev.title}`, start_date: ev.start_date, due_date: ev.end_date, memo: ev.memo }) ?? '#'} title="기다리지 않고 지금 바로 구글 캘린더에 넣기">
              구글 캘린더에 바로 넣기 ↗
            </a>
          </div>
        )}
        <div className="row pf-foot" style={{ justifyContent: 'flex-end' }}>
          <Button kind="ghost" onClick={onClose}>
            취소
          </Button>
          {ev && (
            <Button kind="outline" className="pf-del" disabled={busy} onClick={del}>
              삭제
            </Button>
          )}
          <Button disabled={busy || !ok} onClick={save}>
            저장
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/** 날짜 '+' 를 누르면: 개인 일정 / 업무 · 팀 일정 고르기 */
function NewEventChooser({ day, onPersonal, onGoogle, onTask, onClose }: { day: string; onPersonal: () => void; /** 일정을 고칠 수 있는 구글 계정이 있을 때만 */ onGoogle?: () => void; onTask: () => void; onClose: () => void }) {
  return (
    <Modal title={`${shortDate(day)} (${weekday(day)}) 새 일정`} onClose={onClose}>
      <div className="col gap-8 new-ev-choose">
        <button type="button" className="choose-btn c-personal" onClick={onPersonal}>
          <b>🔒 개인 일정</b>
          <span className="t-cap">나만 보임 · 병원 · 약속 등</span>
        </button>
        {onGoogle && (
          <button type="button" className="choose-btn c-personal" onClick={onGoogle}>
            <b>🔒 구글 일정</b>
            <span className="t-cap">팀에는 안 보임 · 내 구글 캘린더에 바로 저장</span>
          </button>
        )}
        <button type="button" className="choose-btn" onClick={onTask}>
          <b>업무 · 팀 일정</b>
          <span className="t-cap">담당자 · 프로젝트를 정해 팀 달력에 올림</span>
        </button>
      </div>
    </Modal>
  )
}

/** 휴대폰 화면 폭인지 (돌리거나 창 크기가 바뀌면 다시 계산) */
function usePhone() {
  const q = '(max-width: 640px)'
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const f = () => setOn(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return on
}

// 달력 '팀 전체 | 내 업무만' (대표 지시 2026-11-18 '내 업무만 선택해서 볼 수 있게'):
// 월별 · 주간 달력이 같은 선택을 쓰고 이 브라우저에 기억함
const CAL_MINE_KEY = 'wkly-cal-mine'
function useCalMine(): [boolean, (v: boolean) => void] {
  const [mine, set] = useState(() => {
    try {
      return localStorage.getItem(CAL_MINE_KEY) === '1'
    } catch {
      return false
    }
  })
  const setMine = (v: boolean) => {
    set(v)
    try {
      localStorage.setItem(CAL_MINE_KEY, v ? '1' : '0')
    } catch {
      /* 저장 못 해도 이번 화면에서는 적용 */
    }
  }
  return [mine, setMine]
}

/** home: 개인 업무 화면 안의 달력 (2026-12-28 대표 '달력을 볼 수 있게 만들어') — 날짜를 누르면 고른 날이 되고, 그날 일정이 아래에 · 옆의 쓰는 칸도 그날로 */
export function MonthCalendar({ projects, tasks, home }: { projects: Project[]; tasks: Task[]; home?: { day: string; onDay: (day: string) => void; /** 고른 날 일정을 보일 자리 */ slot: HTMLElement | null } }) {
  const { api, me, version, profileName } = useApp()
  const today = todayKey()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [mine, setMine] = useCalMine()
  const [editing, setEditing] = useState<Task | null>(null)
  const [openDay, setOpenDay] = useState<string | null>(null)
  // 캘린더에서 바로 새 일정 (대표 지시 2026-10-20): 날짜 칸의 빈 곳 · '+' 를 누르면 그 날로 새 일정
  const [creating, setCreating] = useState<string | null>(null)
  const [gcal, setGcal] = useState(false)
  // 내 개인 계정(구글 · 네이버) 일정: 달을 바꾸거나 연결을 바꿀 때만 읽음
  const [gver, setGver] = useState(0)
  useEffect(() => {
    const on = () => setGver(v => v + 1)
    window.addEventListener(ACCOUNTS_CHANGED, on)
    return () => window.removeEventListener(ACCOUNTS_CHANGED, on)
  }, [])
  const { data: google } = useAsync(() => api.myCalendarEvents(`${month}-01`, addDays(`${addMonths(month, 1)}-01`, -1)).catch((): MyCalendar => ({ events: [], errors: [], accounts: 0 })), [month, gver, me.id], NO_CALENDAR)
  const { data: leaves } = useAsync(() => api.listLeave(), [version], [] as LeaveRecord[])
  const { data: personal } = useAsync(() => api.listPersonalEvents(), [version], [] as PersonalEvent[])
  const [taskDay, setTaskDay] = useState<string | null>(null)
  const [pEdit, setPEdit] = useState<{ ev?: PersonalEvent; day?: string } | null>(null)
  const [gEdit, setGEdit] = useState<{ ref?: EventRef; day?: string } | null>(null)
  // 휴대폰 (대표 지시 2026-11-04 "월별 일정표 가독성"): 달력은 색 점만, 고른 날 일정은 아래 목록으로 크게
  const phone = usePhone()
  const [ownPick, setOwnPick] = useState(today)
  const pick = home?.day ?? ownPick
  const setPick = home?.onDay ?? setOwnPick
  const goMonth = (m: string) => {
    setMonth(m)
    // 홈 달력: 달만 넘기고 고른 날(쓰는 날짜)은 그대로 — 모르게 1일로 바뀌어 엉뚱한 날에 적히지 않게
    if (home) return
    setPick(m === today.slice(0, 7) ? today : `${m}-01`)
  }

  const byDay = useMemo(() => {
    const m = new Map<string, CalItem[]>()
    const push = (d: string, it: CalItem) => m.set(d, [...(m.get(d) ?? []), it])
    const first = `${month}-01`
    const last = addDays(`${addMonths(month, 1)}-01`, -1)
    for (const t of tasks) {
      if (mine && t.assignee_id !== me.id) continue
      const sp = spanOf(t)
      if (!sp) continue
      const late = t.status !== '완료' && !!t.due_date && t.due_date < today
      const tone = t.status === '완료' ? 'done' : late ? 'late' : t.assignee_id === me.id ? 'mine' : 'task'
      // 기간 업무는 시작일과 마감일에, 하루 업무는 그날에
      const who = profileName(t.assignee_id)
      if (sp[0] === sp[1]) push(sp[0], { key: t.id, label: `${t.title} · ${who}`, tone, task: t })
      else {
        if (sp[0] >= first && sp[0] <= last) push(sp[0], { key: `${t.id}s`, label: `▶ ${t.title} · ${who}`, tone, task: t })
        push(sp[1], { key: `${t.id}e`, label: `■ ${t.title} 마감 · ${who}`, tone, task: t })
      }
    }
    for (const p of projects) {
      if (p.status === '보류') continue
      // 내 업무만: 내가 담당인 프로젝트의 시작 · 종료만
      if (mine && p.owner_id !== me.id) continue
      if (p.start_date) push(p.start_date, { key: `${p.id}s`, label: `${p.name} 시작`, tone: 'project', to: `/projects?id=${p.id}` })
      if (p.end_date) push(p.end_date, { key: `${p.id}e`, label: `${p.name} 종료`, tone: 'project', to: `/projects?id=${p.id}` })
    }
    for (const l of leaves) {
      if (l.status !== '승인' || (mine && l.profile_id !== me.id)) continue
      for (let d = l.start_date; d <= l.end_date; d = addDays(d, 1)) push(d, { key: `${l.id}${d}`, label: `${profileName(l.profile_id)} ${l.masked ? (l.kind === '반차' ? '반차' : '휴가') : l.kind}`, tone: 'leave', to: '/team?view=leave' })
    }
    for (const e of withoutCopies(google.events, mine ? tasks.filter(t => t.assignee_id === me.id) : tasks, personal)) {
      const label = `🔒 ${e.time ? `${e.time} ` : ''}${e.title}`
      for (let d = e.from < first ? first : e.from; d <= e.to && d <= last; d = addDays(d, 1)) {
        m.set(d, [{ key: `g${e.key}${d}`, label, tone: 'personal', google: e }, ...(m.get(d) ?? [])])
      }
    }
    // 개인 일정은 맨 앞에 (나만 보임)
    for (const e of personal) {
      if (e.end_date < first || e.start_date > last) continue
      const label = `🔒 ${e.start_time ? e.start_time.slice(0, 5) + ' ' : ''}${e.title}`
      for (let d = e.start_date < first ? first : e.start_date; d <= e.end_date && d <= last; d = addDays(d, 1)) {
        const it: CalItem = { key: `pe${e.id}${d}`, label: e.done ? `✓ ${label}` : label, tone: 'personal', personal: e }
        m.set(d, [it, ...(m.get(d) ?? [])])
      }
    }
    // 진행 중은 맨 위, 끝난 것은 그날 목록의 아래로 (2026-12-28 대표 '완료된 목록은 아래로 이동')
    for (const [d, list] of m) m.set(d, [...list.filter(it => it.task?.status === '진행 중'), ...list.filter(it => !isDone(it) && it.task?.status !== '진행 중'), ...list.filter(isDone)])
    return m
  }, [tasks, projects, leaves, personal, google, mine, me.id, month, today, profileName])

  // 달력 한 칸에 보이는 일정 수 (대표 지시 2026-11-16 '더 크게 · 화면을 넘어가지 않게'):
  // 창 높이와 그 달의 주 수에 맞춰 2~5건 — 달력 전체가 한 화면에 들어오게
  const weeks = Math.ceil(monthGrid(month).length / 7)
  const [winH, setWinH] = useState(() => window.innerHeight)
  useEffect(() => {
    const on = () => setWinH(window.innerHeight)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  const CELL_MAX = home ? 3 : Math.max(2, Math.min(5, Math.floor(((winH - 250) / weeks - 58) / 26)))
  const item = (it: CalItem) =>
    it.personal ? (
      <button key={it.key} type="button" className={`cal-item c-personal${it.personal.done ? ' p-done' : ''}`} onClick={() => setPEdit({ ev: it.personal })} title={`${it.label}${it.personal.memo ? `\n${it.personal.memo}` : ''}`}>
        {it.label}
      </button>
    ) : it.google?.ref ? (
      <button key={it.key} type="button" className="cal-item c-personal" onClick={() => setGEdit({ ref: it.google!.ref })} title={[it.label, it.google.place, `내 구글 일정 · ${it.google.account}`].filter(Boolean).join('\n')}>
        {it.label}
      </button>
    ) : it.google ? (
      <a key={it.key} className="cal-item c-personal" href={it.google.link ?? 'https://calendar.google.com/calendar/r'} target="_blank" rel="noreferrer" title={[it.label, it.google.place, `내 일정 · ${it.google.account}`].filter(Boolean).join('\n')}>
        {it.label}
      </a>
    ) : it.task ? (
      <button key={it.key} type="button" className={`cal-item c-${it.tone}${it.task.status === '진행 중' ? ' is-doing' : ''}`} onClick={() => setEditing(it.task!)} title={it.label}>
        {it.label}
      </button>
    ) : (
      <Link key={it.key} to={it.to ?? '#'} className={`cal-item c-${it.tone}`} title={it.label}>
        {it.label}
      </Link>
    )
  // 그날 일정 목록 (날짜 칸 '+N건 더' · 휴대폰): 완료 체크 · 개인 일정으로 바꾸기 (대표 지시 2026-11-10)
  const { run: runRow } = useAction()
  const toggleDone = (it: CalItem) => {
    if (it.task) {
      const t = it.task
      return runRow(() => api.saveTask({ id: t.id, status: t.status === '완료' ? '할 일' : '완료' }), t.status === '완료' ? '다시 할 일로 돌렸습니다.' : '완료했습니다.')
    }
    if (it.personal) {
      const e = it.personal
      return runRow(() => api.savePersonalEvent({ id: e.id, title: e.title, start_date: e.start_date, end_date: e.end_date, done: !e.done }), e.done ? '다시 진행으로 돌렸습니다.' : '완료했습니다.')
    }
  }
  const toPersonal = async (t: Task) => {
    if (!(await ask(`'${t.title}' 업무를 개인 일정(나만 보임)으로 바꿀까요?\n팀 업무 목록 · 달력 · 업무 일지에서는 빠집니다.`))) return
    await runRow(() => api.taskToPersonal(t.id), '개인 일정으로 바꿨습니다.')
  }
  const toCompany = async (e: PersonalEvent) => {
    if (await askCompany(e.title)) await runRow(() => api.personalToTask(e.id), '회사 일정으로 바꿨습니다. 내 할 일에 있습니다.')
  }
  const row = (it: CalItem) => {
    const done = isDone(it)
    const can = !!(it.task || it.personal)
    return (
      <div key={it.key} className="cal-row">
        {can && (
          <input type="checkbox" className="cal-row-check" checked={done} onChange={() => toggleDone(it)} aria-label={done ? '완료 취소' : '완료'} title={done ? '완료 취소' : '완료'} />
        )}
        <div className="grow cal-row-main">{item(it)}</div>
        {it.task && it.task.assignee_id === me.id && (
          <button type="button" className="cal-row-btn" onClick={() => toPersonal(it.task!)} title="나만 보는 개인 일정으로 바꾸기">
            🔒 개인으로
          </button>
        )}
        {it.personal && (
          <button type="button" className="cal-row-btn" onClick={() => toCompany(it.personal!)} title="팀에 보이는 회사 일정(내 할 일)으로 바꾸기">
            회사 일정으로
          </button>
        )}
      </div>
    )
  }
  // 고른 날 일정: 휴대폰 달력은 바로 아래, 개인 업무 화면은 정해 준 자리(home.slot)에
  const agenda = pick.slice(0, 7) === month && (
      <div className="m-agenda" aria-live="polite">
        <div className="m-agenda-h">
          <b>
            {shortDate(pick)} ({weekday(pick)}){pick === today ? ' · 오늘' : ''}
          </b>
          <span className="t-cap">일정 {(byDay.get(pick) ?? []).length}건</span>
          <span className="grow" />
          <Button kind="outline" size="sm" onClick={() => setCreating(pick)}>
            <Plus size={13} /> 새 일정
          </Button>
        </div>
        {(byDay.get(pick) ?? []).length ? (
          <div className="m-agenda-list">{(byDay.get(pick) ?? []).map(row)}</div>
        ) : (
          <span className="t-cap m-agenda-empty">이 날은 일정이 없습니다.</span>
        )}
      </div>
  )
  return (
    <div className="col gap-10">
      {home && <MyAccounts line seen={google} />}
      <div className="row wrap">
        <button type="button" className="icon-btn" onClick={() => goMonth(addMonths(month, -1))} aria-label="이전 달">
          <ChevronLeft size={16} />
        </button>
        <span className="t-title">
          {month.slice(0, 4)}년 {Number(month.slice(5))}월
        </span>
        <button type="button" className="icon-btn" onClick={() => goMonth(addMonths(month, 1))} aria-label="다음 달">
          <ChevronRight size={16} />
        </button>
        {(month !== today.slice(0, 7) || (home && pick !== today)) && (
          <Button kind="ghost" size="sm" onClick={() => { goMonth(today.slice(0, 7)); if (home) setPick(today) }}>
            오늘
          </Button>
        )}
        <span className="grow" />
        <Button kind="outline" size="sm" onClick={() => setPEdit({ day: phone || home ? pick : today })} title="나만 보이는 개인 일정 저장">
          <Plus size={13} /> 개인 일정
        </Button>
        <Button kind="outline" size="sm" onClick={() => setGcal(true)} title={home ? '인트라넷 일정을 구글 · 아이폰 캘린더에 넣기' : '내 개인 일정 보기 · 인트라넷 일정을 구글 · 휴대폰 캘린더에 넣기'}>
          {home ? '내보내기' : '구글 캘린더 연동'}
        </Button>
        <div className="chips">
          <Chip active={!mine} onClick={() => setMine(false)}>
            팀 전체
          </Chip>
          <Chip active={mine} onClick={() => setMine(true)}>
            내 업무만
          </Chip>
        </div>
      </div>
      {google.errors.map(e => (
        <span key={e.account} className="t-cap t-red">{e.account}: {e.error}</span>
      ))}
      <div className="bigcal">
        {['일', '월', '화', '수', '목', '금', '토'].map(d => (
          <span key={d} className="dow">
            {d}
          </span>
        ))}
        {monthGrid(month).map((d, i) => {
          if (!d) return <span key={`e${i}`} className="day empty" />
          const list = byDay.get(d) ?? []
          const dow = i % 7
          const wk = dow === 0 ? ' sun' : dow === 6 ? ' sat' : ''
          if (phone)
            return (
              <button
                key={d}
                type="button"
                className={`day m-day${wk}${d === today ? ' today' : ''}${d === pick ? ' picked' : ''}`}
                onClick={() => setPick(d)}
                aria-label={`${shortDate(d)} 일정 ${list.length}건`}
                aria-pressed={d === pick}
              >
                <span className="n">{Number(d.slice(8))}</span>
                {list.length > 0 && (
                  <span className="m-dots" aria-hidden="true">
                    {list.slice(0, 3).map(it => (
                      <i key={it.key} className={`c-${it.tone}`} />
                    ))}
                    {list.length > 3 && <b>+{list.length - 3}</b>}
                  </span>
                )}
              </button>
            )
          return (
            <div
              key={d}
              className={`day ${home ? 'can-pick' : 'can-add'}${wk} ${d === today ? 'today' : ''}${home && d === pick ? ' picked' : ''}`}
              onClick={e => e.target === e.currentTarget && (home ? setPick(d) : setCreating(d))}
              title={home ? '누르면 이 날의 일정과 일지' : '빈 곳을 누르면 이 날 새 일정'}
            >
              <span className="n">
                {home ? (
                  <button type="button" className="day-pick" onClick={() => setPick(d)} aria-pressed={d === pick} aria-label={`${shortDate(d)} 고르기 · 일정 ${list.length}건`}>
                    {Number(d.slice(8))}
                  </button>
                ) : (
                  Number(d.slice(8))
                )}
                {d === today && <Badge tone="yellow">오늘</Badge>}
                <button type="button" className="day-add" onClick={() => setCreating(d)} aria-label={`${shortDate(d)} 새 일정`} title="이 날 새 일정">
                  <Plus size={12} />
                </button>
              </span>
              {list.slice(0, CELL_MAX).map(item)}
              {list.length > CELL_MAX && (
                <button type="button" className="more" onClick={() => (home ? setPick(d) : setOpenDay(d))}>
                  +{list.length - CELL_MAX}건 더
                </button>
              )}
            </div>
          )
        })}
      </div>
      {home ? home.slot && createPortal(agenda, home.slot) : phone && agenda}
      {!home && <div className="legend">
        <span>
          <i style={{ background: 'var(--cal-mine)' }} />
          내 업무
        </span>
        <span>
          <i style={{ background: 'var(--blue-tint)' }} />
          팀 업무 (▶ 시작 · ■ 마감)
        </span>
        <span>
          <i style={{ background: 'var(--red)' }} />
          지연
        </span>
        <span>
          <i style={{ background: 'var(--paper)', outline: '1px solid var(--line)' }} />
          완료
        </span>
        <span>
          <i style={{ background: 'var(--green)' }} />
          프로젝트 시작 · 종료
        </span>
        <span>
          <i style={{ background: 'var(--pink)' }} />
          휴가
        </span>
        <span>
          <i className="lg-personal" />
          🔒 개인 일정 (나만 보임)
        </span>
      </div>}
      {openDay && (
        <Modal title={`${shortDate(openDay)} (${weekday(openDay)}) 일정`} onClose={() => setOpenDay(null)}>
          <div className="col gap-6">
            {(byDay.get(openDay) ?? []).map(row)}
            <Button
              kind="outline"
              size="sm"
              onClick={() => {
                setCreating(openDay)
                setOpenDay(null)
              }}
            >
              <Plus size={13} /> 이 날 새 일정
            </Button>
          </div>
        </Modal>
      )}
      {creating && (
        <NewEventChooser
          day={creating}
          onClose={() => setCreating(null)}
          onPersonal={() => {
            setPEdit({ day: creating })
            setCreating(null)
          }}
          onGoogle={google.writable ? () => {
            setGEdit({ day: creating })
            setCreating(null)
          } : undefined}
          onTask={() => {
            setTaskDay(creating)
            setCreating(null)
          }}
        />
      )}
      {taskDay && <TaskAssignModal key={`new-${taskDay}`} projects={projects} tasks={tasks} presetDate={taskDay} presetAssignee={me.id} onClose={() => setTaskDay(null)} />}
      {pEdit && <PersonalEventModal key={pEdit.ev?.id ?? `new-${pEdit.day}`} ev={pEdit.ev} presetDate={pEdit.day} onClose={() => setPEdit(null)} />}
      {gEdit && <GoogleEventModal key={gEdit.ref?.event ?? `new-${gEdit.day}`} target={gEdit.ref} day={gEdit.day} onDone={() => setGver(v => v + 1)} onClose={() => setGEdit(null)} />}
      {editing && <TaskAssignModal key={editing.id} task={editing} projects={projects} tasks={tasks} onClose={() => setEditing(null)} />}
      {gcal && <GoogleCalendarModal onClose={() => setGcal(false)} />}
    </div>
  )
}

// ---------------------------------------------------------------------
// 내가 지시한 업무 (받은 사람 · 진행 상태)
// ---------------------------------------------------------------------

export function SentTasks({ projects, tasks }: { projects: Project[]; tasks: Task[] }) {
  const { me, profileName } = useApp()
  const today = todayKey()
  const [editing, setEditing] = useState<Task | null>(null)
  const sent = tasks.filter(t => t.created_by === me.id && t.assignee_id && t.assignee_id !== me.id && t.status !== '완료').sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9'))
  if (!sent.length) return null
  return (
    <div className="col gap-2">
      <div className="section-h">
        <span className="t-bodyb">내가 지시한 업무</span>
        <Badge tone="blue">{sent.length}</Badge>
      </div>
      {sent.map(t => {
        const late = !!t.due_date && t.due_date < today
        return (
          <button key={t.id} type="button" className="item-row" style={{ textAlign: 'left', width: '100%', background: 'none', border: 0, cursor: 'pointer' }} onClick={() => setEditing(tasks.find(x => x.id === t.id) ?? t)}>
            <span className="col gap-2 grow">
              <span className="t-smallb truncate">{t.title}</span>
              <span className="t-cap truncate">
                {profileName(t.assignee_id)}
                {t.project_id ? ` · ${projects.find(p => p.id === t.project_id)?.name ?? ''}` : ''}
                {t.phase ? ` · ${t.phase}` : ''}
              </span>
            </span>
            {t.due_date && <span className={`t-meta ${late ? 't-red' : ''}`}>{shortDate(t.due_date)}</span>}
            <StatusBadge status={late ? '지연' : t.status} />
          </button>
        )
      })}
      {editing && <TaskAssignModal key={editing.id} task={editing} projects={projects} tasks={tasks} onClose={() => setEditing(null)} />}
    </div>
  )
}

// ---------------------------------------------------------------------
// 주간 상세 (왼쪽 달력에서 날짜를 누르면 그 주)
// ---------------------------------------------------------------------

const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' }) : null)

export function WeekView({ projects, tasks }: { projects: Project[]; tasks: Task[] }) {
  const { api, me, version, profileName } = useApp()
  const { query, path, navigate } = useRouter()
  const today = todayKey()
  const picked = query.get('date') ?? today
  const from = mondayOf(picked)
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i))
  const to = days[6]
  const [mine, setMine] = useCalMine()
  const [allSpans, setAllSpans] = useState(false)
  const [editing, setEditing] = useState<Task | null>(null)
  const [creating, setCreating] = useState<string | null>(null)
  const { data: leaves } = useAsync(() => api.listLeave(), [version], [] as LeaveRecord[])
  const go = (d: string) => navigate(withQuery(path, query, { date: d }), { replace: true })
  const projectName = (id: string | null) => projects.find(p => p.id === id)?.name ?? null

  const view = useMemo(() => {
    // 하루 업무는 그날 칸에, 여러 날 업무는 위쪽 기간 막대로 한 번만
    const byDay = new Map<string, { tasks: Task[]; ranged: Task[]; events: { key: string; label: string; tone: string; to: string }[] }>()
    for (const d of days) byDay.set(d, { tasks: [], ranged: [], events: [] })
    const spans: { t: Task; s: number; e: number; endsHere: boolean }[] = []
    for (const t of tasks) {
      if (mine && t.assignee_id !== me.id) continue
      const sp = spanOf(t)
      if (!sp || sp[1] < from || sp[0] > to) continue
      if (sp[0] === sp[1]) {
        byDay.get(sp[0])?.tasks.push(t)
        continue
      }
      const s = Math.max(0, days.indexOf(sp[0] < from ? from : sp[0]))
      const e = days.indexOf(sp[1] > to ? to : sp[1])
      // 이번 주에 하루만 걸치는 기간 업무는 막대 대신 그날 칸에 (한 칸짜리 막대가 줄마다 빈 공간을 만들던 것 정리)
      if (s === e) byDay.get(days[s])!.ranged.push(t)
      else spans.push({ t, s, e, endsHere: sp[1] <= to })
    }
    for (const p of projects) {
      if (p.status === '보류') continue
      if (mine && p.owner_id !== me.id) continue
      if (p.start_date && byDay.has(p.start_date)) byDay.get(p.start_date)!.events.push({ key: `${p.id}s`, label: `${p.name} 시작`, tone: 'project', to: `/projects?id=${p.id}` })
      if (p.end_date && byDay.has(p.end_date)) byDay.get(p.end_date)!.events.push({ key: `${p.id}e`, label: `${p.name} 종료`, tone: 'project', to: `/projects?id=${p.id}` })
    }
    for (const l of leaves) {
      if (l.status !== '승인' || (mine && l.profile_id !== me.id)) continue
      for (const d of days) if (d >= l.start_date && d <= l.end_date) byDay.get(d)!.events.push({ key: `${l.id}${d}`, label: `${profileName(l.profile_id)} ${l.masked ? (l.kind === '반차' ? '반차' : '휴가') : l.kind}`, tone: 'leave', to: '/team?view=leave' })
    }
    for (const v of byDay.values()) v.tasks.sort((a, b) => (a.remind_at ?? '9').localeCompare(b.remind_at ?? '9') || a.title.localeCompare(b.title))
    // 겹치지 않는 막대는 같은 줄에 (시작 순으로 줄 채우기)
    spans.sort((a, b) => a.s - b.s || b.e - a.e)
    const laneEnd: number[] = []
    const placed = spans.map(x => {
      let lane = laneEnd.findIndex(end => end < x.s)
      if (lane < 0) lane = laneEnd.push(-1) - 1
      laneEnd[lane] = x.e
      return { ...x, lane }
    })
    return { byDay, spans: placed, lanes: laneEnd.length }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, projects, leaves, mine, me.id, from, profileName])
  const dayCount = [...view.byDay.values()].reduce((n, v) => n + v.tasks.length, 0)
  const rangedCount = [...view.byDay.values()].reduce((n, v) => n + v.ranged.length, 0)
  const LANE_LIMIT = 5
  const lanes = allSpans ? view.lanes : Math.min(view.lanes, LANE_LIMIT)
  const spans = view.spans.filter(x => x.lane < lanes)
  const hiddenSpans = view.spans.length - spans.length
  // 줄 번호: 1 요일 머리 · 2 '기간 업무' · 3~ 막대 줄 · 그다음 더 보기 · 날짜 칸
  const moreRow = 3 + lanes
  const dayRow = moreRow + (view.lanes > LANE_LIMIT ? 1 : 0)
  const stateOf = (t: Task) => (t.status === '완료' ? 'done' : t.due_date && t.due_date < today ? 'late' : t.assignee_id === me.id ? 'mine' : '')
  const who = (t: Task) => [profileName(t.assignee_id), projectName(t.project_id)].filter(Boolean).join(' · ')

  return (
    <div className="col gap-10">
      <div className="row wrap">
        <button type="button" className="icon-btn" onClick={() => go(addDays(from, -7))} aria-label="지난주">
          <ChevronLeft size={16} />
        </button>
        <span className="t-title">
          {shortDate(from)} – {shortDate(to)}
        </span>
        <button type="button" className="icon-btn" onClick={() => go(addDays(from, 7))} aria-label="다음 주">
          <ChevronRight size={16} />
        </button>
        {mondayOf(today) !== from && (
          <Button kind="ghost" size="sm" onClick={() => go(today)}>
            이번 주
          </Button>
        )}
        <span className="t-cap">
          하루 업무 {dayCount} · 기간 업무 {view.spans.length + rangedCount}
        </span>
        <span className="grow" />
        <div className="chips">
          <Chip active={!mine} onClick={() => setMine(false)}>
            팀 전체
          </Chip>
          <Chip active={mine} onClick={() => setMine(true)}>
            내 업무만
          </Chip>
        </div>
      </div>
      <div className="wk">
        {days.map((d, i) => (
          <button key={d} type="button" className={`wk-head${d === today ? ' today' : ''}${d === picked ? ' picked' : ''}${i >= 5 ? ' weekend' : ''}`} style={{ gridColumn: i + 1, gridRow: 1 }} onClick={() => go(d)}>
            <span className={weekday(d) === '일' ? 't-red' : ''}>
              {Number(d.slice(8))}
              <small> {weekday(d)}</small>
            </span>
            {d === today && <Badge tone="yellow">오늘</Badge>}
            <span className="grow" />
            {view.byDay.get(d)!.tasks.length + view.byDay.get(d)!.ranged.length > 0 && <span className="t-meta">{view.byDay.get(d)!.tasks.length + view.byDay.get(d)!.ranged.length}</span>}
          </button>
        ))}
        {spans.length > 0 && <span className="wk-label" style={{ gridRow: 2 }}>기간 업무</span>}
        {spans.map(({ t, s, e, endsHere, lane }) => (
          <button key={t.id} type="button" className={`wk-span ${stateOf(t)}`} style={{ gridColumn: `${s + 1} / ${e + 2}`, gridRow: 3 + lane }} onClick={() => setEditing(tasks.find(x => x.id === t.id) ?? t)} title={`${t.title}\n${who(t)}\n${t.start_date ?? ''} ~ ${t.due_date ?? ''}`}>
            <b>{t.title}</b>
            <span className="t-meta">
              {profileName(t.assignee_id)}
              {endsHere && t.due_date ? ` · ~${Number(t.due_date.slice(5, 7))}/${Number(t.due_date.slice(8))}` : ' · 다음 주 계속'}
            </span>
          </button>
        ))}
        {view.lanes > LANE_LIMIT && (
          <button type="button" className="wk-more" style={{ gridRow: moreRow }} onClick={() => setAllSpans(!allSpans)}>
            {allSpans ? '기간 업무 접기' : `기간 업무 ${hiddenSpans}건 더 보기`}
          </button>
        )}
        {days.map((d, i) => {
          const v = view.byDay.get(d)!
          return (
            <div key={d} className={`wk-day${d === today ? ' today' : ''}${i >= 5 ? ' weekend' : ''}`} style={{ gridColumn: i + 1, gridRow: dayRow }}>
              <span className="wk-day-label">
                {shortDate(d)} ({weekday(d)}){d === today ? ' · 오늘' : ''}
              </span>
              {v.events.map(ev => (
                <Link key={ev.key} to={ev.to} className={`wk-event c-${ev.tone}`} title={ev.label}>
                  {ev.label}
                </Link>
              ))}
              {v.tasks.map(t => {
                const st = stateOf(t)
                const time = hhmm(t.remind_at)
                return (
                  <button key={t.id} type="button" className={`wk-task ${st}`} onClick={() => setEditing(tasks.find(x => x.id === t.id) ?? t)} title={[t.title, who(t), t.memo].filter(Boolean).join('\n')}>
                    <span className="wk-title">
                      {time && t.remind_at!.slice(0, 10) <= d && <span className="wk-time">{time}</span>}
                      {t.title}
                    </span>
                    <span className="wk-who">{who(t)}</span>
                    {st === 'done' && <span className="wk-state">✓ 완료</span>}
                    {st === 'late' && <span className="wk-state t-red">지연</span>}
                  </button>
                )
              })}
              {v.ranged.map(t => {
                const st = stateOf(t)
                return (
                  <button key={t.id} type="button" className={`wk-task ranged ${st}`} onClick={() => setEditing(tasks.find(x => x.id === t.id) ?? t)} title={[t.title, who(t), `${t.start_date ?? ''} ~ ${t.due_date ?? ''}`, t.memo].filter(Boolean).join('\n')}>
                    <span className="wk-title">{t.title}</span>
                    <span className="wk-who">
                      {who(t)} · {t.start_date ? `${Number(t.start_date.slice(5, 7))}/${Number(t.start_date.slice(8))}` : ''}~{t.due_date ? `${Number(t.due_date.slice(5, 7))}/${Number(t.due_date.slice(8))}` : ''}
                    </span>
                    {st === 'done' && <span className="wk-state">✓ 완료</span>}
                    {st === 'late' && <span className="wk-state t-red">지연</span>}
                  </button>
                )
              })}
              {v.tasks.length === 0 && v.ranged.length === 0 && v.events.length === 0 && <span className="wk-empty">–</span>}
              <button type="button" className="wk-add" onClick={() => setCreating(d)} title="이 날 새 일정">
                <Plus size={12} /> 일정
              </button>
            </div>
          )
        })}
      </div>
      <div className="legend">
        <span>
          <i style={{ background: 'var(--cal-mine)' }} />내 업무
        </span>
        <span>
          <i style={{ background: 'var(--blue-tint)' }} />팀 업무
        </span>
        <span>
          <i style={{ background: 'var(--red)' }} />지연
        </span>
        <span>
          <i style={{ background: 'var(--line)' }} />완료
        </span>
        <span className="t-cap">업무를 누르면 내용 · 메모를 보고 고칠 수 있어요</span>
      </div>
      {creating && <TaskAssignModal key={`new-${creating}`} projects={projects} tasks={tasks} presetDate={creating} presetAssignee={me.id} onClose={() => setCreating(null)} />}
      {editing && <TaskAssignModal key={editing.id} task={editing} projects={projects} tasks={tasks} onClose={() => setEditing(null)} />}
    </div>
  )
}
