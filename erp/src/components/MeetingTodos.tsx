// 회의록의 '할 일' 줄을 할 일로 (2026-12-19 · 타사 장점 B1). 줄마다 담당 · 기한을 짐작해 채워 두고, 사람이 고친 뒤 고른 줄만 만듦.
import { useEffect, useMemo, useState } from 'react'
import { ListChecks } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import { todayKey } from '../lib/date'
import { meetingRef, meetingRefPrefix, parseMeetingTodos, type TodoLine } from '../lib/meetingTodos'
import type { Approval, Project, Task } from '../lib/types'
import { ProjectOptions, taskProjects } from './ProjectOptions'
import './MeetingTodos.css'

type Row = TodoLine & { on: boolean }

export function MeetingTodos({ a }: { a: Approval }) {
  const { api, me, profiles, version } = useApp()
  const { busy, run } = useAction()
  const people = useMemo(() => profiles.filter(p => p.active && !p.is_agent).map(p => ({ id: p.id, name: p.name })), [profiles])
  const found = useMemo(() => parseMeetingTodos(a.content, people, todayKey()), [a.content, people])
  const [rows, setRows] = useState<Row[]>([])
  useEffect(() => { setRows(found.map(f => ({ ...f, on: true }))) }, [found])
  const { data: tasks } = useAsync<Task[]>(() => (found.length ? api.listTasks().catch(() => []) : Promise.resolve([])), [api, a.id, found.length, version], [])
  const { data: projects } = useAsync<Project[]>(() => (found.length ? api.listProjects().catch(() => []) : Promise.resolve([])), [api, found.length], [])
  const [projectId, setProjectId] = useState<string>(typeof a.payload?.project_id === 'string' ? a.payload.project_id : '')
  if (!found.length) return null
  const prefix = meetingRefPrefix(a.id)
  const made = new Map(tasks.filter(t => t.origin_ref?.startsWith(prefix)).map(t => [t.origin_ref!.slice(prefix.length), t]))
  const todo = rows.filter(r => r.on && !made.has(r.key) && r.title.trim().length >= 2)
  const set = (key: string, patch: Partial<Row>) => setRows(rs => rs.map(r => (r.key === key ? { ...r, ...patch } : r)))
  const create = () => run(async () => {
    for (const r of todo) {
      await api.saveTask({
        title: r.title.trim(), assignee_id: r.assignee_id ?? me.id, due_date: r.due_date, project_id: projectId || null, status: '할 일',
        memo: `회의록 ‘${a.title}’에서 만든 할 일${r.raw !== r.title ? `\n원문: ${r.raw}` : ''}`, origin_ref: meetingRef(a.id, r.key),
      })
    }
  }, `할 일 ${todo.length}건을 만들었습니다.`)
  return (
    <section className="panel mtodo" aria-label="회의록의 할 일">
      <div className="mtodo-head">
        <b><ListChecks size={14} aria-hidden="true" /> 회의록의 할 일 {found.length}줄</b>
        <span className="t-cap">담당 · 기한은 줄에서 짐작한 값입니다. 고친 뒤 만들어 주세요{made.size ? ` · 이미 만든 것 ${made.size}건` : ''}</span>
      </div>
      <ul className="mtodo-list">
        {rows.map(r => {
          const done = made.get(r.key)
          return (
            <li key={r.key} className={done ? 'made' : ''}>
              <input type="checkbox" checked={done ? true : r.on} disabled={!!done || busy} onChange={e => set(r.key, { on: e.target.checked })} aria-label={`‘${r.title}’ 할 일로 만들기`} />
              <input className="input mtodo-title" value={done ? done.title : r.title} disabled={!!done || busy} onChange={e => set(r.key, { title: e.target.value })} aria-label="할 일 제목" title={r.raw} />
              <select className="input" value={(done ? done.assignee_id : r.assignee_id) ?? ''} disabled={!!done || busy} onChange={e => set(r.key, { assignee_id: e.target.value || null })} aria-label="담당">
                <option value="">담당 (나)</option>
                {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <input className="input" type="date" value={(done ? done.due_date : r.due_date) ?? ''} disabled={!!done || busy} onChange={e => set(r.key, { due_date: e.target.value || null })} aria-label="기한" />
              <span className="mtodo-state">{done ? '만듦' : ''}</span>
            </li>
          )
        })}
      </ul>
      <div className="mtodo-foot">
        <select className="input" value={projectId} onChange={e => setProjectId(e.target.value)} disabled={busy} aria-label="프로젝트">
          <option value="">프로젝트 자동 (제목으로 찾음)</option>
          <ProjectOptions projects={taskProjects(projects)} />
        </select>
        <button type="button" className="btn btn-blue btn-sm" disabled={busy || !todo.length} onClick={() => void create()}>{todo.length ? `${todo.length}건 할 일로 만들기` : '만들 줄이 없습니다'}</button>
      </div>
    </section>
  )
}
