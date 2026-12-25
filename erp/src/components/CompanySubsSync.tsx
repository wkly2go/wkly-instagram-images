// 프로그램 구독 표 위: 마지막으로 메일을 확인한 때 · 처음 보는 결제 고르기 · 구독 창 안의 메일 기록 (2026-12-25)
import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import type { CompanySubEvent, CompanySubsStatus } from '../lib/companySubsApi'
import { money } from '../lib/companyRules'

const md = (s: string) => `${s.slice(5, 7)}/${s.slice(8, 10)}`
const kst = (at: string) => { const s = new Date(Date.parse(at) + 9 * 3600_000).toISOString(); return `${md(s)} ${s.slice(11, 16)}` }
const paid = (e: CompanySubEvent) => (e.amount != null && e.currency ? money(e.amount, e.currency) : '금액 안 적힘')

export function SubsSyncBar() {
  const { api, version, bump, toast } = useApp()
  const st = useAsync<CompanySubsStatus | null>(() => api.companySubsStatus(), [api, version], null)
  const events = useAsync<CompanySubEvent[]>(() => api.listCompanySubEvents(), [api, version], [])
  const [busy, setBusy] = useState('')
  const run = async (key: string, job: () => Promise<string>) => {
    setBusy(key)
    try { toast(await job()) } catch (e) { toast(e instanceof Error ? e.message : '처리하지 못했습니다.') } finally { setBusy(''); bump() }
  }
  const ask = events.data.filter(e => e.state === '확인 필요')
  const s = st.data
  return (
    <>
      <div className="subs-sync">
        <span>매일 08:40 에 회사 메일의 결제 · 갱신 · 해지를 읽어 고칩니다.</span>
        {s && <span className={s.ok ? undefined : 'bad'}>{s.ok ? `마지막 확인 ${kst(s.at)}` : `${kst(s.at)} 확인 실패 · ${s.error ?? ''}`}</span>}
        <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void run('now', async () => {
          const r = await api.refreshCompanySubs()
          return !r ? '확인이 오래 걸립니다. 잠시 뒤 다시 열어 주세요.' : r.ok ? '메일을 확인했습니다.' : r.error ?? '확인하지 못했습니다.'
        })}><RefreshCw size={12} /> {busy === 'now' ? '확인 중' : '지금 확인'}</button>
      </div>
      {ask.length > 0 && (
        <div className="subs-ask" role="group" aria-label="구독인지 확인할 결제">
          <b>메일에서 찾은 결제 {ask.length}건 · 구독이면 추가해 주세요</b>
          {ask.map(e => (
            <div key={e.id}>
              <span className="t">{e.service}<i>{[e.plan, e.sender].filter(Boolean).join(' · ')}</i></span>
              <span className="n">{md(e.happened_on)} · {e.kind === '실패' ? '결제 실패' : paid(e)}</span>
              <span className="a">
                <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void run(e.id, async () => { await api.decideCompanySubEvent(e.id, true); return '구독에 추가했습니다.' })}>추가</button>
                <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => void run(e.id, async () => { await api.decideCompanySubEvent(e.id, false); return '다시 묻지 않습니다.' })}>구독 아님</button>
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

/** 고치기 창 아래: 이 구독으로 온 메일 최근 6건 */
export function SubMailLog({ subId }: { subId: string }) {
  const { api, version } = useApp()
  const events = useAsync<CompanySubEvent[]>(() => api.listCompanySubEvents(), [api, version], [])
  const mine = events.data.filter(e => e.sub_id === subId).slice(0, 6)
  if (!mine.length) return null
  return (
    <div className="subs-log">
      <b>메일에서 확인한 내역</b>
      {mine.map(e => (
        <div key={e.id}><span>{md(e.happened_on)}</span><span>{e.kind}</span>
          <span>{e.next_on ? `${md(e.next_on)} 까지` : e.kind === '결제' || e.kind === '새 구독' ? paid(e) : ''}{e.prev_amount != null && e.currency ? ` (전에 적힌 금액 ${money(e.prev_amount, e.currency)})` : ''}</span></div>
      ))}
    </div>
  )
}
