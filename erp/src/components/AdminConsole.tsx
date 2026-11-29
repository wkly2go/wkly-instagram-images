// 관리 › 작은 대시보드 + Claude Console(에이전트 · 세션 · 사용량 · 결제) + 사용 중인 API
// (2026-11-29 대표 '관리 페이지에 대시보드가 필요해, 작은 스케일로' · '클로드 콘솔의 모든 세션과 에이전트 · 사용량과 결제금액 · 사용중인 모든 api 정보')
// 읽기만. 열쇠 값은 보여 주지 않음 — 금고에 들어 있는지만.
import { useState } from 'react'
import { useApp, useAsync } from '../lib/app'
import { API_CATALOG, apiState, estimatedBalance, isAdminKey, monthTotal, unlistedSecrets, usd, usedPct, type ConsoleCostState, type ConsoleOverview } from '../lib/adminConsole'
import { SectionHead } from './ui'
import './AdminConsole.css'

const when = (s: string | null) => (s ? new Date(s).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '—')
const day = (s?: string) => (s ? new Date(s).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' }) : '—')
const secs = (a: string, b: string | null) => (b ? `${Math.max(1, Math.round((+new Date(b) - +new Date(a)) / 1000))}초` : '진행 중')
const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n))
const model = (m: string) => m.replace(/^claude-/, '').replace(/-\d+-\d+$/, '')
const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`

type Tab = 'agents' | 'sessions' | 'usage'

function useOverview() {
  const { api, version } = useApp()
  return useAsync<ConsoleOverview | null>(() => api.adminConsoleOverview().catch(() => null), [api, version], null).data
}
/** 관리 화면: 작은 대시보드 + 사용 중인 API */
export function AdminConsole() {
  const data = useOverview()
  return data ? <Parts data={data} show="admin" /> : null
}
/** AI 팀·비용 › Claude Console: 에이전트 · 세션 · 사용량 · 결제 (2026-11-29 대표 'ai에 관련된 것은 모두 ai 팀비용에 넣어') */
export function ClaudeConsole() {
  const data = useOverview()
  return data ? <Parts data={data} show="ai" /> : <p className="t-cap">Claude Console 기록은 운영 계정의 관리자에게만 보입니다.</p>
}
/** Console 실제 비용: 관리자용 열쇠를 한 번 넣으면 하루 네 번 자동으로 받음 (열쇠는 금고에만 · 다시 보여 주지 않음) */
function ConsoleCostBox({ data }: { data: ConsoleOverview }) {
  const { api, version, bump, toast } = useApp()
  const st = useAsync<ConsoleCostState | null>(() => api.anthropicConsoleCost().catch(() => null), [api, version], null).data
  const [val, setVal] = useState('')
  const [busy, setBusy] = useState(false)
  const [edit, setEdit] = useState(false)
  if (!st) return null
  const cost = st.cost
  const credit = data.billing.credit
  const est = estimatedBalance(credit?.balance_usd, credit?.balance_as_of, cost)
  const run = async (fn: () => Promise<{ ok?: boolean; error?: string }>, done: string) => {
    setBusy(true)
    try { const r = await fn(); toast(r.ok ? done : `Console 에서 받지 못했습니다: ${r.error ?? '알 수 없음'}`); setVal(''); setEdit(false); bump() }
    catch (e) { toast(e instanceof Error ? e.message : '처리하지 못했습니다.') } finally { setBusy(false) }
  }
  return (
    <div className="acon-key">
      <h4>Console 실제 비용 {st.has_key && <small>열쇠 넣음 {day(st.key_set_at ?? undefined)}</small>}</h4>
      {st.has_key && cost?.ok && (
        <dl>
          <dt>이번 달 ({cost.month})</dt><dd>{usd(cost.month_usd)} <small>{when(cost.synced_at ?? null)} 받음</small></dd>
          <dt>지난달</dt><dd>{usd(cost.prev_month_usd)}</dd>
          {est != null && <><dt>어림 잔액</dt><dd>{usd(est)} <small>{day(credit?.balance_as_of)} 기록 잔액 − 그 뒤 쓴 금액</small></dd></>}
        </dl>
      )}
      {st.has_key && cost && !cost.ok && <p className="acon-note">마지막 시도 실패: {cost.error} — 열쇠가 만료 · 삭제됐으면 새 열쇠로 바꿔 넣어 주세요.</p>}
      {(!st.has_key || edit) ? (
        <>
          <ol className="acon-steps">
            <li><a href="https://platform.claude.com/settings/admin-keys" target="_blank" rel="noreferrer">Claude Console › 설정 › Admin keys</a> 를 엽니다.</li>
            <li>‘Create admin key’ → 이름 <b>wkly-intranet</b> → 만들기. 한 번만 보이는 열쇠를 복사합니다.</li>
            <li>아래 칸에 붙여 넣고 ‘저장’. 끝입니다 — 그 뒤로는 하루 네 번 자동으로 받습니다.</li>
          </ol>
          <div className="acon-keyrow">
            <input className="input" type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-admin… 붙여 넣기" value={val} onChange={e => setVal(e.target.value)} aria-label="Claude Console 관리자용 열쇠" />
            <button type="button" className="btn btn-blue btn-sm" disabled={busy || !isAdminKey(val)} onClick={() => void run(() => api.setAnthropicAdminKey(val.trim()), '열쇠를 넣고 비용을 받았습니다.')}>{busy ? '확인 중' : '저장'}</button>
            {edit && <button type="button" className="btn btn-outline btn-sm" onClick={() => { setEdit(false); setVal('') }}>취소</button>}
          </div>
          {val && !isAdminKey(val) && <p className="acon-note">관리자용 열쇠는 sk-ant-admin 으로 시작합니다. 일반 API 열쇠(sk-ant-api…)는 넣지 마세요.</p>}
          <p className="acon-note">열쇠는 금고에만 들어가고 화면 · 기록에 다시 나오지 않습니다. 인트라넷은 이 열쇠로 비용 보고만 읽습니다. 이 열쇠 자체는 Console 관리 권한 전체를 가지므로 다른 곳에 붙여 넣지 마세요. Admin keys 메뉴는 Console 조직의 관리자에게만 보입니다. 잔액 · 청구서는 Console 이 API 로 주지 않아 비용만 실제 값입니다.</p>
        </>
      ) : (
        <p className="acon-keyrow">
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void run(() => api.refreshAnthropicCost(), 'Console 비용을 다시 받았습니다.')}>{busy ? '받는 중' : '지금 다시 받기'}</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setEdit(true)}>열쇠 바꾸기</button>
        </p>
      )}
    </div>
  )
}
function Parts({ data, show }: { data: ConsoleOverview; show: 'admin' | 'ai' }) {
  const [tab, setTab] = useState<Tab>('agents')
  const d = data.dash
  const used = monthTotal(data)
  const credit = data.billing.credit
  const con = credit?.console
  const limit = con?.org_month_limit_usd ?? credit?.monthly_credit_usd ?? null
  const maxDay = Math.max(0.01, ...data.usage.days.map(x => x.usd))
  const apis = API_CATALOG.map(e => ({ ...e, state: apiState(e, data.secrets) }))
  const extra = unlistedSecrets(data.secrets)
  const subs = d.subs.map(s => (s.currency === 'USD' ? usd(s.monthly) : won(s.monthly))).join(' + ') || '—'

  return (
    <>
      {show === 'admin' && <section className="adash" data-no-fold aria-label="관리 대시보드">
        <div><span>팀원</span><b>{d.members}</b><i>AI 팀원 {d.ai_members}</i></div>
        <div><span>API 에이전트</span><b>{d.agents_on}<small>/{d.agents_all}</small></b><i>24시간 실행 {d.runs_24h}</i></div>
        <div className={d.runs_failed_24h + d.cron_failed_24h ? 'warn' : ''}><span>실패 (24시간)</span><b>{d.runs_failed_24h + d.cron_failed_24h}</b><i>에이전트 {d.runs_failed_24h} · 예약 {d.cron_failed_24h}</i></div>
        <div><span>AI 이번 달</span><b>{usd(used)}</b><i>{limit ? `한도 ${usd(limit)} 의 ${usedPct(used, limit)}%` : '계산값'}</i></div>
        <div><span>크레딧 잔액</span><b>{credit?.balance_usd != null ? usd(credit.balance_usd) : '—'}</b><i>{credit?.balance_as_of ? `${day(credit.balance_as_of)} 기록` : '기록 없음'}</i></div>
        <div><span>구독 (월)</span><b className="sm">{subs}</b><i>{d.subs_n}개</i></div>
        <div><span>연결된 API</span><b>{apis.filter(a => a.state === '연결됨').length}<small>/{apis.filter(a => a.keys.length).length}</small></b><i>열쇠 없음 {apis.filter(a => a.state === '열쇠 없음').length}</i></div>
        <div><span>DB</span><b>{d.db_mb}<small>MB</small></b><i>예약 작업 {d.cron_jobs}</i></div>
      </section>}

      {show === 'ai' && <section className="card acon" data-no-fold>
        <SectionHead title="Claude Console" count={`에이전트 ${data.agents.length} · 이번 달 ${usd(used)}`} />
        <div className="seg acon-seg" role="tablist">
          {([['agents', '에이전트'], ['sessions', '세션'], ['usage', '사용량 · 결제']] as [Tab, string][]).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>
          ))}
        </div>

        {tab === 'agents' && (
          <div className="acon-scroll"><table className="acon-table">
            <thead><tr><th>코드</th><th>이름</th><th>담당 메뉴 · 사람</th><th>모델</th><th>시각</th><th>Console</th><th className="num">이번 달 실행</th><th className="num">비용</th><th>마지막 실행</th></tr></thead>
            <tbody>{data.agents.map(a => (
              <tr key={a.code} className={a.enabled ? '' : 'off'}>
                <td className="mono">{a.code}</td>
                <td>{a.name}{!a.enabled && <em> 꺼짐</em>}</td>
                <td className="sub">{[a.menu, a.owner].filter(Boolean).join(' · ') || '—'}</td>
                <td>{model(a.model)}</td>
                <td className="mono">{(a.times ?? []).join(' ') || '—'}</td>
                <td className="mono sub" title={a.console_agent_id ? `${a.console_agent_id}\n${a.console_env_id ?? ''}` : 'Console 에 등록되지 않음 (Messages 방식)'}>{a.console ? a.console_agent_id!.slice(0, 14) + '…' : '미등록'}</td>
                <td className="num mono">{a.runs}{a.failed > 0 && <em className="red"> 실패 {a.failed}</em>}</td>
                <td className="num mono">{usd(a.usd)}</td>
                <td className="sub">{when(a.last_run_at)} {a.last_status ?? ''}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}

        {tab === 'sessions' && (
          <div className="acon-scroll"><table className="acon-table">
            <thead><tr><th>시작</th><th>에이전트</th><th>상태</th><th>모델</th><th className="num">걸린 시간</th><th className="num">토큰 (입력 / 출력)</th><th className="num">검색 · 도구</th><th className="num">비용</th><th>세션 번호</th></tr></thead>
            <tbody>{data.sessions.map(s => (
              <tr key={s.id}>
                <td className="mono">{when(s.started_at)}</td>
                <td>{s.name}{s.by_hand && <em> 직접 지시</em>}</td>
                <td className={s.error ? 'red' : ''} title={s.error || undefined}>{s.status}</td>
                <td>{model(s.model)}</td>
                <td className="num mono">{secs(s.started_at, s.finished_at)}</td>
                <td className="num mono">{k(s.tokens_in)} / {k(s.tokens_out)}</td>
                <td className="num mono">{s.web} · {s.tools}</td>
                <td className="num mono">{usd(s.usd)}</td>
                <td className="mono sub">{s.session_id ?? 'Messages 방식'}</td>
              </tr>
            ))}</tbody>
          </table><p className="acon-note">최근 40건. 세션 내용은 Claude Console 의 세션 화면에서 그 번호로 찾아 볼 수 있습니다.</p></div>
        )}

        {tab === 'usage' && (
          <div className="acon-usage">
            <div className="acon-bill">
              <dl>
                <dt>이번 달 사용 (계산값)</dt><dd>{usd(used)} <small>에이전트 {usd(data.usage.agents_usd)} · {data.usage.agents_runs}회 / 그 밖 {usd(data.usage.other_usd)} · {data.usage.other_calls}회</small></dd>
                <dt>Console 이 보여 준 이번 달</dt><dd>{con?.org_month_used_usd != null ? `${usd(con.org_month_used_usd)} / ${usd(con.org_month_limit_usd)}` : '—'} <small>{credit?.balance_as_of ? `${day(credit.balance_as_of)} 화면 기준` : ''}</small></dd>
                <dt>크레딧 잔액</dt><dd>{credit?.balance_usd != null ? usd(credit.balance_usd) : '—'} <small>{credit?.balance_as_of ? `${day(credit.balance_as_of)} 기록` : ''}{credit?.monthly_credit_usd ? ` · 매달 ${usd(credit.monthly_credit_usd)} 충전` : ''}</small></dd>
                <dt>실제 결제 금액</dt><dd>{credit?.paid_allowed ? '유료 사용 허용됨' : '$0.00'} <small>{credit?.paid_allowed ? '' : '크레딧 안에서만 사용 · 결제 수단 없음'}</small></dd>
                <dt>한도</dt><dd>에이전트 월 {usd(data.billing.agent_budget?.monthly_usd)} <small>전체 월 {usd(data.billing.month_cap)}</small></dd>
              </dl>
              {limit ? <div className="acon-meter" title={`${usedPct(used, limit)}%`}><i style={{ width: `${usedPct(used, limit)}%` }} /></div> : null}
              <ul className="acon-grants">{(credit?.grants ?? []).map(g => (
                <li key={g.name}><b>{g.name}</b><span>{g.left_usd != null ? `${usd(g.left_usd)} / ${usd(g.total_usd)}` : ''}</span><span className="sub">{g.expires_at ? `${day(g.expires_at)} 까지${g.assumed ? ' (자동 넘김)' : ''}` : ''}</span></li>
              ))}</ul>
              <ConsoleCostBox data={data} />
              <p className="acon-note">잔액 · 결제 금액은 일반 API 열쇠로 읽을 수 없어, Console 결제 화면에서 본 값을 기록한 것입니다. 사용액은 호출마다 토큰으로 계산한 값이라 Console 청구와 조금 다를 수 있습니다.</p>
            </div>
            <div className="acon-side">
              <div className="acon-days" aria-label="최근 14일 사용액">
                {data.usage.days.map(x => <span key={x.day} title={`${x.day} ${usd(x.usd)}`}><i style={{ height: `${Math.max(2, Math.round((x.usd / maxDay) * 100))}%` }} /><em>{x.day.slice(8)}</em></span>)}
              </div>
              <table className="acon-table tight">
                <thead><tr><th>어디서</th><th>모델</th><th className="num">호출</th><th className="num">비용</th></tr></thead>
                <tbody>
                  {data.usage.by_model.map(m => <tr key={`a-${m.model}`}><td>API 에이전트</td><td>{model(m.model)}</td><td className="num mono">{m.runs}</td><td className="num mono">{usd(m.usd)}</td></tr>)}
                  {data.usage.by_source.map(m => <tr key={`s-${m.source}-${m.model}`}><td>{m.source}</td><td>{model(m.model)}</td><td className="num mono">{m.calls}</td><td className="num mono">{usd(m.usd)}</td></tr>)}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>}

      {show === 'admin' && <section className="card acon">
        <SectionHead title="사용 중인 API" count={`${apis.length}개`} />
        <div className="acon-scroll"><table className="acon-table">
          <thead><tr><th>서비스</th><th>어디에 쓰나</th><th>상태</th><th>요금</th><th>열쇠 이름</th><th>넣는 곳</th></tr></thead>
          <tbody>{apis.map(a => (
            <tr key={a.name}>
              <td><b>{a.name}</b></td>
              <td className="sub">{a.use}</td>
              <td className={a.state === '열쇠 없음' ? 'red' : a.state === '확인 불가' ? 'sub' : ''}>{a.state}</td>
              <td>{a.cost}</td>
              <td className="mono sub">{a.keys.join(' · ') || '—'}</td>
              <td className="sub">{a.where}</td>
            </tr>
          ))}</tbody>
        </table></div>
        <p className="acon-note">열쇠 값은 어디에도 보여 주지 않습니다 — 금고에 들어 있는지만 확인합니다. '확인 불가'는 열쇠가 DB 밖(서버 함수 비밀 · 각 서비스)에 있어 여기서 볼 수 없는 것입니다.{extra.length ? ` 목록에 없는 금고 이름: ${extra.join(', ')}` : ''}</p>
      </section>}
    </>
  )
}
