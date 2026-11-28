// 보고 · 리서치 대시보드 (대표 지시 2026-11-12 "첫페이지에 대시보드 만들어" → "리서치와 보고서를 두개로 분리해")
//  - mode 'report' : 메뉴 '보고서' 맨 위 — 보고(업무 · 일일 보고)만: 이번 달 보고 · 결재 대기 · 승인 · 반려, 추이 · 종류별 · 작성자 · 대기 목록
//  - mode 'research': 메뉴 '리서치' 맨 위 — 리서치 자료 · 거래처 리서치 보고서: 이번 달 · 새 자료 · 누적, 추이 · 종류별 · 작성자 · 최근 자료
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../lib/app'
import { Link } from '../lib/router'
import { todayKey } from '../lib/date'
import type { ApprovalSummary, ResearchSummary } from '../lib/types'

const ym = (s: string) => s.slice(0, 7)
const addMonth = (m: string, n: number) => {
  const [y, mo] = m.split('-').map(Number)
  const d = new Date(y, mo - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function ReportDashboard({ mode }: { mode: 'report' | 'research' }) {
  const { api, version, profileOf, profileName } = useApp()
  const [approvals, setApprovals] = useState<ApprovalSummary[]>([])
  const [research, setResearch] = useState<ResearchSummary[]>([])
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let on = true
    const load = mode === 'report' ? api.listApprovals().then(a => on && setApprovals(a)) : api.listResearch().then(r => on && setResearch(r))
    load.catch(() => undefined).finally(() => on && setLoading(false))
    return () => {
      on = false
    }
  }, [api, version, mode])

  const month = todayKey().slice(0, 7)
  const months = useMemo(() => Array.from({ length: 6 }, (_, i) => addMonth(month, i - 5)), [month])
  const days = (s: string) => Math.max(0, Math.round((Date.parse(`${todayKey()}T00:00:00`) - Date.parse(s.slice(0, 10) + 'T00:00:00')) / 864e5))
  // 공통 모양: 작성일 · 종류 · 작성자
  const items = useMemo(
    () =>
      mode === 'report'
        ? approvals.filter(a => a.kind.includes('보고')).map(a => ({ id: a.id, at: a.created_at, kind: a.kind as string, by: a.requested_by, title: a.title, status: a.status as string, src: null as string | null }))
        : research.map(r => ({ id: r.id, at: r.created_at, kind: r.kind as string, by: r.created_by, title: r.title, status: r.status as string, src: r.collected_by_agent })),
    [mode, approvals, research],
  )
  const thisM = items.filter(x => ym(x.at) === month)
  const lastM = items.filter(x => ym(x.at) === addMonth(month, -1)).length
  const trend = months.map(m => ({ m, n: items.filter(x => ym(x.at) === m).length }))
  const tMax = Math.max(1, ...trend.map(t => t.n))
  const waiting = items.filter(x => x.status === '대기').sort((a, b) => a.at.localeCompare(b.at))
  const isReport = mode === 'report'
  const home = isReport ? '/approvals' : '/research'
  const word = isReport ? '보고' : '리서치'

  if (loading) return <section className="rd card t-cap">{word} 현황 불러오는 중…</section>

  // 2026-11-29 대표 '큰 의미가 있는지 모르겠어 · 크기 줄여서 간결하게': 숫자는 한 줄, 그래프는 작은 막대 여섯 개, 아래에는 처리할 것만
  const list = (isReport ? waiting : [...items].sort((a, b) => b.at.localeCompare(a.at))).slice(0, 3)
  const n = (v: number, warn = false) => <b className={warn && v > 0 ? 'rdc-warn' : undefined}>{v}</b>
  return (
    <section className="rdc" aria-label={`${word} 현황`} data-no-fold>
      <div className="rdc-line">
        <span className="rdc-name">{word} 현황</span>
        <span>이번 달 {n(thisM.length)}건 <i>지난달 {lastM}</i></span>
        {isReport ? (
          <>
            <Link to="/approvals" className="rdc-link">결재 대기 {n(waiting.length, true)}건{waiting[0] ? <i>가장 오래된 것 {days(waiting[0].at)}일 전</i> : null}</Link>
            <span>승인 {n(thisM.filter(x => x.status === '승인').length)} · 반려 {n(thisM.filter(x => x.status === '반려').length)}</span>
          </>
        ) : (
          <>
            <span>거래처 리포트 {n(thisM.filter(x => x.kind === '거래처 리포트').length)}건</span>
            <span>새 자료 {n(items.filter(x => x.status === '새 자료').length, true)}건</span>
          </>
        )}
        <span>누적 {n(items.length)}건</span>
        <span className="rdc-spark" role="img" aria-label={`최근 6개월 ${trend.map(t => `${Number(t.m.slice(5))}월 ${t.n}건`).join(' · ')}`} title={trend.map(t => `${Number(t.m.slice(5))}월 ${t.n}건`).join(' · ')}>
          {trend.map(t => <i key={t.m} className={t.m === month ? 'cur' : undefined} style={{ height: `${Math.max(8, (t.n / tMax) * 100)}%` }} />)}
        </span>
      </div>
      {list.map(x => (
        <Link key={x.id} to={isReport ? `/approvals?id=${x.id}` : home} className="rdc-row">
          <span className="rdc-tag">{isReport ? '대기' : x.kind}</span>
          <span className="truncate">{x.title}</span>
          <i>{x.by ? profileName(x.by) : x.src || '자동 수집'}{x.by && profileOf(x.by)?.is_agent ? ' (AI)' : ''} · {days(x.at)}일 전</i>
        </Link>
      ))}
    </section>
  )
}
