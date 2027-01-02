// 부서장이 인턴에게 프로젝트를 열어 주는 칸 (업무·근태 맨 위 · 2027-01-02 대표 '승인은 부서장이 한다') — 맡은 인턴이 없으면 안 보임
import { X } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import type { InternPerson } from '../lib/intern'
import { Button, Empty } from './ui'
import '../pages/Intern.css'

export default function InternAccess({ empty }: { empty?: string }) {
  const { api, version } = useApp()
  const { busy, run } = useAction()
  const { data, reload, loading } = useAsync(async () => {
    const list = await api.intern<InternPerson[]>('list')
    return { list, projects: list.length ? await api.listProjects() : [] }
  }, [version], { list: [] as InternPerson[], projects: [] as Awaited<ReturnType<typeof api.listProjects>> })
  if (!data.list.length) return empty && !loading ? <Empty>{empty}</Empty> : null
  const nameOf = (id: string) => data.projects.find(p => p.id === id)?.name ?? '프로젝트'
  const go = (fn: 'project_set' | 'ask_close' | 'stop', args: Record<string, unknown>, ok: string) => run(async () => { await api.intern(fn, args); reload() }, ok)
  return (
    <section className="itn-boss" aria-label="인턴 프로젝트 승인">
      <h2>인턴 프로젝트 승인</h2>
      {data.list.map(i => (
        <div className="itn-one" key={i.id}>
          <div><b>{i.name}</b> <span>{i.stopped ? '이용 멈춤' : i.dept ?? '부서 없음'}</span></div>
          <div className="itn-ok">
            {i.projects.map(id => <Button key={id} kind="outline" size="sm" disabled={busy} title="누르면 승인을 거둡니다" aria-label={`${nameOf(id)} 승인 거두기`} onClick={() => go('project_set', { p_intern: i.id, p_project: id, p_on: false }, '승인을 거뒀습니다.')}>{nameOf(id)} <X size={12} /></Button>)}
            <select className="select" value="" disabled={busy || i.stopped} aria-label={`${i.name}에게 프로젝트 승인`} onChange={e => e.target.value && go('project_set', { p_intern: i.id, p_project: e.target.value, p_on: true }, '승인했습니다.')}>
              <option value="">프로젝트 승인하기</option>
              {data.projects.filter(p => !i.projects.includes(p.id) && p.status !== 'NIC').map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <Button kind="outline" size="sm" disabled={busy} onClick={() => go('stop', { p_intern: i.id, p_stop: !i.stopped }, i.stopped ? '다시 쓸 수 있습니다.' : '이용을 멈췄습니다.')}>{i.stopped ? '다시 열기' : '이용 멈추기'}</Button>
          {i.ask && <div className="itn-ask"><span>신청: {i.ask}</span><Button kind="outline" size="sm" disabled={busy} onClick={() => go('ask_close', { p_intern: i.id }, '신청을 닫았습니다.')}>신청 닫기</Button></div>}
        </div>
      ))}
    </section>
  )
}
