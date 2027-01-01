// AI 팀·비용 › Claude Console 맨 위: 이번 달 AI 몫 (2026-12-27 대표 지시 '클로드 콘솔의 사용을 월 한도에 맞출 수 있게')
import { useState } from 'react'
import { useApp, useAsync } from '../lib/app'
import { usd, usedPct } from '../lib/adminConsole'
import { AI_USES, BUDGET_GROUPS, budgetLine, budgetState, readLimit, WHEN_OUT, type AiBudget as Budget, type AiUse } from '../lib/aiBudget'
import { Badge, SectionHead } from './ui'

const LIMITS = 'https://platform.claude.com/spending/spend-limits'

export function AiBudget() {
  const { api, version, bump, toast } = useApp()
  const b = useAsync<Budget | null>(() => api.aiBudget().catch(() => null), [api, version], null).data
  const [val, setVal] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!b) return null
  const next = val == null ? null : readLimit(val)
  const save = async () => {
    if (next == null) return
    setBusy(true)
    try { await api.setAiBudgetLimit(next); toast('한도를 바꿨습니다.'); setVal(null); bump() }
    catch (e) { toast(e instanceof Error ? e.message : '바꾸지 못했습니다.') } finally { setBusy(false) }
  }
  const pick = async (key: string, use: AiUse) => {
    setBusy(true)
    try { await api.setAiUse(key, use); toast('바꿨습니다'); bump() }
    catch (e) { toast(e instanceof Error ? e.message : '바꾸지 못했습니다.') } finally { setBusy(false) }
  }
  const free = async (on: boolean) => {
    setBusy(true)
    try { await api.setAiSpare(on); toast('바꿨습니다'); bump() }
    catch (e) { toast(e instanceof Error ? e.message : '바꾸지 못했습니다.') } finally { setBusy(false) }
  }
  const trend = async (on: boolean) => {
    setBusy(true)
    try { await api.setTrendSelf(on); toast('바꿨습니다'); bump() }
    catch (e) { toast(e instanceof Error ? e.message : '바꾸지 못했습니다.') } finally { setBusy(false) }
  }
  return (
    <section className="card acon abud" data-no-fold>
      <SectionHead title="이번 달 AI 몫" count={`${usd(b.spent)} / ${usd(b.cap)}`} />
      <p className="abud-line">{budgetLine(b)}</p>
      <div className="acon-meter" title={`${usedPct(b.spent, b.cap)}%`}><i style={{ width: `${usedPct(b.spent, b.cap)}%` }} /></div>
      <p className="abud-help">필요할 때만: 사람이 누르거나 물을 때만 AI를 씁니다.</p>
      <table className="acon-table abud-table">
        <thead><tr><th>하는 일</th><th className="num">쓴 돈</th><th className="num">몫</th><th>상태</th><th>쓰는 방법</th></tr></thead>
        <tbody>{b.groups.map(g => { const state = budgetState(g, b); return (
          <tr key={g.key}>
            <td><b>{BUDGET_GROUPS[g.key]?.name ?? g.key}</b><small>{BUDGET_GROUPS[g.key]?.use}</small></td>
            <td className="num mono">{usd(g.spent)}</td>
            <td className="num mono">{usd(g.share)}</td>
            <td><Badge tone={state === '멈춤' ? 'red' : 'outline'}>{state}</Badge></td>
            <td className="abud-use">
              <div className="seg sm" role="radiogroup" aria-label={`${BUDGET_GROUPS[g.key]?.name ?? g.key} 쓰는 방법`}>
                {AI_USES.map(([k, name]) => <button key={k} type="button" role="radio" aria-checked={(g.use ?? 'auto') === k} className={(g.use ?? 'auto') === k ? 'on' : ''} disabled={busy} onClick={() => { if ((g.use ?? 'auto') !== k) void pick(g.key, k) }}>{name}</button>)}
              </div>
            </td>
          </tr>
        ) })}</tbody>
      </table>
      {b.trend_self != null && (
        <div className="abud-spare">
          <b>트렌드 원고 저절로 쓰기</b>
          <div className="seg sm" role="radiogroup" aria-label="트렌드 원고 저절로 쓰기">
            {([[true, '켜기'], [false, '끄기']] as const).map(([on, name]) => <button key={name} type="button" role="radio" aria-checked={b.trend_self === on} className={b.trend_self === on ? 'on' : ''} disabled={busy} onClick={() => { if (b.trend_self !== on) void trend(on) }}>{name}</button>)}
          </div>
          <span>{!b.trend_self ? '누를 때만 씁니다' : b.groups.some(g => g.key === 'write' && g.use === 'off') ? '원고가 AI 없이라 쉽니다' : '빈 날을 나흘 앞까지 채우고, 원고 몫을 다 쓰면 멈춥니다'}</span>
        </div>
      )}
      {b.spare && (
        <div className="abud-spare">
          <b>한도에 닿으면 무료 AI로 잇기</b>
          <div className="seg sm" role="radiogroup" aria-label="한도에 닿으면 무료 AI로 잇기">
            {([[true, '쓰기'], [false, '쓰지 않기']] as const).map(([on, name]) => <button key={name} type="button" role="radio" aria-checked={b.spare!.on === on} className={b.spare!.on === on ? 'on' : ''} disabled={busy} onClick={() => { if (b.spare!.on !== on) void free(on) }}>{name}</button>)}
          </div>
          <span>{b.spare.on ? `오늘 ${b.spare.calls}번 답함 · 하루 몫의 ${usedPct(b.spare.used, b.spare.day)}% 씀` : '한도에 닿으면 모두 쉽니다'}</span>
        </div>
      )}
      {b.forecast != null && <p className="abud-fore">하루 평균 <b>{usd(b.day_usd ?? 0)}</b> · 이 속도면 달 끝에 <b>{usd(b.forecast)}</b></p>}
      <div className="abud-foot">
        {val == null ? (
          <><span>Console 한도 <b>{usd(b.limit)}</b></span><button type="button" className="btn sm" onClick={() => setVal(String(b.limit))}>한도 바꾸기</button><a href={LIMITS} target="_blank" rel="noreferrer">Console 에서 확인</a></>
        ) : (
          <><label>Console 한도(달러) <input className="input" inputMode="decimal" value={val} onChange={e => setVal(e.target.value)} /></label>
            <button type="button" className="btn sm primary" disabled={busy || next == null} onClick={() => void save()}>저장</button>
            <button type="button" className="btn sm" onClick={() => setVal(null)}>취소</button></>
        )}
      </div>
      <details className="abud-out">
        <summary>다 쓰면 어떻게 되나요</summary>
        <dl>{WHEN_OUT.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>
      </details>
      <p className="acon-note">비서와 릴스는 몫의 70%를 날짜보다 빨리 쓰면 가벼운 모델로 바꿔 아낍니다. 릴스, 원고, 댓글이 남긴 몫은 다른 일이 쓰지 못합니다. 매달 1일 오전 9시에 새로 시작합니다. 여기 숫자를 바꿔도 Console 의 한도는 바뀌지 않으니 두 곳을 같게 맞춰 주세요.</p>
    </section>
  )
}
