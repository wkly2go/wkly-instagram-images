// 프로젝트 마감 점검 (2026-12-20 대표 '제안 모두 실행해' — 제안 3번).
// 상태가 '완료'로 바뀌었거나(마감 확인 전) 진행 중인데 종료일이 지나면 프로젝트 화면 맨 위에 저절로 뜸.
// 받을 돈 · 줄 돈 · 계산서 · 남은 할 일 · 준공 사진 · 참고할 점을 이미 있는 자료로 계산해 보여 주고, 사람은 확인만 함 (AI 없음).
import { useMemo, useState } from 'react'
import { Check, Circle, Minus } from 'lucide-react'
import { ask } from './Ask'
import { Button, SectionHead } from './ui'
import { useAction, useApp, useAsync } from '../lib/app'
import { closeoutDue, closeoutItems, closeoutLeft, lessonsDraft, type CloseId, type CloseState } from '../lib/closeout'
import { manwon, shortDate, todayKey } from '../lib/date'
import { Link } from '../lib/router'
import type { DriveIndexFile, Payment, Project, Task } from '../lib/types'
import './ProjectCloseout.css'

const MARK: Record<CloseState, string> = { todo: '확인 필요', ok: '끝남', na: '해당 없음' }
/** 위에 붙어 있는 프로젝트 머리 밑으로 가려지지 않게 그 높이만큼 띄워서 옮김 */
const jump = (selector: string) => {
  const el = document.querySelector<HTMLElement>(selector)
  if (!el) return
  const head = document.querySelector<HTMLElement>('.proj-sticky')
  el.style.scrollMarginTop = `${head && getComputedStyle(head).position === 'sticky' ? head.offsetHeight + 8 : 60}px`
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)

export function ProjectCloseout({ project: p, tasks, onEdit }: { project: Project; tasks: Task[]; onEdit: () => void }) {
  const { api, me, version, profileName } = useApp()
  const { busy, run } = useAction()
  const today = todayKey()
  const due = closeoutDue(p, today)
  const { data: payments } = useAsync<Payment[]>(() => (due ? api.listPayments({ projectId: p.id }).catch(() => []) : Promise.resolve([])), [api, p.id, due, version], [])
  const { data: files } = useAsync<DriveIndexFile[]>(() => (due ? api.listDriveIndex(p.id).catch(() => []) : Promise.resolve([])), [api, p.id, due, version], [])
  const [text, setText] = useState(p.lessons ?? '')
  const items = useMemo(() => closeoutItems({ project: p, payments, tasks, files }), [p, payments, tasks, files])
  if (!due) return null

  const left = closeoutLeft(items)
  const saved = (p.lessons ?? '').trim()
  const fill = () =>
    run(async () => {
      const logs = await api.listWorkLogs({ projectId: p.id, limit: 400 }).catch(() => [])
      setText(lessonsDraft({ project: p, payments, tasks, logs, nameOf: id => profileName(id) }))
    }, "자료로 초안을 채웠습니다. '좋았던 점 · 다음에 바꿀 점'을 적고 저장해 주세요.")
  const saveLessons = () => run(() => api.saveProject({ id: p.id, lessons: text.trim().slice(0, 2000) || null } as Partial<Project>), '참고할 점을 저장했습니다.')
  const markDone = async () => {
    if (!(await ask(`'${p.name}'을(를) 완료로 바꿀까요?\n바꾼 뒤에도 이 점검 칸은 '마감 확인'을 누를 때까지 남습니다.`))) return
    await run(() => api.saveProject({ id: p.id, status: '완료' } as Partial<Project>), '완료로 바꿨습니다.')
  }
  const confirmClose = async () => {
    const open = items.filter(i => i.state === 'todo').map(i => i.label)
    if (open.length && !(await ask(`아직 확인할 것이 ${open.length}건 남았습니다 (${open.join(' · ')}).\n그래도 마감으로 표시할까요? 받을 돈 · 줄 돈은 결제 대장에 그대로 남습니다.`))) return
    // 적어 둔 참고할 점이 저장 전이면 함께 저장
    const lessons = text.trim() !== saved ? { lessons: text.trim().slice(0, 2000) || null } : {}
    await run(() => api.saveProject({ id: p.id, closeout_at: new Date().toISOString(), closeout_by: me.id, ...lessons } as Partial<Project>), '마감 확인했습니다. 끝난 프로젝트 카드에서 다시 볼 수 있습니다.')
  }
  const go = (id: CloseId) => {
    switch (id) {
      case 'receive': return <Link className="pco-go" to={`/projects?view=payments&project=${p.id}&dir=수금`}>결제 대장 열기</Link>
      case 'pay': return <Link className="pco-go" to={`/projects?view=payments&project=${p.id}&dir=지급`}>결제 대장 열기</Link>
      case 'invoice': return <button type="button" className="link-btn pco-go" onClick={() => jump('section[aria-label="협력업체 관리"]')}>협력업체 관리로</button>
      case 'tasks': return <button type="button" className="link-btn pco-go" onClick={() => jump('.proj-top3')}>할 일로</button>
      case 'photos': return <button type="button" className="link-btn pco-go" title="드라이브 '04.준공사진' 폴더에 사진을 넣으면 5분쯤 뒤 저절로 끝남으로 바뀝니다" onClick={() => jump('section.drive-drop')}>드라이브 자료로</button>
      default: return null
    }
  }
  const why = due === 'ended'
    ? `종료일(${shortDate(p.end_date)})이 ${daysBetween(p.end_date!, today)}일 지났습니다 · 끝났으면 완료로 바꾸고, 아니면 종료일을 고쳐 주세요`
    : "완료된 프로젝트입니다 · 아래를 확인하고 '마감 확인'을 누르면 이 칸이 사라집니다"

  return (
    <section className="section pco" aria-label="마감 점검" data-no-fold>
      <SectionHead title="마감 점검" count={left ? `확인할 것 ${left}` : '모두 확인'} right={<span className="t-cap">{why}</span>} />
      <ul className="pco-list">
        {items.map(i => (
          <li key={i.id} className={`pco-row ${i.state}`}>
            <span className="pco-mark">
              {i.state === 'ok' ? <Check size={12} aria-hidden="true" /> : i.state === 'na' ? <Minus size={12} aria-hidden="true" /> : <Circle size={12} aria-hidden="true" />}
              {MARK[i.state]}
            </span>
            <b className="pco-name">{i.label}</b>
            <span className="pco-text">{i.text}</span>
            {i.amount ? <b className="pco-amt">{manwon(i.amount)}</b> : null}
            {i.state === 'todo' ? go(i.id) : null}
          </li>
        ))}
      </ul>
      <div className="pco-lesson">
        <label htmlFor={`pco-lesson-${p.id}`}>
          <b>참고할 점</b>
          <span className="t-cap">다음에 비슷한 일을 할 때 볼 것 · 끝난 프로젝트 카드에 그대로 보입니다 (금액은 적지 않기)</span>
        </label>
        <textarea id={`pco-lesson-${p.id}`} className="input" rows={text ? Math.min(14, Math.max(4, text.split('\n').length + 1)) : 3} maxLength={2000} value={text} onChange={e => setText(e.target.value)} placeholder="잘된 것 · 아쉬운 것 · 다음에 바꿀 것" />
      </div>
      <div className="pco-acts">
        {!text.trim() && <Button kind="outline" size="sm" disabled={busy} onClick={fill}>자료로 초안 채우기</Button>}
        <Button kind="outline" size="sm" disabled={busy || text.trim() === saved} onClick={saveLessons}>참고할 점 저장</Button>
        {due === 'ended' ? (
          <>
            <Button kind="outline" size="sm" disabled={busy} onClick={onEdit}>종료일 고치기</Button>
            <Button size="sm" disabled={busy} onClick={markDone}>완료로 바꾸기</Button>
          </>
        ) : (
          <Button size="sm" disabled={busy} onClick={confirmClose}>마감 확인</Button>
        )}
      </div>
    </section>
  )
}
