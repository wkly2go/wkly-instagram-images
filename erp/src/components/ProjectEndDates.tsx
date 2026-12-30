// 프로젝트 끝나는 날 확인 (2026-12-30): 진행 중인데 종료일이 빈 프로젝트를 목록 맨 위에 모아, 있는 자료로 정한 날짜를 채워 보여 줌.
// 저장은 사람이 '확인'을 누를 때만(규칙은 lib/projectEnd.ts · AI 없음). 고칠 수 있는 사람 = 활성 팀원 모두(DB projects_update 와 같음).
import { useState } from 'react'
import { Button, SectionHead } from './ui'
import { useAction, useApp, useAsync } from '../lib/app'
import type { Api } from '../lib/api'
import { dateLabel, shortDate, todayKey } from '../lib/date'
import { endHint, needsEndDate, type EndHint } from '../lib/projectEnd'
import { Link } from '../lib/router'
import type { Project, Task } from '../lib/types'
import './ProjectEndDates.css'

type Src = Pick<Parameters<typeof endHint>[1], 'payments' | 'docs'>
const loadSrc = async (api: Api, id: string): Promise<Src> => {
  const [payments, docs] = await Promise.all([api.listPayments({ projectId: id }), api.listProjectDocuments(id).catch(() => [])])
  return { payments, docs }
}
const hintOf = (p: Project, tasks: Task[], src: Src) => endHint(p, { tasks: tasks.filter(t => t.project_id === p.id), ...src })
const why = (h: EndHint) => `${h.reason}${h.start ? ` · 시작일 ${shortDate(h.start)} 도 함께` : ''}`

/** 프로젝트 목록 맨 위: 종료일이 빈 진행 프로젝트가 있을 때만 보임 */
export function ProjectEndDates({ projects, tasks }: { projects: Project[]; tasks: Task[] }) {
  const { api, version } = useApp()
  const { busy, run } = useAction()
  const rows = projects.filter(needsEndDate).sort((a, b) => (a.code ?? '').localeCompare(b.code ?? ''))
  const ids = rows.map(p => p.id).join()
  // 결제 · 문서만 받아 두고 제안은 그릴 때 계산(할 일이 바뀌면 바로 맞음)
  const { data: src } = useAsync<Record<string, Src | null> | null>(
    async () => Object.fromEntries(await Promise.all(rows.map(async p => [p.id, await loadSrc(api, p.id).catch(() => null)] as const))),
    [api, ids, version], null,
  )
  const [typed, setTyped] = useState<Record<string, string>>({})
  // 처음 읽을 때만 감춤 — 한 줄을 저장할 때마다 사라졌다 나타나면 누르던 자리가 움직임
  if (!rows.length || !src) return null
  const hints: Record<string, EndHint | null> = Object.fromEntries(rows.map(p => [p.id, src[p.id] ? hintOf(p, tasks, src[p.id]!) : null]))

  const today = todayKey()
  const dayOf = (p: Project) => typed[p.id] ?? hints[p.id]?.end ?? ''
  const valid = (p: Project) => { const d = dayOf(p); return !!d && !(p.start_date && d < p.start_date) }
  // 열어 둔 사이 다른 사람이 이미 정했으면 덮지 않음
  const still = async (list: Project[]) => {
    const now = new Map((await api.listProjects()).map(p => [p.id, p]))
    const open = list.filter(p => { const n = now.get(p.id); return !!n && needsEndDate(n) }).map(p => now.get(p.id)!)
    if (!open.length) throw new Error('다른 사람이 이미 정했습니다. 화면을 새로고침해 주세요.')
    return open
  }
  const save = (p: Project) => {
    const end = dayOf(p), start = hints[p.id]?.start
    return api.saveProject({ id: p.id, end_date: end, ...(!p.start_date && start && start <= end ? { start_date: start } : {}) } as Partial<Project>)
  }
  const ready = rows.filter(p => hints[p.id] && valid(p))
  const saveAll = () => run(async () => { for (const p of await still(ready)) await save(p) }, '종료일을 저장했습니다.')

  return (
    <section className="section ped" aria-label="종료일 확인" data-no-fold>
      <SectionHead title="종료일 확인" count={rows.length} right={ready.length > 1 ? <Button size="sm" disabled={busy} onClick={saveAll}>한 번에 확인 {ready.length}</Button> : undefined} />
      <p className="ped-note">종료일이 있어야 마감 점검과 지연 표시가 움직입니다. 날짜가 맞으면 확인을 눌러 주세요.</p>
      <ul className="ped-list">
        {/* 제안이 있는 줄부터 */}
        {[...rows].sort((a, b) => Number(!hints[a.id]) - Number(!hints[b.id])).map(p => {
          const h = hints[p.id], day = dayOf(p)
          return (
            <li key={p.id} className="ped-row">
              <Link className="ped-name" to={`/projects?id=${p.id}`}>{p.code && <span className="ped-code">{p.code}</span>} {p.name}</Link>
              <span className="ped-why">
                {h ? why(h) : src[p.id] === null ? '결제 자료를 읽지 못했습니다 · 날짜를 정해 주세요' : '날짜를 정해 주세요'}
                {day && day < today ? ' · 지난 날짜(확인하면 마감 점검)' : ''}
              </span>
              <input className="input ped-date" type="date" aria-label={`${p.name} 종료일`} value={day} min={p.start_date ?? undefined} onChange={e => setTyped(t => ({ ...t, [p.id]: e.target.value }))} />
              <span className="ped-acts">
                <Button kind="outline" size="sm" disabled={busy} title="계속하는 일로 표시하고 다시 묻지 않습니다" onClick={() => run(async () => { await still([p]); await api.saveProject({ id: p.id, open_ended: true } as Partial<Project>) }, '계속하는 일로 표시했습니다. 프로젝트 수정에서 되돌릴 수 있습니다.')}>끝나는 날 없음</Button>
                <Button size="sm" disabled={busy || !valid(p)} onClick={() => run(async () => { for (const x of await still([p])) await save(x) }, '종료일을 저장했습니다.')}>확인</Button>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** 프로젝트 수정 창의 종료일 아래: 같은 제안을 눌러 넣음(저장은 창의 '저장') */
export function EndDateHint({ project, onPick, onReopen }: { project: Project; onPick: (h: EndHint) => void; onReopen: () => void }) {
  const { api } = useApp()
  const ask = needsEndDate(project)
  const { data: h } = useAsync<EndHint | null>(async () => {
    if (!ask) return null
    const [tasks, src] = await Promise.all([api.listTasks({ projectId: project.id }), loadSrc(api, project.id)])
    return hintOf(project, tasks, src)
  }, [api, project.id, ask], null)
  if (project.open_ended) return <div className="full ped-hint"><span>끝나는 날이 없는 일로 표시되어 있습니다.</span> <button type="button" className="link-btn" onClick={onReopen}>종료일 정하기</button></div>
  if (!h) return null
  return <div className="full ped-hint"><span>종료일 제안 <b>{dateLabel(h.end)}</b></span> <span>{why(h)}</span> <button type="button" className="link-btn" onClick={() => onPick(h)}>이 날짜 넣기</button></div>
}
