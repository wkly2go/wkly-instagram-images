// 경영 계획 2단계 칸들 (2027-01-02 대표 '2단계 시작') — 매출 달성 · 수금 예정 · 계획 항목. 셈은 lib/planMoney.ts
//  금액은 관리자에게만 서버가 준다. 자료가 없는 회사는 0 이 아니라 '확인 안 됨'
import { useState, type FormEvent } from 'react'
import { useAction, useApp } from '../lib/app'
import { manwon, shortDate } from '../lib/date'
import { commaInput } from '../lib/moneyInput'
import { ADMIN_KINDS, ITEM_KINDS, STAGES, cashLines, itemDone, itemProblem, itemStopped, moneyRows, quartersOf, type Co, type ItemKind, type PlanGoals, type PlanItem, type PlanItemDraft, type PlanMoney, type PlanRates } from '../lib/planMoney'
import type { PlanView } from '../lib/planBoard'
import { Link } from '../lib/router'
import { ask } from './Ask'
import { Badge, Button, Empty, Field, Modal, SectionHead } from './ui'

const NAMES: Record<Co | 'ALL', string> = { TW: '더위클리', AR: '아트리어', ALL: '합산' }
const off = <span className="sub">확인 안 됨</span>
const amt = (n: number | null) => (n == null ? off : manwon(n))
const pct = (n: number | null) => (n == null ? off : `${Math.round(n * 100)}%`)
const Meter = ({ v }: { v: number | null }) => (v == null ? null : <i className="meter" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, v * 100))}%` }} /></i>)

export function MoneyCard({ money, goals, div, view, day, today, onGoals }: { money: PlanMoney | null; goals: PlanGoals | null; div: 'AR' | 'TW' | 'RS' | null; view: PlanView; day: string; today: string; onGoals: () => void }) {
  const head = (right: string) => <SectionHead title={view === 'year' ? '매출 달성' : '이 달 매출'} right={<>{right} <Button kind="outline" size="sm" onClick={onGoals}>목표 고치기</Button></>} />
  if (!money || !goals) return <section className="plan-card">{head('')}<Empty>매출 자료를 받지 못했습니다.</Empty></section>
  const m = Number(day.slice(5, 7)), year = Number(day.slice(0, 4)), thisYear = today.startsWith(String(year)), now = thisYear ? Number(today.slice(5, 7)) : year < Number(today.slice(0, 4)) ? 12 : 0
  const keep = (k: Co | 'ALL') => !div || k === div
  const rows = (view === 'year' ? moneyRows(money, goals, 1, 12) : moneyRows(money, goals, m, m)).filter(r => keep(r.key))
  const until = now ? moneyRows(money, goals, 1, now) : []
  const blank = rows.reduce((n, r) => n + r.dealBlank, 0)
  return (
    <section className="plan-card" aria-label="매출 달성">
      {head('부가세 별도')}
      <table className="plan-t plan-money">
        <thead><tr><th>회사</th><th className="opt">목표</th><th>매출</th><th>달성률</th>{view === 'year' && <th className="opt">이번 달까지 목표</th>}<th className="opt">들어온 돈</th><th className="opt">수주</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.key}>
          <th scope="row">{NAMES[r.key]}{r.key !== 'ALL' && <em>{r.last ? `계산서 ${shortDate(r.last)}까지` : '계산서 없음'}</em>}</th>
          <td className="opt">{r.goal == null ? <span className="sub">{r.key === 'ALL' ? '회사 사이 금액을 적어 주세요' : '목표 없음'}</span> : manwon(r.goal)}</td><td>{amt(r.sales)}{r.goal != null && <em className="only-s">목표 {manwon(r.goal)}</em>}</td><td>{pct(r.rate)}<Meter v={r.rate} /></td>
          {view === 'year' && <td className="opt">{amt(until.find(x => x.key === r.key)?.goal ?? null)}</td>}
          <td className="opt">{r.paid == null ? '–' : manwon(r.paid)}</td><td className="opt">{r.dealN == null ? '–' : <>{r.dealN}건{!!r.dealSum && <em>{manwon(r.dealSum)}</em>}</>}</td>
        </tr>)}</tbody>
      </table>
      {view === 'year' && <table className="plan-t plan-quarter">
        <thead><tr><th>분기 목표</th>{[1, 2, 3, 4].map(q => <th key={q}>{q}분기</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={r.key}><th scope="row">{NAMES[r.key]}</th>{r.quarters.map((q, i) => <td key={i}>{amt(q.goal)}{q.sales != null && Math.ceil(now / 3) > i && <em>매출 {manwon(q.sales)}</em>}</td>)}</tr>)}</tbody>
      </table>}
      <p className="plan-note">매출은 올린 세금계산서 기준입니다. 합산은 두 회사 사이 거래를 뺀 금액입니다.{view === 'year' && !goals.quarters_set && ' 분기 목표는 똑같이 나눈 제안입니다.'}{blank > 0 && ` 수주 ${blank}건은 계약 금액이 비어 있습니다.`}</p>
    </section>
  )
}

/** 팀원: 금액 없이 비율만 */
export function RateCard({ rates, div }: { rates: PlanRates; div: 'AR' | 'TW' | 'RS' | null }) {
  const keys = (['TW', 'AR', 'ALL'] as const).filter(k => !div || k === div)
  if (!keys.length) return null
  return <section className="plan-card" aria-label="매출 달성률"><SectionHead title="매출 달성률" right="세금계산서 기준" /><div className="plan-rates">{keys.map(k => <div key={k}><span>{NAMES[k]}</span>{pct(rates[k] == null ? null : rates[k]! / 100)}<Meter v={rates[k] == null ? null : rates[k]! / 100} /></div>)}</div></section>
}

export function CashCard({ money, div, from, to, today, span }: { money: PlanMoney; div: Co | null; from: string; to: string; today: string; span: string }) {
  const lines = cashLines(money, div, from, to, today)
  return (
    <section className="plan-card" aria-label="수금과 지급 예정"><SectionHead title="수금 · 지급 예정" right="부가세 포함" />
      <ul className="plan-checks plan-cash">{lines.map(l => <li key={l.key}><Link to="/ledger"><span>{l.label.replace('이 기간', span)}</span><em>{l.n}건</em><b className={l.late && l.n ? 'late' : undefined}>{manwon(l.sum)}</b></Link></li>)}</ul>
    </section>
  )
}

export function ItemsCard({ items, here, admin, today, nameOf }: { items: PlanItem[] | null; here: string; admin: boolean; today: string; nameOf: (id: string | null) => string }) {
  const [closed, setClosed] = useState(false)
  const ended = (i: PlanItem) => itemDone(i) || itemStopped(i), list = (items ?? []).filter(i => closed || !ended(i)), hidden = (items ?? []).filter(ended).length
  return (
    <section className="plan-card" aria-label="계획 항목">
      <SectionHead title="계획 항목" count={list.length} right={<>{hidden > 0 && <button type="button" className="btn-ghost" onClick={() => setClosed(!closed)}>{closed ? '끝난 것 숨기기' : `끝난 것 ${hidden}`}</button>} {admin && <Link to={`${here}&item=new`} className="btn btn-outline btn-sm">더하기</Link>}</>} />
      {!items ? <Empty>계획 항목을 받지 못했습니다.</Empty> : !list.length ? <Empty>{admin ? '아이템, 신사업, 인허가, 투자, 결정할 일을 더해 주세요.' : '등록된 계획 항목이 없습니다.'}</Empty> : <table className="plan-t plan-items">
        <thead><tr><th>내용</th><th>단계</th><th>날짜</th><th className="opt">담당</th></tr></thead>
        {ITEM_KINDS.filter(k => list.some(i => i.kind === k)).map(k => <tbody key={k}>
          <tr className="g"><th colSpan={4} scope="rowgroup">{k}</th></tr>
          {list.filter(i => i.kind === k).map(i => <tr key={i.id} className={ended(i) ? 'done' : undefined}>
            <td><Link to={`${here}&item=${i.id}`}>{i.title}</Link><em>{[i.company && NAMES[i.company], i.amount != null && manwon(i.amount), admin && i.admin_only && '관리자만'].filter(Boolean).join(' · ')}</em>{i.blocked && <em className="late">막힘: {i.blocked}</em>}</td>
            <td><Badge>{i.stage}</Badge></td>
            <td className={!ended(i) && i.due_on && i.due_on < today ? 'late' : undefined}>{i.due_on ? shortDate(i.due_on) : '없음'}</td>
            <td className="opt">{nameOf(i.owner_id)}</td>
          </tr>)}
        </tbody>)}
      </table>}
    </section>
  )
}

const EMPTY: PlanItemDraft = { kind: '아이템', company: null, title: '', stage: '구상', start_on: null, due_on: null, owner_id: null, project_id: null, blocked: null, note: null, amount: null, admin_only: false }
export function ItemForm({ item, admin, mine, onClose }: { item: PlanItem | null; admin: boolean; mine: boolean; onClose: () => void }) {
  const { api, profiles } = useApp(), { busy, run } = useAction()
  const [d, setD] = useState<PlanItemDraft>(() => { if (!item) return EMPTY; const { id: _i, updated_at: _u, ...rest } = item; return rest })
  const [why, setWhy] = useState<string | null>(null)
  const set = (p: Partial<PlanItemDraft>) => { setD({ ...d, ...p }); setWhy(null) }
  const can = admin || mine
  const save = async (e: FormEvent) => {
    e.preventDefault()
    const bad = itemProblem(d)
    if (bad) return setWhy(bad)
    if (await run(() => api.savePlanItem(item?.id ?? null, d), '저장했습니다.')) onClose()
  }
  const remove = async () => { if (item && (await ask(`'${item.title}' 항목을 지울까요? 달력과 목록에서 사라집니다.`)) && (await run(() => api.removePlanItem(item.id), '지웠습니다.'))) onClose() }
  return (
    <Modal title={item ? '계획 항목' : '계획 항목 더하기'} onClose={onClose} actions={can ? <>{item && admin && <Button kind="outline" disabled={busy} onClick={() => void remove()}>지우기</Button>}<Button type="submit" form="plan-item" disabled={busy}>저장</Button></> : undefined}>
      <form id="plan-item" onSubmit={e => void save(e)}><fieldset className="plan-form" disabled={!can || busy}>
        <Field label="종류"><select className="input" value={d.kind} disabled={!admin} onChange={e => { const kind = e.target.value as ItemKind; set({ kind, stage: STAGES[kind][0], amount: kind === '투자' ? d.amount : null }) }}>{ITEM_KINDS.map(k => <option key={k} value={k}>{k}{ADMIN_KINDS.includes(k) ? ' (관리자만 봄)' : ''}</option>)}</select></Field>
        <Field label="단계"><select className="input" value={d.stage} onChange={e => set({ stage: e.target.value })}>{STAGES[d.kind].map(s => <option key={s}>{s}</option>)}</select></Field>
        <div className="wide"><Field label="제목"><input className="input" value={d.title} maxLength={120} autoFocus={!item} onChange={e => set({ title: e.target.value })} /></Field></div>
        <Field label="회사"><select className="input" value={d.company ?? ''} onChange={e => set({ company: (e.target.value || null) as Co | null })}><option value="">공통</option><option value="TW">더위클리</option><option value="AR">아트리어</option></select></Field>
        <Field label="담당"><select className="input" value={d.owner_id ?? ''} disabled={!admin} onChange={e => set({ owner_id: e.target.value || null })}><option value="">없음</option>{profiles.filter(p => p.active !== false || p.id === d.owner_id).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="시작일"><input className="input" type="date" value={d.start_on ?? ''} onChange={e => set({ start_on: e.target.value || null })} /></Field>
        <Field label={d.kind === '결정' ? '결정할 날' : '마감일'}><input className="input" type="date" value={d.due_on ?? ''} onChange={e => set({ due_on: e.target.value || null })} /></Field>
        {d.kind === '투자' && <div className="wide"><Field label="금액"><input className="input" inputMode="numeric" defaultValue={manwon(d.amount)} onInput={commaInput} onChange={e => { const n = e.target.value.replace(/\D/g, ''); set({ amount: n ? Number(n) : null }) }} /></Field></div>}
        <div className="wide"><Field label="막힌 이유"><input className="input" value={d.blocked ?? ''} maxLength={300} onChange={e => set({ blocked: e.target.value })} /></Field></div>
        <div className="wide"><Field label="메모"><textarea className="input" rows={3} value={d.note ?? ''} maxLength={500} onChange={e => set({ note: e.target.value })} /></Field></div>
        {admin && !ADMIN_KINDS.includes(d.kind) && <label className="wide plan-only"><input type="checkbox" checked={d.admin_only} onChange={e => set({ admin_only: e.target.checked })} /> 관리자만 보기</label>}
      </fieldset>{!can && <p className="plan-note">고칠 수 있는 사람은 담당자와 관리자입니다.</p>}{why && <p className="plan-warn" role="alert">{why}</p>}</form>
    </Modal>
  )
}

const LINES = [['wkly', '더위클리'], ['arterior', '아트리어'], ['inner', '두 회사 사이 거래']] as const
export function GoalForm({ year, goals, onClose }: { year: number; goals: PlanGoals; onClose: () => void }) {
  const { api } = useApp(), { busy, run } = useAction()
  const [v, setV] = useState(() => Object.fromEntries(LINES.map(([k]) => [k, { total: goals[`${k}_revenue_krw`] ?? null, q: quartersOf(goals[`${k}_revenue_krw`], goals[`${k}_quarters`])?.map(Math.round) ?? [0, 0, 0, 0] }])) as Record<string, { total: number | null; q: number[] }>)
  const num = (s: string) => Number(s.replace(/\D/g, '') || 0), sum = (q: number[]) => q.reduce((a, b) => a + b, 0)
  const all = (v.wkly.total ?? 0) + (v.arterior.total ?? 0) - (v.inner.total ?? 0)
  const wrong = LINES.filter(([k]) => v[k].total != null && sum(v[k].q) !== v[k].total)
  const save = async (e: FormEvent) => {
    e.preventDefault()
    const g: PlanGoals = { quarters_set: true }
    for (const [k] of LINES) if (v[k].total != null) { g[`${k}_revenue_krw`] = v[k].total!; g[`${k}_quarters`] = v[k].q }
    if (!wrong.length && (await run(() => api.savePlanGoals(year, g), '저장했습니다.'))) onClose()
  }
  return (
    <Modal title={`${year}년 매출 목표`} wide onClose={onClose} actions={<Button type="submit" form="plan-goal" disabled={busy || wrong.length > 0}>저장</Button>}>
      <form id="plan-goal" className="plan-goal" onSubmit={e => void save(e)}>
        {LINES.map(([k, l]) => <fieldset key={k} disabled={busy}><legend>{l}</legend>
          <label className="all">연간<input className="input" inputMode="numeric" defaultValue={manwon(v[k].total)} onInput={commaInput} onChange={e => { const t = num(e.target.value), q = Math.floor(t / 4); setV({ ...v, [k]: { total: e.target.value ? t : null, q: [q, q, q, t - q * 3] } }) }} /></label>
          {[0, 1, 2, 3].map(i => <label key={`${i}-${v[k].total}`}>{i + 1}분기<input className="input" inputMode="numeric" defaultValue={manwon(v[k].q[i])} onInput={commaInput} onChange={e => setV({ ...v, [k]: { ...v[k], q: v[k].q.map((x, j) => (j === i ? num(e.target.value) : x)) } })} /></label>)}
        </fieldset>)}
        <p className="plan-note">합산 목표 {manwon(all)} (두 회사 사이 거래를 뺀 금액)</p>
        {wrong.map(([k, l]) => <p key={k} className="plan-warn" role="alert">{l}: 분기 합계가 연간보다 {manwon(Math.abs(sum(v[k].q) - v[k].total!))} {sum(v[k].q) > v[k].total! ? '많습니다' : '적습니다'}.</p>)}
      </form>
    </Modal>
  )
}
