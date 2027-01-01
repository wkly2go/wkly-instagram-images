// 회사 자료실 › 회사 자료 아래의 팀별 계획 (2027-01-01 사업계획서 탭을 없애고 합침 · 2026-12-25 대표 '각팀별 사업계획이 필요해 … 인트라넷에서 바로 ai를 활용해서 수정가능하도록 만들어 … 담당자를 지정하고')
//  - 담당 AI 는 수정안만 남기고, 사람이 고른 것만 문서에 반영한다. 이전 글은 DB 가 늘 보관
//  - 경영총괄 · 투자유치(admin_only)는 관리자에게만 내려온다(DB 권한)
import { useEffect, useMemo, useState } from 'react'
import { History, Lock, Pencil, Printer, Sparkles } from 'lucide-react'
import { Badge, Button, Chip, Empty, Loading } from './ui'
import { ReportBody } from './Reports'
import { useAction, useApp, useAsync } from '../lib/app'
import { dateTimeLabel } from '../lib/date'
import { useRouter } from '../lib/router'
import { MODEL_LABEL } from '../lib/apiAgentsApi'
import { ASK_PRESETS, OP_LABEL, isRunning, lineDiff, nearChanges, type BusinessPlan, type PlanRequest, type PlanVersion } from '../lib/plans'
import './BusinessPlans.css'

export default function BusinessPlans() {
  const { api, version, me, profileName } = useApp()
  const { query, navigate } = useRouter()
  const { run, busy } = useAction()
  const plans = useAsync(() => api.listPlans(), [api, version], [] as BusinessPlan[])
  const requests = useAsync(() => api.listPlanRequests(), [api, version], [] as PlanRequest[])
  // 고치던 글은 다른 계획을 보고 와도 남음
  const [drafts, setDrafts] = useState<Record<string, { body: string; seen: string }>>({})
  const [history, setHistory] = useState(false)
  const plan = plans.data.find(p => p.key === query.get('plan')) ?? plans.data[0]
  const waiting = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of requests.data) if (r.status === '제안') m.set(r.plan_key, (m.get(r.plan_key) ?? 0) + 1)
    return m
  }, [requests.data])
  const running = requests.data.some(r => isRunning(r))
  const { reload } = requests
  useEffect(() => {
    if (!running) return
    const t = window.setInterval(reload, 5000)
    return () => window.clearInterval(t)
  }, [running, reload])
  useEffect(() => setHistory(false), [plan?.key])

  if (plans.loading) return null
  if (plans.error) return <Empty>사업계획서를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</Empty>
  if (!plan) return null // 팀별 계획이 없으면 위의 자료 카드만 보인다
  const mine = requests.data.filter(r => r.plan_key === plan.key)
  const draft = drafts[plan.key]
  const drop = () => setDrafts(({ [plan.key]: _, ...rest }) => rest)

  return (
    <div className="bp">
      <nav className="bp-list" aria-label="사업계획서 목록">
        {plans.data.map(p => (
          <button type="button" key={p.key} className={`bp-item${p.key === plan.key ? ' on' : ''}`} aria-current={p.key === plan.key} onClick={() => navigate(`/company?plan=${p.key}`)}>
            <b>{p.title.replace(/ 사업계획$/, '')}{p.admin_only && <Lock size={12} aria-label="관리자만" />}</b>
            <span>{p.agent_name}{waiting.get(p.key) ? <em>수정안 {waiting.get(p.key)}</em> : null}</span>
          </button>
        ))}
      </nav>
      <div className="bp-main">
        <header className="bp-head">
          <div>
            <h2 className="tx-title">{plan.title}</h2>
            <p className="tx-sub">{plan.company} · 담당 {plan.agent_name} ({MODEL_LABEL[plan.model] ?? plan.model}) · {dateTimeLabel(plan.updated_at)} {plan.updated_by ? `${profileName(plan.updated_by)} ` : ''}{plan.updated_via}{plan.admin_only ? ' · 관리자만 보임' : ''}</p>
          </div>
          <div className="row wrap gap-6">
            {draft
              ? <><Button size="sm" disabled={busy || draft.body === plan.body} onClick={() => void run(async () => { await api.savePlan(plan.key, draft.body, draft.seen); drop() }, '저장했습니다.')}>저장</Button>
                <Button size="sm" kind="outline" disabled={busy} onClick={drop}>취소</Button></>
              : <><Button size="sm" kind="outline" onClick={() => setDrafts(d => ({ ...d, [plan.key]: { body: plan.body, seen: plan.updated_at } }))}><Pencil size={13} />고치기</Button>
                <Button size="sm" kind="outline" aria-expanded={history} onClick={() => setHistory(h => !h)}><History size={13} />이전 글</Button>
                <Button size="sm" kind="outline" onClick={() => void import('../lib/printDoc').then(m => m.printText(plan.title, plan.body, me.name))}><Printer size={13} />출력 · PDF</Button></>}
          </div>
        </header>
        {history && !draft && <Versions plan={plan} onDone={() => setHistory(false)} />}
        {!draft && <Ask plan={plan} requests={mine} onAsked={reload} />}
        {mine.filter(r => r.status === '제안').map(r => <Proposal key={r.id} r={r} plan={plan} />)}
        {draft
          ? <textarea className="input bp-edit" value={draft.body} onChange={e => setDrafts(d => ({ ...d, [plan.key]: { ...draft, body: e.target.value } }))} aria-label={`${plan.title} 본문`} />
          : <article className="bp-doc"><ReportBody body={plan.body} /></article>}
      </div>
    </div>
  )
}

/** 담당 AI 에게 맡기기 + 맡긴 일의 상태 */
function Ask({ plan, requests, onAsked }: { plan: BusinessPlan; requests: PlanRequest[]; onAsked: () => void }) {
  const { api, me } = useApp()
  const { run, busy } = useAction()
  const [text, setText] = useState('')
  const now = requests.find(r => isRunning(r))
  const last = requests[0]
  const done = requests.filter(r => !isRunning(r) && r.status !== '제안').slice(0, 5)
  const send = (t: string) => run(async () => { await api.askPlanAgent(plan.key, t); setText(''); onAsked() }, `${plan.agent_name}에게 맡겼습니다.`)
  return (
    <section className="bp-ask" aria-label="담당 AI 에게 맡기기">
      <form className="bp-ask-row" onSubmit={e => { e.preventDefault(); if (text.trim()) void send(text.trim()) }}>
        <textarea className="input" rows={2} maxLength={4000} value={text} disabled={!!now} onChange={e => setText(e.target.value)} placeholder={`${plan.agent_name}에게 고칠 내용을 적어 주세요. 예) 2분기 할 일을 두 가지로 줄여 줘`} aria-label="고칠 내용" />
        <Button size="sm" type="submit" disabled={busy || !!now || !text.trim()}><Sparkles size={13} />담당 AI 에게 맡기기</Button>
      </form>
      {now
        ? <p className="bp-now" role="status">{plan.agent_name}가 수정안을 쓰고 있습니다. 1~3분 걸리고, 다른 화면에 다녀와도 이어집니다.</p>
        : <div className="row wrap gap-6">{ASK_PRESETS.map(p => <Chip key={p.label} title={p.text} onClick={() => { if (!busy) void send(p.text) }}>{p.label}</Chip>)}</div>}
      {!now && last && (last.status === '의견' || last.status === '실패') && (
        <div className="bp-reply"><b>{last.status === '실패' ? '끝내지 못했습니다' : `${plan.agent_name}의 답`}</b><p>{last.summary}</p></div>
      )}
      {done.length > 0 && (
        <details className="bp-done">
          <summary>지난 부탁 {done.length}건</summary>
          <ul>{done.map(r => <li key={r.id}><Badge tone="gray">{r.status === '작성 중' ? '멈춤' : r.status}</Badge> {r.instruction.length > 70 ? `${r.instruction.slice(0, 70)}…` : r.instruction} <span className="tx-sub">{dateTimeLabel(r.created_at)}{r.requested_by === me.id ? ' · 나' : ''}</span></li>)}</ul>
        </details>
      )}
    </section>
  )
}

function Proposal({ r, plan }: { r: PlanRequest; plan: BusinessPlan }) {
  const { api } = useApp()
  const { run, busy } = useAction()
  const [off, setOff] = useState<Set<number>>(new Set())
  const picked = r.edits.map((_, i) => i).filter(i => !off.has(i))
  return (
    <section className="bp-prop" aria-label="담당 AI 수정안">
      <h3 className="tx-em">{plan.agent_name}의 수정안 {r.edits.length}곳 <span className="tx-sub">{dateTimeLabel(r.done_at ?? r.created_at)}</span></h3>
      <p>{r.summary}</p>
      {r.edits.map((e, i) => (
        <div key={i} className={`bp-change${off.has(i) ? ' off' : ''}`}>
          <label><input type="checkbox" checked={!off.has(i)} onChange={() => setOff(s => { const n = new Set(s); if (!n.delete(i)) n.add(i); return n })} /><b>{e.heading}</b><Badge tone="gray">{OP_LABEL[e.op]}</Badge></label>
          {e.reason && <p className="tx-sub">{e.reason}</p>}
          <div className="bp-diff">
            {nearChanges(lineDiff(e.op === 'add' ? '' : e.before, e.after)).map((d, k) => d.kind === 'gap'
              ? <div key={k} className="gap">그대로인 {d.n}줄</div>
              : <div key={k} className={d.kind}><span aria-label={d.kind === 'del' ? '지금' : d.kind === 'add' ? '바뀔 글' : undefined}>{d.kind === 'del' ? '−' : d.kind === 'add' ? '+' : ''}</span><p>{d.text.replace(/^#+\s*/, '').replace(/\*\*/g, '')}</p></div>)}
          </div>
        </div>
      ))}
      <div className="row wrap gap-6">
        <Button size="sm" disabled={busy || !picked.length} onClick={() => void run(() => api.decidePlanRequest(r.id, picked), '문서에 반영했습니다. 앞 글은 이전 글에 남아 있습니다.')}>고른 것 반영 ({picked.length})</Button>
        <Button size="sm" kind="outline" disabled={busy} onClick={() => void run(() => api.decidePlanRequest(r.id, []), '수정안을 거절했습니다.')}>모두 거절</Button>
      </div>
    </section>
  )
}

function Versions({ plan, onDone }: { plan: BusinessPlan; onDone: () => void }) {
  const { api, version, profileName } = useApp()
  const { run, busy } = useAction()
  const list = useAsync(() => api.listPlanVersions(plan.key), [plan.key, version], [] as PlanVersion[])
  const [open, setOpen] = useState<number | null>(null)
  if (list.loading) return <Loading />
  if (!list.data.length) return <Empty>아직 이전 글이 없습니다. 문서를 고치면 앞 글이 여기에 남습니다.</Empty>
  return (
    <ul className="bp-versions" aria-label="이전 글">
      {list.data.map(v => (
        <li key={v.id}>
          <div className="row wrap gap-6">
            <b>{dateTimeLabel(v.updated_at)}</b><span className="tx-sub">{v.updated_by ? `${profileName(v.updated_by)} ` : ''}{v.updated_via}</span><span className="bp-grow" />
            <Button size="sm" kind="ghost" aria-expanded={open === v.id} onClick={() => setOpen(o => o === v.id ? null : v.id)}>{open === v.id ? '닫기' : '보기'}</Button>
            <Button size="sm" kind="outline" disabled={busy} onClick={() => void run(async () => { await api.savePlan(plan.key, v.body, plan.updated_at, true); onDone() }, '이 글로 되돌렸습니다.')}>이 글로 되돌리기</Button>
          </div>
          {open === v.id && <div className="bp-old"><ReportBody body={v.body} /></div>}
        </li>
      ))}
    </ul>
  )
}
