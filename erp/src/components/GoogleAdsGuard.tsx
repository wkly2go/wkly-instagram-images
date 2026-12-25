// 구글 광고 비용 받기 · 한도 지키기 (2026-12-25 · 서버 함수 ad-autopilot 의 google) — 관리자가 스크립트를 복사해 구글 애즈에 한 번 넣는다
import { useState } from 'react'
import { Copy } from 'lucide-react'
import { useApp } from '../lib/app'
import { ask } from './Ask'
import { Button, SectionHead } from './ui'

export function GoogleAdsGuard() {
  const { api, toast } = useApp()
  const [busy, setBusy] = useState(false)
  const copy = async () => {
    if (!(await ask('스크립트를 복사할까요?\n\n복사할 때마다 새 열쇠가 들어갑니다. 앞서 넣은 스크립트가 있으면 이것으로 바꿔 넣어야 합니다.'))) return
    setBusy(true)
    try { await navigator.clipboard.writeText(await api.googleGuardScript()); toast('복사했습니다. 구글 애즈 스크립트에 붙여 넣어 주세요.') }
    catch (e) { toast(e instanceof Error && e.name !== 'NotAllowedError' ? e.message : '복사하지 못했습니다. 다시 눌러 주세요.') } finally { setBusy(false) }
  }
  return (
    <section className="ap-sec">
      <SectionHead title="구글 광고 한도 지키기" right={<Button kind="outline" size="sm" disabled={busy} onClick={() => void copy()}><Copy size={13} /> {busy ? '만드는 중…' : '스크립트 복사'}</Button>} />
      <p className="ap-note">구글 애즈 › 도구 › 일괄 작업 › 스크립트에 새로 붙여 넣고, 권한을 허용한 뒤 빈도를 매시간으로 정해 주세요. 승인된 집행안이 있는 동안 비용을 받아 오고, 한도에 닿으면 구글 광고를 멈춥니다. 스크립트에 열쇠가 들어 있으니 다른 곳에는 붙여 넣지 마세요.</p>
    </section>
  )
}
