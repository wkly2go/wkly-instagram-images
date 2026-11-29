// 내 비서 설정 단추 — 창(이름 · 지침 · 업무 노트 · 권한)은 누를 때만 불러옴 (첫 화면 묶음에 넣지 않음)
import { lazy, Suspense, useState } from 'react'
import { Settings } from 'lucide-react'

const AssistantSettingsModal = lazy(() => import('./AssistantSettingsModal').then(m => ({ default: m.AssistantSettingsModal })))

/** '내 비서' 버튼 옆 설정 버튼 */
export function AssistantSettingsButton({ className = 'icon-btn sm' }: { className?: string }) {
  const [open, setOpen] = useState(() => typeof location !== 'undefined' && new URLSearchParams(location.search).get('assistant') === 'permissions')
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-label="내 비서 설정" title="내 비서 이름 · 지침 · 권한">
        <Settings size={13} aria-hidden="true" />
      </button>
      {open && <Suspense fallback={null}><AssistantSettingsModal onClose={() => setOpen(false)} /></Suspense>}
    </>
  )
}
