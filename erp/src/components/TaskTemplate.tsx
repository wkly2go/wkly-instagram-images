// 지난 프로젝트의 할 일 틀 불러오기 (2026-12-19 · 타사 장점 B2): 비슷한 프로젝트를 고르면 그 할 일을 이 프로젝트 날짜에 맞춰 보여 주고, 고른 것만 넣음.
import { useMemo, useState } from 'react'
import { useAction, useApp } from '../lib/app'
import { shortDate } from '../lib/date'
import { similarProjects, templateFrom, withoutExisting } from '../lib/taskTemplate'
import type { Project, Task } from '../lib/types'
import './MeetingTodos.css'

export function TaskTemplate({ project, projects, tasks, onClose }: { project: Project; projects: Project[]; tasks: Task[]; onClose: () => void }) {
  const { api } = useApp()
  const { busy, run } = useAction()
  const similar = useMemo(() => similarProjects(project, projects, tasks), [project, projects, tasks])
  const [srcId, setSrcId] = useState(similar[0]?.project.id ?? '')
  const src = similar.find(s => s.project.id === srcId)?.project
  const lines = useMemo(() => (src ? withoutExisting(templateFrom(src, tasks, project.start_date), tasks.filter(t => t.project_id === project.id)) : []), [src, tasks, project])
  const [off, setOff] = useState<Set<string>>(new Set())
  const picked = lines.filter(l => !off.has(l.key))
  const toggle = (k: string) => setOff(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const add = () => run(async () => {
    for (const l of picked) await api.saveTask({ project_id: project.id, title: l.title, phase: l.phase, start_date: l.start_date, due_date: l.due_date, status: '할 일', assignee_id: project.owner_id ?? null, memo: src ? `‘${src.name}’의 할 일 틀에서` : null })
    onClose()
  }, `할 일 ${picked.length}건을 넣었습니다.`)
  if (!similar.length) return <div className="panel ttpl"><span className="t-cap">할 일이 3건 넘게 적힌 지난 프로젝트가 아직 없습니다.</span> <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>닫기</button></div>
  return (
    <section className="panel ttpl" aria-label="지난 프로젝트의 할 일 틀">
      <div className="mtodo-head">
        <b>지난 프로젝트의 할 일 틀</b>
        <span className="t-cap">{project.start_date ? `날짜는 이 프로젝트 시작일(${shortDate(project.start_date)})에 맞춰 옮깁니다` : '이 프로젝트에 시작일이 없어 날짜 없이 넣습니다'} · 담당은 프로젝트 담당자</span>
      </div>
      <select className="input" value={srcId} onChange={e => { setSrcId(e.target.value); setOff(new Set()) }} disabled={busy} aria-label="가져올 프로젝트">
        {similar.map(s => <option key={s.project.id} value={s.project.id}>{s.project.code ? `${s.project.code} ` : ''}{s.project.name} · {s.project.category} · 할 일 {s.count}건</option>)}
      </select>
      {lines.length === 0 ? <span className="t-cap">이 프로젝트에 없는 할 일이 없습니다.</span> : (
        <ul className="ttpl-list">
          {lines.map(l => (
            <li key={l.key}>
              <label><input type="checkbox" checked={!off.has(l.key)} disabled={busy} onChange={() => toggle(l.key)} /> <span>{l.title}</span></label>
              <i>{[l.phase, l.due_date ? `${l.start_date && l.start_date !== l.due_date ? `${shortDate(l.start_date)} ~ ` : ''}${shortDate(l.due_date)}` : null].filter(Boolean).join(' · ')}</i>
            </li>
          ))}
        </ul>
      )}
      <div className="mtodo-foot">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={busy}>닫기</button>
        <button type="button" className="btn btn-blue btn-sm" disabled={busy || !picked.length} onClick={() => void add()}>{picked.length ? `${picked.length}건 넣기` : '넣을 것이 없습니다'}</button>
      </div>
    </section>
  )
}
