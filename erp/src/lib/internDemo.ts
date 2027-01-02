// 체험 모드의 인턴 (운영과 같은 규칙 · 20270102080000_intern_access.sql)
import { ApiError } from './api'
import { todayKey } from './date'
import type { InternDesk, InternFn, InternPerson } from './intern'
import type { Profile, Project, Task } from './types'

export interface InternDemoDeps {
  me: string; intern: string; boss: string; admin: boolean
  profiles: Profile[]; projects: Project[]; tasks: Task[]
  addTask(t: { project_id: string; title: string; due_date: string | null }): void
  setTask(id: string, status: Task['status']): void
}
const state = { on: null as Set<string> | null, ask: '성수 현장 실측 자료 정리를 맡았습니다' as string | null, stopped: false, logs: [] as InternDesk['logs'] }

export function internDemo(d: InternDemoDeps, fn: InternFn, a: Record<string, unknown>): unknown {
  const open = d.projects.filter(p => p.status === '진행')
  const on = (state.on ??= new Set(open.slice(0, 1).map(p => p.id)))
  const who = d.profiles.find(p => p.id === d.intern)
  const self = d.me === d.intern && !state.stopped, boss = d.admin || d.me === d.boss
  const name = (id: string | null) => d.profiles.find(p => p.id === id)?.name ?? null
  const may = () => { if (!self || !on.has(String(a.p_project))) throw new ApiError('승인받은 프로젝트가 아닙니다.') }
  const lead = () => { if (!boss) throw new ApiError('이 인턴의 부서장만 할 수 있습니다.') }
  if (fn === 'desk') {
    if (!self || !who) return null
    return {
      me: { id: who.id, name: who.name, title: who.title }, boss: name(d.boss), ask: state.ask,
      projects: d.projects.filter(p => on.has(p.id)).map(p => ({ id: p.id, code: p.code ?? null, name: p.name, status: p.status, start: p.start_date, end: p.end_date, place: p.location })),
      tasks: d.tasks.filter(t => t.project_id && on.has(t.project_id)).map(t => ({ id: t.id, project: t.project_id!, title: t.title, status: t.status, start: t.start_date ?? null, due: t.due_date, who: name(t.assignee_id), mine: t.assignee_id === d.me || t.created_by === d.me })),
      logs: state.logs.filter(l => l.project && on.has(l.project)),
    } satisfies InternDesk
  }
  if (fn === 'list') return boss && who ? [{ id: who.id, name: who.name, title: who.title, stopped: state.stopped, dept: '인테리어', ask: state.ask, projects: [...on] } satisfies InternPerson] : []
  if (fn === 'task_add') { may(); d.addTask({ project_id: String(a.p_project), title: String(a.p_title), due_date: (a.p_due as string) || null }) }
  if (fn === 'task_set') d.setTask(String(a.p_task), a.p_status as Task['status'])
  if (fn === 'log_add') { may(); state.logs.unshift({ id: crypto.randomUUID(), day: todayKey(), content: String(a.p_content), project: String(a.p_project) }) }
  if (fn === 'ask') { if (state.ask) throw new ApiError('이미 신청했습니다. 승인을 기다려 주세요.'); state.ask = String(a.p_body) }
  if (fn === 'project_set') { lead(); if (a.p_on) { on.add(String(a.p_project)); state.ask = null } else on.delete(String(a.p_project)) }
  if (fn === 'ask_close') { lead(); state.ask = null }
  if (fn === 'stop') { lead(); state.stopped = !!a.p_stop }
  return null
}
