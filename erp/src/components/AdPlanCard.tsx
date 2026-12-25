// 대시보드 맨 위의 광고 집행안: 대표가 총액과 기간을 보고 승인, 멈추기는 누구나 바로 (2026-12-25)
//  평소에는 한 줄(대표 '최종 승인칸은 결제만하면 끝나는 것이니깐 크기를 줄여도 좋아'). 나머지는 '내용 보기'와 승인 창에.
import { useState } from 'react'
import { CircleStop, ExternalLink } from 'lucide-react'
import { useAction, useApp, useAsync } from '../lib/app'
import type { AdPlan } from '../lib/adPlan'
import { mediaGroups } from '../lib/adPlanMedia'
import { KIND_LABEL, type AutopilotAction } from '../lib/adAutopilotApi'
import { dateTimeLabel, manwon, shortDate, todayKey } from '../lib/date'
import { Link } from '../lib/router'
import { Button, Field, Modal } from './ui'

export function AdPlanCard() {
  const { api, me, version } = useApp()
  const { run, busy } = useAction()
  const [ask, setAsk] = useState<{ plan: AdPlan; approve: boolean } | null>(null)
  const [show, setShow] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const { data } = useAsync(() => api.adPlans(), [api, version], [] as AdPlan[])
  const live = data.filter(p => p.status === '승인 대기' || (p.status === '승인' && p.end_on >= todayKey()))
  const past = data.filter(p => !live.includes(p)), shown = live.find(p => p.id === show)
  if (!data.length) return null
  const admin = me?.role === 'admin' && !me.is_agent
  const open = (plan: AdPlan, approve: boolean) => { setNote(''); setAsk({ plan, approve }) }
  return (
    <>
      {live.map(p => (
        <section key={p.id} className="pb-plan" aria-label="광고 집행안">
          <div className="pb-plan-line">
            <h2>{p.title}</h2>
            <span><b>{manwon(p.total)}</b> {p.vat && <span className="pb-sub">{p.vat}</span>}</span>
            <span>{shortDate(p.start_on)} – {shortDate(p.end_on)}</span>
            <span className="pb-btns">
              <Button kind="outline" size="sm" onClick={() => setShow(p.id)}>내용 보기</Button>
              {p.status === '승인' ? <Button kind="outline" size="sm" disabled={busy} onClick={() => run(() => api.adPlanStop(p.id), '자동 집행을 멈췄습니다. 메타, 구글, ChatGPT 광고는 각 광고 관리자에서 꺼 주세요')}><CircleStop size={14} /> 자동 집행 멈추기</Button>
                : admin ? <><Button className="primary" size="sm" disabled={busy} onClick={() => open(p, true)}>승인</Button><Button kind="outline" size="sm" disabled={busy} onClick={() => open(p, false)}>반려</Button></>
                : <span className="pb-sub">대표 승인을 기다림</span>}
            </span>
          </div>
        </section>
      ))}
      {past.length > 0 && <details className="pb-past"><summary>지난 광고 집행안 {past.length}건</summary><ul>{past.map(p => <li key={p.id}><b>{p.title}</b> <span>{manwon(p.total)}</span> <span>{shortDate(p.start_on)} – {shortDate(p.end_on)}</span> <span>{p.status === '승인' ? '기간 끝남' : p.status}</span><Stamp plan={p} /></li>)}</ul></details>}
      {shown && <Modal title={shown.title} wide onClose={() => setShow(null)}><Content plan={shown} /></Modal>}
      {ask && <Modal title={ask.approve ? '광고비 최종 승인' : '집행안 반려'} onClose={() => setAsk(null)} actions={<>
        <Button kind="outline" onClick={() => setAsk(null)}>닫기</Button>
        <Button className="primary" disabled={busy} onClick={async () => { if (await run(() => api.adPlanDecide(ask.plan, ask.approve, note), ask.approve ? '승인했습니다' : '반려했습니다')) setAsk(null) }}>{ask.approve ? `총액 ${manwon(ask.plan.total)} 승인` : '반려'}</Button>
      </>}>
        <p>{ask.plan.title}</p>
        <p>총액 {manwon(ask.plan.total)} {ask.plan.vat} · {shortDate(ask.plan.start_on)} – {shortDate(ask.plan.end_on)}</p>
        {ask.approve && <Split plan={ask.plan} />}
        {ask.approve && <p>이 총액과 기간 안에서는 광고마다 다시 묻지 않고 자동으로 집행합니다. 총액이나 기간을 늘리려면 다시 승인받습니다.</p>}
        <Field label={ask.approve ? '남길 말 (선택)' : '반려 이유 (선택)'}><textarea rows={3} value={note} maxLength={1000} onChange={e => setNote(e.target.value)} /></Field>
      </Modal>}
    </>
  )
}

/** 광고에서 바꾼 것: 자동 운영이 남긴 기록을 최신순으로 (관리자만 읽을 수 있는 기록) */
export function AdChanges() {
  const { api, me, version } = useApp()
  const admin = me?.role === 'admin'
  const { data } = useAsync(() => (admin ? api.autopilotActions() : Promise.resolve([])), [api, version, admin], [] as AutopilotAction[])
  if (!data.length) return null
  return (
    <section className="pb-card" aria-label="광고에서 바꾼 것"><h2>광고에서 바꾼 것</h2>
      <ul className="pb-changes">{data.slice(0, 5).map(a => <li key={a.id}><b>{a.ad_name || a.campaign_name}</b> <span className="pb-sub">{shortDate(a.day)} {KIND_LABEL[a.kind]} {a.status}{a.from_budget != null && a.to_budget != null && ` ${manwon(a.from_budget)} → ${manwon(a.to_budget)}`}</span><span>{a.reason}</span></li>)}</ul>
      <Link to="/review?s=ads&tab=autopilot">모두 보기</Link>
    </section>
  )
}

/** 집행안 전체 내용 (창으로 띄워 대시보드가 밀리지 않게) */
function Content({ plan: p }: { plan: AdPlan }) {
  return (
    <div className="pb">
      <p>총액 <b>{manwon(p.total)}</b> {p.vat} · {shortDate(p.start_on)} – {shortDate(p.end_on)}</p>
      <div className="pb-plan-body">
        <Split plan={p} />
        <dl className="pb-rules">{([['목표', p.goal], ['한 달 뒤 판단', p.success], ['저절로 멈춤', p.stop_rules], ['소재 기준', p.creative_rules], ['설명', p.body]] as const).filter(x => x[1]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v.split('\n').filter(l => l.trim()).map((l, i) => <p key={i}>{l}</p>)}</dd></div>)}</dl>
      </div>
      {p.tests.length > 0 && <section className="pb-tests"><h3>A/B 시험 순서</h3><ol>{p.tests.map((t, i) => <li key={i}><b>{i + 1}. {t.name} <span className="pb-sub">{t.days}일</span></b><p>{t.what}</p><p className="pb-sub">판단: {t.judge}</p></li>)}</ol></section>}
      {p.samples.length > 0 && <ul className="pb-links">{p.samples.filter(s => s.url.startsWith('https://')).map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer"><ExternalLink size={13} aria-hidden="true" /> {s.label || '견본 소재'}</a></li>)}</ul>}
      <Stamp plan={p} />
    </div>
  )
}

/** 매체별 금액: 회사마다 묶고 금액은 한 세로줄에 (승인 창에서도 같은 표) */
function Split({ plan: p }: { plan: AdPlan }) {
  if (!p.media.length) return null
  return <div className="pb-split"><ul>{mediaGroups(p.media).flatMap(g => [
    <li key={g.name} className="co"><span>{g.name}</span><b>{manwon(g.amount)}</b><span className="pb-sub">{g.note}</span></li>,
    ...g.lines.map(m => <li key={`${g.name} ${m.name}`}><span>{m.name}</span><b>{manwon(m.amount)}</b><span className="pb-sub">{m.note}</span></li>),
  ])}</ul></div>
}

/** 누가 언제 정했는지 */
function Stamp({ plan: p }: { plan: AdPlan }) {
  if (!p.decided_at) return null
  return <p className="pb-sub">{dateTimeLabel(p.decided_at)} {p.decider?.name} {p.status === '반려' ? '반려' : '승인'}{p.decide_note && `: ${p.decide_note}`}{p.stopped_at && ` / ${dateTimeLabel(p.stopped_at)} ${p.stopper ? `${p.stopper.name} 멈춤` : '기간 끝남'}. 네이버 광고는 한 시간 안에 꺼집니다. 메타, 구글, ChatGPT 광고는 각 광고 관리자에서 꺼 주세요.`}</p>
}
