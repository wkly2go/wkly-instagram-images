// 홈 · 개인 업무 맨 위 '나를 기다리는 것' (2026-12-31 대표 '넣어서 개발 시작' 6번) — 급한 것부터 다섯 줄(휴대폰 세 줄) · 읽었다고 사라지지 않고 처리해야 사라짐 · 새 알림은 만들지 않음
import { useEffect, useRef, useState } from 'react'
import { friendlyError } from '../lib/api'
import { useAction, useApp, useAsync } from '../lib/app'
import { reviewLine } from '../lib/contentReview'
import { todayKey } from '../lib/date'
import { openCompose } from '../lib/mailCompose'
import { Link } from '../lib/router'
import type { ApprovalSummary, AttendanceCheckin, Project, Task } from '../lib/types'
import { firstLines, plainSubject, waitingItems, type WaitItem, type WaitRow } from '../lib/waiting'
import { ask } from './Ask'
import { DecideButtons } from './ApprovalParts'
import { Badge, Button } from './ui'
import './WaitingForMe.css'

/** 휴대폰은 한 줄이 세 단이라 세 줄만 */
const SHOW = window.matchMedia('(max-width: 640px)').matches ? 3 : 5
/** 다른 창에 있다 돌아오면 이만큼 지났을 때 다시 읽음 (메일 · 문의는 실시간 신호가 없음) */
const STALE = 60_000
const GO: Partial<Record<WaitItem['k'], string>> = { tasks: '정리하기', pay: '결제 보기', inquiry_old: '정리하기', close: '마감하기', sent: '열어서 확인', review: '확인하기' }

export function WaitingForMe({ approvals, tasks, projects, loading, error, retry }: { approvals: ApprovalSummary[]; tasks: Task[]; projects: Project[]; /** 결재 · 할 일을 아직 받는 중 */ loading: boolean; error: unknown; retry: () => void }) {
  const { api, me, version, profiles, profileName, toast, bump } = useApp()
  const { busy, run } = useAction()
  const [all, setAll] = useState(false)
  const readAt = useRef(Date.now())
  const got = useAsync(
    async () => {
      const [rows, review, checkins] = await Promise.all([
        api.waitingForMe(),
        // 콘텐츠 검수는 제작소 알림을 받지 않는 사람에게 올리지 않음 (2026-12-29 대표) · 못 읽어도 나머지는 그대로
        api.openReviews().then(async list => {
          if (!list.length) return null
          const roles = await api.reviewRoles()
          return roles.quiet?.includes(me.id) ? null : reviewLine(list, me, roles)
        }).catch(() => null),
        me.role === 'admin' ? api.listCheckins(todayKey()) : [],
      ])
      readAt.current = Date.now()
      return { rows, review, checkins, ok: true }
    },
    [api, version, me.id, me.role],
    { rows: [] as WaitRow[], review: null as ReturnType<typeof reviewLine>, checkins: [] as AttendanceCheckin[], ok: false },
  )
  const { reload } = got
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible' && Date.now() - readAt.current > STALE) { readAt.current = Date.now(); reload() } }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [reload])

  const human = (id: string | null) => profiles.find(p => p.id === id && p.active && !p.is_agent)?.name ?? null
  const items = waitingItems({
    rows: got.data.rows, review: got.data.review, checkins: got.data.checkins, approvals, tasks, me, now: Date.now(), person: human,
    nameOf: id => (id ? profileName(id) : ''), projectOf: id => projects.find(p => p.id === id)?.name ?? null,
  })
  const failed = !got.data.ok && !got.loading
  // 두 자료가 다 온 뒤에 한 번에 보임: 한쪽만 먼저 보이면 누르려는 순간 줄이 밀려 다른 '승인'을 누르게 됨 · 한 번 보인 뒤에는 새로 읽어도 그대로 둠
  const settled = useRef(false)
  if (!loading && (got.data.ok || failed)) settled.current = true
  const n = settled.current ? items.length : 0
  const shown = !settled.current ? [] : all ? items : firstLines(items, SHOW)
  const skip = async (x: WaitItem) => {
    if (!(await run(() => api.skipWaiting(x.k, x.ref, true)))) return
    toast(x.k === 'quote' ? '일주일 더 기다립니다. 그때도 답이 없으면 다시 올라옵니다.' : '답할 것 없음으로 넘겼습니다. 새로 오면 다시 올라옵니다.', () => void api.skipWaiting(x.k, x.ref, false).then(bump, () => toast('되돌리지 못했습니다. 다시 눌러 주세요.')))
  }

  // 휴가 · 외근 · 재택 · 휴대폰 출근은 그 자리에서 승인 · 반려 (2027-01-02 대표 '내할일에서 결재하게만들어')
  const decide = async (x: WaitItem, to: '승인' | '반려') => {
    if (to === '반려' && !(await ask(`${x.who ?? '팀원'} 님의 ${x.title} 신청을 반려할까요?`))) return
    await run(() => (x.k === 'leave' ? api.decideLeave(x.ref, to) : x.k === 'plan' ? api.decideWorkPlan(x.ref, to) : api.decideCheckin(x.ref, to)), to === '반려' ? '반려했습니다.' : x.k === 'checkin' ? '출근으로 인정했습니다.' : '승인했습니다.')
  }

  // 문의: 적어 준 내용으로 답장을 채워 엶 (lib/inquiryCompose.ts · 누를 때 불러옴)
  const answer = async (x: WaitItem) => {
    try { await (await import('../lib/inquiryCompose')).openInquiryReply(api, x.ref, me) } catch (e) { toast(friendlyError(e)) }
  }

  return (
    <section className="wfm" aria-label="나를 기다리는 것" data-no-fold>
      <div className="wfm-h">
        <h2>나를 기다리는 것</h2>
        {n > 0 && <Badge tone={items.some(x => x.hot) ? 'red' : 'yellow'}>{n}</Badge>}
        {!n && !failed && !error && <span className="wfm-none">{!settled.current ? '불러오는 중…' : '지금 처리할 것이 없습니다.'}</span>}
        <span className="grow" />
        <Link to="/chat?view=activity" className="wfm-more">알림 보기 ›</Link>
      </div>
      {settled.current && (failed || !!error) && (
        <p className="wfm-fail" role="alert">
          {failed ? '문의 · 메일 · 신청을' : '결재와 할 일을'} 불러오지 못했습니다{n ? '. 아래가 전부가 아닙니다' : ''}.{' '}
          <button type="button" className="link-btn" onClick={() => { if (failed) reload(); if (error) retry() }}>다시 불러오기</button>
        </p>
      )}
      {shown.length > 0 && (
        <ul className="wfm-list">
          {shown.map(x => {
            const title = x.k === 'mail' ? plainSubject(x.title) : x.title
            return (
              <li key={`${x.k}:${x.ref}`} className={x.hot ? 'hot' : undefined}>
                <span className="wfm-why">{x.why}</span>
                <span className="wfm-t">
                  <Link to={x.link}>{title}{(x.k === 'pay' || x.k === 'inquiry_old') ? ` ${x.n}건` : x.k === 'close' && x.n > 1 ? ` ${x.n}곳` : ''}</Link>
                  <span className="wfm-sub"><b>{x.tag}</b>{x.project && <span>{x.project}</span>}{x.who && <span>{x.who}</span>}</span>
                </span>
                <span className="wfm-act">
                  {x.approval ? <DecideButtons approval={x.approval} compact />
                    : x.k === 'leave' || x.k === 'plan' || x.k === 'checkin' ? <>
                      <Button size="sm" kind="outline" disabled={busy} onClick={() => void decide(x, '반려')}>반려</Button>
                      <Button size="sm" kind="yellow" disabled={busy} onClick={() => void decide(x, '승인')}>{x.k === 'checkin' ? '인정' : '승인'}</Button>
                    </>
                    // 받는 사람은 회사 메일함에서 읽어 채움. 못 읽으면 다른 담당자가 들어가지 않게 빈칸 (to: [])
                    : x.k === 'mail' ? <>
                      <Button size="sm" kind="outline" disabled={busy} onClick={() => void skip(x)}>답할 것 없음</Button>
                      <Button size="sm" kind="yellow" onClick={() => openCompose({ projectId: new URLSearchParams(x.link.split('?')[1]).get('id'), replyMail: x.ref, to: [], subject: x.title })}>답장</Button>
                    </>
                    // 보낸 견적: 처음 보낸 메일에 이어 확인 메일을 씀 · 보내면 저절로 사라짐
                    : x.k === 'quote' ? <>
                      <Button size="sm" kind="outline" disabled={busy} onClick={() => void skip(x)}>기다리기</Button>
                      <Button size="sm" kind="yellow" onClick={() => { const q = new URLSearchParams(x.link.split('?')[1]); const re = q.get('re'); openCompose({ projectId: q.get('id'), start: '보낸 자료 확인', ...(re ? { replyMail: re, to: [] } : {}) }) }}>확인 메일</Button>
                    </>
                    : x.k === 'inquiry' ? <Button size="sm" kind="yellow" disabled={busy} onClick={() => void answer(x)}>답장</Button>
                    : <>
                      {x.k === 'guest' && <Button size="sm" kind="outline" disabled={busy} onClick={() => void skip(x)}>답할 것 없음</Button>}
                      <Link to={x.link} className="btn btn-sm btn-outline">{GO[x.k] ?? '열기'}</Link>
                    </>}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {n > SHOW && <button type="button" className="btn btn-ghost btn-sm wfm-all" aria-expanded={all} onClick={() => setAll(!all)}>{all ? '접기' : `나머지 ${items.length - shown.length}건 더 보기`}</button>}
    </section>
  )
}
