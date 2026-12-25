// 구글 광고 스크립트 두 가지 (2026-12-25) — 관리자가 복사해 구글 애즈에 한 번 넣는다
//  더위클리 계정: 비용 받기 · 한도 지키기 (서버 함수 ad-autopilot 의 google)
//  아트리어 계정: 비용 · 성과를 회사 드라이브 시트에 적기만 (서버 함수 ad-google-report 가 읽음 · 열쇠 없음 · 광고를 켜거나 끄지 않음)
import { useState } from 'react'
import { Copy } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { friendlyError } from '../lib/api'
import { dateTimeLabel } from '../lib/date'
import { ask } from './Ask'
import { Button, SectionHead } from './ui'

export function GoogleAdsGuard() {
  const { api, toast } = useApp()
  const [busy, setBusy] = useState<'guard' | 'report' | null>(null)
  const info = useAsync(() => api.googleReportInfo(), [api], null)
  const copy = async (what: 'guard' | 'report') => {
    if (what === 'guard' && !(await ask('스크립트를 복사할까요?\n\n복사할 때마다 새 열쇠가 들어갑니다. 앞서 넣은 스크립트가 있으면 이것으로 바꿔 넣어야 합니다.'))) return
    setBusy(what)
    try { await navigator.clipboard.writeText(await (what === 'guard' ? api.googleGuardScript() : api.googleReportScript())); toast(`복사했습니다. ${what === 'guard' ? '더위클리' : '아트리어'} 구글 애즈 스크립트에 붙여 넣어 주세요.`) }
    catch (e) { toast(e instanceof Error && e.name !== 'NotAllowedError' ? e.message : '복사하지 못했습니다. 다시 눌러 주세요.') } finally { setBusy(null) }
  }
  const button = (what: 'guard' | 'report') => <Button kind="outline" size="sm" disabled={!!busy} onClick={() => void copy(what)}><Copy size={13} /> {busy === what ? '만드는 중…' : '스크립트 복사'}</Button>
  return (<>
    <section className="ap-sec">
      <SectionHead title="구글 광고 한도 지키기 · 더위클리 계정" right={button('guard')} />
      <p className="ap-note">구글 애즈 › 도구 › 일괄 작업 › 스크립트에 새로 붙여 넣고, 권한을 허용한 뒤 빈도를 매시간으로 정해 주세요. 승인된 집행안이 있는 동안 비용을 받아 오고, 한도에 닿으면 구글 광고를 멈춥니다. 스크립트에 열쇠가 들어 있으니 다른 곳에는 붙여 넣지 마세요.</p>
    </section>
    <section className="ap-sec">
      <SectionHead title="구글 광고 성과 받기 · 아트리어 계정" right={button('report')} />
      <p className="ap-note">아트리어 구글 애즈에 넣어 둔 스크립트가 매시간 비용과 노출, 클릭, 전환을 회사 드라이브의 시트에 적고, 인트라넷이 30분마다 읽어 옵니다. 광고를 켜거나 끄지 않습니다. 멈췄을 때만 스크립트를 복사해 다시 넣어 주세요.</p>
      <p className="ap-note">{info.error && !info.loading ? `받은 기록을 확인하지 못했습니다. ${friendlyError(info.error)}` : info.loading ? '받은 기록 확인 중' : info.data ? `마지막으로 받은 때 ${dateTimeLabel(info.data.at)}` : '아직 받은 적이 없습니다.'}</p>
    </section>
  </>)
}
