// 업무 › 경영 계획 (2027-01-02 대표 '실시간 사업계획 스케줄 성과표 … 년간 월간 주간단위로 구분' · '위치와 권한 확정')
//  1단계: 연간 · 월간 · 주간으로 프로젝트 · 업무 · 지원사업 · 세무 일정. 읽기만 하고, 고치는 것은 줄을 눌러 그 화면에서.
//  2단계(같은 날 '2단계 시작'): 매출 달성 · 수금 예정 · 계획 항목은 components/PlanMoney.tsx. 금액은 관리자에게만 서버가 줌(팀원은 달성 비율만)
//  지원사업과 세무는 서버가 관리자에게만 주므로 팀원이면 부르지 않음. 계산은 lib/planBoard.ts (AI 없음)
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { CashCard, GoalForm, ItemForm, ItemsCard, MoneyCard, RateCard } from '../components/PlanMoney'
import { Shell } from '../components/Shell'
import { Badge, Empty, Loading, SectionHead } from '../components/ui'
import { useApp } from '../lib/app'
import { friendlyError } from '../lib/api'
import { TAX_KIND_LABEL } from '../lib/acct'
import { shortDate, timeLabel, todayKey, weekday } from '../lib/date'
import { PLAN_KINDS, forDiv, planChecks, planEvents, planGrid, planKpis, planMove, planRange, planRows, planTitle, yearRows, type PlanData, type PlanDiv, type PlanEvent, type PlanKind, type PlanRow, type PlanView } from '../lib/planBoard'
import type { PlanGoals, PlanMoney, PlanRates } from '../lib/planMoney'
import { Link, useRouter } from '../lib/router'
import { DIVISIONS } from '../lib/types'
import { createVisiblePoller } from '../lib/visiblePolling'
import './PlanBoard.css'

const VIEWS: [PlanView, string][] = [['year', '연간'], ['month', '월간'], ['week', '주간']]
const DIVS: [PlanDiv | null, string][] = [[null, '전체'], ['TW', '더위클리'], ['AR', '아트리어'], ['RS', '공통']]
const SHORT: Record<PlanKind, string> = { end: '마감', start: '시작', task: '업무', gov: '지원', tax: '세무', item: '계획' }
const divName = (d: PlanDiv) => (d === 'RS' ? '공통' : DIVISIONS[d].label)
const EVERY = 60_000
type Got = PlanData & { money: PlanMoney | null; goals: PlanGoals | null; rates: PlanRates | null; at: string; miss: string[] }

export default function PlanBoard() {
  const { api, me, version, profiles } = useApp()
  const { query, navigate } = useRouter()
  const admin = me.role === 'admin'
  const today = todayKey()
  const view = VIEWS.find(([k]) => k === query.get('v'))?.[0] ?? 'year'
  const q = query.get('d') ?? ''
  const day = /^20\d\d-\d\d-\d\d$/.test(q) && !Number.isNaN(Date.parse(q)) ? q : today
  const div = DIVS.find(([k]) => k && k === query.get('c'))?.[0] ?? null
  const go = (to: { v?: PlanView; d?: string; c?: PlanDiv | null }) => {
    const c = to.c === undefined ? div : to.c, d = to.d ?? day
    navigate(`/plan?v=${to.v ?? view}${d === today ? '' : `&d=${d}`}${c ? `&c=${c}` : ''}`, { replace: true })
  }

  const here = `/plan?v=${view}${day === today ? '' : `&d=${day}`}${div ? `&c=${div}` : ''}`, close = () => navigate(here, { replace: true })
  const [from, to] = planRange(view, day)
  const [data, setData] = useState<Got | null>(null)
  const [error, setError] = useState<string | null>(null)
  const poll = useRef<ReturnType<typeof createVisiblePoller<Got>> | null>(null)
  useEffect(() => {
    // 열려 있고 보이는 동안 1분마다, 다시 돌아왔을 때 바로 (할 일 · 프로젝트는 실시간 목록에 없는 표)
    const p = createVisiblePoller<Got>({
      load: async () => {
        const miss: string[] = [], soft = <T,>(name: string, job: Promise<T> | null) => (job ? job.catch(() => { miss.push(name); return null }) : Promise.resolve(null))
        const year = Number(from.slice(0, 4)) + (view === 'week' && from.slice(0, 4) !== to.slice(0, 4) ? 1 : 0)
        const [projects, tasks, gov, tax, items, money, goals, rates] = await Promise.all([api.listProjects(), api.listTasks(), soft('지원사업', admin ? api.listGovPlan() : null), soft('세무 일정', admin ? api.acctTaxCalendar(from < today ? from : `${today.slice(0, 4)}-01-01`, to) : null), soft('계획 항목', api.listPlanItems()), soft('매출', admin ? api.planMoney(year) : null), soft('매출 목표', admin ? api.planGoals(year) : null), soft('달성률', admin ? null : api.planRates(year))])
        return { projects, tasks, gov, tax, items, money, goals, rates, miss, at: new Date().toISOString() }
      },
      onValue: v => { setData(v); setError(null) },
      onError: e => setError(friendlyError(e)),
      isVisible: () => document.visibilityState === 'visible', intervalMs: EVERY,
    })
    poll.current = p
    const seen = () => p.visibilityChanged()
    document.addEventListener('visibilitychange', seen)
    p.setEnabled(true)
    return () => { p.stop(); poll.current = null; document.removeEventListener('visibilitychange', seen) }
  }, [api, admin, from, to, today, view])
  const first = useRef(version)
  useEffect(() => { if (first.current !== version) { first.current = version; void poll.current?.refresh(true) } }, [version])

  const mine = useMemo(() => data && forDiv(data, div), [data, div])
  const events = useMemo(() => (mine ? planEvents(mine, from, to, today, (k, t) => TAX_KIND_LABEL[k] ?? t).map(e => (e.kind === 'item' ? { ...e, to: `${here}&item=${e.key.slice(1)}` } : e)) : []), [mine, from, to, today, here])
  const k = mine && planKpis(mine, from, to, today)
  const nameOf = (id: string | null) => (id && profiles.find(p => p.id === id)?.name) || '없음'
  const span = view === 'year' ? '올해' : view === 'month' ? '이 달' : '이 주'
  const open = query.get('item'), item = open ? data?.items?.find(i => i.id === open) : undefined
  const money = admin && div !== 'RS' && data ? <MoneyCard money={data.money} goals={data.goals} div={div} view={view} day={day} today={today} onGoals={() => navigate(`${here}&goals=1`)} /> : null
  const cash = admin && data?.money ? <CashCard money={data.money} div={div === 'RS' ? null : div} from={from} to={to} today={today} span={span} /> : null
  const unknown = <b className="off">확인 안 됨</b>

  return (
    <Shell active="plan">
      <div className="plan" data-no-fold>
        <header className="plan-head">
          <div><h1>경영 계획</h1><p>{data ? `${timeLabel(data.at)} 기준 · 1분마다 새로 읽음` : '불러오는 중…'}</p></div>
          <span className="grow" />
          <div className="plan-pick" role="group" aria-label="회사">{DIVS.map(([key, l]) => <button key={l} type="button" className={`chip${div === key ? ' active' : ''}`} aria-pressed={div === key} onClick={() => go({ c: key })}>{l}</button>)}</div>
          <div className="plan-pick" role="group" aria-label="기간">{VIEWS.map(([key, l]) => <button key={key} type="button" className={`chip${view === key ? ' active' : ''}`} aria-pressed={view === key} onClick={() => go({ v: key })}>{l}</button>)}</div>
        </header>
        {error && <p className="plan-warn" role="alert">새로 읽지 못했습니다. {error} <button type="button" className="btn btn-outline btn-sm" onClick={() => void poll.current?.refresh(true)}>다시 읽기</button></p>}
        {!!data?.miss.length && <p className="plan-warn" role="status">{data.miss.join(' · ')} 자료를 받지 못했습니다. 아래 숫자에는 빠져 있습니다.</p>}
        {!mine || !k ? (error ? null : <Loading />) : <>
          <div className={`plan-kpis${admin ? ' six' : ''}`} role="group" aria-label="숫자">
            <Link to="/projects?view=list" className="plan-kpi"><span>진행 프로젝트</span><b>{k.active}</b><em>마감일 없음 {k.noEnd}</em></Link>
            <Link to="/overdue?scope=all" className={`plan-kpi${k.late ? ' bad' : ''}`}><span>지연 업무</span><b>{k.late}</b><em>미완료 {k.open}건 중</em></Link>
            <Link to="/projects?view=tasks" className="plan-kpi"><span>{span} 마감 업무</span><b>{k.due}</b><em>끝낸 일 {k.done}</em></Link>
            <Link to="/projects?view=list" className="plan-kpi"><span>제안 · 견적</span><b>{k.quote}</b><em>문의 {k.inquiry}</em></Link>
            {admin && <Link to="/gov" className="plan-kpi"><span>{span} 지원사업 마감</span>{k.gov == null ? unknown : <b>{k.gov}</b>}<em>{k.gov == null ? '받지 못함' : `담당 없음 ${k.govFree}`}</em></Link>}
            {admin && <Link to="/ledger" className="plan-kpi"><span>{span} 세무 일정</span>{k.tax == null ? unknown : <b>{k.tax}</b>}<em>{k.tax == null ? '받지 못함' : `끝냄 ${k.taxDone}`}</em></Link>}
          </div>

          <div className="plan-move">
            <button type="button" className="icon-btn" aria-label="앞 기간" onClick={() => go({ d: planMove(view, day, -1) })}><ChevronLeft size={16} /></button>
            <h2>{planTitle(view, day)}</h2>
            <button type="button" className="icon-btn" aria-label="다음 기간" onClick={() => go({ d: planMove(view, day, 1) })}><ChevronRight size={16} /></button>
            {(today < from || today > to) && <button type="button" className="btn btn-outline btn-sm" onClick={() => go({ d: today })}>오늘로</button>}
          </div>

          {view !== 'week' && money}
          {!admin && data?.rates && view === 'year' && <RateCard rates={data.rates} div={div} />}
          {view === 'year' && <>
            <Year events={events} admin={admin} year={from.slice(0, 4)} today={today} onMonth={m => go({ v: 'month', d: `${from.slice(0, 4)}-${String(m).padStart(2, '0')}-01` })} />
            <ItemsCard items={mine.items ?? null} here={here} admin={admin} today={today} nameOf={nameOf} />
            {cash}
            <Bars rows={planRows(mine, from.slice(0, 4))} year={from.slice(0, 4)} today={today} nameOf={nameOf} />
            <Checks data={mine} today={today} />
          </>}
          {view === 'month' && <Month key={from} day={day} events={events} today={today} nameOf={nameOf} />}
          {view === 'month' && cash}
          {view === 'week' && <div className="plan-two">
            <div className="plan-col">
              <section className="plan-card"><SectionHead title="이 주 일정" count={events.length} /><List events={events} today={today} nameOf={nameOf} /></section>
              {cash}
              <Checks data={mine} today={today} />
            </div>
            <Progress rows={planRows(mine, from.slice(0, 4))} today={today} nameOf={nameOf} />
          </div>}
        </>}
        {data && (open === 'new' ? admin : !!item) && <ItemForm key={open} item={item ?? null} admin={admin} mine={item?.owner_id === me.id} onClose={close} />}
        {admin && data?.goals && query.get('goals') && <GoalForm year={Number(day.slice(0, 4))} goals={data.goals} onClose={close} />}
      </div>
    </Shell>
  )
}

/** 구분 × 열두 달 건수 · 누르면 그 달로 */
function Year({ events, admin, year, today, onMonth }: { events: PlanEvent[]; admin: boolean; year: string; today: string; onMonth: (m: number) => void }) {
  const rows = yearRows(events, admin ? ['start', 'end', 'task', 'item', 'gov', 'tax'] : ['start', 'end', 'task', 'item'])
  const now = today.startsWith(year) ? Number(today.slice(5, 7)) : 0
  return (
    <section className="plan-card" aria-label="연간 일정">
      <SectionHead title="달마다 일정 수" right="달을 누르면 월간으로" />
      <table className="plan-t plan-year">
        <thead><tr><th>구분</th>{rows[0].months.map((_, i) => <th key={i} className={i + 1 === now ? 'now' : undefined}><button type="button" onClick={() => onMonth(i + 1)} aria-label={`${i + 1}월 보기`}>{i + 1}월</button></th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={r.kind}><th scope="row">{PLAN_KINDS[r.kind]}</th>{r.months.map((m, i) => <td key={i} className={m.late ? 'late' : undefined} title={m.n ? `${i + 1}월 ${m.n}건 · 끝냄 ${m.done} · 지남 ${m.late}` : undefined}>{m.n || <span className="none">·</span>}</td>)}</tr>)}</tbody>
      </table>
      {/* 휴대폰은 달을 세로로 (열두 칸이 누르기 어려울 만큼 좁아짐) */}
      <table className="plan-t plan-year-m">
        <thead><tr><th>달</th>{rows.map(r => <th key={r.kind} aria-label={PLAN_KINDS[r.kind]}>{SHORT[r.kind]}</th>)}</tr></thead>
        <tbody>{rows[0].months.map((_, i) => <tr key={i} className={i + 1 === now ? 'now' : undefined}><th scope="row"><button type="button" onClick={() => onMonth(i + 1)} aria-label={`${i + 1}월 보기`}>{i + 1}월</button></th>{rows.map(r => <td key={r.kind} className={r.months[i].late ? 'late' : undefined}>{r.months[i].n || <span className="none">·</span>}</td>)}</tr>)}</tbody>
      </table>
      <p className="plan-note">빨간 숫자는 마감이 지난 것이 있는 달입니다.</p>
    </section>
  )
}

/** 진행 프로젝트 기간 막대 — 끝나는 날이 없으면 점선 */
function Bars({ rows, year, today, nameOf }: { rows: PlanRow[]; year: string; today: string; nameOf: (id: string | null) => string }) {
  return (
    <section className="plan-card" aria-label="진행 프로젝트 기간">
      <SectionHead title="진행 프로젝트 기간" count={rows.length} right="점선은 마감일 없음" />
      {!rows.length ? <Empty>진행 중인 프로젝트가 없습니다.</Empty> : <div className="plan-bars">
        {rows.map(r => <Link key={r.id} to={`/projects?id=${r.id}`} className="plan-bar-row">
          <span className="nm"><b>{r.name}</b><em>{[r.code, divName(r.div), nameOf(r.owner) === '없음' ? '담당 없음' : nameOf(r.owner)].filter(Boolean).join(' · ')}</em></span>
          <span className="track">{r.bar ? <i className={r.openEnd ? 'open' : r.end! < today ? 'late' : undefined} style={{ gridColumn: `${r.bar[0]} / ${r.bar[1] + 1}` }} /> : <em>{year}년 기간 아님</em>}</span>
          <span className={`end${r.end && r.end < today ? ' late' : ''}`}>{r.end ? shortDate(r.end) : '마감일 없음'}</span>
        </Link>)}
        <div className="plan-bar-row axis" aria-hidden="true"><span className="nm" /><span className="track">{Array.from({ length: 12 }, (_, i) => <small key={i}>{i + 1}</small>)}</span><span className="end">월</span></div>
      </div>}
    </section>
  )
}

function Month({ day, events, today, nameOf }: { day: string; events: PlanEvent[]; today: string; nameOf: (id: string | null) => string }) {
  const [pick, setPick] = useState<string | null>(null)
  const byDay = useMemo(() => { const m = new Map<string, PlanEvent[]>(); for (const e of events) m.set(e.date, [...(m.get(e.date) ?? []), e]); return m }, [events])
  const shown = pick ? byDay.get(pick) ?? [] : events
  return <>
    <section className="plan-card plan-cal" aria-label="달력">
      <div className="plan-cal-h">{['월', '화', '수', '목', '금', '토', '일'].map(w => <span key={w}>{w}</span>)}</div>
      <div className="plan-cal-b">{planGrid(day).map((d, i) => {
        if (!d) return <div key={i} className="plan-day out" />
        const list = byDay.get(d) ?? []
        return <div key={d} className={`plan-day${d === today ? ' today' : ''}${i % 7 > 4 ? ' rest' : ''}${pick === d ? ' on' : ''}`}>
          <button type="button" className="d" aria-pressed={pick === d} aria-label={`${shortDate(d)} 일정 ${list.length}건`} onClick={() => setPick(pick === d ? null : d)}>{Number(d.slice(8))}{list.length > 3 && <em>{list.length}건</em>}</button>
          {/* 칸이 좁으면 제목 대신 종류마다 건수 (제목은 아래 목록에) */}
          {list.length > 0 && <div className="plan-sum">{(Object.keys(SHORT) as PlanKind[]).map(x => [x, list.filter(e => e.kind === x)] as const).filter(([, v]) => v.length).map(([x, v]) => <span key={x} className={v.some(e => e.late) ? 'late' : undefined}>{SHORT[x]} {v.length}</span>)}</div>}
          {list.slice(0, 3).map(e => <Link key={e.key} to={e.to} className={`plan-ev k-${e.kind}${e.late ? ' late' : ''}${e.done ? ' done' : ''}`} title={`${PLAN_KINDS[e.kind]} · ${e.title}`}>{SHORT[e.kind]} · {e.title}</Link>)}
        </div>
      })}</div>
    </section>
    <section className="plan-card"><SectionHead title={pick ? `${shortDate(pick)} (${weekday(pick)}) 일정` : '이 달 일정'} count={shown.length} right={pick ? <button type="button" className="btn-ghost" onClick={() => setPick(null)}>이 달 모두</button> : undefined} /><List events={shown} today={today} nameOf={nameOf} /></section>
  </>
}

function List({ events, today, nameOf }: { events: PlanEvent[]; today: string; nameOf: (id: string | null) => string }) {
  if (!events.length) return <Empty>이 기간에 등록된 일정이 없습니다.</Empty>
  return (
    <table className="plan-t plan-list">
      <thead><tr><th>날짜</th><th>내용</th><th className="opt">구분</th><th>담당</th></tr></thead>
      <tbody>{events.map((e, i) => <tr key={e.key} className={e.done ? 'done' : undefined}>
        <td className={e.late ? 'late' : undefined}>{events[i - 1]?.date === e.date ? '' : <>{e.date === today ? <b>오늘</b> : `${shortDate(e.date)} ${weekday(e.date)}`}</>}</td>
        <td><Link to={e.to}>{e.title}</Link><em>{[PLAN_KINDS[e.kind], e.note, e.divs.map(divName).join(' · ')].filter(Boolean).join(' · ')}</em></td>
        <td className="opt">{e.done ? <Badge>완료</Badge> : e.late ? <Badge tone="red">지남</Badge> : e.date < today ? '–' : <Badge>예정</Badge>}</td>
        <td>{e.kind === 'tax' ? '–' : nameOf(e.owner)}</td>
      </tr>)}</tbody>
    </table>
  )
}

function Progress({ rows, today, nameOf }: { rows: PlanRow[]; today: string; nameOf: (id: string | null) => string }) {
  return (
    <section className="plan-card"><SectionHead title="프로젝트 진행" count={rows.length} right="끝낸 업무 / 전체" />
      {!rows.length ? <Empty>진행 중인 프로젝트가 없습니다.</Empty> : <table className="plan-t plan-prog">
        <thead><tr><th>프로젝트</th><th>담당</th><th>업무</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.id}>
          <td><Link to={`/projects?id=${r.id}`}>{r.name}</Link><em className={r.next && r.next < today ? 'late' : undefined}>{r.next ? `다음 마감 ${shortDate(r.next)}${r.next < today ? ' 지남' : ''}` : '다음 마감 없음'}</em></td>
          <td>{nameOf(r.owner)}</td>
          <td>{r.total ? <><span>{r.done} / {r.total}</span><i className="meter" aria-hidden="true"><i style={{ width: `${(r.done / r.total) * 100}%` }} /></i></> : '등록 없음'}</td>
        </tr>)}</tbody>
      </table>}
    </section>
  )
}

function Checks({ data, today }: { data: PlanData; today: string }) {
  const list = planChecks(data, today)
  return (
    <section className="plan-card"><SectionHead title="확인할 것" count={list.length} />
      {!list.length ? <Empty>빠진 마감일과 담당이 없습니다.</Empty> : <ul className="plan-checks">{list.map(c => <li key={c.key}><Link to={c.to}><span>{c.text}</span><b className={['late', 'tax', 'item', 'blocked'].includes(c.key) ? 'late' : undefined}>{c.n}건</b></Link></li>)}</ul>}
    </section>
  )
}
