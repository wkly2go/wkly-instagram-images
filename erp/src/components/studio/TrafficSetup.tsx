// 방문 · 검색 통계 연결 (2026-12-25 대표 '모든 포탈에 유입량을 포함한 분석데이타를 일일보고해') — '채널 연결' 카드 안의 두 줄, 관리자가 처음 한 번만
// 읽기만 한다. 토큰과 열쇠는 금고에만 있고 화면에 다시 나오지 않는다
import { useState } from 'react'
import { KeyRound, Link2 } from 'lucide-react'
import { Button } from '../ui'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { analyticsCode } from '../../lib/gdrive'
import type { TrafficResult, TrafficStatus } from '../../lib/trafficApi'

const demo = !import.meta.env.VITE_SUPABASE_URL
const Problem = ({ r }: { r?: TrafficResult }) => r && !r.ok ? <span className="ve-error">{r.error} {r.fix && <a className="rv-link" href={r.fix} target="_blank" rel="noreferrer">켜는 화면 열기</a>}</span> : null

export function TrafficSetup() {
  const { api, version, bump, toast } = useApp()
  const { data } = useAsync(() => api.trafficStatus(), [api, version], null as TrafficStatus | null)
  const [busy, setBusy] = useState('')
  const [key, setKey] = useState('')
  if (!data) return null
  const run = async (name: string, work: () => Promise<string>) => {
    setBusy(name)
    try { toast(await work()) } catch (e) { toast(friendlyError(e)) } finally { setBusy(''); bump() }
  }
  const google = () => run('google', async () => {
    const id = demo ? 'demo' : await api.getGoogleClientId()
    if (!id) return '회사 구글 로그인 연결이 먼저 필요합니다. (드라이브 설정)'
    const r = await api.connectAnalytics(demo ? 'demo' : await analyticsCode(id))
    return r.ga4?.ok && r.gsc?.ok ? '구글 방문과 검색 통계를 연결했습니다.' : '연결했습니다. 아래에 남은 일을 확인해 주세요.'
  })
  const bing = () => run('bing', async () => { await api.saveBingKey(key.trim()); setKey(''); await api.refreshTraffic(); return '빙 열쇠를 등록했습니다.' })
  const again = () => run('again', async () => { await api.refreshTraffic(); return '다시 확인했습니다.' })
  const { ga4, gsc, bing: b } = data.info ?? {}
  const bad = data.google && (!ga4?.ok || !gsc?.ok) || data.bing && !b?.ok
  return (
    <>
      <li><div><b>구글 방문 · 검색 통계</b>
        {!data.google ? <span>홈페이지 애널리틱스와 서치 콘솔을 볼 수 있는 회사 구글 계정으로 로그인하고 모두 허용해 주세요. 읽기만 합니다.</span>
          : ga4?.ok && gsc?.ok ? <span>매일 아침 자동으로 받습니다.</span>
          : <><Problem r={ga4} /><Problem r={gsc} /></>}</div>
        {bad && <Button kind="outline" size="sm" disabled={!!busy} onClick={() => void again()}>{busy === 'again' ? '확인하는 중' : '다시 확인'}</Button>}
        <Button kind={data.google ? 'outline' : 'primary'} size="sm" disabled={!!busy} onClick={() => void google()}><Link2 size={14} /> {busy === 'google' ? '연결하는 중' : data.google ? '다시 연결' : '구글 통계 연결'}</Button></li>
      <li><div><b>빙 검색 통계</b>{data.bing && (b?.ok ? <span>매일 아침 자동으로 받습니다.</span> : <Problem r={b} />)}</div>
        {(!data.bing || b && !b.ok) && <form className="cs-key" autoComplete="off" onSubmit={e => { e.preventDefault(); void bing() }}>
          <ol>
            <li><a href="https://www.bing.com/webmasters" target="_blank" rel="noreferrer">빙 웹마스터 도구</a>의 오른쪽 위 설정에서 API Access를 엽니다.</li>
            <li>Generate API Key로 만든 열쇠를 아래에 붙여 넣고 등록을 누릅니다.</li>
          </ol>
          <div><input className="input" type="password" autoComplete="new-password" value={key} aria-label="빙 열쇠" placeholder="열쇠 붙여 넣기" onChange={e => setKey(e.target.value)} />
            <Button kind="primary" size="sm" type="submit" disabled={!!busy || key.trim().length < 20}><KeyRound size={14} /> {busy === 'bing' ? '확인하는 중' : '등록'}</Button></div>
        </form>}</li>
    </>
  )
}
