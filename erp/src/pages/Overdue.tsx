// 밀린 할 일 정리 /overdue (2026-12-19 대표 '너의 제안을 모두 실행해')
// ?scope=pay 는 받을 돈 정리 (2026-12-30 · components/RecvTidy.tsx)
// 기한이 지난 할 일을 한 화면에 모아 골라서 한 번에 날짜를 옮기거나 끝냄. 고치면 업무 일지 연동(서버 트리거)은 그대로.
import { useMemo, useState } from 'react'
import { AlarmClock, ArrowLeft, Check, Trash2 } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import { todayKey } from '../lib/date'
import { Link, useRouter } from '../lib/router'
import { ask } from '../components/Ask'
import { addDays, daysBetween, isAutoTask, isStaleTask, lateBucket, movePatch, narrowOverdue, nextMonday, overdueTasks, type OverdueOnly, type OverdueScope } from '../lib/overdue'
import { projectOptionLabel } from '../components/ProjectOptions'
import { RecvTidy } from '../components/RecvTidy'
import { COMPANIES } from '../lib/company'
import { recvGroups } from '../lib/recvTidy'
import type { Payment, Project, Task } from '../lib/types'
import './Overdue.css'

const BUCKETS = ['한 달 넘게', '1~4주', '일주일 안'] as const

export default function Overdue() {
  const { api, me, version, profileName, profiles, toast } = useApp()
  const { run, busy } = useAction()
  const today = todayKey()
  const admin = me.role === 'admin'
  const { query, navigate } = useRouter()
  const want = query.get('scope') as OverdueScope | 'pay' | null
  // 주소가 곧 고른 칸 — 이 화면을 열어 둔 채 '기한 지난 결제' 알림을 눌러도, 새로고침해도 받을 돈으로
  const pay = want === 'pay'
  const [scope, setScope] = useState<OverdueScope>(want === 'all' && admin ? 'all' : want === 'sent' ? 'sent' : 'mine')
  // 비서의 월요일 정리 글이 ?only=auto 로 보냄 (AI 가 만든 일만)
  const wantOnly = query.get('only')
  const [only, setOnly] = useState<OverdueOnly>(wantOnly === 'auto' || wantOnly === 'stale' ? wantOnly : 'all')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [date, setDate] = useState(addDays(today, 1))
  const { data, loading } = useAsync(
    () => Promise.all([api.listTasks(), api.listProjects().catch(() => [] as Project[]), api.listPayments().catch(() => null)]).then(([tasks, projects, payments]) => ({ tasks, projects, payments })),
    [api, version],
    { tasks: [] as Task[], projects: [] as Project[], payments: null as Payment[] | null },
  )
  const recv = useMemo(() => recvGroups(data.payments ?? [], data.projects, today), [data.payments, data.projects, today])
  const agents = useMemo(() => new Set(profiles.filter(p => p.is_agent).map(p => p.id)), [profiles])
  const scoped = useMemo(() => overdueTasks(data.tasks, today, scope, me.id), [data.tasks, today, scope, me.id])
  const now = useMemo(() => Date.now(), [data.tasks])
  const list = useMemo(() => narrowOverdue(scoped, only, agents, now), [scoped, only, agents, now])
  const onlyCounts = useMemo(() => ({
    all: scoped.length,
    auto: scoped.filter(t => isAutoTask(t, agents)).length,
    stale: scoped.filter(t => isStaleTask(t, now)).length,
  }), [scoped, agents, now])
  const counts = useMemo(() => ({
    mine: overdueTasks(data.tasks, today, 'mine', me.id).length,
    sent: overdueTasks(data.tasks, today, 'sent', me.id).length,
    all: overdueTasks(data.tasks, today, 'all', me.id).length,
  }), [data.tasks, today, me.id])
  const project = (id: string | null) => {
    const p = id ? data.projects.find(x => x.id === id) : null
    return p ? projectOptionLabel(p) : '프로젝트 없음'
  }
  const ids = list.map(t => t.id)
  const chosen = list.filter(t => picked.has(t.id))
  const allOn = ids.length > 0 && ids.every(id => picked.has(id))
  const toggle = (id: string) => setPicked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const toggleAll = () => setPicked(allOn ? new Set() : new Set(ids))

  const apply = async (targets: Task[], what: 'move' | 'done' | 'delete', to?: string) => {
    if (!targets.length) return
    if (what === 'delete' && !(await ask(`할 일 ${targets.length}건을 지울까요? 되돌릴 수 없습니다.`))) return
    void run(async () => {
      for (const t of targets) {
        if (what === 'move' && to) await api.saveTask({ id: t.id, ...movePatch(t, to) })
        else if (what === 'done') await api.saveTask({ id: t.id, status: '완료' })
        else if (what === 'delete') await api.deleteTask(t.id)
      }
      setPicked(new Set())
    }, what === 'move' ? `${targets.length}건을 ${to?.slice(5).replace('-', '.')}로 옮겼습니다.` : what === 'done' ? `${targets.length}건을 끝냈습니다.` : `${targets.length}건을 지웠습니다.`)
  }
  const moveTo = (to: string) => (chosen.length ? void apply(chosen, 'move', to) : toast('정리할 할 일을 먼저 골라 주세요.'))

  return (
    <div className="col gap-12 ovd" data-no-fold>
      <div className="ovd-head">
        <Link to="/my" className="btn btn-outline btn-sm" title="개인 업무로 돌아가기"><ArrowLeft size={12} /> 개인 업무</Link>
        <h1><AlarmClock size={16} /> {pay ? '받을 돈 정리' : '밀린 할 일 정리'}</h1>
        {!pay && <span className="tx-sub">기한이 지난 할 일을 골라 한 번에 날짜를 옮기거나 끝냅니다.</span>}
      </div>
      <div className="ovd-scope" role="tablist" aria-label="정리할 것">
        {([['mine', '내 할 일'], ['sent', '내가 맡긴 일'], ...(admin ? [['all', '모두']] : [])] as [OverdueScope, string][]).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={!pay && scope === k} className={`chip${!pay && scope === k ? ' active' : ''}`} onClick={() => { setScope(k); setPicked(new Set()); if (pay) navigate(`/overdue?scope=${k}`, { replace: true }) }}>{l} {counts[k]}</button>
        ))}
        <button type="button" role="tab" aria-selected={pay} className={`chip${pay ? ' active' : ''}`} onClick={() => navigate('/overdue?scope=pay', { replace: true })}>{['받을 돈', ...recv.filter(g => g.todo.length).map(g => `${COMPANIES[g.company].label} ${g.todo.length}`)].join(' · ')}</button>
      </div>
      {pay ? (
        loading && !data.payments ? <p className="tx-sub">불러오는 중…</p> : !data.payments || !data.projects.length ? <p className="ovd-empty">결제 대장을 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p> : <RecvTidy groups={recv} projects={data.projects} />
      ) : <>
      <div className="ovd-scope" role="tablist" aria-label="거르기">
        {([['all', '전체'], ['auto', 'AI 가 만든 일'], ['stale', '2주 넘게 그대로']] as [OverdueOnly, string][]).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={only === k} className={`chip${only === k ? ' active' : ''}`} onClick={() => { setOnly(k); setPicked(new Set()) }}>{l} {onlyCounts[k]}</button>
        ))}
      </div>
      <div className="ovd-bar">
        <label className="ovd-all"><input type="checkbox" checked={allOn} onChange={toggleAll} disabled={!ids.length} /> 모두 고르기</label>
        <span className="ovd-n">{chosen.length ? `${chosen.length}건 고름` : '고른 것 없음'}</span>
        <span className="grow" />
        <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => moveTo(today)}>오늘로</button>
        <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => moveTo(addDays(today, 1))}>내일로</button>
        <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => moveTo(nextMonday(today))}>다음 주 월요일로</button>
        <span className="ovd-date">
          <input type="date" value={date} min={today} onChange={e => setDate(e.target.value)} aria-label="옮길 날짜" />
          <button type="button" className="btn btn-sm btn-outline" disabled={busy || !date} onClick={() => moveTo(date)}>이 날로</button>
        </span>
        <button type="button" className="btn btn-sm btn-blue" disabled={busy || !chosen.length} onClick={() => void apply(chosen, 'done')}><Check size={12} /> 끝냄</button>
        <button type="button" className="btn btn-sm btn-outline" disabled={busy || !chosen.length} onClick={() => void apply(chosen, 'delete')} title="고른 할 일 지우기"><Trash2 size={12} /> 지우기</button>
      </div>
      {loading && !data.tasks.length ? <p className="tx-sub">불러오는 중…</p> : !list.length ? (
        <p className="ovd-empty">{only === 'all' ? '밀린 할 일이 없습니다. 👍' : '이 거르기에 맞는 밀린 할 일이 없습니다.'}</p>
      ) : BUCKETS.map(b => {
        const rows = list.filter(t => lateBucket(t.due_date!, today) === b)
        if (!rows.length) return null
        return (
          <section key={b} className="ovd-group" aria-label={b}>
            <h2>{b} 밀림 <span className="tx-sub">{rows.length}건</span></h2>
            <ul>
              {rows.map(t => (
                <li key={t.id} className={picked.has(t.id) ? 'on' : ''}>
                  <label className="ovd-pick"><input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} aria-label={`${t.title} 고르기`} /></label>
                  <div className="ovd-main">
                    <b>{t.title}</b>
                    <span className="tx-sub">{project(t.project_id)}{scope !== 'mine' ? ` · ${profileName(t.assignee_id ?? t.created_by)}` : ''}</span>
                  </div>
                  <span className="ovd-due"><span className="t-red">{daysBetween(t.due_date!, today)}일 지남</span><span className="tx-sub">{t.due_date!.slice(5).replace('-', '.')}</span></span>
                  <span className="ovd-acts">
                    <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => void apply([t], 'move', addDays(today, 1))} title="내일로 옮기기">내일</button>
                    <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => void apply([t], 'move', nextMonday(today))} title="다음 주 월요일로 옮기기">다음 주</button>
                    <button type="button" className="btn btn-sm btn-outline" disabled={busy} onClick={() => void apply([t], 'done')} title="끝냄"><Check size={12} /></button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      </>}
    </div>
  )
}
