// 프로젝트 마감 점검 (2026-12-20 대표 '제안 모두 실행해' — 제안 3번 · 2026-12-31 간단히: 확인된 것은 한 줄로 접고 남은 것만 · 참고할 점은 자료로 미리 채움).
// 상태가 '완료'로 바뀌었거나(마감 확인 전) 진행 중인데 종료일이 지나면 프로젝트 화면 맨 위에 저절로 뜸. AI 없음 · 돈과 계산서의 상태는 고치지 않음.
import { useMemo, useState } from 'react'
import { isSite } from '../../supabase/functions/portfolio-update/rules'
import { useAction, useApp, useAsync } from '../lib/app'
import { closeoutDue, closeoutItems, closeoutLine, closeoutMissing, lessonsDraft, tidyLessons, type CloseItem } from '../lib/closeout'
import { manwon, shortDate, todayKey } from '../lib/date'
import type { CloseFacts } from '../lib/followApi'
import { Link } from '../lib/router'
import type { Payment, Project, Task, WorkLog } from '../lib/types'
import { Button, SectionHead } from './ui'
import './ProjectCloseout.css'

/** 위에 붙어 있는 프로젝트 머리 밑으로 가려지지 않게 그 높이만큼 띄워서 옮김 */
const jump = (selector: string) => {
  const el = document.querySelector<HTMLElement>(selector)
  if (!el) return
  const head = document.querySelector<HTMLElement>('.proj-sticky')
  el.style.scrollMarginTop = `${head && getComputedStyle(head).position === 'sticky' ? head.offsetHeight + 8 : 60}px`
  el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
const SPOT: Partial<Record<CloseItem['id'], [string, string]>> = {
  invoice: ['협력업체 관리로', 'section[aria-label="협력업체 관리"]'], tasks: ['할 일로', '.proj-top3'], photos: ['드라이브 자료로', 'section.drive-drop'],
  contract: ['제출 · 계약 자료로', 'section.sdocs'], pins: ['현장 도면으로', '.proj-site'],
}

export function ProjectCloseout({ project: p, tasks, onEdit }: { project: Project; tasks: Task[]; onEdit: () => void }) {
  const { api, me, version, profileName, toast, bump } = useApp()
  const { busy, run } = useAction()
  const today = todayKey()
  const due = closeoutDue(p, today)
  // 하나라도 못 읽으면 '없음'으로 보지 않고 마감을 막음
  const got = useAsync<{ payments: Payment[]; facts: CloseFacts; logs: WorkLog[] } | null>(async () => {
    const [payments, facts, logs] = await Promise.all([api.listPayments({ projectId: p.id }), api.closeoutFacts(p.id), api.listWorkLogs({ projectId: p.id, limit: 400 })])
    return { payments, facts, logs }
  }, [api, p.id, version], null)
  const data = got.data
  const items = useMemo(() => (data ? closeoutItems({ project: p, payments: data.payments, tasks, facts: data.facts }) : []), [p, data, tasks])
  // 방금 저장한 참고할 점 — 목록을 다시 받기 전에는 p.lessons 가 옛 글이라, 이것이 없으면 마감할 때 자료로 채운 글이 덮음
  const [kept, setKept] = useState<string | null>(null)
  const saved = (kept ?? p.lessons ?? '').trim()
  const draft = useMemo(() => (saved || !data ? saved : lessonsDraft({ project: p, payments: data.payments, tasks, logs: data.logs, nameOf: profileName })), [p, saved, data, tasks, profileName])
  const [typed, setTyped] = useState<string | null>(null)
  if (!due) return null

  const text = typed ?? draft
  const left = closeoutMissing(items)
  const ended = due === 'ended'
  const save = async (patch: Partial<Project>, undo: Partial<Project>, said: string) => {
    if (!(await run(() => api.saveProject({ id: p.id, ...patch } as Partial<Project>)))) return
    toast(said, () => void api.saveProject({ id: p.id, ...undo } as Partial<Project>).then(bump, () => toast('되돌리지 못했습니다. 다시 눌러 주세요.')))
  }
  const saveLessons = async () => {
    const lessons = tidyLessons(text)
    if (!(await run(() => api.saveProject({ id: p.id, lessons: lessons || null } as Partial<Project>), '참고할 점을 저장했습니다.'))) return
    setKept(lessons)
    setTyped(lessons)
  }
  // 상태와 마감을 한 번에 저장해야 '마감 점검' 알림이 새로 나가지 않음
  const close = () => {
    const lessons = tidyLessons(text) || null
    return save({ ...(ended ? { status: '완료' as const } : {}), closeout_at: new Date().toISOString(), closeout_by: me.id, ...(lessons !== (saved || null) ? { lessons } : {}) },
      { ...(ended ? { status: p.status } : {}), closeout_at: null, closeout_by: null, lessons: saved || null }, '마감했습니다. 끝난 프로젝트 카드에서 다시 볼 수 있습니다.')
  }
  const closeRoom = async (id: string) => {
    if (!(await run(() => api.updateCollabRoom(id, { closed_at: new Date().toISOString() })))) return
    toast('외부 협업방을 닫았습니다. 방과 자료는 그대로 남습니다.', () => void api.updateCollabRoom(id, { closed_at: null }).then(bump, () => toast('되돌리지 못했습니다. 다시 눌러 주세요.')))
  }
  const go = (i: CloseItem) => {
    if (i.room) return <button type="button" className="link-btn pco-go" disabled={busy} title="외부인이 더 들어오지 못합니다 · 다시 열 수 있습니다" onClick={() => void closeRoom(i.room!)}>방 닫기</button>
    if (i.id === 'receive' || i.id === 'pay') return <Link className="pco-go" to={`/projects?view=payments&project=${p.id}&dir=${i.id === 'pay' ? '지급' : '수금'}`}>결제 대장 열기</Link>
    const spot = SPOT[i.id]
    return spot && <button type="button" className="link-btn pco-go" title={i.id === 'photos' ? "드라이브 '04.준공사진' 폴더에 사진을 넣으면 5분쯤 뒤 저절로 확인됩니다" : undefined} onClick={() => jump(spot[1])}>{spot[0]}</button>
  }
  const okLine = closeoutLine(items, 'ok'), naLine = closeoutLine(items, 'na')
  const folio = !ended && me.role === 'admin' && !!data && data.facts.photos >= 3 && isSite({ title: p.name, category: p.category, scope: p.description })

  return (
    <section className="section pco" aria-label="마감 점검" data-no-fold>
      <SectionHead title="마감 점검" count={!data ? undefined : left.length ? `남은 것 ${left.length}` : '모두 확인'}
        right={ended ? <span className="t-cap">종료일({shortDate(p.end_date)})이 {daysBetween(p.end_date!, today)}일 지났습니다</span> : undefined} />
      {!data ? (
        got.error ? <p className="pco-line" role="alert">결제 · 드라이브 자료를 불러오지 못해 아직 마감할 수 없습니다. <button type="button" className="link-btn pco-go" onClick={got.reload}>다시 불러오기</button></p>
          : <p className="pco-line" role="status">결제와 드라이브 자료를 확인하는 중입니다.</p>
      ) : (
        <>
          {left.length > 0 && (
            <ul className="pco-list">
              {left.map(i => (
                <li key={i.room ?? i.id} className="pco-row">
                  <b className="pco-name">{i.label}</b>
                  <span className="pco-text">{i.text}</span>
                  {i.amount ? <b className="pco-amt">{manwon(i.amount)}</b> : null}
                  {go(i)}
                </li>
              ))}
            </ul>
          )}
          {okLine && <p className="pco-line"><b>확인됨</b> {okLine}</p>}
          {naLine && <p className="pco-line"><b>기록 없음</b> {naLine}</p>}
          <details className="pco-lesson">
            <summary>참고할 점 {saved ? '보기 · 고치기' : '(자료로 채워 둠) 보기 · 고치기'}</summary>
            <span className="t-cap">마감할 때 함께 저장되고 끝난 프로젝트 카드에 그대로 보입니다. 금액은 적지 않습니다.</span>
            <textarea className="input" aria-label="참고할 점" rows={Math.min(14, Math.max(4, text.split('\n').length + 1))} maxLength={2000} value={text} onChange={e => setTyped(e.target.value)} placeholder="잘된 것 · 아쉬운 것 · 다음에 바꿀 것" />
            {typed !== null && typed.trim() !== saved && <Button kind="outline" size="sm" disabled={busy} onClick={() => void saveLessons()}>참고할 점만 저장</Button>}
          </details>
        </>
      )}
      <div className="pco-acts">
        {folio && <Link className="btn btn-ghost btn-sm" to="/company?portfolio=1">포트폴리오에 넣기</Link>}
        {ended && <Button kind="outline" size="sm" disabled={busy} onClick={onEdit}>종료일 고치기</Button>}
        {ended && left.length > 0
          ? <Button size="sm" disabled={busy || !data} onClick={() => void save({ status: '완료' }, { status: p.status }, '완료로 바꿨습니다. 남은 것을 마치면 마감해 주세요.')}>완료로 바꾸기</Button>
          : <Button size="sm" kind={left.length ? 'outline' : undefined} disabled={busy || !data || got.loading} onClick={() => void close()}>{ended ? '완료로 바꾸고 마감' : left.length ? '남은 것 두고 마감' : '마감 확인'}</Button>}
      </div>
    </section>
  )
}
